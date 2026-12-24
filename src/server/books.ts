import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import { type BookEntryInput, parseBookEntry } from '#/lib/book-entry'
import { eventRowVM } from '#/lib/event-list'
import { guestState } from '#/lib/events'
import { type RatingSummary, ratingSummary } from '#/lib/reading'
import type { BookRowVM, BookVM, EventRowVM, PersonVM, SwapRowVM } from '#/lib/view-models'
import { currentUser, requireUser } from './auth.server'
import { type AddBookResult, addToCatalogue, bookColumns, listed } from './catalogue.server'
import { hostActive, listColumns, upcoming, waitingCount } from './event-queries.server'
import { enforceLimit } from './limits.server'
import { swapRows } from './swaps.server'

const { book, shelfEntry, bookThread, quote, user, event, registration, swapListing } = schema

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
          ...bookColumns,
          readers,
          upcomingEvents,
        })
        .from(book)
        .where(listed())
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

/**
 * Adds a book to the shared catalogue, or points at the one already there. With close
 * matches the caller is shown them first and sends `confirmed` to go ahead.
 */
export const addBook = createServerFn({ method: 'POST' })
  .validator((input: BookEntryInput & { confirmed?: boolean }) => ({
    entry: parseBookEntry(input),
    confirmed: input.confirmed === true,
  }))
  .handler(async ({ data }): Promise<AddBookResult> => {
    const me = await requireUser()
    if (!me.profileComplete) throw new Error('PROFILE_INCOMPLETE')
    return addToCatalogue(getDb(), {
      ...data,
      userId: me.id,
      spend: () => enforceLimit(me, 'addBook'),
    })
  })

export type BookDetail = BookVM & {
  /** A reader added it (not the viewer), so it can be reported. */
  reportable: boolean
  description: string | null
  /** The viewer's shelf entry; null when the book is not on it or they are signed out. */
  shelf: { status: 'want' | 'reading' | 'done'; page: number; rating: number | null } | null
}

/** One book by slug, or null. */
export const getBook = createServerFn({ method: 'GET' })
  .validator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 120) }))
  .handler(async ({ data }): Promise<BookDetail | null> => {
    const db = getDb()
    const [row] = await db
      .select()
      .from(book)
      .where(and(eq(book.slug, data.slug), listed()))
      .limit(1)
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
      coverKey: row.coverKey,
      reportable: Boolean(me && row.addedBy && row.addedBy !== me.id),
      description: row.description,
      shelf: entry ?? null,
    }
  })

export type BookThreadRow = {
  id: string
  title: string
  pageFrom: number
  pageTo: number
  authorId: string
  authorName: string
  replies: number
  at: Date
}

export type BookQuote = {
  id: string
  body: string
  page: number
  note: string | null
  userId: string
  userName: string
  likes: number
  liked: boolean
  saved: boolean
}

export type BookPage = BookDetail & {
  /** People with the book on their shelf as "reading": the first eight and the count. */
  readers: { people: PersonVM[]; count: number }
  /** Upcoming public sessions on this book, soonest first. */
  events: EventRowVM[]
  /** Threads ordered by where they are in the book. */
  threads: BookThreadRow[]
  /** Quotes ordered by page. */
  quotes: BookQuote[]
  /** Open listings of this book. */
  swaps: SwapRowVM[]
  /** From the ratings readers gave on their shelves. */
  reviews: RatingSummary
}

/** Everything the book page shows, or null when there is no such book. */
export const getBookPage = createServerFn({ method: 'GET' })
  .validator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 120) }))
  .handler(async ({ data }): Promise<BookPage | null> => {
    const db = getDb()
    const [row] = await db
      .select()
      .from(book)
      .where(and(eq(book.slug, data.slug), listed()))
      .limit(1)
    if (!row) return null
    const me = await currentUser()
    const viewer = me?.id ?? ''
    const [shelf, readerRows, readerCount, events, threads, quotes, swaps, ratings] =
      await Promise.all([
        me
          ? db
              .select({
                status: shelfEntry.status,
                page: shelfEntry.page,
                rating: shelfEntry.rating,
              })
              .from(shelfEntry)
              .where(and(eq(shelfEntry.userId, me.id), eq(shelfEntry.bookId, row.id)))
              .limit(1)
          : Promise.resolve([]),
        db
          .select({ id: user.id, name: user.name, hue: user.avatarHue, image: user.image })
          .from(shelfEntry)
          .innerJoin(user, eq(user.id, shelfEntry.userId))
          .where(
            and(
              eq(shelfEntry.bookId, row.id),
              eq(shelfEntry.status, 'reading'),
              isNull(user.deletedAt),
            ),
          )
          // The viewer first, so marking a book "reading" shows at once.
          .orderBy(desc(sql`${shelfEntry.userId} = ${viewer}`), desc(shelfEntry.updatedAt))
          .limit(8),
        db
          .select({ n: sql<number>`count(*)` })
          .from(shelfEntry)
          .where(and(eq(shelfEntry.bookId, row.id), eq(shelfEntry.status, 'reading'))),
        db
          .select({ ...listColumns, pageTo: event.pageTo, waiting: waitingCount })
          .from(event)
          .innerJoin(user, eq(user.id, event.hostId))
          .where(
            and(
              eq(event.bookId, row.id),
              eq(event.status, 'published'),
              eq(event.visibility, 'public'),
              upcoming(),
              hostActive(),
            ),
          )
          .orderBy(asc(event.startsAt))
          .limit(20),
        db
          .select({
            id: bookThread.id,
            title: bookThread.title,
            pageFrom: bookThread.pageFrom,
            pageTo: bookThread.pageTo,
            authorId: bookThread.authorId,
            authorName: user.name,
            at: bookThread.createdAt,
            replies: sql<number>`(
              select count(*) from thread_reply
              where thread_reply.thread_id = book_thread.id and thread_reply.removed_at is null
            )`,
          })
          .from(bookThread)
          .innerJoin(user, eq(user.id, bookThread.authorId))
          .where(and(eq(bookThread.bookId, row.id), isNull(bookThread.removedAt)))
          .orderBy(asc(bookThread.pageFrom), asc(bookThread.createdAt))
          .limit(200),
        db
          .select({
            id: quote.id,
            body: quote.body,
            page: quote.page,
            note: quote.note,
            userId: quote.userId,
            userName: user.name,
            likes: sql<number>`(
              select count(*) from quote_like where quote_like.quote_id = quote.id
            )`,
            liked: sql<number>`exists (
              select 1 from quote_like
              where quote_like.quote_id = quote.id and quote_like.user_id = ${viewer}
            )`,
            saved: sql<number>`exists (
              select 1 from quote_save
              where quote_save.quote_id = quote.id and quote_save.user_id = ${viewer}
            )`,
          })
          .from(quote)
          .innerJoin(user, eq(user.id, quote.userId))
          .where(and(eq(quote.bookId, row.id), isNull(quote.removedAt)))
          .orderBy(asc(quote.page), asc(quote.createdAt))
          .limit(200),
        swapRows(
          and(eq(swapListing.bookId, row.id), eq(swapListing.status, 'open')),
          me?.id ?? null,
          db,
        ),
        db
          .select({ rating: shelfEntry.rating })
          .from(shelfEntry)
          .where(and(eq(shelfEntry.bookId, row.id), sql`${shelfEntry.rating} is not null`))
          .limit(5000),
      ])
    const entry = shelf[0] ?? null
    const regs =
      me && events.length > 0
        ? await db
            .select({
              eventId: registration.eventId,
              status: registration.status,
              checkedInAt: registration.checkedInAt,
              paymentState: registration.paymentState,
            })
            .from(registration)
            .where(
              and(
                eq(registration.userId, me.id),
                inArray(
                  registration.eventId,
                  events.map((item) => item.id),
                ),
              ),
            )
        : []
    const myRegs = new Map(regs.map((reg) => [reg.eventId, reg]))
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      author: row.author,
      genre: row.genre,
      pages: row.pages,
      year: row.year,
      theme: row.theme,
      coverKey: row.coverKey,
      reportable: Boolean(me && row.addedBy && row.addedBy !== me.id),
      description: row.description,
      shelf: entry,
      readers: { people: readerRows, count: readerCount[0]?.n ?? 0 },
      events: events.map((item) => {
        const reg = myRegs.get(item.id)
        const state = reg ? guestState(reg) : null
        return {
          ...eventRowVM(item),
          waiting: item.waiting,
          my: reg && state ? { state, paymentState: reg.paymentState } : null,
          spoiler:
            item.pageTo != null
              ? { pageTo: item.pageTo, myPage: me ? (entry?.page ?? null) : undefined }
              : null,
        }
      }),
      threads,
      quotes: quotes.map((q) => ({ ...q, liked: Boolean(q.liked), saved: Boolean(q.saved) })),
      swaps: swaps.map(({ ownerId: _ownerId, ...swap }) => swap),
      reviews: ratingSummary(ratings.flatMap((r) => (r.rating == null ? [] : [r.rating]))),
    }
  })
