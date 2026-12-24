import { describe, expect, it } from 'vitest'
import { messages } from '#/i18n/messages'
import {
  EXAMPLE_IDS,
  type Examples,
  FEATURE_GROUPS,
  featureHref,
  LOOP_STEPS,
  NO_EXAMPLES,
} from './feature-map'
import { dayBefore, isNear, liveStreak, startsWithin } from './home'
import { ICON_NAMES } from './icon-names'

describe('liveStreak', () => {
  it('keeps a streak logged today or yesterday', () => {
    expect(liveStreak(12, '2026-12-24', '2026-12-24')).toBe(12)
    expect(liveStreak(12, '2026-12-23', '2026-12-24')).toBe(12)
  })
  it('drops a streak with a missed day, and crosses month ends', () => {
    expect(liveStreak(12, '2026-12-22', '2026-12-24')).toBe(0)
    expect(liveStreak(12, null, '2026-12-24')).toBe(0)
    expect(dayBefore('2027-01-01')).toBe('2026-12-31')
    expect(liveStreak(3, '2026-12-31', '2027-01-01')).toBe(3)
  })
})

describe('home lists', () => {
  it('shows a reader their city and online sessions, and a visitor everything', () => {
    expect(isNear('TP.HCM', 'TP.HCM')).toBe(true)
    expect(isNear('Online', 'TP.HCM')).toBe(true)
    expect(isNear('Hà Nội', 'TP.HCM')).toBe(false)
    expect(isNear('Hà Nội', null)).toBe(true)
    expect(isNear(null, undefined)).toBe(true)
  })
  it('looks a number of days ahead', () => {
    expect(startsWithin(8 * 86_400_000 - 1, 8, 0)).toBe(true)
    expect(startsWithin(8 * 86_400_000, 8, 0)).toBe(false)
  })
})

describe('feature map', () => {
  const seeded: Examples = {
    events: Object.fromEntries(EXAMPLE_IDS.events.map((id) => [id, `ev-${id}`])),
    manage: Object.fromEntries(EXAMPLE_IDS.manage.map((id) => [id, `ev-${id}`])),
    books: Object.fromEntries(EXAMPLE_IDS.books.map((id) => [id, `bk-${id}`])),
    clubs: Object.fromEntries(EXAMPLE_IDS.clubs.map((id) => [id, `cl-${id}`])),
    challenges: Object.fromEntries(EXAMPLE_IDS.challenges.map((id) => [id, `demo-${id}`])),
  }
  const rows = FEATURE_GROUPS.flatMap((group) => group.rows)
  const href = (key: string, examples = seeded, signedIn = true) => {
    const row = rows.find((item) => item.key === key)
    if (!row) throw new Error(key)
    return featureHref(row.target, examples, signedIn)
  }

  it('has the reference groups and rows, each with a known icon and both languages', () => {
    expect(FEATURE_GROUPS.map((group) => group.rows.length)).toEqual([4, 6, 6, 4, 4, 3, 6, 3])
    for (const group of FEATURE_GROUPS) {
      expect(messages.vi).toHaveProperty([`features.group.${group.key}`])
      for (const row of group.rows) {
        expect(ICON_NAMES).toContain(row.icon)
        expect(messages.vi, row.key).toHaveProperty([`features.row.${row.key}`])
      }
    }
    for (const step of LOOP_STEPS) expect(messages.vi).toHaveProperty([`home.step.${step.key}`])
  })
  it('only asks for examples that are looked up', () => {
    const kinds = {
      event: 'events',
      manage: 'manage',
      book: 'books',
      club: 'clubs',
      challenge: 'challenges',
    } as const
    for (const { target } of [...rows, ...LOOP_STEPS]) {
      if ('ex' in target) {
        expect(EXAMPLE_IDS[kinds[target.to]] as readonly string[]).toContain(target.ex)
      }
    }
  })
  it('opens the screen with the tab or filter preselected', () => {
    expect(href('discoverBy')).toBe('/discover')
    expect(href('covers')).toBe('/e/ev-e2')
    expect(href('approve')).toBe('/e/ev-e8/manage?tab=guests&filter=pending')
    expect(href('checkin')).toBe('/e/ev-e2/manage?tab=checkin')
    expect(href('analytics')).toBe('/e/ev-e2/manage')
    expect(href('shelf')).toBe('/profile')
    expect(href('badges')).toBe('/profile?tab=badges')
    expect(href('threads')).toBe('/b/bk-b5')
    expect(href('quotes')).toBe('/b/bk-b1?tab=quotes')
    expect(href('vote')).toBe('/c/cl-c1?tab=book')
    expect(href('follow')).toBe('/c/cl-c2')
    expect(href('leaderboard')).toBe('/c/cl-c1?tab=leaderboard')
    expect(href('streaks')).toBe('/ch/demo-ch2')
    expect(href('lend')).toBe('/discover?tab=swap')
    expect(href('ads')).toBe('/')
  })
  it('turns the spoiler filter on only for a signed-in reader', () => {
    expect(href('noSpoilers')).toBe('/discover?nosp=1')
    expect(href('noSpoilers', seeded, false)).toBe('/discover')
  })
  it('falls back to the general screen when an example is missing', () => {
    expect(href('covers', NO_EXAMPLES)).toBe('/discover')
    expect(href('approve', NO_EXAMPLES)).toBe('/create')
    expect(href('log', NO_EXAMPLES)).toBe('/discover?tab=books')
    expect(href('vote', NO_EXAMPLES)).toBe('/discover?tab=clubs')
    expect(href('bookCount', NO_EXAMPLES)).toBe('/discover?tab=challenges')
  })
})
