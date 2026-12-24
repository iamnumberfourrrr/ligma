import { and, eq, sql } from 'drizzle-orm'
import { type Db, getDb, schema } from '#/db'
import { todayKey, VN, zoned } from '#/lib/format'
import { POINTS } from '#/lib/plans'
import { clampPage, nextStreak, pagePoints } from '#/lib/reading'
import { notifyText } from './notify.server'
import { awardBadge, awardPoints, bumpChallenges } from './points.server'
import { consume } from './rate-limit.server'

const { book, shelfEntry, readingLog, user, quote } = schema

/** The columns of a book that every list and card of this area draws (BookVM). */
export const bookColumns = {
  id: book.id,
  slug: book.slug,
  title: book.title,
  author: book.author,
  genre: book.genre,
  pages: book.pages,
  year: book.year,
  theme: book.theme,
}

/**
 * The shelf and the reading log: the one place that writes shelf_entry and reading_log,
 * and from there keeps the streak, reader points, badges and challenges in step.
 * Every function takes the database last and defaults to the request's, so tests pass a
 * local D1 (src/test/d1.ts).
 */

export type ShelfStatus = 'want' | 'reading' | 'done'

/** Write limits of this area, per person. Accounts younger than a day get `maxNew`. */
export const READING_LIMITS = {
  shelf: { window: 3600, max: 120, maxNew: 60 },
  log: { window: 3600, max: 60, maxNew: 30 },
  thread: { window: 86_400, max: 20, maxNew: 5 },
  reply: { window: 3600, max: 60, maxNew: 15 },
  quote: { window: 86_400, max: 40, maxNew: 10 },
  react: { window: 3600, max: 300, maxNew: 100 },
  swapList: { window: 86_400, max: 20, maxNew: 3 },
  swapRequest: { window: 86_400, max: 30, maxNew: 5 },
  swapAnswer: { window: 3600, max: 60, maxNew: 20 },
  challenge: { window: 86_400, max: 5, maxNew: 1 },
  challengeJoin: { window: 3600, max: 40, maxNew: 15 },
  settings: { window: 3600, max: 120, maxNew: 60 },
} as const

/** Counts one use and throws RATE_LIMITED once the person is over (see limits.server.ts). */
export async function limitReading(
  me: { id: string; isNew: boolean },
  action: keyof typeof READING_LIMITS,
  db: Db = getDb(),
): Promise<void> {
  const rule = READING_LIMITS[action]
  const result = await consume(db, `rd-${action}:${me.id}`, {
    window: rule.window,
    max: me.isNew ? rule.maxNew : rule.max,
  })
  if (!result.allowed) throw new Error('RATE_LIMITED')
}

/** Books the person finished in the calendar year (Vietnam time) of `now`. */
export async function booksThisYear(
  userId: string,
  db: Db = getDb(),
  now = Date.now(),
): Promise<number> {
  const year = zoned(now, VN).year
  // Vietnam has no daylight saving: the year starts at 17:00 UTC on 31 December.
  const from = Date.UTC(year, 0, 1) - 7 * 3_600_000
  const to = Date.UTC(year + 1, 0, 1) - 7 * 3_600_000
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(shelfEntry)
    .where(
      and(
        eq(shelfEntry.userId, userId),
        eq(shelfEntry.status, 'done'),
        sql`${shelfEntry.finishedAt} >= ${from} and ${shelfEntry.finishedAt} < ${to}`,
      ),
    )
  return row?.n ?? 0
}

/** The badges that depend on how many books a person finished. */
async function finishBadges(userId: string, db: Db): Promise<void> {
  const [row] = await db
    .select({
      books: sql<number>`count(*)`,
      genres: sql<number>`count(distinct ${book.genre})`,
    })
    .from(shelfEntry)
    .innerJoin(book, eq(book.id, shelfEntry.bookId))
    .where(and(eq(shelfEntry.userId, userId), eq(shelfEntry.status, 'done')))
  const books = row?.books ?? 0
  if (books >= 1) await awardBadge(userId, 'first', db)
  if (books >= 50) await awardBadge(userId, 'books50', db)
  if ((row?.genres ?? 0) >= 5) await awardBadge(userId, 'genres5', db)
}

export type ShelfResult = {
  status: ShelfStatus
  page: number
  /** The book became "done" with this call. */
  finished: boolean
  /** Books finished this year, after the change. */
  booksYear: number
}

/**
 * Puts a book on the person's shelf or moves it. Moving to "done" sets the last page,
 * counts in "books" and "finish" challenges and, the first time only, gives the finish
 * points; moving out of "done" takes the book back out of "books" challenges.
 * Null when the book does not exist.
 */
export async function setShelfStatus(
  userId: string,
  bookId: string,
  status: ShelfStatus,
  db: Db = getDb(),
  now = Date.now(),
): Promise<ShelfResult | null> {
  const [target] = await db
    .select({ id: book.id, pages: book.pages })
    .from(book)
    .where(eq(book.id, bookId))
    .limit(1)
  if (!target) return null
  const mine = and(eq(shelfEntry.userId, userId), eq(shelfEntry.bookId, bookId))
  const [entry] = await db
    .select({
      status: shelfEntry.status,
      page: shelfEntry.page,
      finishedAt: shelfEntry.finishedAt,
    })
    .from(shelfEntry)
    .where(mine)
    .limit(1)
  const was = entry?.status ?? null
  const page = status === 'done' ? target.pages : (entry?.page ?? 0)
  const finished = status === 'done' && was !== 'done'
  // The date of the first finish stays, so finishing again is not paid twice.
  const finishedAt = entry?.finishedAt ?? (finished ? new Date(now) : null)
  if (entry) {
    await db.update(shelfEntry).set({ status, page, finishedAt }).where(mine)
  } else {
    await db
      .insert(shelfEntry)
      .values({ userId, bookId, status, page, finishedAt })
      .onConflictDoUpdate({
        target: [shelfEntry.userId, shelfEntry.bookId],
        set: { status, page, finishedAt },
      })
  }
  if (finished) {
    await bumpChallenges(userId, 'books', { add: 1 }, POINTS.challengeDone, db)
    await bumpChallenges(userId, 'finish', { set: target.pages, bookId }, POINTS.challengeDone, db)
    if (!entry?.finishedAt) await awardPoints(userId, POINTS.finishBook, db)
    await finishBadges(userId, db)
  } else if (was === 'done' && status !== 'done') {
    await bumpChallenges(userId, 'books', { add: -1 }, 0, db)
  }
  return { status, page, finished, booksYear: await booksThisYear(userId, db, now) }
}

export type LogResult = {
  page: number
  pages: number
  streak: number
  /** The log reached the last page: the book is now "done". */
  finished: boolean
  booksYear: number
  bookTitle: string
  bookSlug: string
}

/**
 * Records a reading log for a book the person is reading: writes reading_log, moves the
 * page, keeps the daily streak, gives points for pages not read before, moves "streak"
 * and "finish" challenges, gives the streak and 1,000-page badges and finishes the book
 * at its last page. Null when the book is not on the shelf as "reading".
 */
export async function logReading(
  userId: string,
  input: { bookId: string; page: number; minutes: number },
  db: Db = getDb(),
  now = Date.now(),
): Promise<LogResult | null> {
  const [entry] = await db
    .select({
      page: shelfEntry.page,
      status: shelfEntry.status,
      pages: book.pages,
      title: book.title,
      slug: book.slug,
    })
    .from(shelfEntry)
    .innerJoin(book, eq(book.id, shelfEntry.bookId))
    .where(and(eq(shelfEntry.userId, userId), eq(shelfEntry.bookId, input.bookId)))
    .limit(1)
  if (entry?.status !== 'reading') return null
  const [me] = await db
    .select({ streak: user.streak, lastLogDay: user.lastLogDay })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  if (!me) return null

  const page = clampPage(input.page, entry.pages)
  const delta = Math.max(0, page - entry.page)
  const today = todayKey(VN, now)
  // Points are for pages never reached before, so going back and forth earns nothing.
  const [reached] = await db
    .select({ max: sql<number>`coalesce(max(${readingLog.pageReached}), 0)` })
    .from(readingLog)
    .where(and(eq(readingLog.userId, userId), eq(readingLog.bookId, input.bookId)))
  const fresh = Math.max(0, page - Math.max(entry.page, reached?.max ?? 0))

  await db.insert(readingLog).values({
    userId,
    bookId: input.bookId,
    day: today,
    pages: delta,
    pageReached: page,
    minutes: Math.max(0, Math.min(1440, Math.round(input.minutes) || 0)),
    createdAt: new Date(now),
  })
  await db
    .update(shelfEntry)
    .set({ page })
    .where(and(eq(shelfEntry.userId, userId), eq(shelfEntry.bookId, input.bookId)))
  await awardPoints(userId, pagePoints(fresh, POINTS.pagesPer10), db)

  const streak = nextStreak(me.streak, me.lastLogDay, today)
  if (streak !== me.streak || me.lastLogDay !== today) {
    await db.update(user).set({ streak, lastLogDay: today }).where(eq(user.id, userId))
  }
  await bumpChallenges(userId, 'streak', { set: streak }, POINTS.challengeDone, db)
  await bumpChallenges(
    userId,
    'finish',
    { set: page, bookId: input.bookId },
    POINTS.challengeDone,
    db,
  )
  if (streak >= 7) await awardBadge(userId, 'streak7', db)
  if (streak >= 30) await awardBadge(userId, 'streak30', db)
  const [total] = await db
    .select({ pages: sql<number>`coalesce(sum(${readingLog.pages}), 0)` })
    .from(readingLog)
    .where(eq(readingLog.userId, userId))
  if ((total?.pages ?? 0) >= 1000) await awardBadge(userId, 'pages1000', db)

  let finished = false
  let booksYear = 0
  if (page >= entry.pages) {
    const result = await setShelfStatus(userId, input.bookId, 'done', db, now)
    finished = Boolean(result?.finished)
    booksYear = result?.booksYear ?? 0
    if (finished) {
      await notifyText(
        userId,
        'badge',
        `Đọc xong ${entry.title}! Cuốn thứ ${booksYear} năm nay.`,
        `/b/${entry.slug}`,
        { db },
      )
    }
  } else {
    booksYear = await booksThisYear(userId, db, now)
  }
  return {
    page,
    pages: entry.pages,
    streak,
    finished,
    booksYear,
    bookTitle: entry.title,
    bookSlug: entry.slug,
  }
}

/** Sets the person's 1-5 rating of a book they finished. False when it is not "done". */
export async function rateBook(
  userId: string,
  bookId: string,
  rating: number,
  db: Db = getDb(),
): Promise<boolean> {
  const rows = await db
    .update(shelfEntry)
    .set({ rating })
    .where(
      and(
        eq(shelfEntry.userId, userId),
        eq(shelfEntry.bookId, bookId),
        eq(shelfEntry.status, 'done'),
      ),
    )
    .returning({ id: shelfEntry.id })
  return rows.length > 0
}

/** Gives the 10-quotes badge once the person has saved ten quotes of their own. */
export async function quoteBadge(userId: string, db: Db = getDb()): Promise<void> {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(quote)
    .where(and(eq(quote.userId, userId), sql`${quote.removedAt} is null`))
  if ((row?.n ?? 0) >= 10) await awardBadge(userId, 'quote10', db)
}
