import { gte, sql } from 'drizzle-orm'
import { schema } from '#/db'

const { event, user } = schema

/**
 * Confirmed registrations for the event row in scope. Column names are written out with
 * their tables: Drizzle drops the table prefix in queries without a join, and a bare "id"
 * inside this subquery would then mean the registration's own id.
 */
export const confirmedCount = sql<number>`(
  select count(*) from registration
  where registration.event_id = event.id and registration.status = 'confirmed'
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
}

/** Events still running or yet to start count as upcoming. */
export const upcoming = () => gte(sql`coalesce(${event.endsAt}, ${event.startsAt})`, Date.now())
