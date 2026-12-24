import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, gte, isNotNull, lt, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import type { FormatId, ThemeId } from '#/lib/catalog'
import type { Examples } from '#/lib/feature-map'
import { todayKey, VN, zoned } from '#/lib/format'
import {
  FOLLOWED_MAX,
  isNear,
  liveStreak,
  NEAR_DAYS,
  NEAR_MAX,
  startsWithin,
  UPCOMING_DAYS,
} from '#/lib/home'
import type { EventRowVM, ProgressVM } from '#/lib/view-models'
import { currentUser } from './auth.server'
import { hostActive, upcoming } from './event-queries.server'
import { loadViewer, type RichEvent, selectEvents, toRow } from './event-rows.server'
import { loadExamples } from './examples.server'
import { consume } from './rate-limit.server'

const { book, clubFollow, clubMember, event, registration } = schema
const { shelfEntry, user } = schema

/** A cover in the "Around you this week" rail. */
export type NearCard = {
  slug: string
  title: string
  theme: ThemeId | null
  coverImageKey: string | null
  startsAt: Date
  timezone: string
  format: FormatId
  taken: number
  capacity: number | null
}

/** A finished session the reader was checked in to and has not reviewed. */
export type ReviewCard = {
  slug: string
  title: string
  theme: ThemeId | null
  coverImageKey: string | null
  hostLabel: string
  startsAt: Date
  timezone: string
}

export type HomeData = {
  near: NearCard[]
  upcoming: EventRowVM[]
  /** Null for a visitor. */
  mine: {
    guideDismissed: boolean
    streak: number
    booksThisYear: number
    yearlyGoal: number
    reading: ProgressVM[]
    tickets: EventRowVM[]
    hosting: { row: EventRowVM; pending: number }[]
    toReview: ReviewCard[]
    followed: EventRowVM[]
  } | null
  examples: Examples
}

const nearCard = (item: RichEvent): NearCard => ({
  slug: item.slug,
  title: item.title,
  theme: item.theme,
  coverImageKey: item.coverImageKey,
  startsAt: item.startsAt,
  timezone: item.timezone,
  format: item.format,
  taken: item.taken,
  capacity: item.capacity,
})

const pendingCount = sql<number>`(
  select count(*) from registration
  where registration.event_id = event.id and registration.status = 'pending'
)`

/** The seeded examples that exist, for the feature map. */
export const getExamples = createServerFn({ method: 'GET' }).handler(
  async (): Promise<Examples> => loadExamples(getDb(), await currentUser()),
)

/** Everything the home screen shows, for a reader or a visitor. */
export const getHome = createServerFn({ method: 'GET' }).handler(async (): Promise<HomeData> => {
  const db = getDb()
  const me = await currentUser()
  const now = Date.now()
  const live = and(
    eq(event.status, 'published'),
    eq(event.visibility, 'public'),
    upcoming(),
    hostActive(),
  )
  const [publicEvents, viewer, examples] = await Promise.all([
    selectEvents(db, live),
    loadViewer(db, me?.id ?? null),
    loadExamples(db, me),
  ])
  const near = publicEvents
    .filter((item) => isNear(item.city, me?.city) && startsWithin(item.startsAt, NEAR_DAYS, now))
    .slice(0, NEAR_MAX)
    .map(nearCard)
  const soon = publicEvents
    .filter((item) => startsWithin(item.startsAt, UPCOMING_DAYS, now))
    .map((item) => toRow(item, viewer))
  if (!me || !viewer) return { near, upcoming: soon, mine: null, examples }

  const yearStart = Date.UTC(zoned(now, VN).year, 0, 1) - 7 * 3_600_000
  const [account, reading, finished, managed, follows, registered, hosting, past] =
    await Promise.all([
      db
        .select({
          guideDismissed: user.guideDismissed,
          streak: user.streak,
          lastLogDay: user.lastLogDay,
          yearlyGoal: user.yearlyGoal,
        })
        .from(user)
        .where(eq(user.id, me.id))
        .limit(1),
      db
        .select({
          page: shelfEntry.page,
          id: book.id,
          slug: book.slug,
          title: book.title,
          author: book.author,
          theme: book.theme,
          coverKey: book.coverKey,
          pages: book.pages,
        })
        .from(shelfEntry)
        .innerJoin(book, eq(book.id, shelfEntry.bookId))
        .where(and(eq(shelfEntry.userId, me.id), eq(shelfEntry.status, 'reading')))
        .orderBy(desc(shelfEntry.updatedAt), asc(book.title))
        .limit(20),
      db
        .select({ n: sql<number>`count(*)` })
        .from(shelfEntry)
        .where(
          and(
            eq(shelfEntry.userId, me.id),
            eq(shelfEntry.status, 'done'),
            gte(shelfEntry.finishedAt, new Date(yearStart)),
          ),
        ),
      db
        .select({ clubId: clubMember.clubId })
        .from(clubMember)
        .where(
          and(
            eq(clubMember.userId, me.id),
            eq(clubMember.role, 'manager'),
            eq(clubMember.status, 'active'),
          ),
        ),
      db.select({ clubId: clubFollow.clubId }).from(clubFollow).where(eq(clubFollow.userId, me.id)),
      // Tickets can be for unlisted sessions too, so they are not taken from the public list.
      selectEvents(
        db,
        and(
          eq(event.status, 'published'),
          upcoming(),
          sql`exists (select 1 from registration where registration.event_id = event.id
            and registration.user_id = ${me.id} and registration.status <> 'cancelled')`,
        ),
        100,
      ),
      db
        .select({ id: event.id, pending: pendingCount })
        .from(event)
        .where(and(eq(event.hostId, me.id), eq(event.status, 'published'), upcoming()))
        .limit(100),
      db
        .select({
          slug: event.slug,
          title: event.title,
          theme: event.theme,
          coverImageKey: event.coverImageKey,
          startsAt: event.startsAt,
          timezone: event.timezone,
          hostName: user.name,
          clubName: sql<string | null>`(select club.name from club where club.id = event.club_id)`,
        })
        .from(registration)
        .innerJoin(event, eq(event.id, registration.eventId))
        .innerJoin(user, eq(user.id, event.hostId))
        .where(
          and(
            eq(registration.userId, me.id),
            eq(registration.status, 'confirmed'),
            isNotNull(registration.checkedInAt),
            eq(event.status, 'published'),
            lt(sql`coalesce(${event.endsAt}, ${event.startsAt})`, now),
            sql`not exists (select 1 from event_feedback where event_feedback.event_id = ${event.id}
              and event_feedback.user_id = ${me.id})`,
          ),
        )
        .orderBy(desc(event.startsAt))
        .limit(10),
    ])

  const managedClubs = new Set(managed.map((row) => row.clubId))
  const followedClubs = new Set(follows.map((row) => row.clubId))
  const isHost = (item: RichEvent) =>
    item.hostId === me.id || (item.clubId !== null && managedClubs.has(item.clubId))
  const pendingBy = new Map(hosting.map((row) => [row.id, row.pending]))
  // Sessions the reader hosts: public ones are in the list already, unlisted ones are not.
  const hostedRows = hosting.length
    ? await selectEvents(
        db,
        and(eq(event.hostId, me.id), eq(event.status, 'published'), upcoming()),
        100,
      )
    : []
  const row = account[0]
  return {
    near,
    upcoming: soon,
    examples,
    mine: {
      guideDismissed: row?.guideDismissed ?? false,
      streak: liveStreak(row?.streak ?? 0, row?.lastLogDay ?? null, todayKey(VN, now)),
      booksThisYear: finished[0]?.n ?? 0,
      yearlyGoal: row?.yearlyGoal ?? 12,
      reading: reading.map(({ page, ...rest }) => ({ book: rest, page })),
      tickets: registered.filter((item) => !isHost(item)).map((item) => toRow(item, viewer)),
      hosting: hostedRows.map((item) => ({
        row: toRow(item, viewer),
        pending: pendingBy.get(item.id) ?? 0,
      })),
      toReview: past.map(({ hostName, clubName, ...rest }) => ({
        ...rest,
        hostLabel: clubName ?? hostName,
      })),
      followed: publicEvents
        .filter(
          (item) =>
            item.clubId !== null &&
            followedClubs.has(item.clubId) &&
            !viewer.registrations.has(item.id),
        )
        .slice(0, FOLLOWED_MAX)
        .map((item) => toRow(item, viewer)),
    },
  }
})

/** Hides the intro guide on the home screen for good. */
export const dismissGuide = createServerFn({ method: 'POST' }).handler(
  async (): Promise<{ ok: true }> => {
    const me = await currentUser()
    if (!me) throw new Error('UNAUTHENTICATED')
    const db = getDb()
    const used = await consume(db, `dismissGuide:${me.id}`, { window: 60, max: 20 })
    if (!used.allowed) throw new Error('RATE_LIMITED')
    await db.update(user).set({ guideDismissed: true }).where(eq(user.id, me.id))
    return { ok: true }
  },
)
