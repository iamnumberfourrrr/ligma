import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, gte, isNull, or, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import { type BadgeId, CITIES, type GenreId } from '#/lib/catalog'
import { todayKey, VN, zoned } from '#/lib/format'
import { isSupporter } from '#/lib/plans'
import { currentStreak, lastMonths, paceStats, pagesByMonth } from '#/lib/reading'
import type { BookVM, SwapRowVM } from '#/lib/view-models'
import { refreshSession, requireUser } from './auth.server'
import { bookColumns } from './catalogue.server'
import { booksThisYear, limitReading } from './shelf.server'
import { swapRows } from './swaps.server'

const { user, book, shelfEntry, readingLog, quote, userBadge, swapListing } = schema

export type ShelfBook = {
  book: BookVM
  status: 'want' | 'reading' | 'done'
  page: number
  rating: number | null
}

export type ReaderProfile = {
  kpis: { booksYear: number; goal: number; pagesMonth: number; streak: number; points: number }
  shelf: ShelfBook[]
  /** The viewer's listings that are out with a borrower. */
  lent: SwapRowVM[]
  /** Pages read in each of the last six months, oldest first. */
  months: { key: string; month: number; pages: number }[]
  /** Supporter only (null otherwise): genres of books read or in progress, pace, usual hour. */
  insights: {
    genres: { genre: GenreId; count: number }[]
    pagesPerDay: number | null
    usualHour: number | null
  } | null
  /** Quotes the viewer saved or wrote, newest first. */
  quotes: {
    id: string
    body: string
    page: number
    mine: boolean
    book: { slug: string; title: string }
  }[]
  badges: BadgeId[]
  settings: {
    city: string | null
    yearlyGoal: number
    email: boolean
    push: boolean
    sms: boolean
    zalo: boolean
  }
}

/** Everything the signed-in reader's profile shows, computed from their shelf and logs. */
export const getReaderProfile = createServerFn({ method: 'GET' }).handler(
  async (): Promise<ReaderProfile> => {
    const me = await requireUser()
    const db = getDb()
    const today = todayKey()
    const months = lastMonths(today, 6)
    const firstDay = `${months[0]?.key ?? today.slice(0, 7)}-01`
    const supporter = isSupporter(me)
    const [[person], shelf, logs, quotes, badges, lent, booksYear] = await Promise.all([
      db
        .select({
          city: user.city,
          yearlyGoal: user.yearlyGoal,
          readerPoints: user.readerPoints,
          streak: user.streak,
          lastLogDay: user.lastLogDay,
          email: user.emailNotifications,
          push: user.notifyPush,
          sms: user.notifySms,
          zalo: user.notifyZalo,
        })
        .from(user)
        .where(eq(user.id, me.id))
        .limit(1),
      db
        .select({
          ...bookColumns,
          status: shelfEntry.status,
          page: shelfEntry.page,
          rating: shelfEntry.rating,
        })
        .from(shelfEntry)
        .innerJoin(book, eq(book.id, shelfEntry.bookId))
        .where(eq(shelfEntry.userId, me.id))
        .orderBy(desc(shelfEntry.updatedAt))
        .limit(500),
      db
        .select({
          day: readingLog.day,
          pages: readingLog.pages,
          createdAt: readingLog.createdAt,
        })
        .from(readingLog)
        .where(and(eq(readingLog.userId, me.id), gte(readingLog.day, firstDay)))
        .orderBy(asc(readingLog.day))
        .limit(5000),
      db
        .select({
          id: quote.id,
          body: quote.body,
          page: quote.page,
          userId: quote.userId,
          slug: book.slug,
          title: book.title,
        })
        .from(quote)
        .innerJoin(book, eq(book.id, quote.bookId))
        .where(
          and(
            isNull(quote.removedAt),
            or(
              eq(quote.userId, me.id),
              sql`exists (
                select 1 from quote_save
                where quote_save.quote_id = quote.id and quote_save.user_id = ${me.id}
              )`,
            ),
          ),
        )
        .orderBy(desc(quote.createdAt))
        .limit(200),
      db.select({ badge: userBadge.badge }).from(userBadge).where(eq(userBadge.userId, me.id)),
      swapRows(and(eq(swapListing.ownerId, me.id), eq(swapListing.status, 'lent')), me.id, db),
      booksThisYear(me.id, db),
    ])
    if (!person) throw new Error('UNAUTHENTICATED')
    const byMonth = pagesByMonth(logs, today, 6)
    const genres = new Map<GenreId, number>()
    for (const entry of shelf) {
      if (entry.status !== 'want') genres.set(entry.genre, (genres.get(entry.genre) ?? 0) + 1)
    }
    const pace = paceStats(
      logs.map((log) => ({ day: log.day, pages: log.pages, hour: zoned(log.createdAt, VN).hour })),
    )
    return {
      kpis: {
        booksYear,
        goal: person.yearlyGoal,
        pagesMonth: byMonth.at(-1)?.pages ?? 0,
        streak: currentStreak(person.streak, person.lastLogDay, today),
        points: person.readerPoints,
      },
      shelf: shelf.map(({ status, page, rating, ...b }) => ({ book: b, status, page, rating })),
      lent: lent.map(({ ownerId: _ownerId, ...row }) => row),
      months: byMonth,
      insights: supporter
        ? {
            genres: [...genres.entries()]
              .map(([genre, count]) => ({ genre, count }))
              .sort((a, b) => b.count - a.count),
            ...pace,
          }
        : null,
      quotes: quotes.map((q) => ({
        id: q.id,
        body: q.body,
        page: q.page,
        mine: q.userId === me.id,
        book: { slug: q.slug, title: q.title },
      })),
      badges: badges.map((row) => row.badge),
      settings: {
        city: person.city,
        yearlyGoal: person.yearlyGoal,
        email: person.email,
        push: person.push,
        sms: person.sms,
        zalo: person.zalo,
      },
    }
  },
)

export type ReaderSettingsInput = {
  city?: string
  yearlyGoal?: number
  email?: boolean
  push?: boolean
  sms?: boolean
  zalo?: boolean
}

/** Saves the reader's home city, yearly goal and notification channels (only what is given). */
export const updateReaderSettings = createServerFn({ method: 'POST' })
  .validator((input: ReaderSettingsInput) => {
    const out: {
      city?: string
      yearlyGoal?: number
      emailNotifications?: boolean
      notifyPush?: boolean
      notifySms?: boolean
      notifyZalo?: boolean
    } = {}
    if (input.city !== undefined) {
      const city = CITIES.find((c) => c === input.city)
      if (!city) throw new Error('INVALID_CITY')
      out.city = city
    }
    if (input.yearlyGoal !== undefined) {
      const goal = Math.round(Number(input.yearlyGoal))
      if (!(goal >= 1 && goal <= 999)) throw new Error('INVALID_GOAL')
      out.yearlyGoal = goal
    }
    if (typeof input.email === 'boolean') out.emailNotifications = input.email
    if (typeof input.push === 'boolean') out.notifyPush = input.push
    if (typeof input.sms === 'boolean') out.notifySms = input.sms
    if (typeof input.zalo === 'boolean') out.notifyZalo = input.zalo
    return out
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    if (Object.keys(data).length === 0) return { ok: true }
    await limitReading(me, 'settings')
    await getDb().update(user).set(data).where(eq(user.id, me.id))
    // The session carries the home city.
    if (data.city !== undefined) await refreshSession()
    return { ok: true }
  })
