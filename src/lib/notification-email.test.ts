import { describe, expect, it } from 'vitest'
import { EMAILED_TYPES, type EmailContext, notificationEmail } from './notification-email'

const base: EmailContext = {
  type: 'event_reminder',
  eventTitle: 'Đêm đọc sách',
  eventSlug: 'dem-doc-sach-ab12',
  startsAt: new Date('2027-01-10T12:00:00Z'),
  endsAt: null,
  timezone: 'Asia/Ho_Chi_Minh',
  locationName: 'Quán sách',
  locationAddress: '1 Tràng Tiền',
  actorName: null,
  appUrl: 'https://ligma.test',
}

describe('notificationEmail', () => {
  it('gives the local time, the place and a link for a reminder', () => {
    const { subject, text } = notificationEmail(base)
    expect(subject).toContain('Đêm đọc sách')
    expect(text).toContain('19:00')
    expect(text).toContain('Quán sách, 1 Tràng Tiền')
    expect(text).toContain('https://ligma.test/e/dem-doc-sach-ab12')
  })

  it('does not link to an event that is gone', () => {
    for (const type of ['event_cancelled', 'event_removed'] as const) {
      const { text } = notificationEmail({ ...base, type })
      expect(text).not.toContain('/e/dem-doc-sach-ab12')
      expect(text).toContain('https://ligma.test/settings/account')
    }
  })

  it('links a guest without an account to their ticket, not to settings', () => {
    const { text } = notificationEmail({ ...base, guest: { ticketToken: 'abc123' } })
    expect(text).toContain('https://ligma.test/t/abc123')
    expect(text).not.toContain('/settings/account')
    const noTicket = notificationEmail({ ...base, guest: { ticketToken: null } })
    expect(noTicket.text).toContain('https://ligma.test/e/dem-doc-sach-ab12')
  })

  it('names the host when one acted, and reads well when none did', () => {
    const named = notificationEmail({ ...base, type: 'slot_reserved', actorName: 'Minh Anh' })
    expect(named.text).toContain('Minh Anh đã giữ một chỗ')
    const unnamed = notificationEmail({ ...base, type: 'slot_reserved' })
    expect(unnamed.text).toContain('The host reserved a place')
  })

  it('has wording for every emailed kind', () => {
    for (const type of EMAILED_TYPES) {
      expect(notificationEmail({ ...base, type }).subject.length).toBeGreaterThan(10)
    }
  })
})
