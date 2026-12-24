import { describe, expect, it } from 'vitest'
import {
  defaultPin,
  directKey,
  givenName,
  groupByDay,
  matchesFilter,
  rankByRecentSharedEvent,
  sortChats,
} from './chat'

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

describe('defaultPin', () => {
  it('joins the venue and its address', () => {
    expect(defaultPin('Nhà sách Cũ Mới', ' 15 Trần Quốc Thảo ')).toBe(
      'Nhà sách Cũ Mới, 15 Trần Quốc Thảo',
    )
  })
  it('is nothing for an online event', () => {
    expect(defaultPin(null, '')).toBeNull()
  })
})

describe('matchesFilter', () => {
  it('lists group chats with the direct ones', () => {
    expect(matchesFilter('group', 'direct')).toBe(true)
    expect(matchesFilter('direct', 'direct')).toBe(true)
    expect(matchesFilter('club', 'direct')).toBe(false)
  })
  it('shows everything under All and one kind under its chip', () => {
    expect(matchesFilter('event', 'all')).toBe(true)
    expect(matchesFilter('event', 'club')).toBe(false)
    expect(matchesFilter('club', 'club')).toBe(true)
  })
})

describe('sortChats', () => {
  it('puts the newest message first and silent chats last, by title', () => {
    const chats = [
      { title: 'Thơ', lastMessageAt: null },
      { title: 'Cũ', lastMessageAt: day(-3) },
      { title: 'An', lastMessageAt: null },
      { title: 'Mới', lastMessageAt: day(-1) },
    ]
    expect(sortChats(chats).map((chat) => chat.title)).toEqual(['Mới', 'Cũ', 'An', 'Thơ'])
  })
})

describe('givenName', () => {
  it('is the last word of a Vietnamese name', () => {
    expect(givenName(' Nguyễn Minh  Anh ')).toBe('Anh')
    expect(givenName('Lan')).toBe('Lan')
  })
})

describe('groupByDay', () => {
  it('starts a new run when the day changes', () => {
    const key = (at: number) => new Date(at).toISOString().slice(0, 10)
    const messages = [day(-2), day(-2), day(-1), day(0)].map((date, id) => ({
      id,
      at: date.getTime() + id,
    }))
    const groups = groupByDay(messages, key)
    expect(groups.map((group) => group.messages.length)).toEqual([2, 1, 1])
    expect(groups[0]?.key).toBe('2026-12-09')
    expect(groups[0]?.at).toBe(messages[0]?.at)
  })
})
