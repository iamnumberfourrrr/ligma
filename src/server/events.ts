import { createServerFn } from '@tanstack/react-start'
import { and, asc, eq, inArray, ne, or, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import type { FormatId, ThemeId } from '#/lib/catalog'
import {
  type EventFormInput,
  eventToFormInput,
  parseEventForm,
  scheduleChanged,
} from '#/lib/event-form'
import type { RegistrationStatus } from '#/lib/events'
import { slugify } from '#/lib/slug'
import { currentUser, requireUser } from './auth.server'
import { disconnectFromShared } from './chat-socket.server'
import { managesClub } from './club-queries.server'
import { cancelEventRow, notifyGuests, updateEventRow } from './event-changes.server'
import { confirmedCount, listColumns, upcoming } from './event-queries.server'
import { enforceLimit } from './limits.server'
import { notify } from './notify.server'
import { insertRegistration } from './registration.server'

const { event, registration, user } = schema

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
  coverImageKey: string | null
  hostName: string
  taken: number
  format: FormatId
  theme: ThemeId | null
  city: string | null
  onlineKind: 'meet' | 'zoom' | null
  priceMaxVnd: number
  clubName: string | null
}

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
            inArray(event.status, ['published', 'cancelled']),
            upcoming(),
          ),
        )
        .orderBy(asc(event.startsAt)),
      db
        .select(listColumns)
        .from(event)
        .innerJoin(user, eq(user.id, event.hostId))
        .where(
          and(eq(event.hostId, me.id), inArray(event.status, ['draft', 'published']), upcoming()),
        )
        .orderBy(asc(event.startsAt)),
    ])
    return { registered, hosting }
  },
)

export type Attendee = {
  id: string
  name: string
  image: string | null
  status: Exclude<RegistrationStatus, 'cancelled'>
}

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
  visibility: 'public' | 'unlisted'
  status: 'draft' | 'published' | 'cancelled'
  coverImageKey: string | null
  /** The host's bank QR, sent only to the host and to people who registered (CRE-02). */
  bankQrKey: string | null
  host: { id: string; name: string; image: string | null; hostedCount: number }
  taken: number
  waitlisted: number
  /** Guests still waiting for the host's approval. */
  pending: number
  /**
   * Everyone registered, confirmed first (EVP-05, EVP-09). Empty for signed-out
   * visitors: an event page is public, and a guest's name and photo should not be
   * readable by anyone (or any crawler) with the link. They still get the counts.
   */
  attendees: Attendee[]
  attendeesHidden: boolean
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
        pending: sql<number>`(
          select count(*) from registration
          where registration.event_id = event.id and registration.status = 'pending'
        )`,
      })
      .from(event)
      .innerJoin(user, eq(user.id, event.hostId))
      .where(eq(event.slug, data.slug))
      .limit(1)
    if (!row) return null

    const me = await currentUser()
    const viewerIsHost = me?.id === row.event.hostId
    // A removed event reads as missing to everyone, its host included.
    if (row.event.status === 'removed') return null
    if (row.event.status === 'draft' && !viewerIsHost) return null

    const [[hosted], mine, attendees] = await Promise.all([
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
      me
        ? db
            .select({
              id: user.id,
              name: user.name,
              image: user.image,
              status: registration.status,
            })
            .from(registration)
            .innerJoin(user, eq(user.id, registration.userId))
            .where(
              and(eq(registration.eventId, row.event.id), ne(registration.status, 'cancelled')),
            )
            .orderBy(
              sql`case ${registration.status} when 'confirmed' then 0 when 'pending' then 1 else 2 end`,
              asc(registration.createdAt),
            )
            .limit(200)
        : Promise.resolve<
            { id: string; name: string; image: string | null; status: RegistrationStatus }[]
          >([]),
    ])
    const myStatus = mine[0]?.status ?? null
    const registered = myStatus !== null && myStatus !== 'cancelled'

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
      visibility: row.event.visibility,
      status: row.event.status as EventDetail['status'],
      coverImageKey: row.event.coverImageKey,
      bankQrKey: viewerIsHost || registered ? row.event.bankQrKey : null,
      host: {
        id: row.event.hostId,
        name: row.hostName,
        image: row.hostImage,
        hostedCount: hosted?.n ?? 0,
      },
      taken: row.taken,
      waitlisted: row.waitlisted,
      pending: row.pending,
      attendeesHidden: !me,
      attendees: attendees.filter((a): a is Attendee => a.status !== 'cancelled'),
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
        startsAt: event.startsAt,
        endsAt: event.endsAt,
      })
      .from(event)
      .where(eq(event.id, data.eventId))
      .limit(1)
    if (!target || target.status !== 'published') throw new Error('EVENT_NOT_OPEN')
    if ((target.endsAt ?? target.startsAt).getTime() < Date.now()) throw new Error('EVENT_ENDED')
    if (target.hostId === me.id) throw new Error('HOST_CANNOT_REGISTER')
    await enforceLimit(me, 'register')

    // Counting the seats and writing the row happen in one statement, so the last seat
    // cannot be given to two people who register at the same moment.
    const status = await insertRegistration(db, { eventId: target.id, userId: me.id })
    if (!status) {
      // Nothing was written: either this person is already registered, or the event
      // stopped being open since it was read above.
      const [existing] = await db
        .select({ status: registration.status })
        .from(registration)
        .where(and(eq(registration.eventId, target.id), eq(registration.userId, me.id)))
        .limit(1)
      if (existing && existing.status !== 'cancelled') return { status: existing.status }
      throw new Error('EVENT_NOT_OPEN')
    }
    await notify({
      userId: target.hostId,
      type: 'new_registration',
      eventId: target.id,
      actorId: me.id,
    })
    return { status }
  })

/** Withdraws the signed-in user's registration. The freed slot is the host's to fill (HST-03). */
export const cancelRegistration = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string }) => ({ eventId: String(input.eventId) }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    const db = getDb()
    const [mine] = await db
      .select({ status: registration.status, hostId: event.hostId })
      .from(registration)
      .innerJoin(event, eq(event.id, registration.eventId))
      .where(and(eq(registration.eventId, data.eventId), eq(registration.userId, me.id)))
      .limit(1)
    if (!mine || mine.status === 'cancelled') return { ok: true }
    await db
      .update(registration)
      .set({ status: 'cancelled' })
      .where(and(eq(registration.eventId, data.eventId), eq(registration.userId, me.id)))
    await disconnectFromShared({ eventId: data.eventId }, me.id)
    await notify({
      userId: mine.hostId,
      type: 'registration_cancelled',
      eventId: data.eventId,
      actorId: me.id,
    })
    return { ok: true }
  })

/** Publishes a new event hosted by the signed-in user (CRE-01, CRE-04). */
export const createEvent = createServerFn({ method: 'POST' })
  .validator((input: EventFormInput) => {
    const parsed = parseEventForm(input)
    if (!parsed.ok) throw new Error('INVALID_EVENT')
    return parsed.value
  })
  .handler(async ({ data }): Promise<{ slug: string }> => {
    const me = await requireUser()
    if (!me.profileComplete) throw new Error('PROFILE_INCOMPLETE')
    if (data.clubId && !(await managesClub(me.id, data.clubId))) throw new Error('NOT_MANAGER')
    await enforceLimit(me, 'createEvent')
    // The random tail keeps slugs unique without a lookup and hard to guess for unlisted events.
    const tail = crypto.randomUUID().replace(/-/g, '').slice(0, 8)
    const slug = [slugify(data.title, 48), tail].filter(Boolean).join('-')
    await getDb()
      .insert(event)
      .values({ ...data, hostId: me.id, slug, status: 'published' })
    return { slug }
  })

export type EditableEvent = {
  id: string
  slug: string
  form: EventFormInput
  /** The saved start: it may stay in the past while the event is under way. */
  startsAt: Date
  /** Guests already confirmed: the capacity cannot go below this. */
  confirmed: number
}

/** Loads a published event for its host to edit. Null for anyone else. */
export const getEventForEdit = createServerFn({ method: 'GET' })
  .validator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 120) }))
  .handler(async ({ data }): Promise<EditableEvent | null> => {
    const me = await currentUser()
    if (!me) return null
    const [row] = await getDb()
      .select({ event, confirmed: confirmedCount })
      .from(event)
      .innerJoin(user, eq(user.id, event.hostId))
      .where(eq(event.slug, data.slug))
      .limit(1)
    if (!row || row.event.hostId !== me.id || row.event.status !== 'published') return null
    if ((row.event.endsAt ?? row.event.startsAt).getTime() < Date.now()) return null
    return {
      id: row.event.id,
      slug: row.event.slug,
      form: eventToFormInput(row.event),
      startsAt: row.event.startsAt,
      confirmed: row.confirmed,
    }
  })

/**
 * Saves the host's edits to a published event that has not ended. Guests are told when
 * the time or the place changes.
 */
export const updateEvent = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; form: EventFormInput }) => ({
    eventId: String(input.eventId),
    form: input.form,
  }))
  .handler(
    async ({
      data,
    }): Promise<{ ok: true; slug: string } | { ok: false; reason: 'belowConfirmed' }> => {
      const me = await requireUser()
      const db = getDb()
      const [before] = await db.select().from(event).where(eq(event.id, data.eventId)).limit(1)
      if (!before || before.hostId !== me.id || before.status !== 'published') {
        throw new Error('NOT_EDITABLE')
      }
      if ((before.endsAt ?? before.startsAt).getTime() < Date.now()) throw new Error('EVENT_ENDED')

      const parsed = parseEventForm(data.form, new Date(), before.timezone, {
        keepStart: before.startsAt,
      })
      if (!parsed.ok) throw new Error('INVALID_EVENT')
      const draft = parsed.value
      if (draft.clubId && draft.clubId !== before.clubId) {
        if (!(await managesClub(me.id, draft.clubId))) throw new Error('NOT_MANAGER')
      }

      const result = await updateEventRow(db, { eventId: before.id, hostId: me.id, draft })
      if (result === 'belowConfirmed') return { ok: false, reason: 'belowConfirmed' }
      if (result !== 'ok') throw new Error('NOT_EDITABLE')
      if (scheduleChanged(before, draft)) {
        await notifyGuests(db, { eventId: before.id, type: 'event_updated', actorId: me.id })
      }
      return { ok: true, slug: before.slug }
    },
  )

/** Cancels a published event that has not ended and tells every guest. It cannot be undone. */
export const cancelEvent = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string }) => ({ eventId: String(input.eventId) }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    const db = getDb()
    const [target] = await db
      .select({ startsAt: event.startsAt, endsAt: event.endsAt })
      .from(event)
      .where(and(eq(event.id, data.eventId), eq(event.hostId, me.id)))
      .limit(1)
    if (!target) throw new Error('NOT_EDITABLE')
    if ((target.endsAt ?? target.startsAt).getTime() < Date.now()) throw new Error('EVENT_ENDED')
    // Only the request that actually cancels the event notifies, so a double tap tells guests once.
    if (await cancelEventRow(db, { eventId: data.eventId, hostId: me.id })) {
      await notifyGuests(db, { eventId: data.eventId, type: 'event_cancelled', actorId: me.id })
    }
    return { ok: true }
  })
