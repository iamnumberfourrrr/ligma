import { and, eq, ne, sql } from 'drizzle-orm'
import type { Db } from '#/db'
import { event, type NOTIFICATION_TYPES, notification, registration } from '#/db/schema'
import type { EventDraft } from '#/lib/event-form'

/**
 * Changes a host makes to a published event. Like registration.server.ts, these take
 * the database as an argument so tests run them against a real local D1.
 */

export type UpdateResult = 'ok' | 'notEditable' | 'belowConfirmed'

/**
 * Saves the host's edits. The capacity may not drop below the number of guests already
 * confirmed; that check is part of the update statement, so a registration arriving at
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
          select count(*) from registration
          where registration.event_id = ${input.eventId} and registration.status = 'confirmed'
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
