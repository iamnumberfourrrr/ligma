import { describe, expect, it } from 'vitest'
import {
  type DiscoverEvent,
  filterBooks,
  filterClubs,
  filterEvents,
  matchesEvent,
  parseFilters,
  toggled,
} from './discover'
import type { BookRowVM, EventRowVM } from './view-models'

// Wednesday 2026-12-23, 10:00 in Vietnam.
const NOW = Date.UTC(2026, 11, 23, 3, 0)
const HOUR = 3_600_000
const DAY = 24 * HOUR

function event(
  over: Partial<EventRowVM> & { inDays?: number },
  extra: Partial<Omit<DiscoverEvent, 'row'>> = {},
): DiscoverEvent {
  const { inDays = 1, ...row } = over
  return {
    row: {
      slug: 's',
      title: 'Đọc sách cùng Thiện',
      hostLabel: 'Thiện',
      startsAt: new Date(NOW + inDays * DAY),
      endsAt: null,
      timezone: 'Asia/Ho_Chi_Minh',
      venue: 'Gác Nhỏ',
      online: false,
      format: 'silent',
      theme: null,
      priceMinVnd: 0,
      priceMaxVnd: 0,
      capacity: 30,
      taken: 3,
      ...row,
    },
    city: 'TP.HCM',
    genres: [],
    text: 'đọc sách cùng thiện thiện gác nhỏ đọc im lặng silent reading',
    ...extra,
  }
}

describe('parseFilters', () => {
  it('keeps known values and drops the rest', () => {
    expect(
      parseFilters({
        q: 'kiều',
        city: 'Hà Nội',
        fmt: 'aloud',
        g: 'vn',
        when: 'week',
        price: 'free',
        nosp: '1',
      }),
    ).toEqual({
      q: 'kiều',
      city: 'Hà Nội',
      fmt: 'aloud',
      g: 'vn',
      when: 'week',
      price: 'free',
      nosp: true,
    })
    expect(
      parseFilters({ city: 'Paris', fmt: 'x', g: 1, when: 'never', price: 'cheap', nosp: 0 }),
    ).toEqual({})
    expect(parseFilters({ city: 'Online', nosp: true })).toEqual({ city: 'Online', nosp: true })
  })
  it('caps the search text', () => {
    expect(parseFilters({ q: 'a'.repeat(200) }).q).toHaveLength(80)
  })
})

describe('matchesEvent', () => {
  it('searches title, host, venue, book and format, ignoring case', () => {
    const e = event({})
    expect(matchesEvent(e, { q: '  THIỆN ' }, NOW)).toBe(true)
    expect(matchesEvent(e, { q: 'silent' }, NOW)).toBe(true)
    expect(matchesEvent(e, { q: 'sapiens' }, NOW)).toBe(false)
  })
  it('filters by city, format and genre', () => {
    const e = event({ format: 'discuss' }, { city: 'Online', genres: ['world', 'sci'] })
    expect(matchesEvent(e, { city: 'Online', fmt: 'discuss', g: 'sci' }, NOW)).toBe(true)
    expect(matchesEvent(e, { city: 'TP.HCM' }, NOW)).toBe(false)
    expect(matchesEvent(e, { fmt: 'silent' }, NOW)).toBe(false)
    expect(matchesEvent(e, { g: 'vn' }, NOW)).toBe(false)
  })
  it('filters by price', () => {
    const free = event({})
    const paid = event({ priceMinVnd: 0, priceMaxVnd: 80_000 })
    expect(filterEvents([free, paid], { price: 'free' }, NOW)).toEqual([free])
    expect(filterEvents([free, paid], { price: 'paid' }, NOW)).toEqual([paid])
  })
  it('filters by day, by the calendar of the event zone', () => {
    const tonight = event({ inDays: 0.4 })
    const saturday = event({ inDays: 3 })
    const nextWeek = event({ inDays: 7 })
    const later = event({ inDays: 10 })
    const all = [tonight, saturday, nextWeek, later]
    expect(filterEvents(all, { when: 'today' }, NOW)).toEqual([tonight])
    expect(filterEvents(all, { when: 'week' }, NOW)).toEqual([tonight, saturday, nextWeek])
    expect(filterEvents(all, { when: 'weekend' }, NOW)).toEqual([saturday])
    // The Saturday after next is a weekend day, but more than a week away.
    expect(matchesEvent(event({ inDays: 10 }), { when: 'weekend' }, NOW)).toBe(false)
  })
  it('hides only sessions known to be past the reader', () => {
    const behind = event({ spoiler: { pageTo: 240, myPage: 212 } })
    const there = event({ spoiler: { pageTo: 120, myPage: 140 } })
    const notOnShelf = event({ spoiler: { pageTo: 320, myPage: null } })
    const visitor = event({ spoiler: { pageTo: 320, myPage: undefined } })
    const noRange = event({})
    const all = [behind, there, notOnShelf, visitor, noRange]
    expect(filterEvents(all, { nosp: true }, NOW)).toEqual([there, notOnShelf, visitor, noRange])
    expect(filterEvents(all, {}, NOW)).toEqual(all)
  })
})

describe('clubs and books', () => {
  const club = (id: string, city: string, genre: 'vn' | 'world') => ({
    id,
    slug: id,
    name: id,
    description: null,
    theme: 'teal' as const,
    members: 1,
    city,
    genre,
  })
  it('filters clubs by city and genre', () => {
    const clubs = [
      club('a', 'TP.HCM', 'vn'),
      club('b', 'Hà Nội', 'vn'),
      club('c', 'TP.HCM', 'world'),
    ]
    expect(filterClubs(clubs, {}).length).toBe(3)
    expect(filterClubs(clubs, { city: 'TP.HCM', g: 'vn' }).map((c) => c.id)).toEqual(['a'])
  })
  it('filters books by title, author and genre', () => {
    const book = (title: string, author: string, genre: 'vn' | 'world'): BookRowVM => ({
      id: title,
      slug: title,
      title,
      author,
      genre,
      pages: 100,
      year: null,
      theme: 'ink',
      coverKey: null,
      readers: 0,
      upcomingEvents: 0,
    })
    const books = [
      book('Số đỏ', 'Vũ Trọng Phụng', 'vn'),
      book('Rừng Na Uy', 'Haruki Murakami', 'world'),
    ]
    expect(filterBooks(books, 'murakami').map((b) => b.title)).toEqual(['Rừng Na Uy'])
    expect(filterBooks(books, '', 'vn').map((b) => b.title)).toEqual(['Số đỏ'])
    expect(filterBooks(books, 'số', 'world')).toEqual([])
  })
})

describe('toggled', () => {
  it('switches a chip off when pressed again', () => {
    expect(toggled(undefined, 'free')).toBe('free')
    expect(toggled('free', 'free')).toBeUndefined()
    expect(toggled('free', 'paid')).toBe('paid')
  })
})
