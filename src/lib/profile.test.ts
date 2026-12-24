import { describe, expect, it } from 'vitest'
import { authUserUpdateAllowed, isValidBirthDate, normalizeSocial, safeRedirect } from './profile'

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
  it('drops paths a browser would read as another origin', () => {
    expect(safeRedirect('/\t/evil.example')).toBe('/')
    expect(safeRedirect('/\n/evil.example')).toBe('/')
    expect(safeRedirect('/\r/evil.example')).toBe('/')
    expect(safeRedirect('/e/x\u0000')).toBe('/')
    expect(safeRedirect('/e/doc-sach?tab=guests#top')).toBe('/e/doc-sach?tab=guests#top')
  })
})

describe('authUserUpdateAllowed', () => {
  const avatar = '/api/media/avatars/123e4567-e89b-42d3-a456-426614174000'
  it('lets through updates that touch neither the name nor the picture', () => {
    expect(authUserUpdateAllowed({})).toBe(true)
    expect(authUserUpdateAllowed({ image: null })).toBe(true)
  })
  it('holds a name to the length the profile form allows', () => {
    expect(authUserUpdateAllowed({ name: 'Trần Thị B' })).toBe(true)
    expect(authUserUpdateAllowed({ name: '   ' })).toBe(false)
    expect(authUserUpdateAllowed({ name: 'x'.repeat(81) })).toBe(false)
    expect(authUserUpdateAllowed({ name: 'a\nb' })).toBe(false)
    expect(authUserUpdateAllowed({ name: 7 })).toBe(false)
  })
  it('accepts only a stored avatar or a Google account picture', () => {
    expect(authUserUpdateAllowed({ image: avatar })).toBe(true)
    expect(authUserUpdateAllowed({ image: 'https://lh3.googleusercontent.com/a/abc=s96-c' })).toBe(
      true,
    )
    expect(authUserUpdateAllowed({ image: avatar.replace('avatars', 'qr') })).toBe(false)
    expect(authUserUpdateAllowed({ image: 'https://evil.example/pixel.gif' })).toBe(false)
    expect(authUserUpdateAllowed({ image: 'javascript:alert(1)' })).toBe(false)
    expect(authUserUpdateAllowed({ image: 'https://googleusercontent.com.evil.example/a' })).toBe(
      false,
    )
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
