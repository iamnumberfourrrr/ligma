import { gte, isNull, sql } from 'drizzle-orm'
import { schema } from '#/db'

const { event, user } = schema

/**
 * Confirmed registrations for the event row in scope. Column names are written out with
 * their tables: Drizzle drops the table prefix in queries without a join, and a bare "id"
 * inside this subquery would then mean the registration's own id.
 */
export const confirmedCount = sql<number>`(
  select coalesce(sum(registration.quantity * coalesce(
    (select ticket_type.group_size from ticket_type where ticket_type.id = registration.ticket_type_id), 1
  )), 0) from registration
  where registration.event_id = event.id and registration.status = 'confirmed'
)`

/** People on the waitlist of the event row in scope. */
export const waitingCount = sql<number>`(
  select count(*) from registration
  where registration.event_id = event.id and registration.status = 'waitlisted'
)`

export const listColumns = {
  id: event.id,
  slug: event.slug,
  title: event.title,
  startsAt: event.startsAt,
  endsAt: event.endsAt,
  timezone: event.timezone,
  locationName: event.locationName,
  capacity: event.capacity,
  priceVnd: event.priceVnd,
  coverImageKey: event.coverImageKey,
  hostName: user.name,
  taken: confirmedCount,
  format: event.format,
  theme: event.theme,
  city: event.city,
  onlineKind: event.onlineKind,
  priceMaxVnd: event.priceMaxVnd,
  /** The club's name when a club runs the event. */
  clubName: sql<string | null>`(select club.name from club where club.id = event.club_id)`,
}

/** Events still running or yet to start count as upcoming. */
export const upcoming = () => gte(sql`coalesce(${event.endsAt}, ${event.startsAt})`, Date.now())

/**
 * True while the host of the event row in scope is not suspended, for queries that join
 * `user` as the host. A suspended host's events drop out of every public list; the
 * people already registered still reach them.
 */
export const hostActive = () => isNull(user.suspendedAt)
