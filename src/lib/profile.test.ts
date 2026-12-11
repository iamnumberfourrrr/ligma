import { describe, expect, it } from 'vitest'
import { isValidBirthDate, safeRedirect } from './profile'

const today = new Date('2026-12-11T00:00:00Z')

describe('isValidBirthDate', () => {
  it('accepts real past dates', () => {
    expect(isValidBirthDate('1998-02-28', today)).toBe(true)
  })
  it('rejects impossible, future and ancient dates', () => {
    expect(isValidBirthDate('1998-02-30', today)).toBe(false)
    expect(isValidBirthDate('2027-01-01', today)).toBe(false)
    expect(isValidBirthDate('1850-01-01', today)).toBe(false)
    expect(isValidBirthDate('28/02/1998', today)).toBe(false)
  })
})

describe('safeRedirect', () => {
  it('keeps same-site paths', () => {
    expect(safeRedirect('/e/doc-sach')).toBe('/e/doc-sach')
  })
  it('drops other origins', () => {
    expect(safeRedirect('https://evil.example')).toBe('/')
    expect(safeRedirect('//evil.example')).toBe('/')
    expect(safeRedirect('/\\evil.example')).toBe('/')
    expect(safeRedirect(undefined)).toBe('/')
  })
})
