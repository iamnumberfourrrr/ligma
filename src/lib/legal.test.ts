import { describe, expect, it } from 'vitest'
import { contactEmail, legalDoc } from './legal'

describe('contactEmail', () => {
  it('takes the address out of a named sender', () => {
    expect(contactEmail('Ligma <hello@ligma.vn>')).toBe('hello@ligma.vn')
    expect(contactEmail('hello@ligma.vn')).toBe('hello@ligma.vn')
    expect(contactEmail(undefined)).toBe('')
  })
})

describe('legalDoc', () => {
  it('has the same sections in both languages', () => {
    for (const kind of ['privacy', 'terms'] as const) {
      const vi = legalDoc(kind, 'vi')
      const en = legalDoc(kind, 'en')
      expect(vi.sections).toHaveLength(en.sections.length)
      vi.sections.forEach((section, i) => {
        expect(section.items?.length).toBe(en.sections[i]?.items?.length)
        expect(section.paragraphs?.length).toBe(en.sections[i]?.paragraphs?.length)
      })
    }
  })
})
