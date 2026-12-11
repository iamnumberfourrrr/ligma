import { describe, expect, it } from 'vitest'
import { isValidBirthDate, normalizeSocial, safeRedirect } from './profile'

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

describe('normalizeSocial', () => {
  it('turns handles into links', () => {
    expect(normalizeSocial('instagram', '@doc.sach')).toBe('https://www.instagram.com/doc.sach')
    expect(normalizeSocial('facebook', 'thien')).toBe('https://www.facebook.com/thien')
  })
  it('keeps links to the right network and forces https', () => {
    expect(normalizeSocial('facebook', 'http://facebook.com/thien.doc')).toBe(
      'https://facebook.com/thien.doc',
    )
    expect(normalizeSocial('instagram', 'www.instagram.com/doc.sach/')).toBe(
      'https://www.instagram.com/doc.sach/',
    )
  })
  it('returns null for empty and undefined for other sites or scripts', () => {
    expect(normalizeSocial('facebook', '  ')).toBeNull()
    expect(normalizeSocial('facebook', 'https://example.com/thien')).toBeUndefined()
    expect(normalizeSocial('instagram', 'javascript:alert(1)')).toBeUndefined()
    expect(normalizeSocial('instagram', 'https://instagram.com.evil.io/x')).toBeUndefined()
  })
})
