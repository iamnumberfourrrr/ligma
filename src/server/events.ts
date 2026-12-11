import { createServerFn } from '@tanstack/react-start'
import { and, asc, eq, gte, ne, or, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import { initialRegistrationStatus, type RegistrationStatus } from '#/lib/events'
import { currentUser, requireUser } from './auth.server'

const { event, registration, user } = schema

/**
 * Confirmed registrations for the event row in scope. Column names are written out with
 * their tables: Drizzle drops the table prefix in queries without a join, and a bare "id"
 * inside this subquery would then mean the registration's own id.
 */
const confirmedCount = sql<number>`(
  select count(*) from registration
  where registration.event_id = event.id and registration.status = 'confirmed'
)`

const listColumns = {
  id: event.id,
  slug: event.slug,
  title: event.title,
  startsAt: event.startsAt,
  endsAt: event.endsAt,
  timezone: event.timezone,
  locationName: event.locationName,
  capacity: event.capacity,
  priceVnd: event.priceVnd,
  hostName: user.name,
  taken: confirmedCount,
}

export type EventListItem = {
  id: string
  slug: string
  title: string
  startsAt: Date
  endsAt: Date | null
  timezone: string
  locationName: string | null
  capacity: number | null
  priceVnd: number
  hostName: string
  taken: number
}

/** Events still running or yet to start count as upcoming. */
const upcoming = () => gte(sql`coalesce(${event.endsAt}, ${event.startsAt})`, Date.now())

/** Escapes LIKE wildcards so a search for "100%" matches literally. */
const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

/** Upcoming public events, optionally filtered by a search query (HOME-01, DISC-01). */
export const listEvents = createServerFn({ method: 'GET' })
  .validator((input: { q?: string } | undefined) => ({
    q: (input?.q ?? '').trim().slice(0, 80),
  }))
  .handler(async ({ data }): Promise<EventListItem[]> => {
    const pattern = likePattern(data.q)
    const matches = data.q
      ? or(
          sql`${event.title} like ${pattern} escape '\\'`,
          sql`${event.description} like ${pattern} escape '\\'`,
          sql`${event.locationName} like ${pattern} escape '\\'`,
          sql`${event.locationAddress} like ${pattern} escape '\\'`,
        )
      : undefined
    return getDb()
      .select(listColumns)
      .from(event)
      .innerJoin(user, eq(user.id, event.hostId))
      .where(
        and(eq(event.status, 'published'), eq(event.visibility, 'public'), upcoming(), matches),
      )
      .orderBy(asc(event.startsAt))
      .limit(60)
  })

/** The signed-in user's upcoming registrations and hosted events (HOME-02). */
export const listMyEvents = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{
    registered: (EventListItem & { status: RegistrationStatus })[]
    hosting: EventListItem[]
  }> => {
    const me = await currentUser()
    if (!me) return { registered: [], hosting: [] }
    const db = getDb()
    const [registered, hosting] = await Promise.all([
      db
        .select({ ...listColumns, status: registration.status })
        .from(registration)
        .innerJoin(event, eq(event.id, registration.eventId))
        .innerJoin(user, eq(user.id, event.hostId))
        .where(
          and(
            eq(registration.userId, me.id),
            ne(registration.status, 'cancelled'),
            ne(event.status, 'draft'),
            upcoming(),
          ),
        )
        .orderBy(asc(event.startsAt)),
      db
        .select(listColumns)
        .from(event)
        .innerJoin(user, eq(user.id, event.hostId))
        .where(and(eq(event.hostId, me.id), ne(event.status, 'cancelled'), upcoming()))
        .orderBy(asc(event.startsAt)),
    ])
    return { registered, hosting }
  },
)

export type EventDetail = {
  id: string
  slug: string
  title: string
  description: string | null
  startsAt: Date
  endsAt: Date | null
  timezone: string
  locationName: string | null
  locationAddress: string | null
  capacity: number | null
  requiresApproval: boolean
  priceVnd: number
  status: 'draft' | 'published' | 'cancelled'
  host: { id: string; name: string; image: string | null; hostedCount: number }
  taken: number
  waitlisted: number
  /** The viewer's own registration, if any. */
  myStatus: RegistrationStatus | null
  viewerIsHost: boolean
}

/** One event by slug, readable signed out (PLAT-02, EVP-01). Null when missing. */
export const getEvent = createServerFn({ method: 'GET' })
  .validator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 120) }))
  .handler(async ({ data }): Promise<EventDetail | null> => {
    const db = getDb()
    const [row] = await db
      .select({
        event,
        hostName: user.name,
        hostImage: user.image,
        taken: confirmedCount,
        waitlisted: sql<number>`(
          select count(*) from registration
          where registration.event_id = event.id and registration.status = 'waitlisted'
        )`,
      })
      .from(event)
      .innerJoin(user, eq(user.id, event.hostId))
      .where(eq(event.slug, data.slug))
      .limit(1)
    if (!row) return null

    const me = await currentUser()
    const viewerIsHost = me?.id === row.event.hostId
    if (row.event.status === 'draft' && !viewerIsHost) return null

    const [[hosted], mine] = await Promise.all([
      db
        .select({ n: sql<number>`count(*)` })
        .from(event)
        .where(and(eq(event.hostId, row.event.hostId), eq(event.status, 'published'))),
      me
        ? db
            .select({ status: registration.status })
            .from(registration)
            .where(and(eq(registration.eventId, row.event.id), eq(registration.userId, me.id)))
            .limit(1)
        : Promise.resolve([]),
    ])
    const myStatus = mine[0]?.status ?? null

    return {
      id: row.event.id,
      slug: row.event.slug,
      title: row.event.title,
      description: row.event.description,
      startsAt: row.event.startsAt,
      endsAt: row.event.endsAt,
      timezone: row.event.timezone,
      locationName: row.event.locationName,
      locationAddress: row.event.locationAddress,
      capacity: row.event.capacity,
      requiresApproval: row.event.requiresApproval,
      priceVnd: row.event.priceVnd,
      status: row.event.status,
      host: {
        id: row.event.hostId,
        name: row.hostName,
        image: row.hostImage,
        hostedCount: hosted?.n ?? 0,
      },
      taken: row.taken,
      waitlisted: row.waitlisted,
      myStatus: myStatus === 'cancelled' ? null : myStatus,
      viewerIsHost,
    }
  })

/** Registers the signed-in user, or puts them on the waitlist when full (EVP-08). */
export const registerForEvent = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string }) => ({ eventId: String(input.eventId) }))
  .handler(async ({ data }): Promise<{ status: RegistrationStatus }> => {
    const me = await requireUser()
    const db = getDb()
    const [target] = await db
      .select({
        id: event.id,
        hostId: event.hostId,
        status: event.status,
        capacity: event.capacity,
        requiresApproval: event.requiresApproval,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        taken: confirmedCount,
      })
      .from(event)
      .where(eq(event.id, data.eventId))
      .limit(1)
    if (!target || target.status !== 'published') throw new Error('EVENT_NOT_OPEN')
    if ((target.endsAt ?? target.startsAt).getTime() < Date.now()) throw new Error('EVENT_ENDED')
    if (target.hostId === me.id) throw new Error('HOST_CANNOT_REGISTER')

    const [existing] = await db
      .select({ status: registration.status })
      .from(registration)
      .where(and(eq(registration.eventId, target.id), eq(registration.userId, me.id)))
      .limit(1)
    if (existing && existing.status !== 'cancelled') return { status: existing.status }

    const status = initialRegistrationStatus(target, {
      taken: target.taken,
      total: target.capacity,
    })
    await db
      .insert(registration)
      .values({ eventId: target.id, userId: me.id, status })
      .onConflictDoUpdate({
        target: [registration.eventId, registration.userId],
        set: { status, noShow: false },
      })
    return { status }
  })

/** Withdraws the signed-in user's registration. The freed slot is the host's to fill (HST-03). */
export const cancelRegistration = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string }) => ({ eventId: String(input.eventId) }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    await getDb()
      .update(registration)
      .set({ status: 'cancelled' })
      .where(and(eq(registration.eventId, data.eventId), eq(registration.userId, me.id)))
    return { ok: true }
  })
