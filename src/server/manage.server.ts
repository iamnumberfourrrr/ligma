import { and, asc, eq, ne, sql } from 'drizzle-orm'
import type { Db } from '#/db'
import { clubMember, event, registration, user } from '#/db/schema'
import { parseTicketScan } from '#/lib/manage'

/**
 * Database steps of the host's Manage screen. Like registration.server.ts these take the
 * database as an argument and import no bindings, so tests run them against a local D1.
 *
 * Guests are addressed by registration id, not user id: a guest invited by email or
 * registered without an account has no user row.
 */

/** An event by id or slug; null when it does not exist or a moderator took it down. */
export async function loadEvent(db: Db, where: { id: string } | { slug: string }) {
  const [row] = await db
    .select()
    .from(event)
    .where('id' in where ? eq(event.id, where.id) : eq(event.slug, where.slug))
    .limit(1)
  return row && row.status !== 'removed' ? row : null
}
export type Target = NonNullable<Awaited<ReturnType<typeof loadEvent>>>

/** Guests of an event with the page each has reached in the session's book. */
export async function guestRows(db: Db, target: Pick<Target, 'id' | 'bookId'>) {
  return db
    .select({
      id: registration.id,
      userId: registration.userId,
      userName: user.name,
      guestName: registration.guestName,
      guestEmail: registration.guestEmail,
      email: user.email,
      emailNotifications: user.emailNotifications,
      suspendedAt: user.suspendedAt,
      deletedAt: user.deletedAt,
      hue: user.avatarHue,
      image: user.image,
      status: registration.status,
      checkedInAt: registration.checkedInAt,
      ticketTypeId: registration.ticketTypeId,
      quantity: registration.quantity,
      paymentState: registration.paymentState,
      paymentMethod: registration.paymentMethod,
      receiptKey: registration.receiptKey,
      amountVnd: registration.amountVnd,
      source: registration.source,
      ticketToken: registration.ticketToken,
      createdAt: registration.createdAt,
      page: target.bookId
        ? sql<number | null>`(
            select s.page from shelf_entry s
            where s.user_id = ${registration.userId} and s.book_id = ${target.bookId}
          )`
        : sql<number | null>`null`,
    })
    .from(registration)
    .leftJoin(user, eq(user.id, registration.userId))
    .where(and(eq(registration.eventId, target.id), ne(registration.status, 'cancelled')))
    .orderBy(asc(registration.createdAt))
    .limit(2000)
}
export type GuestRow = Awaited<ReturnType<typeof guestRows>>[number]

/**
 * Where a blast or a group announcement may be emailed to this guest, or null. An account
 * decides with its email setting. A guest without one is emailed only when they gave the
 * address themselves by registering: an address the host typed into an invitation gets
 * the invitation and nothing the host writes afterwards.
 */
export const blastEmailOf = (
  row: Pick<
    GuestRow,
    | 'userId'
    | 'email'
    | 'emailNotifications'
    | 'suspendedAt'
    | 'deletedAt'
    | 'guestEmail'
    | 'source'
  >,
): string | null =>
  row.userId
    ? row.emailNotifications && !row.suspendedAt && !row.deletedAt
      ? row.email
      : null
    : row.source === 'invite'
      ? null
      : row.guestEmail

/** Invitations sent for an event so far, the cancelled ones included. */
export async function invitesSent(db: Db, eventId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(registration)
    .where(and(eq(registration.eventId, eventId), eq(registration.source, 'invite')))
  return row?.n ?? 0
}

/** Seats held by confirmed guests of the event the registration row in scope belongs to. */
const seatsTaken = sql`(
  select coalesce(sum(r.quantity * coalesce(
    (select t.group_size from ticket_type t where t.id = r.ticket_type_id), 1
  )), 0) from registration r
  where r.event_id = registration.event_id and r.status = 'confirmed'
)`
/** Seats the registration row in scope would take. */
const seatsWanted = sql`(registration.quantity * coalesce(
  (select t.group_size from ticket_type t where t.id = registration.ticket_type_id), 1
))`

/** True when the person may manage events of the club: its owner or one of its managers. */
export async function isClubAdmin(db: Db, userId: string, clubId: string): Promise<boolean> {
  const rows = await db.all<{ ok: number }>(sql`
    select 1 as ok from club c
    where c.id = ${clubId} and c.removed_at is null and (
      c.owner_id = ${userId} or exists (
        select 1 from ${clubMember} m
        where m.club_id = c.id and m.user_id = ${userId}
          and m.role = 'manager' and m.status = 'active'
      )
    )
    limit 1
  `)
  return rows.length > 0
}

/** Who runs an event: its host, or an admin of the club it belongs to. */
export const mayManage = async (
  db: Db,
  userId: string,
  target: Pick<Target, 'hostId' | 'clubId'>,
): Promise<boolean> =>
  target.hostId === userId || (target.clubId ? isClubAdmin(db, userId, target.clubId) : false)

/** The storage key of a guest's receipt when this person runs the event, else null. */
export async function receiptKeyFor(
  db: Db,
  input: { userId: string; eventId: string; registrationId: string },
): Promise<string | null> {
  const target = await loadEvent(db, { id: input.eventId })
  if (!target || !(await mayManage(db, input.userId, target))) return null
  const [row] = await db
    .select({ key: registration.receiptKey })
    .from(registration)
    .where(
      and(
        eq(registration.id, input.registrationId),
        eq(registration.eventId, target.id),
        ne(registration.status, 'cancelled'),
      ),
    )
    .limit(1)
  return row?.key ?? null
}

/**
 * Confirms a pending or waitlisted registration when all of its seats fit. The seat
 * check and the update are one statement, so two approvals at once cannot overfill the
 * event. False when it does not fit or the guest is not waiting.
 */
export async function confirmRegistration(
  db: Db,
  input: { eventId: string; registrationId: string; now?: number },
): Promise<boolean> {
  const now = input.now ?? Date.now()
  const rows = await db.all<{ id: string }>(sql`
    update registration
    set status = 'confirmed', no_show = 0, updated_at = ${now}
    where id = ${input.registrationId}
      and event_id = ${input.eventId}
      and status in ('pending', 'waitlisted')
      and exists (
        select 1 from event e
        where e.id = registration.event_id
          and (e.capacity is null or ${seatsTaken} + ${seatsWanted} <= e.capacity)
      )
    returning id
  `)
  return rows.length > 0
}

/**
 * Adds a confirmed guest who has no account (the host's invitation), if a seat is free
 * and that email is not on the list yet. Returns the new registration, or why not.
 */
export async function insertInvitedGuest(
  db: Db,
  input: {
    eventId: string
    name: string
    email: string
    ticketTypeId: string | null
    amountVnd: number
    token: string
    now?: number
  },
): Promise<{ ok: true; id: string } | { ok: false; reason: 'full' | 'already' }> {
  const now = input.now ?? Date.now()
  const [existing] = await db
    .select({ id: registration.id, status: registration.status })
    .from(registration)
    .where(and(eq(registration.eventId, input.eventId), eq(registration.guestEmail, input.email)))
    .limit(1)
  if (existing && existing.status !== 'cancelled') return { ok: false, reason: 'already' }
  const id = existing?.id ?? crypto.randomUUID()
  const pay = input.amountVnd > 0 ? 'none' : 'free'
  const rows = await db.all<{ id: string }>(sql`
    insert into registration (
      id, event_id, user_id, guest_name, guest_email, status, ticket_type_id, quantity,
      payment_state, payment_method, amount_vnd, source, ticket_token, no_show,
      created_at, updated_at
    )
    select ${id}, e.id, null, ${input.name}, ${input.email}, 'confirmed', ${input.ticketTypeId}, 1,
      ${pay}, ${input.amountVnd > 0 ? 'cash' : null}, ${input.amountVnd}, 'invite', ${input.token}, 0,
      ${now}, ${now}
    from event e
    where e.id = ${input.eventId}
      and (e.capacity is null or (
        select coalesce(sum(r.quantity * coalesce(
          (select t.group_size from ticket_type t where t.id = r.ticket_type_id), 1
        )), 0) from registration r
        where r.event_id = e.id and r.status = 'confirmed'
      ) + coalesce((select t.group_size from ticket_type t where t.id = ${input.ticketTypeId}), 1)
        <= e.capacity)
    on conflict (id) do update set
      guest_name = excluded.guest_name, status = 'confirmed', ticket_type_id = excluded.ticket_type_id,
      quantity = 1, payment_state = excluded.payment_state, payment_method = excluded.payment_method,
      amount_vnd = excluded.amount_vnd, source = 'invite', ticket_token = excluded.ticket_token,
      receipt_key = null, checked_in_at = null, no_show = 0,
      created_at = excluded.created_at, updated_at = excluded.updated_at
    returning id
  `)
  return rows[0] ? { ok: true, id: rows[0].id } : { ok: false, reason: 'full' }
}

/**
 * The host's invitation of someone who has an account. With no registration yet they get
 * a confirmed place on the given ticket, if all of its seats fit (checked in the same
 * statement as the insert). Someone already waiting is confirmed as they registered:
 * their ticket, quantity and payment stay. Someone who cancelled or was declined is left
 * alone; registering again is theirs to do.
 */
export async function inviteAccount(
  db: Db,
  input: {
    eventId: string
    userId: string
    ticketTypeId: string | null
    amountVnd: number
    token: string
    now?: number
  },
): Promise<{ ok: true } | { ok: false; reason: 'full' | 'already' | 'declined' }> {
  const now = input.now ?? Date.now()
  const current = () =>
    db
      .select({ id: registration.id, status: registration.status })
      .from(registration)
      .where(and(eq(registration.eventId, input.eventId), eq(registration.userId, input.userId)))
      .limit(1)
  const [existing] = await current()
  if (existing?.status === 'confirmed') return { ok: false, reason: 'already' }
  if (existing?.status === 'cancelled') return { ok: false, reason: 'declined' }
  if (existing) {
    const confirmed = await confirmRegistration(db, {
      eventId: input.eventId,
      registrationId: existing.id,
      now,
    })
    return confirmed ? { ok: true } : { ok: false, reason: 'full' }
  }
  const pay = input.amountVnd > 0 ? 'none' : 'free'
  const rows = await db.all<{ id: string }>(sql`
    insert into registration (
      id, event_id, user_id, status, ticket_type_id, quantity,
      payment_state, payment_method, amount_vnd, source, ticket_token, no_show,
      created_at, updated_at
    )
    select ${crypto.randomUUID()}, e.id, ${input.userId}, 'confirmed', ${input.ticketTypeId}, 1,
      ${pay}, ${input.amountVnd > 0 ? 'cash' : null}, ${input.amountVnd}, 'invite', ${input.token}, 0,
      ${now}, ${now}
    from event e
    where e.id = ${input.eventId}
      and (e.capacity is null or (
        select coalesce(sum(r.quantity * coalesce(
          (select t.group_size from ticket_type t where t.id = r.ticket_type_id), 1
        )), 0) from registration r
        where r.event_id = e.id and r.status = 'confirmed'
      ) + coalesce((select t.group_size from ticket_type t where t.id = ${input.ticketTypeId}), 1)
        <= e.capacity)
    on conflict (event_id, user_id) do nothing
    returning id
  `)
  if (rows[0]) return { ok: true }
  // Nothing written: no room, or they registered between the read and the insert.
  const [raced] = await current()
  return { ok: false, reason: raced ? 'already' : 'full' }
}

export type ScanOutcome =
  | { result: 'ok' | 'already'; registrationId: string; checkedInAt: number }
  | { result: 'notConfirmed'; registrationId: string; status: string }
  | { result: 'notFound' | 'unreadable' | 'ambiguous' }

/**
 * Checks a ticket in from what the scanner read or the host typed. Only a ticket of this
 * event counts; one that was already scanned says so and keeps its first time.
 */
export async function checkInByScan(
  db: Db,
  input: { eventId: string; raw: string; now?: number },
): Promise<ScanOutcome> {
  const now = input.now ?? Date.now()
  const parsed = parseTicketScan(input.raw)
  if (!parsed) return { result: 'unreadable' }
  const match =
    parsed.kind === 'token'
      ? sql`ticket_token = ${parsed.token}`
      : sql`substr(lower(ticket_token), 1, 6) = ${parsed.prefix}`
  const found = await db.all<{ id: string; status: string; checked_in_at: number | null }>(sql`
    select id, status, checked_in_at from registration
    where event_id = ${input.eventId} and ${match}
    limit 2
  `)
  const row = found[0]
  if (!row) return { result: 'notFound' }
  // Two tickets can share the six characters of a short code; the QR never does.
  if (found.length > 1) return { result: 'ambiguous' }
  if (row.status !== 'confirmed') {
    return { result: 'notConfirmed', registrationId: row.id, status: row.status }
  }
  if (row.checked_in_at) {
    return { result: 'already', registrationId: row.id, checkedInAt: row.checked_in_at }
  }
  const updated = await db.all<{ id: string }>(sql`
    update registration set checked_in_at = ${now}, no_show = 0, updated_at = ${now}
    where id = ${row.id} and status = 'confirmed' and checked_in_at is null
    returning id
  `)
  return updated.length > 0
    ? { result: 'ok', registrationId: row.id, checkedInAt: now }
    : { result: 'already', registrationId: row.id, checkedInAt: now }
}

export type OutgoingEmail = { to: string; subject: string; text: string }

/**
 * Sends many emails. With a Resend key they go through its batch endpoint, 100 per
 * request, so a blast to a full room stays within a Worker's subrequest limit; without
 * one (local dev) each is handed to `fallback`, which logs it. Returns how many were
 * accepted; a failed batch is logged and skipped so the rest still go.
 */
export async function sendEmails(
  messages: OutgoingEmail[],
  options: {
    apiKey?: string
    from?: string
    fallback: (message: OutgoingEmail) => Promise<void>
    fetcher?: typeof fetch
  },
): Promise<number> {
  let sent = 0
  if (!options.apiKey) {
    for (const message of messages) {
      try {
        await options.fallback(message)
        sent += 1
      } catch (error) {
        console.error('manage email failed', error)
      }
    }
    return sent
  }
  const send = options.fetcher ?? fetch
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100)
    try {
      const res = await send('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(batch.map((message) => ({ from: options.from, ...message }))),
      })
      if (res.ok) sent += batch.length
      else console.error('manage email batch failed', res.status, await res.text())
    } catch (error) {
      console.error('manage email batch failed', error)
    }
  }
  return sent
}
