import { describe, expect, it } from 'vitest'
import {
  capacityState,
  dayKey,
  groupByDay,
  initialRegistrationStatus,
  mapsUrl,
  slotsLeft,
  spineFor,
  visibleGroups,
  zonedTime,
} from './events'

describe('capacityState', () => {
  it('treats a null total as unlimited', () => {
    expect(capacityState({ taken: 400, total: null })).toBe('unlimited')
    expect(slotsLeft({ taken: 400, total: null })).toBeNull()
  })
  it('flags the last few slots', () => {
    expect(capacityState({ taken: 3, total: 30 })).toBe('open')
    expect(capacityState({ taken: 25, total: 30 })).toBe('almost-full')
    expect(capacityState({ taken: 30, total: 30 })).toBe('full')
    expect(capacityState({ taken: 31, total: 30 })).toBe('full')
  })
  it('does not call a small empty event almost full', () => {
    expect(capacityState({ taken: 0, total: 4 })).toBe('open')
    expect(capacityState({ taken: 3, total: 4 })).toBe('almost-full')
  })
})

describe('initialRegistrationStatus', () => {
  it('confirms while slots remain and waitlists when full', () => {
    const event = { requiresApproval: false }
    expect(initialRegistrationStatus(event, { taken: 2, total: 3 })).toBe('confirmed')
    expect(initialRegistrationStatus(event, { taken: 3, total: 3 })).toBe('waitlisted')
    expect(initialRegistrationStatus(event, { taken: 99, total: null })).toBe('confirmed')
  })
  it('holds everyone for the host in approval mode', () => {
    expect(initialRegistrationStatus({ requiresApproval: true }, { taken: 0, total: 3 })).toBe(
      'pending',
    )
  })
})

describe('time zones', () => {
  it('finds 18:00 in Ho Chi Minh City', () => {
    expect(zonedTime('2026-12-12', '18:00', 'Asia/Ho_Chi_Minh').toISOString()).toBe(
      '2026-12-12T11:00:00.000Z',
    )
  })
  it('groups by the event day, not the UTC day', () => {
    const tz = 'Asia/Ho_Chi_Minh'
    const lateUtc = new Date('2026-12-12T18:30:00Z') // 01:30 on the 13th in Vietnam
    expect(dayKey(lateUtc, tz)).toBe('2026-12-13')
    const groups = groupByDay([
      { startsAt: zonedTime('2026-12-12', '18:00', tz), timezone: tz },
      { startsAt: zonedTime('2026-12-12', '20:00', tz), timezone: tz },
      { startsAt: lateUtc, timezone: tz },
    ])
    expect(groups.map((g) => [g.day, g.events.length])).toEqual([
      ['2026-12-12', 2],
      ['2026-12-13', 1],
    ])
  })
})

describe('mapsUrl', () => {
  it('builds a search link and skips empty venues', () => {
    expect(mapsUrl('Cà phê Sách', '12 Lý Tự Trọng, Quận 1')).toBe(
      'https://www.google.com/maps/search/?api=1&query=C%C3%A0%20ph%C3%AA%20S%C3%A1ch%2C%2012%20L%C3%BD%20T%E1%BB%B1%20Tr%E1%BB%8Dng%2C%20Qu%E1%BA%ADn%201',
    )
    expect(mapsUrl(null, null)).toBeNull()
  })
})

describe('spineFor', () => {
  it('is stable for a key', () => {
    expect(spineFor('doc-sach-cung-thien')).toBe(spineFor('doc-sach-cung-thien'))
  })
})

describe('visibleGroups', () => {
  const groups = [
    { prompt: 'a', members: [{ id: 'r1' }, { id: 'r2' }] },
    { prompt: 'b', members: [{ id: 'r3' }] },
  ]
  it('shows every group when the guest list is shown', () => {
    expect(visibleGroups(groups, { guestsShown: true, registrationId: null })).toEqual([
      { number: 1, ...groups[0] },
      { number: 2, ...groups[1] },
    ])
  })
  it('shows a confirmed guest only their own group when the list is hidden', () => {
    expect(visibleGroups(groups, { guestsShown: false, registrationId: 'r3' })).toEqual([
      { number: 2, ...groups[1] },
    ])
  })
  it('shows nobody else any group when the list is hidden', () => {
    expect(visibleGroups(groups, { guestsShown: false, registrationId: null })).toBeNull()
    expect(visibleGroups(groups, { guestsShown: false, registrationId: 'r9' })).toBeNull()
    expect(visibleGroups([], { guestsShown: true, registrationId: null })).toBeNull()
  })
})
