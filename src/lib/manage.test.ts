import { describe, expect, it } from 'vitest'
import { GROUP_PROMPTS } from './catalog'
import {
  feedbackSummary,
  guestsCsv,
  inAudience,
  MAX_GROUPS,
  matchesFilter,
  parseTicketScan,
  registrationsByDay,
  sourceCounts,
  splitGroups,
} from './manage'

const TOKEN = 'a3f29c0de1b24f6f8a7b6c5d4e3f2a1b'

describe('parseTicketScan', () => {
  it('reads a bare token', () => {
    expect(parseTicketScan(` ${TOKEN.toUpperCase()} `)).toEqual({ kind: 'token', token: TOKEN })
  })
  it('reads a ticket link, with or without a query', () => {
    expect(parseTicketScan(`https://ligma.vn/t/${TOKEN}`)).toEqual({ kind: 'token', token: TOKEN })
    expect(parseTicketScan(`https://ligma.vn/t/${TOKEN}/?lang=en`)).toEqual({
      kind: 'token',
      token: TOKEN,
    })
  })
  it('reads the short code with or without its prefix', () => {
    expect(parseTicketScan('LG-A3F29C')).toEqual({ kind: 'code', prefix: 'a3f29c' })
    expect(parseTicketScan('lg a3f29c')).toEqual({ kind: 'code', prefix: 'a3f29c' })
    expect(parseTicketScan('A3F29C')).toEqual({ kind: 'code', prefix: 'a3f29c' })
  })
  it('refuses anything else', () => {
    expect(parseTicketScan('')).toBeNull()
    expect(parseTicketScan('https://example.com/e/some-event')).toBeNull()
    expect(parseTicketScan('LG-12')).toBeNull()
    expect(parseTicketScan("x' or 1=1 --")).toBeNull()
  })
})

describe('splitGroups cap', () => {
  it('never makes more than MAX_GROUPS groups', () => {
    const crowd = Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}`, progress: 0 }))
    const groups = splitGroups(crowd, 4, 'event-1')
    expect(groups).toHaveLength(MAX_GROUPS)
    expect(groups.reduce((sum, group) => sum + group.members.length, 0)).toBe(1000)
  })
})

describe('guestsCsv', () => {
  it('quotes commas and quotes, and defuses formulas', () => {
    expect(
      guestsCsv(
        ['Name', 'Qty'],
        [
          ['Lê, An', 2],
          ['Minh "M"', 1],
          ['=SUM(A1)', 1],
        ],
      ),
    ).toBe('Name,Qty\n"Lê, An",2\n"Minh ""M""",1\n\'=SUM(A1),1')
  })
})

describe('registrationsByDay', () => {
  it('counts per Vietnam day and fills empty days', () => {
    const now = Date.UTC(2026, 11, 24, 5) // noon in Vietnam
    const days = registrationsByDay(
      [now, now - 3_600_000, now - 86_400_000, Date.UTC(2026, 11, 23, 18)],
      3,
      now,
    )
    expect(days.map((day) => [day.key, day.count])).toEqual([
      ['2026-12-22', 0],
      ['2026-12-23', 1],
      // 18:00 UTC on the 23rd is already the 24th in Vietnam.
      ['2026-12-24', 3],
    ])
    expect(days.at(-1)?.day).toBe(24)
  })
})

describe('sourceCounts', () => {
  it('sorts by count and files unknown sources under link', () => {
    expect(sourceCounts(['zalo', null, 'zalo', 'club', ''])).toEqual([
      { source: 'link', count: 2 },
      { source: 'zalo', count: 2 },
      { source: 'club', count: 1 },
    ])
  })
})

describe('matchesFilter', () => {
  const guest = { status: 'confirmed', checkedIn: false, paymentState: 'receipt' } as const
  it('separates going from checked in', () => {
    expect(matchesFilter(guest, 'going')).toBe(true)
    expect(matchesFilter(guest, 'in')).toBe(false)
    expect(matchesFilter({ ...guest, checkedIn: true }, 'in')).toBe(true)
    expect(matchesFilter({ ...guest, checkedIn: true }, 'going')).toBe(false)
  })
  it('finds receipts whatever the status', () => {
    expect(matchesFilter(guest, 'receipt')).toBe(true)
    expect(matchesFilter({ ...guest, status: 'waitlisted' }, 'wait')).toBe(true)
    expect(matchesFilter({ ...guest, status: 'pending' }, 'pending')).toBe(true)
  })
})

describe('splitGroups', () => {
  const people = Array.from({ length: 11 }, (_, i) => ({ id: `r${i}`, progress: i * 10 }))
  it('makes ceil(n / size) groups holding everyone once', () => {
    const groups = splitGroups(people, 4, 'event-1')
    expect(groups).toHaveLength(3)
    expect(
      groups
        .flatMap((group) => group.members.map((member) => member.id))
        .sort((a, b) => a.localeCompare(b)),
    ).toEqual(people.map((person) => person.id).sort((a, b) => a.localeCompare(b)))
    expect(Math.max(...groups.map((group) => group.members.length))).toBe(4)
    expect(Math.min(...groups.map((group) => group.members.length))).toBe(3)
  })
  it('deals the furthest readers into different groups', () => {
    const groups = splitGroups(people, 4, 'event-1')
    const top = groups.map((group) => Math.max(...group.members.map((member) => member.progress)))
    expect(top.sort((a, b) => b - a)).toEqual([100, 90, 80])
  })
  it('gives each group a different prompt from the bank', () => {
    const prompts = splitGroups(people, 4, 'event-1').map((group) => group.prompt)
    expect(new Set(prompts).size).toBe(3)
    for (const prompt of prompts) expect(GROUP_PROMPTS).toContain(prompt)
  })
  it('reshuffles ties but not the ranking', () => {
    const same = Array.from({ length: 6 }, (_, i) => ({ id: `r${i}`, progress: 0 }))
    const a = splitGroups(same, 5, 'e', () => 0.5)
    let n = 0
    const b = splitGroups(same, 5, 'e', () => 1 / ++n)
    expect(a[0]?.members.map((member) => member.id)).not.toEqual(
      b[0]?.members.map((member) => member.id),
    )
  })
  it('returns nothing for nobody', () => {
    expect(splitGroups([], 5, 'e')).toEqual([])
  })
})

describe('inAudience', () => {
  it('filters by status', () => {
    expect(inAudience({ status: 'pending', page: null }, 'all', null)).toBe(true)
    expect(inAudience({ status: 'cancelled', page: null }, 'all', null)).toBe(false)
    expect(inAudience({ status: 'pending', page: null }, 'confirmed', null)).toBe(false)
    expect(inAudience({ status: 'waitlisted', page: null }, 'waitlisted', null)).toBe(true)
  })
  it('counts a confirmed guest short of the range as behind', () => {
    expect(inAudience({ status: 'confirmed', page: 40 }, 'behind', 120)).toBe(true)
    expect(inAudience({ status: 'confirmed', page: null }, 'behind', 120)).toBe(true)
    expect(inAudience({ status: 'confirmed', page: 120 }, 'behind', 120)).toBe(false)
    expect(inAudience({ status: 'confirmed', page: 0 }, 'behind', null)).toBe(false)
    expect(inAudience({ status: 'pending', page: 0 }, 'behind', 120)).toBe(false)
  })
})

describe('feedbackSummary', () => {
  it('averages and counts each star', () => {
    const summary = feedbackSummary([5, 5, 4, 2])
    expect(summary.average).toBe(4)
    expect(summary.distribution).toEqual([
      { stars: 5, count: 2 },
      { stars: 4, count: 1 },
      { stars: 3, count: 0 },
      { stars: 2, count: 1 },
      { stars: 1, count: 0 },
    ])
  })
  it('is zero with no reviews', () => {
    expect(feedbackSummary([]).average).toBe(0)
  })
})
