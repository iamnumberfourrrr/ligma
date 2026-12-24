import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Db } from '#/db'
import { book, club, event, poll, pollOption, shelfEntry, swapListing, user } from '#/db/schema'
import { type BookEntry, bookMatchKey, parseBookEntry } from '#/lib/book-entry'
import { limitFor } from '#/lib/limits'
import { createTestDb } from '#/test/d1'
import { exportAccount } from './account.server'
import { addToCatalogue, bookColumns, listed } from './catalogue.server'
import { describeTarget, fileReport, removeContent } from './moderation.server'
import { consume } from './rate-limit.server'
import { setShelfStatus } from './shelf.server'

// Modules under test default to the request's database; every call here passes its own.
vi.mock('cloudflare:workers', () => ({ env: {} }))

let db: Db
let close: () => Promise<void>

beforeAll(async () => {
  ;({ db, close } = await createTestDb())
  await db
    .insert(user)
    .values(['an', 'binh', 'mod'].map((id) => ({ id, name: id, email: `${id}@test.invalid` })))
})
afterAll(() => close())

const entry = (title: string, author = 'Tác Giả Thử', patch: Partial<BookEntry> = {}): BookEntry =>
  parseBookEntry({ title, author, pages: 200, genre: 'vn', ...patch })
const spend = vi.fn(async () => {})
const add = (value: BookEntry, confirmed = false, userId = 'an') =>
  addToCatalogue(db, { entry: value, userId, confirmed, spend })
async function added(title: string, patch: Partial<BookEntry> = {}) {
  const result = await add(entry(title, undefined, patch))
  if (result.status !== 'added') throw new Error(`not added: ${result.status}`)
  return result.book
}
const row = async (id: string) => (await db.select().from(book).where(eq(book.id, id)))[0]

describe('the starting catalogue', () => {
  it('carries the keys the duplicate check computes', async () => {
    const rows = await db.select().from(book)
    expect(rows).toHaveLength(17)
    for (const b of rows) expect(b.matchKey, b.title).toBe(bookMatchKey(b.title, b.author))
  })
})

describe('addToCatalogue', () => {
  it('stores the book with who added it and a readable address', async () => {
    const key = `covers/${crypto.randomUUID()}`
    const book = await added('Đêm đọc thử', { pages: 321, coverKey: key })
    expect(book).toMatchObject({ slug: 'dem-doc-thu', pages: 321, coverKey: key, genre: 'vn' })
    expect(await row(book.id)).toMatchObject({ addedBy: 'an', removedAt: null })
  })

  it('returns the book already there, without spending the allowance', async () => {
    spend.mockClear()
    const result = await add(entry('NHA GIA KIM', 'Coelho Paulo'))
    expect(result).toMatchObject({ status: 'exists', book: { id: 'b8' } })
    // Confirming does not get round an exact duplicate.
    expect((await add(entry('nhà giả kim', 'Paulo Coelho'), true)).status).toBe('exists')
    expect(spend).not.toHaveBeenCalled()
  })

  it('asks about a close match, and adds it once confirmed', async () => {
    const near = await add(entry('Sapiens', 'Yuval Noah Harari'))
    expect(near).toMatchObject({ status: 'similar', books: [{ id: 'b9' }] })
    const other = entry('Số đỏ', 'Một Người Khác')
    expect((await add(other)).status).toBe('similar')
    const result = await add(other, true)
    // "so-do" is taken by the first one.
    expect(result).toMatchObject({ status: 'added', book: { slug: 'so-do-mot-nguoi-khac' } })
  })

  it('gives a title in another script an address of its own', async () => {
    const one = await added('海辺のカフカ')
    const two = await added('雪国')
    expect(one.slug).not.toBe('')
    expect(two.slug).not.toBe(one.slug)
  })

  it('keeps one row when two people add the same book at once', async () => {
    const value = entry('Cùng một lúc')
    const results = await Promise.all([add(value, false, 'an'), add(value, false, 'binh')])
    expect(results.map((r) => r.status).sort()).toEqual(['added', 'exists'])
    const key = bookMatchKey(value.title, value.author)
    expect(await db.select().from(book).where(eq(book.matchKey, key))).toHaveLength(1)
  })

  it('adds nothing once the day’s allowance is used up', async () => {
    const rule = limitFor('addBook', true)
    const limited = async (title: string) =>
      addToCatalogue(db, {
        entry: entry(title),
        userId: 'binh',
        confirmed: false,
        spend: async () => {
          if (!(await consume(db, 'addBook:binh', rule)).allowed) throw new Error('RATE_LIMITED')
        },
      })
    for (let i = 0; i < rule.max; i++) await limited(`Trong hạn mức ${i}`)
    await expect(limited('Quá hạn mức')).rejects.toThrow('RATE_LIMITED')
    expect(await db.select().from(book).where(eq(book.title, 'Quá hạn mức'))).toHaveLength(0)
  })
})

describe('taking an added book down', () => {
  it('removes it from public places but not from the shelves of its readers', async () => {
    const target = await added('Sách bị gỡ', { coverKey: `covers/${crypto.randomUUID()}` })
    const id = target.id
    await setShelfStatus('binh', id, 'reading', db)
    await db
      .insert(club)
      .values({ id: 'c', ownerId: 'an', slug: 'c', name: 'C', currentBookId: id })
    await db.insert(event).values({
      id: 'e',
      hostId: 'an',
      slug: 'e',
      title: 'E',
      startsAt: new Date(),
      bookId: id,
      pageFrom: 1,
      pageTo: 50,
    })
    await db.insert(poll).values({ id: 'p', clubId: 'c', question: '?' })
    await db.insert(pollOption).values({ pollId: 'p', bookId: id })
    await db.insert(swapListing).values({ id: 's', bookId: id, ownerId: 'an', kind: 'give' })

    const report = { type: 'book' as const, id }
    expect(
      await fileReport(db, { reporterId: 'an', target: report, reason: 'spam', details: null }),
    ).toBe('self')
    expect(
      await fileReport(db, { reporterId: 'binh', target: report, reason: 'spam', details: null }),
    ).toBe('ok')
    expect(await describeTarget(db, report)).toMatchObject({
      ownerId: 'an',
      link: { to: 'book', value: target.slug },
      removed: false,
    })
    expect(await removeContent(db, { actorId: 'mod', target: report })).toBe(true)
    expect(await removeContent(db, { actorId: 'mod', target: report })).toBe(false)
    expect(await describeTarget(db, report)).toMatchObject({ link: null, removed: true })

    const found = await db.select(bookColumns).from(book).where(listed())
    expect(found.some((b) => b.id === id)).toBe(false)
    expect(await row(id)).toMatchObject({ coverKey: null, matchKey: null })
    expect((await db.select().from(club))[0]?.currentBookId).toBeNull()
    expect((await db.select().from(event))[0]).toMatchObject({ bookId: null, pageTo: null })
    expect(await db.select().from(pollOption)).toHaveLength(0)
    expect((await db.select().from(swapListing))[0]?.removedAt).not.toBeNull()

    // The reader who had it goes on; nobody new can shelve it.
    expect(await db.select().from(shelfEntry).where(eq(shelfEntry.bookId, id))).toHaveLength(1)
    expect(await setShelfStatus('binh', id, 'done', db)).toMatchObject({ status: 'done' })
    expect(await setShelfStatus('an', id, 'want', db)).toBeNull()

    // A takedown does not stop the real book from being added later.
    expect((await add(entry('Sách bị gỡ'))).status).toBe('added')
  })

  it('leaves the starting catalogue alone', async () => {
    const target = { type: 'book' as const, id: 'b1' }
    expect(await fileReport(db, { reporterId: 'an', target, reason: 'spam', details: null })).toBe(
      'notFound',
    )
    expect(await removeContent(db, { actorId: 'mod', target })).toBe(false)
    expect((await row('b1'))?.removedAt).toBeNull()
  })
})

it('lists added books in the account export', async () => {
  const data = await exportAccount(db, 'binh')
  expect(data?.booksAdded.map((b) => b.title)).toContain('Trong hạn mức 0')
})
