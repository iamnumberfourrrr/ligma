import { describe, expect, it } from 'vitest'
import { formatRelative } from './format'

const now = new Date('2026-12-11T12:00:00Z')
const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000)

describe('formatRelative', () => {
  it('uses the coarsest unit that fits', () => {
    expect(formatRelative(ago(5 * 60), now, 'en')).toBe('5 minutes ago')
    expect(formatRelative(ago(3 * 3600), now, 'en')).toBe('3 hours ago')
    expect(formatRelative(ago(86_400), now, 'en')).toBe('yesterday')
    expect(formatRelative(ago(15 * 86_400), now, 'en')).toBe('2 weeks ago')
  })
  it('speaks Vietnamese', () => {
    expect(formatRelative(ago(5 * 60), now, 'vi')).toBe('5 phút trước')
  })
})
