import { describe, expect, it } from 'vitest'
import { messages, translate } from './messages'

describe('messages', () => {
  it('has the same keys and placeholders in both languages', () => {
    const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join()
    expect(Object.keys(messages.en).sort()).toEqual(Object.keys(messages.vi).sort())
    for (const key of Object.keys(messages.vi) as (keyof typeof messages.vi)[]) {
      expect(placeholders(messages.en[key]), key).toBe(placeholders(messages.vi[key]))
    }
  })
  it('fills placeholders', () => {
    expect(translate('en', 'event.slots', { taken: 3, total: 30 })).toBe('3/30 spots')
    expect(translate('vi', 'event.almostFull', { left: 4 })).toBe('Còn 4 chỗ')
  })
})
