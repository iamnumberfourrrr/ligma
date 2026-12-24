import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TIERS,
  EMPTY_CLUB,
  parseClubInput,
  parsePerks,
  pollWinner,
  rankLeaderboard,
  yearStart,
} from './club'

describe('parseClubInput', () => {
  it('needs a name', () => {
    expect(() => parseClubInput({ ...EMPTY_CLUB, name: '   ' })).toThrow('INVALID_NAME')
  })
  it('tidies text and falls back on unknown choices', () => {
    const club = parseClubInput({
      ...EMPTY_CLUB,
      name: '  Hội   Đọc  Sáng Sớm ',
      genre: 'nope' as never,
      theme: 'pink' as never,
      city: 'Paris',
    })
    expect(club.name).toBe('Hội Đọc Sáng Sớm')
    expect(club.genre).toBe('vn')
    expect(club.theme).toBe('teal')
    expect(club.city).toBe('TP.HCM')
  })
  it('keeps Online as a city', () => {
    expect(parseClubInput({ ...EMPTY_CLUB, name: 'A', city: 'Online' }).city).toBe('Online')
  })
  it('a paid tier needs a price and gets default perks when none are given', () => {
    expect(() => parseClubInput({ ...EMPTY_CLUB, name: 'A', paid: true, priceVnd: 0 })).toThrow(
      'INVALID_PRICE',
    )
    const club = parseClubInput({
      ...EMPTY_CLUB,
      name: 'A',
      paid: true,
      priceVnd: 80_000.4,
      perks: [],
    })
    expect(club.priceVnd).toBe(80_000)
    expect(club.perks).toEqual([...DEFAULT_TIERS.paid.perks])
  })
  it('drops price and perks without a paid tier', () => {
    const club = parseClubInput({ ...EMPTY_CLUB, name: 'A', paid: false, priceVnd: 50_000 })
    expect(club.priceVnd).toBe(0)
    expect(club.perks).toEqual([])
  })
})

describe('parsePerks', () => {
  it('reads one perk per line and skips blanks', () => {
    expect(parsePerks(' Giữ chỗ trước \n\n  Mượn sách  ')).toEqual(['Giữ chỗ trước', 'Mượn sách'])
  })
  it('keeps at most six', () => {
    expect(parsePerks('a\nb\nc\nd\ne\nf\ng')).toHaveLength(6)
  })
})

describe('pollWinner', () => {
  it('is the option with most votes', () => {
    expect(
      pollWinner([
        { id: 'a', votes: 2, position: 0 },
        { id: 'b', votes: 5, position: 1 },
      ])?.id,
    ).toBe('b')
  })
  it('breaks a tie by the order the options were listed in', () => {
    expect(
      pollWinner([
        { id: 'late', votes: 3, position: 2 },
        { id: 'early', votes: 3, position: 0 },
      ])?.id,
    ).toBe('early')
  })
  it('is null without options', () => {
    expect(pollWinner([])).toBeNull()
  })
})

describe('rankLeaderboard', () => {
  const members = ['a', 'b', 'c', 'd', 'e'].map((id, index) => ({
    id,
    name: `Reader ${id}`,
    hue: 10,
    image: null,
    books: index,
    points: 100 - index * 10,
  }))
  it('orders by points and shows everything to a Supporter', () => {
    const rows = rankLeaderboard([...members].reverse(), { viewerId: 'e', full: true, freeRows: 3 })
    expect(rows.map((row) => row.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(rows.some((row) => row.locked)).toBe(false)
    expect(rows.at(-1)?.me).toBe(true)
  })
  it('blanks rows past the free ones, but never the viewer', () => {
    const rows = rankLeaderboard(members, { viewerId: 'e', full: false, freeRows: 3 })
    expect(rows[2]).toMatchObject({ id: 'c', locked: false })
    expect(rows[3]).toMatchObject({ rank: 4, id: null, points: 0, books: 0, locked: true })
    expect(rows[3]?.name).not.toContain('Reader')
    expect(rows[4]).toMatchObject({ id: 'e', points: 60, locked: false, me: true })
  })
})

describe('yearStart', () => {
  it('is midnight on 1 January in Vietnam', () => {
    expect(new Date(yearStart(Date.UTC(2026, 11, 24))).toISOString()).toBe(
      '2025-12-31T17:00:00.000Z',
    )
    // 18:00 UTC on 31 December is already the new year in Vietnam.
    expect(new Date(yearStart(Date.UTC(2026, 11, 31, 18))).toISOString()).toBe(
      '2026-12-31T17:00:00.000Z',
    )
  })
})
