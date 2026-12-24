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

/**
 * Registers a guest for a published event: pending when the host approves guests,
 * confirmed while seats remain, waitlisted once full. Mirrors initialRegistrationStatus.
 * Returns null when nothing was written: the guest already holds a registration, or the
 * event is missing or not published.
 */
export async function insertRegistration(
  db: Db,
  input: { eventId: string; userId: string; now?: Date },
): Promise<RegistrationStatus | null> {
  const now = (input.now ?? new Date()).getTime()
  const rows = await db.all<{ status: RegistrationStatus }>(sql`
    insert into registration (id, event_id, user_id, ticket_token, status, no_show, created_at, updated_at)
    select
      ${crypto.randomUUID()}, e.id, ${input.userId}, ${newTicketToken()},
      case
        when e.requires_approval = 1 then 'pending'
        when ${hasFreeSeat} then 'confirmed'
        else 'waitlisted'
      end,
      0, ${now}, ${now}
    from event e
    where e.id = ${input.eventId} and e.status = 'published'
    on conflict (event_id, user_id) do update
      set status = excluded.status, no_show = 0, updated_at = excluded.updated_at
      where registration.status = 'cancelled'
    returning status
  `)
  return rows[0]?.status ?? null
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
