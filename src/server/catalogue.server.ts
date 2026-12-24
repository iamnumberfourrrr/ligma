import { and, asc, eq, gte, isNull, lt } from 'drizzle-orm'
import type { Db } from '#/db'
import { book } from '#/db/schema'
import { type BookEntry, bookMatchKey, looksLikeSameBook, mainTitleKey } from '#/lib/book-entry'
import { themeFor } from '#/lib/catalog'
import { slugify } from '#/lib/slug'
import type { BookVM } from '#/lib/view-models'

/**
 * The book catalogue. Every function takes the database as an argument and imports no
 * bindings, so tests run them against a real local D1.
 */

/** The columns of a book that every list and card draws (BookVM). */
export const bookColumns = {
  id: book.id,
  slug: book.slug,
  title: book.title,
  author: book.author,
  genre: book.genre,
  pages: book.pages,
  year: book.year,
  theme: book.theme,
  coverKey: book.coverKey,
}

/** Books people may find and pick: everything a moderator has not taken down. */
export const listed = () => isNull(book.removedAt)

export type AddBookResult =
  | { status: 'added'; book: BookVM }
  /** The catalogue already has it: use that one. */
  | { status: 'exists'; book: BookVM }
  /** Close matches to look at first. Send `confirmed` to add the book anyway. */
  | { status: 'similar'; books: BookVM[] }

/**
 * Adds a book for everyone. The unique match_key makes two people adding the same book
 * at once end up with one row. `spend` counts the add against the person's allowance and
 * throws when they are over; it is only called once a row is about to be written.
 */
export async function addToCatalogue(
  db: Db,
  input: { entry: BookEntry; userId: string; confirmed: boolean; spend: () => Promise<void> },
): Promise<AddBookResult> {
  const { entry } = input
  const matchKey = bookMatchKey(entry.title, entry.author)
  const existing = async () =>
    (await db.select(bookColumns).from(book).where(eq(book.matchKey, matchKey)).limit(1))[0]

  const found = await existing()
  if (found) return { status: 'exists', book: found }

  if (!input.confirmed) {
    const main = mainTitleKey(entry.title)
    const near = await db
      .select(bookColumns)
      .from(book)
      .where(and(listed(), gte(book.matchKey, main), lt(book.matchKey, `${main}\uffff`)))
      .orderBy(asc(book.matchKey))
      .limit(200)
    const books = near.filter((row) => looksLikeSameBook(row, entry)).slice(0, 5)
    if (books.length > 0) return { status: 'similar', books }
  }

  await input.spend()
  const base = slugify(entry.title) || 'sach'
  // A title shared by two books: the author tells them apart, then a random tail.
  const slugs = [
    base,
    slugify(`${entry.title} ${entry.author}`, 100) || base,
    `${base}-${crypto.randomUUID().slice(0, 8)}`,
  ]
  for (const slug of slugs) {
    const [created] = await db
      .insert(book)
      .values({ ...entry, slug, matchKey, theme: themeFor(matchKey), addedBy: input.userId })
      .onConflictDoNothing()
      .returning(bookColumns)
    if (created) return { status: 'added', book: created }
    const raced = await existing()
    if (raced) return { status: 'exists', book: raced }
  }
  throw new Error('CREATE_FAILED')
}
