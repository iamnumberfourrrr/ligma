import { describe, expect, it } from 'vitest'
import { notificationLink, splitNotifications } from './notifications'

describe('notificationLink', () => {
  const event = { slug: 'dem-tho' }
  it('uses the in-app link a text notification carries', () => {
    expect(notificationLink({ type: 'poll', link: '/c/kim-ke-hoi?tab=book', event: null })).toBe(
      '/c/kim-ke-hoi?tab=book',
    )
  })
  it('never follows a link that leaves the app', () => {
    expect(notificationLink({ type: 'club', link: '//evil.example/x', event: null })).toBeNull()
    expect(notificationLink({ type: 'club', link: 'https://evil.example', event })).toBe(
      '/e/dem-tho',
    )
  })
  it('opens the event for a typed notification, or its guest list for the host', () => {
    expect(notificationLink({ type: 'registration_confirmed', link: null, event })).toBe(
      '/e/dem-tho',
    )
    expect(notificationLink({ type: 'new_registration', link: null, event })).toBe(
      '/e/dem-tho/manage?tab=guests',
    )
  })
  it('goes nowhere for a removed event or a system note', () => {
    expect(notificationLink({ type: 'event_removed', link: null, event })).toBeNull()
    expect(notificationLink({ type: 'welcome', link: null, event: null })).toBeNull()
  })
})

describe('splitNotifications', () => {
  it('puts unread rows under New and keeps the order', () => {
    const items = [
      { id: 1, read: true },
      { id: 2, read: false },
      { id: 3, read: false },
      { id: 4, read: true },
    ]
    const { fresh, earlier } = splitNotifications(items)
    expect(fresh.map((item) => item.id)).toEqual([2, 3])
    expect(earlier.map((item) => item.id)).toEqual([1, 4])
  })
})
