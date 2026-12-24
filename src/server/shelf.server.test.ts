import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Db } from '#/db'
import {
  book,
  bookThread,
  challenge,
  challengeParticipant,
  notification,
  quote,
  readingLog,
  shelfEntry,
  swapListing,
  swapRequest,
  threadReply,
  user,
  userBadge,
} from '#/db/schema'
import { createTestDb } from '#/test/d1'
import { describeTarget, fileReport, removeContent } from './moderation.server'
import { booksThisYear, logReading, rateBook, setShelfStatus } from './shelf.server'

// The modules under test default to the request's database (bindings from
// cloudflare:workers); every call here passes the local one instead.
vi.mock('cloudflare:workers', () => ({ env: {} }))

let db: Db
let close: () => Promise<void>

beforeAll(async () => {
  ;({ db, close } = await createTestDb())
})
afterAll(() => close())

let counter = 0
async function person(): Promise<string> {
  const id = `reader-${++counter}`
  await db.insert(user).values({ id, name: id, email: `${id}@test.invalid` })
  return id
}
async function aBook(pages = 200, genre: 'vn' | 'world' = 'vn'): Promise<string> {
  const id = `book-${++counter}`
  await db.insert(book).values({ id, slug: id, title: `Book ${id}`, author: 'A', genre, pages })
  return id
}
const DAY = 86_400_000
const NOON = Date.parse('2026-06-10T05:00:00Z') // 12:00 in Vietnam
const me = async (id: string) => (await db.select().from(user).where(eq(user.id, id)))[0]
const badges = async (id: string) =>
  (await db.select().from(userBadge).where(eq(userBadge.userId, id))).map((b) => b.badge).sort()

describe('setShelfStatus', () => {
  it('adds a book, and finishing it sets the last page, points and the first badge', async () => {
    const reader = await person()
    const bookId = await aBook(180)
    expect(await setShelfStatus(reader, bookId, 'want', db, NOON)).toMatchObject({
      status: 'want',
      page: 0,
      finished: false,
      booksYear: 0,
    })
    const done = await setShelfStatus(reader, bookId, 'done', db, NOON)
    expect(done).toMatchObject({ status: 'done', page: 180, finished: true, booksYear: 1 })
    expect((await me(reader))?.readerPoints).toBe(50)
    expect(await badges(reader)).toEqual(['first'])
  })

  it('does not pay twice for finishing the same book again', async () => {
    const reader = await person()
    const bookId = await aBook()
    await setShelfStatus(reader, bookId, 'done', db, NOON)
    await setShelfStatus(reader, bookId, 'reading', db, NOON)
    expect(await booksThisYear(reader, db, NOON)).toBe(0)
    await setShelfStatus(reader, bookId, 'done', db, NOON)
    expect((await me(reader))?.readerPoints).toBe(50)
    expect(await booksThisYear(reader, db, NOON)).toBe(1)
  })

  it('moves "books" challenges up on finishing and back down on un-finishing', async () => {
    const reader = await person()
    const bookId = await aBook()
    const [ch] = await db
      .insert(challenge)
      .values({
        creatorId: reader,
        title: 'Two books',
        kind: 'books',
        target: 1,
        startsAt: new Date(NOON - DAY),
        endsAt: new Date(Date.now() + 30 * DAY),
      })
      .returning({ id: challenge.id })
    await db.insert(challengeParticipant).values({ challengeId: ch?.id ?? '', userId: reader })
    const progress = async () =>
      (
        await db.select().from(challengeParticipant).where(eq(challengeParticipant.userId, reader))
      )[0]
    await setShelfStatus(reader, bookId, 'done', db)
    expect(await progress()).toMatchObject({ progress: 1 })
    expect((await progress())?.completedAt).not.toBeNull()
    // 50 for the book and 100 for completing the challenge.
    expect((await me(reader))?.readerPoints).toBe(150)
    await setShelfStatus(reader, bookId, 'reading', db)
    expect(await progress()).toMatchObject({ progress: 0 })
  })

  it('returns null for a book that does not exist', async () => {
    expect(await setShelfStatus(await person(), 'nope', 'want', db)).toBeNull()
  })

  it('rates only finished books', async () => {
    const reader = await person()
    const bookId = await aBook()
    await setShelfStatus(reader, bookId, 'reading', db)
    expect(await rateBook(reader, bookId, 4, db)).toBe(false)
    await setShelfStatus(reader, bookId, 'done', db)
    expect(await rateBook(reader, bookId, 4, db)).toBe(true)
  })
})

describe('logReading', () => {
  it('writes the log, moves the page, gives points and starts a streak', async () => {
    const reader = await person()
    const bookId = await aBook(200)
    await setShelfStatus(reader, bookId, 'reading', db, NOON)
    const result = await logReading(reader, { bookId, page: 25, minutes: 30 }, db, NOON)
    expect(result).toMatchObject({ page: 25, pages: 200, streak: 1, finished: false })
    const logs = await db.select().from(readingLog).where(eq(readingLog.userId, reader))
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject({ day: '2026-06-10', pages: 25, pageReached: 25, minutes: 30 })
    expect(await me(reader)).toMatchObject({
      streak: 1,
      lastLogDay: '2026-06-10',
      readerPoints: 3,
    })
  })

  it('keeps the streak on a second log the same day, grows it the next, resets after a gap', async () => {
    const reader = await person()
    const bookId = await aBook(900)
    await setShelfStatus(reader, bookId, 'reading', db, NOON)
    await logReading(reader, { bookId, page: 10, minutes: 5 }, db, NOON)
    expect((await logReading(reader, { bookId, page: 20, minutes: 5 }, db, NOON))?.streak).toBe(1)
    expect(
      (await logReading(reader, { bookId, page: 30, minutes: 5 }, db, NOON + DAY))?.streak,
    ).toBe(2)
    expect(
      (await logReading(reader, { bookId, page: 40, minutes: 5 }, db, NOON + 3 * DAY))?.streak,
    ).toBe(1)
  })

  it('pays nothing for pages already reached once', async () => {
    const reader = await person()
    const bookId = await aBook(500)
    await setShelfStatus(reader, bookId, 'reading', db, NOON)
    await logReading(reader, { bookId, page: 100, minutes: 5 }, db, NOON)
    await logReading(reader, { bookId, page: 0, minutes: 5 }, db, NOON)
    await logReading(reader, { bookId, page: 100, minutes: 5 }, db, NOON)
    expect((await me(reader))?.readerPoints).toBe(10)
  })

  it('finishes the book at its last page, clamps past it and tells the reader', async () => {
    const reader = await person()
    const bookId = await aBook(120)
    await setShelfStatus(reader, bookId, 'reading', db, NOON)
    const result = await logReading(reader, { bookId, page: 999, minutes: 60 }, db, NOON)
    expect(result).toMatchObject({ page: 120, finished: true, booksYear: 1 })
    const [entry] = await db
      .select()
      .from(shelfEntry)
      .where(and(eq(shelfEntry.userId, reader), eq(shelfEntry.bookId, bookId)))
    expect(entry).toMatchObject({ status: 'done', page: 120 })
    const notes = await db.select().from(notification).where(eq(notification.userId, reader))
    expect(notes.map((n) => n.type).sort()).toEqual(['badge', 'badge'])
    expect(await badges(reader)).toEqual(['first'])
  })

  it('gives the streak and 1,000 page badges and moves streak and finish challenges', async () => {
    const reader = await person()
    const bookId = await aBook(2000)
    const base = Date.now() - 8 * DAY
    await setShelfStatus(reader, bookId, 'reading', db, base)
    const span = { startsAt: new Date(base - DAY), endsAt: new Date(Date.now() + 30 * DAY) }
    const made = await db
      .insert(challenge)
      .values([
        { creatorId: reader, title: 'Streak', kind: 'streak', target: 30, ...span },
        { creatorId: reader, title: 'Finish', kind: 'finish', target: 2000, bookId, ...span },
      ])
      .returning({ id: challenge.id, kind: challenge.kind })
    for (const ch of made) {
      await db.insert(challengeParticipant).values({ challengeId: ch.id, userId: reader })
    }
    for (let day = 0; day < 7; day++) {
      await logReading(reader, { bookId, page: (day + 1) * 150, minutes: 20 }, db, base + day * DAY)
    }
    expect(await badges(reader)).toEqual(['pages1000', 'streak7'])
    const rows = await db
      .select({ kind: challenge.kind, progress: challengeParticipant.progress })
      .from(challengeParticipant)
      .innerJoin(challenge, eq(challenge.id, challengeParticipant.challengeId))
      .where(eq(challengeParticipant.userId, reader))
    expect(Object.fromEntries(rows.map((r) => [r.kind, r.progress]))).toEqual({
      streak: 7,
      finish: 1050,
    })
  })

  it('refuses a book that is not being read', async () => {
    const reader = await person()
    const bookId = await aBook()
    expect(await logReading(reader, { bookId, page: 5, minutes: 1 }, db)).toBeNull()
    await setShelfStatus(reader, bookId, 'want', db)
    expect(await logReading(reader, { bookId, page: 5, minutes: 1 }, db)).toBeNull()
  })
})

describe('takedown of reading content', () => {
  it('describes and removes a thread, a reply, a quote, a listing and a challenge', async () => {
    const author = await person()
    const reporter = await person()
    const admin = await person()
    const bookId = await aBook()
    const [thread] = await db
      .insert(bookThread)
      .values({ bookId, authorId: author, title: 'A thread', pageFrom: 1, pageTo: 20 })
      .returning({ id: bookThread.id })
    const [reply] = await db
      .insert(threadReply)
      .values({ threadId: thread?.id ?? '', authorId: author, body: 'A reply' })
      .returning({ id: threadReply.id })
    const [aQuote] = await db
      .insert(quote)
      .values({ bookId, userId: author, page: 3, body: 'A line' })
      .returning({ id: quote.id })
    const [listing] = await db
      .insert(swapListing)
      .values({ bookId, ownerId: author, kind: 'give', note: 'Free' })
      .returning({ id: swapListing.id })
    await db.insert(swapRequest).values({ listingId: listing?.id ?? '', userId: reporter })
    const [ch] = await db
      .insert(challenge)
      .values({
        creatorId: author,
        title: 'A challenge',
        kind: 'books',
        target: 3,
        startsAt: new Date(),
        endsAt: new Date(Date.now() + DAY),
      })
      .returning({ id: challenge.id })
    const targets = [
      { type: 'book_thread', id: thread?.id ?? '' },
      { type: 'thread_reply', id: reply?.id ?? '' },
      { type: 'quote', id: aQuote?.id ?? '' },
      { type: 'swap_listing', id: listing?.id ?? '' },
      { type: 'challenge', id: ch?.id ?? '' },
    ] as const
    for (const target of targets) {
      const info = await describeTarget(db, target)
      expect(info).toMatchObject({ ownerId: author, removed: false, link: null })
      expect(info?.title).toBeTruthy()
      expect(
        await fileReport(db, { reporterId: author, target, reason: 'spam', details: null }),
      ).toBe('self')
      expect(
        await fileReport(db, { reporterId: reporter, target, reason: 'spam', details: null }),
      ).toBe('ok')
      expect(await removeContent(db, { actorId: admin, target })).toBe(true)
      expect((await describeTarget(db, target))?.removed).toBe(true)
      // A second takedown finds nothing left to remove.
      expect(await removeContent(db, { actorId: admin, target })).toBe(false)
    }
    expect(await db.select().from(swapRequest)).toHaveLength(0)
    expect(await describeTarget(db, { type: 'quote', id: 'missing' })).toBeNull()
  })
})
