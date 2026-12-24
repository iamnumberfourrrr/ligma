import { and, eq, inArray, ne, sql } from 'drizzle-orm'
import type { Db } from '#/db'
import { event, type NOTIFICATION_TYPES, notification, registration, ticketType } from '#/db/schema'
import type { EventDraft, TicketDraft } from '#/lib/event-form'

/**
 * Changes a host makes to a published event. Like registration.server.ts, these take
 * the database as an argument so tests run them against a real local D1.
 */

export type UpdateResult = 'ok' | 'notEditable' | 'belowConfirmed'

/**
 * Saves the host's edits. The capacity may not drop below the seats already confirmed
 * (a pair ticket holds two); that check is part of the update statement, so a registration arriving at
 * the same moment cannot slip past it.
 */
export async function updateEventRow(
  db: Db,
  input: { eventId: string; hostId: string; draft: EventDraft },
): Promise<UpdateResult> {
  const { draft } = input
  const fitsConfirmed =
    draft.capacity === null
      ? sql`1 = 1`
      : sql`${draft.capacity} >= (
          select coalesce(sum(r.quantity * coalesce(
            (select t.group_size from ticket_type t where t.id = r.ticket_type_id), 1
          )), 0) from registration r
          where r.event_id = ${input.eventId} and r.status = 'confirmed'
        )`
  const updated = await db
    .update(event)
    .set(draft)
    .where(
      and(
        eq(event.id, input.eventId),
        eq(event.hostId, input.hostId),
        eq(event.status, 'published'),
        fitsConfirmed,
      ),
    )
    .returning({ id: event.id })
  if (updated.length > 0) return 'ok'

  const [row] = await db
    .select({ id: event.id })
    .from(event)
    .where(
      and(
        eq(event.id, input.eventId),
        eq(event.hostId, input.hostId),
        eq(event.status, 'published'),
      ),
    )
    .limit(1)
  return row ? 'belowConfirmed' : 'notEditable'
}

/** Cancels a published event. False when it is not this host's, or not published. */
export async function cancelEventRow(
  db: Db,
  input: { eventId: string; hostId: string },
): Promise<boolean> {
  const updated = await db
    .update(event)
    .set({ status: 'cancelled' })
    .where(
      and(
        eq(event.id, input.eventId),
        eq(event.hostId, input.hostId),
        eq(event.status, 'published'),
      ),
    )
    .returning({ id: event.id })
  return updated.length > 0
}

/**
 * Tells everyone who holds a registration (confirmed, pending or waitlisted) about a
 * change to the event. Returns how many people were told.
 */
export async function notifyGuests(
  db: Db,
  input: { eventId: string; type: (typeof NOTIFICATION_TYPES)[number]; actorId: string },
): Promise<number> {
  const guests = await db
    .select({ userId: registration.userId })
    .from(registration)
    .where(and(eq(registration.eventId, input.eventId), ne(registration.status, 'cancelled')))
  // Guests without an account have no inbox in the app.
  const rows = guests
    .flatMap((guest) => (guest.userId && guest.userId !== input.actorId ? [guest.userId] : []))
    .map((userId) => ({
      userId,
      type: input.type,
      eventId: input.eventId,
      actorId: input.actorId,
    }))
  // D1 allows 100 bound values per statement; each row binds five.
  for (let i = 0; i < rows.length; i += 15) {
    await db.insert(notification).values(rows.slice(i, i + 15))
  }
  return rows.length
}

async function savedTicketTypes(db: Db, eventId: string) {
  return db
    .select({ id: ticketType.id, groupSize: ticketType.groupSize })
    .from(ticketType)
    .where(eq(ticketType.eventId, eventId))
}

/** Saved ticket types the new list drops. */
const droppedTickets = (saved: { id: string }[], tickets: TicketDraft[]): string[] => {
  const kept = new Set(tickets.flatMap((ticket) => (ticket.id ? [ticket.id] : [])))
  return saved.map((row) => row.id).filter((id) => !kept.has(id))
}

/**
 * True when replacing the event's ticket types with `tickets` would take a ticket from a
 * guest who holds one: it drops the type, or changes how many seats it holds (a single
 * made a pair would seat more people than the capacity check ever counted). Reads only.
 */
export async function ticketsInUse(
  db: Db,
  input: { eventId: string; tickets: TicketDraft[] },
): Promise<boolean> {
  const saved = await savedTicketTypes(db, input.eventId)
  const sizes = new Map(saved.map((row) => [row.id, row.groupSize]))
  const resized = input.tickets.flatMap((ticket) =>
    ticket.id && sizes.has(ticket.id) && sizes.get(ticket.id) !== ticket.groupSize
      ? [ticket.id]
      : [],
  )
  const touched = [...droppedTickets(saved, input.tickets), ...resized]
  if (touched.length === 0) return false
  const [held] = await db
    .select({ id: registration.id })
    .from(registration)
    .where(and(inArray(registration.ticketTypeId, touched), ne(registration.status, 'cancelled')))
    .limit(1)
  return Boolean(held)
}

/**
 * Writes an event's ticket types in the order given: rows with a known id are updated,
 * the rest inserted. With `replace`, saved types missing from the list are deleted,
 * unless a guest still holds a ticket the list drops or resizes (see ticketsInUse): then
 * nothing is written and 'ticketInUse' comes back.
 */
export async function saveTicketTypes(
  db: Db,
  input: { eventId: string; tickets: TicketDraft[]; replace?: boolean },
): Promise<'ok' | 'ticketInUse'> {
  if (input.replace && (await ticketsInUse(db, input))) return 'ticketInUse'
  const saved = await savedTicketTypes(db, input.eventId)
  const known = new Set(saved.map((row) => row.id))
  const gone = input.replace ? droppedTickets(saved, input.tickets) : []
  if (gone.length > 0) await db.delete(ticketType).where(inArray(ticketType.id, gone))
  for (const [position, ticket] of input.tickets.entries()) {
    const values = {
      name: ticket.name,
      priceVnd: ticket.priceVnd,
      groupSize: ticket.groupSize,
      position,
    }
    if (ticket.id && known.has(ticket.id)) {
      await db.update(ticketType).set(values).where(eq(ticketType.id, ticket.id))
    } else {
      await db.insert(ticketType).values({ eventId: input.eventId, ...values })
    }
  }
  return 'ok'
}
