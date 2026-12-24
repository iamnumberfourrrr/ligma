/**
 * Rules for a book a reader adds to the catalogue. Pure: the form and the server share
 * them, and the server's answer is the one that counts.
 */
import { GENRES, type GenreId } from './catalog'
import { isMediaKey } from './media'

export const BOOK_TITLE_MAX = 150
export const BOOK_AUTHOR_MAX = 100
export const BOOK_PAGES_MAX = 5000

export type BookEntryInput = {
  title: string
  author: string
  pages: number
  genre: string
  /** Storage key of an uploaded cover (kind "covers"). */
  coverKey?: string | null
}

export type BookEntry = {
  title: string
  author: string
  pages: number
  genre: GenreId
  coverKey: string | null
}

export type BookEntryError =
  | 'INVALID_TITLE'
  | 'INVALID_AUTHOR'
  | 'INVALID_PAGES'
  | 'INVALID_GENRE'
  | 'INVALID_COVER'

/** One line of text: control and invisible characters gone, runs of spaces collapsed. */
const oneLine = (value: unknown): string =>
  (typeof value === 'string' ? value : '')
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .trim()

/** A name has to hold a letter or digit, and a link in it is an advert, not a book. */
const isName = (text: string, max: number): boolean =>
  text.length <= max && /[\p{L}\p{N}]/u.test(text) && !/https?:|www\./i.test(text)

/** Cleans what was typed; throws a BookEntryError code for the first thing wrong. */
export function parseBookEntry(input: BookEntryInput): BookEntry {
  const fail = (code: BookEntryError): never => {
    throw new Error(code)
  }
  const title = oneLine(input?.title)
  if (!isName(title, BOOK_TITLE_MAX)) fail('INVALID_TITLE')
  const author = oneLine(input.author)
  if (!isName(author, BOOK_AUTHOR_MAX)) fail('INVALID_AUTHOR')
  const pages = Number(input.pages)
  if (!Number.isInteger(pages) || pages < 1 || pages > BOOK_PAGES_MAX) fail('INVALID_PAGES')
  const genre = GENRES.find((g) => g.id === input.genre)?.id ?? fail('INVALID_GENRE')
  const coverKey = input.coverKey || null
  if (coverKey && !isMediaKey(coverKey, 'covers')) fail('INVALID_COVER')
  return { title, author, pages, genre, coverKey }
}

/** "Số đỏ!" -> "so do": lower case, no Vietnamese marks, no punctuation. */
export function foldText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[đĐ]/g, 'd')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** Word order is ignored: "Murakami Haruki" and "Haruki Murakami" are one person. */
const authorKey = (author: string): string => foldText(author).split(' ').sort().join(' ')

/** The same book typed twice gives the same key; the database holds each key once. */
export const bookMatchKey = (title: string, author: string): string =>
  `${foldText(title)}|${authorKey(author)}`

/** The title without its subtitle: "Sapiens: Lược sử loài người" -> "sapiens". */
export function mainTitleKey(title: string): string {
  const main = foldText(title.split(/[:(]|\s[-–—]\s/)[0] ?? '')
  return main || foldText(title)
}

type Named = { title: string; author: string }

/**
 * Probably the same book, for a person to decide: the same title by a differently
 * written author, or the same author with the subtitle added or left out.
 */
export function looksLikeSameBook(a: Named, b: Named): boolean {
  if (foldText(a.title) === foldText(b.title)) return true
  return (
    mainTitleKey(a.title) === mainTitleKey(b.title) && authorKey(a.author) === authorKey(b.author)
  )
}
