import { createServerFn } from '@tanstack/react-start'
import { and, asc, eq, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import type { BookRowVM, BookVM } from '#/lib/view-models'
import { currentUser } from './auth.server'

const { book, shelfEntry } = schema

const readers = sql<number>`(
  select count(*) from shelf_entry
  where shelf_entry.book_id = book.id and shelf_entry.status = 'reading'
)`
const upcomingEvents = sql<number>`(
  select count(*) from event
  where event.book_id = book.id and event.status = 'published' and event.visibility = 'public'
    and coalesce(event.ends_at, event.starts_at) >= ${sql.raw('unixepoch() * 1000')}
)`

/** The whole catalogue with reader counts and the viewer's shelf state, by title. */
export const listBooks = createServerFn({ method: 'GET' }).handler(
  async (): Promise<BookRowVM[]> => {
    const me = await currentUser()
    const db = getDb()
    const [books, shelf] = await Promise.all([
      db
        .select({
          id: book.id,
          slug: book.slug,
          title: book.title,
          author: book.author,
          genre: book.genre,
          pages: book.pages,
          year: book.year,
          theme: book.theme,
          readers,
          upcomingEvents,
        })
        .from(book)
        .orderBy(asc(book.title))
        .limit(500),
      me
        ? db
            .select({
              bookId: shelfEntry.bookId,
              status: shelfEntry.status,
              page: shelfEntry.page,
              rating: shelfEntry.rating,
            })
            .from(shelfEntry)
            .where(eq(shelfEntry.userId, me.id))
        : Promise.resolve([]),
    ])
    const mine = new Map(shelf.map((entry) => [entry.bookId, entry]))
    return books.map((row) => {
      const entry = mine.get(row.id)
      return {
        ...row,
        shelf: entry ? { status: entry.status, page: entry.page, rating: entry.rating } : null,
      }
    })
  },
)

export type BookDetail = BookVM & {
  description: string | null
  /** The viewer's shelf entry; null when the book is not on it or they are signed out. */
  shelf: { status: 'want' | 'reading' | 'done'; page: number; rating: number | null } | null
}

/** One book by slug, or null. */
export const getBook = createServerFn({ method: 'GET' })
  .validator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 120) }))
  .handler(async ({ data }): Promise<BookDetail | null> => {
    const db = getDb()
    const [row] = await db.select().from(book).where(eq(book.slug, data.slug)).limit(1)
    if (!row) return null
    const me = await currentUser()
    const [entry] = me
      ? await db
          .select({ status: shelfEntry.status, page: shelfEntry.page, rating: shelfEntry.rating })
          .from(shelfEntry)
          .where(and(eq(shelfEntry.userId, me.id), eq(shelfEntry.bookId, row.id)))
          .limit(1)
      : []
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      author: row.author,
      genre: row.genre,
      pages: row.pages,
      year: row.year,
      theme: row.theme,
      description: row.description,
      shelf: entry ?? null,
    }
  })
