/** Discover: the filters of the Events, Clubs and Books tabs. Pure, shared by route and tests. */
import { CITIES, FORMATS, type FormatId, GENRES, type GenreId, ONLINE } from './catalog'
import { fits } from './events'
import { daysFromToday, zoned } from './format'
import type { BookRowVM, ClubRowVM, EventRowVM } from './view-models'

export const WHEN = ['today', 'week', 'weekend'] as const
export type When = (typeof WHEN)[number]
export const PRICE = ['free', 'paid'] as const
export type Price = (typeof PRICE)[number]

/** What the filter chips hold. A missing key means "all". */
export type DiscoverFilters = {
  q?: string
  city?: string
  fmt?: FormatId
  g?: GenreId
  when?: When
  price?: Price
  nosp?: boolean
}

const pick = <T extends string>(values: readonly T[], value: unknown): T | undefined =>
  values.find((item) => item === value)

/** Reads the filter search params of /discover, dropping anything unknown. */
export function parseFilters(search: Record<string, unknown>): DiscoverFilters {
  const q = typeof search.q === 'string' ? search.q.slice(0, 80) : ''
  const city = pick([...CITIES, ONLINE], search.city)
  const fmt = FORMATS.find((item) => item.id === search.fmt)?.id
  const g = GENRES.find((item) => item.id === search.g)?.id
  const when = pick(WHEN, search.when)
  const price = pick(PRICE, search.price)
  const nosp = search.nosp === true || search.nosp === 1 || search.nosp === '1'
  return {
    ...(q ? { q } : {}),
    ...(city ? { city } : {}),
    ...(fmt ? { fmt } : {}),
    ...(g ? { g } : {}),
    ...(when ? { when } : {}),
    ...(price ? { price } : {}),
    ...(nosp ? { nosp: true } : {}),
  }
}

/** A session in Discover: the row to draw plus what the filters look at. */
export type DiscoverEvent = {
  row: EventRowVM
  city: string | null
  /** Genres it counts under: its book's and its club's. */
  genres: GenreId[]
  /** Lower-cased words the search box matches: title, host, venue, book, author, format. */
  text: string
}

export function matchesEvent(
  event: DiscoverEvent,
  filters: DiscoverFilters,
  now: number | Date = Date.now(),
): boolean {
  const { row } = event
  const q = (filters.q ?? '').trim().toLowerCase()
  if (q && !event.text.includes(q)) return false
  if (filters.city && event.city !== filters.city) return false
  if (filters.fmt && row.format !== filters.fmt) return false
  if (filters.g && !event.genres.includes(filters.g)) return false
  const paid = row.priceMaxVnd > 0
  if (filters.price === 'free' && paid) return false
  if (filters.price === 'paid' && !paid) return false
  // Hidden only when the reader is known to be short of the session's last page.
  if (filters.nosp && row.spoiler && fits(row.spoiler.pageTo, row.spoiler.myPage) === false) {
    return false
  }
  if (filters.when) {
    const days = daysFromToday(row.startsAt, row.timezone, now)
    const weekday = zoned(row.startsAt, row.timezone).weekday
    if (filters.when === 'today' && days !== 0) return false
    if (filters.when === 'week' && days > 7) return false
    if (filters.when === 'weekend' && !((weekday === 6 || weekday === 0) && days <= 7)) return false
  }
  return true
}

export const filterEvents = (
  events: DiscoverEvent[],
  filters: DiscoverFilters,
  now: number | Date = Date.now(),
): DiscoverEvent[] => events.filter((event) => matchesEvent(event, filters, now))

export type DiscoverClub = ClubRowVM & { id: string; genre: GenreId | null }

export const filterClubs = (
  clubs: DiscoverClub[],
  filters: Pick<DiscoverFilters, 'city' | 'g'>,
): DiscoverClub[] =>
  clubs.filter(
    (club) =>
      (!filters.g || club.genre === filters.g) && (!filters.city || club.city === filters.city),
  )

export function filterBooks(books: BookRowVM[], q: string, genre?: GenreId): BookRowVM[] {
  const needle = q.trim().toLowerCase()
  return books.filter(
    (book) =>
      (!genre || book.genre === genre) &&
      (!needle || `${book.title} ${book.author}`.toLowerCase().includes(needle)),
  )
}

/**
 * The next value of a chip filter. City, format and genre always have one chosen chip;
 * the time and price chips switch off when pressed again.
 */
export const toggled = <T extends string>(current: T | undefined, pressed: T): T | undefined =>
  current === pressed ? undefined : pressed
