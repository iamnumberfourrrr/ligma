import { sql } from 'drizzle-orm'
import type { Db } from '#/db'
import type { RegistrationStatus } from '#/lib/events'

/**
 * Seat changes, each written as one SQL statement that counts the confirmed guests and
 * writes the row together. D1 runs one statement at a time, so two people can never be
 * given the last seat, which a count followed by a separate insert would allow.
 *
 * These take the database as an argument and import no bindings, so tests run them
 * against a real local D1.
 */

/** The secret in a ticket's link and QR (registration.ticket_token). */
export const newTicketToken = (): string => crypto.randomUUID().replaceAll('-', '')

/**
 * True while the event in scope (aliased `e`) has a free seat. Null capacity is unlimited.
 * Seats are counted, not rows: a registration holds quantity x its ticket's group size.
 */
const hasFreeSeat = sql`(
  e.capacity is null or (
    select coalesce(sum(r.quantity * coalesce(
      (select t.group_size from ticket_type t where t.id = r.ticket_type_id), 1
    )), 0) from registration r
    where r.event_id = e.id and r.status = 'confirmed'
  ) < e.capacity
)`

/** Seats held by confirmed guests of the event in scope (aliased `e`). */
const seatsTaken = sql`(
  select coalesce(sum(r.quantity * coalesce(
    (select t.group_size from ticket_type t where t.id = r.ticket_type_id), 1
  )), 0) from registration r
  where r.event_id = e.id and r.status = 'confirmed'
)`

export type NewRegistration = {
  eventId: string
  /** The account registering; leave out (or null) for a guest without one. */
  userId?: string | null
  /** Name and lower-case email of a guest without an account. */
  guest?: { name: string; email: string } | null
  /** Must belong to the event; the caller checks. */
  ticketTypeId?: string | null
  quantity?: number
  /** What the guest owes in total after the discount. */
  amountVnd?: number
  paymentState?: 'free' | 'none' | 'receipt' | 'ok'
  paymentMethod?: 'qr' | 'cash' | null
  receiptKey?: string | null
  discountCode?: string | null
  discountPercent?: number | null
  source?: string | null
  now?: Date
}

export type CreatedRegistration = {
  id: string
  status: RegistrationStatus
  ticketToken: string
}

/**
 * Registers a guest for a published event, with or without an account, in one statement:
 * waitlisted when the seats asked for do not fit (and the event keeps a waitlist),
 * pending when the host approves guests, confirmed otherwise.
 * Returns null when nothing was written: the guest already holds a registration, the
 * event is missing or not published, or it is full and keeps no waitlist.
 */
export async function createRegistration(
  db: Db,
  input: NewRegistration,
): Promise<CreatedRegistration | null> {
  const now = (input.now ?? new Date()).getTime()
  const guest = input.userId ? null : (input.guest ?? null)
  if (!input.userId && !guest) return null
  const quantity = Math.max(1, Math.round(input.quantity ?? 1))
  const ticketTypeId = input.ticketTypeId ?? null
  const seats = sql`(${quantity} * coalesce(
    (select t.group_size from ticket_type t where t.id = ${ticketTypeId}), 1
  ))`
  const fits = sql`(e.capacity is null or ${seatsTaken} + ${seats} <= e.capacity)`
  // An account conflicts on (event, user), a guest on (event, email); a cancelled row is
  // taken over, so the same person can register again.
  const conflict = input.userId ? sql`(event_id, user_id)` : sql`(event_id, guest_email)`
  const rows = await db.all<{ id: string; status: RegistrationStatus; ticket_token: string }>(sql`
    insert into registration (
      id, event_id, user_id, guest_name, guest_email, ticket_type_id, quantity,
      payment_state, payment_method, receipt_key, amount_vnd, discount_code, discount_percent,
      source, ticket_token, status, no_show, created_at, updated_at
    )
    select
      ${crypto.randomUUID()}, e.id, ${input.userId ?? null}, ${guest?.name ?? null},
      ${guest?.email ?? null}, ${ticketTypeId}, ${quantity},
      ${input.paymentState ?? 'free'}, ${input.paymentMethod ?? null}, ${input.receiptKey ?? null},
      ${Math.max(0, Math.round(input.amountVnd ?? 0))}, ${input.discountCode ?? null},
      ${input.discountPercent ?? null}, ${input.source ?? null}, ${newTicketToken()},
      case
        when not ${fits} then 'waitlisted'
        when e.requires_approval = 1 then 'pending'
        else 'confirmed'
      end,
      0, ${now}, ${now}
    from event e
    where e.id = ${input.eventId} and e.status = 'published'
      and (e.waitlist_enabled = 1 or ${fits})
    on conflict ${conflict} do update set
      status = excluded.status, no_show = 0, checked_in_at = null,
      guest_name = excluded.guest_name, ticket_type_id = excluded.ticket_type_id,
      quantity = excluded.quantity, payment_state = excluded.payment_state,
      payment_method = excluded.payment_method, receipt_key = excluded.receipt_key,
      amount_vnd = excluded.amount_vnd, discount_code = excluded.discount_code,
      discount_percent = excluded.discount_percent, source = excluded.source,
      ticket_token = excluded.ticket_token,
      created_at = excluded.created_at, updated_at = excluded.updated_at
      where registration.status = 'cancelled'
    returning id, status, ticket_token
  `)
  const row = rows[0]
  return row ? { id: row.id, status: row.status, ticketToken: row.ticket_token } : null
}

/**
 * Registers an account with one free seat. Kept for callers that only need the status;
 * see createRegistration for tickets, quantities, payments and guests without accounts.
 */
export async function insertRegistration(
  db: Db,
  input: { eventId: string; userId: string; now?: Date },
): Promise<RegistrationStatus | null> {
  return (await createRegistration(db, input))?.status ?? null
}

export type PromotedGuest = {
  id: string
  userId: string | null
  guestName: string | null
  guestEmail: string | null
  ticketToken: string
}

/**
 * Moves people up from the waitlist while seats are free, oldest first: call it after a
 * confirmed guest cancels or is removed. Each promotion is one statement that checks the
 * seats and confirms together, so two cancellations at once cannot overfill the event.
 * Strictly first come, first served: a waiting pair that does not fit holds the queue.
 * Does nothing when the event keeps no waitlist, is not published or has ended.
 */
export async function promoteWaitlist(
  db: Db,
  input: { eventId: string; now?: Date },
): Promise<PromotedGuest[]> {
  const now = (input.now ?? new Date()).getTime()
  const promoted: PromotedGuest[] = []
  // Bounded: one cancellation frees a handful of seats at most.
  for (let i = 0; i < 20; i++) {
    const rows = await db.all<{
      id: string
      user_id: string | null
      guest_name: string | null
      guest_email: string | null
      ticket_token: string
    }>(sql`
      update registration
      set status = 'confirmed', no_show = 0, updated_at = ${now}
      where id = (
        select w.id from registration w
        where w.event_id = ${input.eventId} and w.status = 'waitlisted'
        order by w.created_at, w.id limit 1
      )
      and exists (
        select 1 from event e
        where e.id = registration.event_id and e.status = 'published'
          and e.waitlist_enabled = 1
          and coalesce(e.ends_at, e.starts_at) > ${now}
          and (e.capacity is null or ${seatsTaken} + registration.quantity * coalesce(
            (select t.group_size from ticket_type t where t.id = registration.ticket_type_id), 1
          ) <= e.capacity)
      )
      returning id, user_id, guest_name, guest_email, ticket_token
    `)
    const row = rows[0]
    if (!row) break
    promoted.push({
      id: row.id,
      userId: row.user_id,
      guestName: row.guest_name,
      guestEmail: row.guest_email,
      ticketToken: row.ticket_token,
    })
  }
  return promoted
}

/**
 * Cancels one registration that is in the status the caller just read. True only for the
 * request that actually cancels it, so a double tap promotes and notifies once.
 */
export async function cancelRegistrationRow(
  db: Db,
  input: { id: string; from: RegistrationStatus; now?: Date },
): Promise<boolean> {
  const now = (input.now ?? new Date()).getTime()
  const rows = await db.all<{ id: string }>(sql`
    update registration set status = 'cancelled', updated_at = ${now}
    where id = ${input.id} and status = ${input.from} and status != 'cancelled'
    returning id
  `)
  return rows.length > 0
}

/**
 * Confirms a pending or waitlisted guest if a seat is free. False when the event is
 * full, or the guest is not waiting.
 */
export async function confirmWaitingGuest(
  db: Db,
  input: { eventId: string; userId: string; now?: Date },
): Promise<boolean> {
  const now = (input.now ?? new Date()).getTime()
  const rows = await db.all<{ id: string }>(sql`
    update registration
    set status = 'confirmed', no_show = 0, updated_at = ${now}
    where event_id = ${input.eventId}
      and user_id = ${input.userId}
      and status in ('pending', 'waitlisted')
      and exists (select 1 from event e where e.id = registration.event_id and ${hasFreeSeat})
    returning id
  `)
  return rows.length > 0
}

/**
 * Gives a person a confirmed place if a seat is free, whether or not they had asked.
 * False when the event is full or they are already confirmed.
 */
export async function reserveSeat(
  db: Db,
  input: { eventId: string; userId: string; now?: Date },
): Promise<boolean> {
  const now = (input.now ?? new Date()).getTime()
  const rows = await db.all<{ id: string }>(sql`
    insert into registration (id, event_id, user_id, ticket_token, status, no_show, created_at, updated_at)
    select ${crypto.randomUUID()}, e.id, ${input.userId}, ${newTicketToken()}, 'confirmed', 0, ${now}, ${now}
    from event e
    where e.id = ${input.eventId} and ${hasFreeSeat}
    on conflict (event_id, user_id) do update
      set status = 'confirmed', no_show = 0, updated_at = excluded.updated_at
      where registration.status != 'confirmed'
    returning id
  `)
  return rows.length > 0
}
