import { describe, expect, it } from 'vitest'
import {
  averageText,
  clampPage,
  currentStreak,
  daysLeft,
  defaultThreadRange,
  lastMonths,
  nextStreak,
  paceStats,
  pagePoints,
  pagesByMonth,
  previousDay,
  ratingSummary,
  threadRange,
} from './reading'

describe('streak', () => {
  it('finds the day before, across months and years', () => {
    expect(previousDay('2026-03-01')).toBe('2026-02-28')
    expect(previousDay('2027-01-01')).toBe('2026-12-31')
  })
  it('grows by one after a log yesterday', () => {
    expect(nextStreak(12, '2026-12-23', '2026-12-24')).toBe(13)
  })
  it('stays the same for a second log on the same day', () => {
    expect(nextStreak(13, '2026-12-24', '2026-12-24')).toBe(13)
    expect(nextStreak(0, '2026-12-24', '2026-12-24')).toBe(1)
  })
  it('starts again at 1 after a missed day or with no log at all', () => {
    expect(nextStreak(12, '2026-12-22', '2026-12-24')).toBe(1)
    expect(nextStreak(0, null, '2026-12-24')).toBe(1)
  })
  it('shows 0 once a whole day passed without a log', () => {
    expect(currentStreak(12, '2026-12-23', '2026-12-24')).toBe(12)
    expect(currentStreak(12, '2026-12-24', '2026-12-24')).toBe(12)
    expect(currentStreak(12, '2026-12-22', '2026-12-24')).toBe(0)
    expect(currentStreak(5, null, '2026-12-24')).toBe(0)
  })
})

describe('pages', () => {
  it('keeps a page inside the book', () => {
    expect(clampPage(-4, 300)).toBe(0)
    expect(clampPage(999, 300)).toBe(300)
    expect(clampPage(12.6, 300)).toBe(13)
    expect(clampPage(Number.NaN, 300)).toBe(0)
  })
  it('gives one point per ten pages, rounded up', () => {
    expect(pagePoints(0)).toBe(0)
    expect(pagePoints(-5)).toBe(0)
    expect(pagePoints(1)).toBe(1)
    expect(pagePoints(10)).toBe(1)
    expect(pagePoints(11)).toBe(2)
  })
  it('orders and bounds a thread range', () => {
    expect(threadRange(60, 180, 520)).toEqual([60, 180])
    expect(threadRange(200, 100, 520)).toEqual([200, 200])
    expect(threadRange(0, 0, 520)).toEqual([1, 1])
    expect(threadRange(10, 9999, 520)).toEqual([10, 520])
  })
  it('offers the forty pages before the reader as a new thread range', () => {
    expect(defaultThreadRange(212)).toEqual([172, 212])
    expect(defaultThreadRange(12)).toEqual([1, 12])
    expect(defaultThreadRange(null)).toEqual([1, 1])
  })
})

describe('ratings', () => {
  it('averages and counts by star', () => {
    const summary = ratingSummary([5, 5, 4, 3, 0, 9])
    expect(summary.count).toBe(4)
    expect(summary.average).toBeCloseTo(4.25)
    expect(summary.distribution).toEqual([
      [5, 2],
      [4, 1],
      [3, 1],
      [2, 0],
      [1, 0],
    ])
  })
  it('is empty without ratings', () => {
    expect(ratingSummary([])).toMatchObject({ count: 0, average: 0 })
  })
  it('writes the average with a comma in Vietnamese', () => {
    expect(averageText(4.25, 'vi')).toBe('4,3')
    expect(averageText(4.25, 'en')).toBe('4.3')
  })
})

describe('statistics', () => {
  it('lists the last six months across a year boundary', () => {
    expect(lastMonths('2027-02-10').map((m) => m.key)).toEqual([
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ])
  })
  it('sums pages into months and leaves quiet months at 0', () => {
    const months = pagesByMonth(
      [
        { day: '2026-12-01', pages: 30 },
        { day: '2026-12-20', pages: 12 },
        { day: '2026-10-05', pages: 7 },
        { day: '2025-01-01', pages: 500 },
      ],
      '2026-12-24',
    )
    expect(months.map((m) => m.pages)).toEqual([0, 0, 0, 7, 0, 42])
    expect(months.at(-1)?.month).toBe(12)
  })
  it('finds the pace per reading day and the usual hour', () => {
    expect(
      paceStats([
        { day: '2026-12-01', pages: 30, hour: 21 },
        { day: '2026-12-01', pages: 10, hour: 21 },
        { day: '2026-12-02', pages: 20, hour: 7 },
      ]),
    ).toEqual({ pagesPerDay: 30, usualHour: 21 })
    expect(paceStats([])).toEqual({ pagesPerDay: null, usualHour: null })
  })
  it('counts whole days left, never below 0', () => {
    const now = Date.UTC(2026, 11, 24, 12)
    expect(daysLeft(now + 36 * 3_600_000, now)).toBe(2)
    expect(daysLeft(now - 1000, now)).toBe(0)
  })
})
