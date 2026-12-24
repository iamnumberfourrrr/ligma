import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, notInArray, or, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import { foldText } from '#/lib/book-entry'
import { todayKey } from '#/lib/format'
import { currentStreak } from '#/lib/reading'
import type { BookVM, ProgressVM } from '#/lib/view-models'
import { requireUser } from './auth.server'
import { bookColumns, listed } from './catalogue.server'
import {
  type LogResult,
  limitReading,
  logReading,
  rateBook,
  type ShelfResult,
  type ShelfStatus,
  setShelfStatus,
} from './shelf.server'

const { book, shelfEntry, user } = schema

const STATUSES = ['want', 'reading', 'done'] as const
const bookId = (value: unknown) => String(value ?? '').slice(0, 64)

/** What the "Log reading" sheet needs: the books in progress and the streak. */
export const getLogSheet = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ reading: ProgressVM[]; streak: number }> => {
    const me = await requireUser()
    const db = getDb()
    const [rows, [person]] = await Promise.all([
      db
        .select({ ...bookColumns, page: shelfEntry.page })
        .from(shelfEntry)
        .innerJoin(book, eq(book.id, shelfEntry.bookId))
        .where(and(eq(shelfEntry.userId, me.id), eq(shelfEntry.status, 'reading')))
        .orderBy(desc(shelfEntry.updatedAt))
        .limit(50),
      db
        .select({ streak: user.streak, lastLogDay: user.lastLogDay })
        .from(user)
        .where(eq(user.id, me.id))
        .limit(1),
    ])
    return {
      reading: rows.map(({ page, ...b }) => ({ book: b, page })),
      streak: currentStreak(person?.streak ?? 0, person?.lastLogDay ?? null, todayKey()),
    }
  },
)

/** Adds a book to the shelf or moves it between want / reading / done. */
export const setShelf = createServerFn({ method: 'POST' })
  .validator((input: { bookId: string; status: ShelfStatus }) => {
    const status = STATUSES.find((s) => s === input.status)
    if (!status) throw new Error('INVALID_STATUS')
    return { bookId: bookId(input.bookId), status }
  })
  .handler(async ({ data }): Promise<ShelfResult> => {
    const me = await requireUser()
    await limitReading(me, 'shelf')
    const result = await setShelfStatus(me.id, data.bookId, data.status)
    if (!result) throw new Error('NOT_FOUND')
    return result
  })

/** Records a reading log: the page reached and the minutes read. */
export const logPages = createServerFn({ method: 'POST' })
  .validator((input: { bookId: string; page: number; minutes?: number }) => {
    const page = Number(input.page)
    if (!Number.isFinite(page) || page < 0) throw new Error('INVALID_PAGE')
    const minutes = Number(input.minutes ?? 0)
    return {
      bookId: bookId(input.bookId),
      page: Math.round(page),
      minutes: Number.isFinite(minutes) ? Math.max(0, Math.min(1440, Math.round(minutes))) : 0,
    }
  })
  .handler(async ({ data }): Promise<LogResult> => {
    const me = await requireUser()
    await limitReading(me, 'log')
    const result = await logReading(me.id, data)
    if (!result) throw new Error('NOT_READING')
    return result
  })

/** Rates a finished book from 1 to 5 stars. */
export const setRating = createServerFn({ method: 'POST' })
  .validator((input: { bookId: string; rating: number }) => {
    const rating = Math.round(Number(input.rating))
    if (!(rating >= 1 && rating <= 5)) throw new Error('INVALID_RATING')
    return { bookId: bookId(input.bookId), rating }
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    await limitReading(me, 'shelf')
    if (!(await rateBook(me.id, data.bookId, data.rating))) throw new Error('NOT_DONE')
    return { ok: true }
  })

/** Escapes LIKE wildcards so a search for "100%" matches literally. */
const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

/** Books of the catalogue that are not on the person's shelf yet, by title or author. */
export const searchCatalogue = createServerFn({ method: 'GET' })
  .validator((input: { q?: string } | undefined) => ({
    q: String(input?.q ?? '')
      .trim()
      .slice(0, 80),
  }))
  .handler(async ({ data }): Promise<BookVM[]> => {
    const me = await requireUser()
    const db = getDb()
    const pattern = likePattern(data.q)
    const folded = foldText(data.q)
    const mine = db
      .select({ id: shelfEntry.bookId })
      .from(shelfEntry)
      .where(eq(shelfEntry.userId, me.id))
    return db
      .select(bookColumns)
      .from(book)
      .where(
        and(
          listed(),
          notInArray(book.id, mine),
          data.q
            ? or(
                sql`${book.title} like ${pattern} escape '\\'`,
                sql`${book.author} like ${pattern} escape '\\'`,
                // "so do" finds "Số đỏ": the key holds title and author without marks.
                folded ? sql`${book.matchKey} like ${`%${folded}%`}` : undefined,
              )
            : undefined,
        ),
      )
      .orderBy(asc(book.title))
      .limit(40)
  })

/** Every book as a select option, with whether the person has finished it. */
export const listBookOptions = createServerFn({ method: 'GET' }).handler(
  async (): Promise<(BookVM & { done: boolean; myPage: number | null })[]> => {
    const me = await requireUser()
    const db = getDb()
    const [books, shelf] = await Promise.all([
      db.select(bookColumns).from(book).where(listed()).orderBy(asc(book.title)).limit(500),
      db
        .select({ bookId: shelfEntry.bookId, status: shelfEntry.status, page: shelfEntry.page })
        .from(shelfEntry)
        .where(eq(shelfEntry.userId, me.id)),
    ])
    const mine = new Map(shelf.map((entry) => [entry.bookId, entry]))
    return books.map((b) => ({
      ...b,
      done: mine.get(b.id)?.status === 'done',
      myPage: mine.get(b.id)?.page ?? null,
    }))
  },
)
