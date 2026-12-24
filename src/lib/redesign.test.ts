import { describe, expect, it } from 'vitest'
import { BADGES, clubInitials, FORMATS, GENRES, initials, THEMES } from './catalog'
import {
  fits,
  goingCount,
  guestState,
  hasRoom,
  pagesToGo,
  spotsState,
  waitlistPosition,
} from './events'
import { ago, bankText, dayLabel, fullDate, hm, money, num, priceText, shortDate } from './format'
import { ICON_NAMES } from './icon-names'
import { blastQuota, isPro, isSupporter } from './plans'

describe('catalog', () => {
  it('has the reference vocabularies', () => {
    expect(GENRES).toHaveLength(8)
    expect(FORMATS).toHaveLength(10)
    expect(THEMES).toHaveLength(12)
    expect(BADGES).toHaveLength(9)
    for (const item of [...FORMATS, ...BADGES]) expect(ICON_NAMES).toContain(item.icon)
  })
  it('makes initials', () => {
    expect(initials('Minh Anh')).toBe('MA')
    expect(initials('Thiện')).toBe('TH')
    expect(clubInitials('Kim Kê Hội')).toBe('KK')
  })
})

describe('dates and money', () => {
  const now = new Date('2026-12-10T03:00:00Z') // 10:00 on Thursday in Vietnam
  const sat = new Date('2026-12-12T12:30:00Z') // 19:30 on Saturday in Vietnam
  it('labels days in the event zone', () => {
    expect(dayLabel(now, 'vi', undefined, now)).toEqual(['Hôm nay', 'Thứ Năm'])
    expect(dayLabel(new Date('2026-12-10T18:00:00Z'), 'en', undefined, now)).toEqual([
      'Tomorrow',
      'Friday',
    ])
    expect(dayLabel(sat, 'vi', undefined, now)).toEqual(['12 tháng 12', 'Thứ Bảy'])
    expect(shortDate(sat, 'vi')).toBe('T7, 12 tháng 12')
    expect(shortDate(sat, 'en')).toBe('Sat, Dec 12')
    expect(fullDate(sat, 'vi')).toBe('Thứ Bảy, 12 tháng 12, 2026')
    expect(hm(sat)).toBe('19:30')
  })
  it('says how long ago', () => {
    expect(ago(now.getTime() - 20_000, 'vi', now)).toBe('vừa xong')
    expect(ago(now.getTime() - 5 * 60_000, 'en', now)).toBe('5m')
    expect(ago(now.getTime() - 3 * 3_600_000, 'vi', now)).toBe('3 giờ')
    expect(ago(now.getTime() - 2 * 86_400_000, 'en', now)).toBe('2d')
  })
  it('formats money the Vietnamese way', () => {
    expect(num(1240)).toBe('1.240')
    expect(money(40000, 'vi')).toBe('40.000đ')
    expect(money(0, 'en')).toBe('Free')
    expect(priceText(80000, 140000, 'vi')).toBe('80.000đ – 140.000đ')
    expect(bankText('Nguyễn Đức Anh')).toBe('NGUYEN DUC ANH')
  })
})

describe('guests and spoilers', () => {
  const regs = [
    { id: 'a', status: 'confirmed' as const, quantity: 2, createdAt: 1 },
    { id: 'b', status: 'confirmed' as const, quantity: 1, groupSize: 2, createdAt: 2 },
    { id: 'c', status: 'waitlisted' as const, createdAt: 5 },
    { id: 'd', status: 'waitlisted' as const, createdAt: 3 },
    { id: 'e', status: 'pending' as const, createdAt: 4 },
  ]
  it('counts seats with quantities and pair tickets', () => {
    expect(goingCount(regs)).toBe(4)
    expect(hasRoom(5, 4)).toBe(true)
    expect(hasRoom(5, 4, 2)).toBe(false)
    expect(spotsState(5, 4)).toEqual({ kind: 'few', left: 1 })
    expect(spotsState(4, 4)).toEqual({ kind: 'full' })
    expect(spotsState(null, 4)).toBeNull()
  })
  it('ranks the waitlist oldest first', () => {
    expect(waitlistPosition(regs, 'd')).toBe(1)
    expect(waitlistPosition(regs, 'c')).toBe(2)
    expect(waitlistPosition(regs, 'a')).toBe(0)
  })
  it('maps database status to guest state', () => {
    expect(guestState({ status: 'confirmed' })).toBe('going')
    expect(guestState({ status: 'confirmed', checkedInAt: new Date() })).toBe('in')
    expect(guestState({ status: 'waitlisted' })).toBe('wait')
    expect(guestState({ status: 'cancelled' })).toBeNull()
  })
  it('checks spoilers', () => {
    expect(fits(240, 212)).toBe(false)
    expect(fits(240, 240)).toBe(true)
    expect(fits(240, null)).toBeNull()
    expect(fits(null, null)).toBe(true)
    expect(pagesToGo(240, 212)).toBe(28)
  })
})

describe('plans', () => {
  it('reads plans off a user', () => {
    expect(isSupporter({ plan: 'supporter' })).toBe(true)
    expect(isSupporter(null)).toBe(false)
    expect(isPro({ orgPlan: 'pro' })).toBe(true)
    expect(blastQuota({ orgPlan: 'free' })).toBe(15)
    // Pro is a free switch until billing exists: it does not raise the email quota.
    expect(blastQuota({ orgPlan: 'pro' })).toBe(15)
  })
})
