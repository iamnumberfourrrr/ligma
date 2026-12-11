import { describe, expect, it } from 'vitest'
import { directKey, rankByRecentSharedEvent } from './chat'

const now = new Date('2026-12-11T00:00:00Z')
const day = (offset: number) => new Date(now.getTime() + offset * 86_400_000)

describe('directKey', () => {
  it('is the same whoever starts the chat', () => {
    expect(directKey('b', 'a')).toBe(directKey('a', 'b'))
  })
})

describe('rankByRecentSharedEvent', () => {
  it('puts the most recent past event first, then upcoming ones by soonest', () => {
    const order = rankByRecentSharedEvent(
      [
        { userId: 'long-ago', startsAt: day(-30) },
        { userId: 'next-month', startsAt: day(30) },
        { userId: 'yesterday', startsAt: day(-1) },
        { userId: 'tomorrow', startsAt: day(1) },
      ],
      now,
    )
    expect(order).toEqual(['yesterday', 'long-ago', 'tomorrow', 'next-month'])
  })
  it('uses the latest shared event of a person seen several times', () => {
    const order = rankByRecentSharedEvent(
      [
        { userId: 'a', startsAt: day(-20) },
        { userId: 'b', startsAt: day(-5) },
        { userId: 'a', startsAt: day(-2) },
      ],
      now,
    )
    expect(order).toEqual(['a', 'b'])
  })
})
