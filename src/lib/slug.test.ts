import { describe, expect, it } from 'vitest'
import { slugify } from './slug'

describe('slugify', () => {
  it('lowercases and joins words with dashes', () => {
    expect(slugify('Sunset Swim @ Ocean Beach!')).toBe('sunset-swim-ocean-beach')
  })

  it('strips accents', () => {
    expect(slugify('Café Crème Meetup')).toBe('cafe-creme-meetup')
  })

  it('never ends with a dash after truncating', () => {
    expect(slugify(`${'a'.repeat(10)} b`, 11)).toBe('aaaaaaaaaa')
  })
})
