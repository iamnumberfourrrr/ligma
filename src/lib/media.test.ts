import { describe, expect, it } from 'vitest'
import { isMediaKey, isReceiptKey, newReceiptKey, sniffImageType } from './media'

describe('isMediaKey', () => {
  it('accepts issued keys and checks the kind', () => {
    const key = 'covers/123e4567-e89b-42d3-a456-426614174000'
    expect(isMediaKey(key)).toBe(true)
    expect(isMediaKey(key, 'covers')).toBe(true)
    expect(isMediaKey(key, 'qr')).toBe(false)
  })
  it('rejects paths that could escape the bucket layout', () => {
    expect(isMediaKey('covers/../qr/x')).toBe(false)
    expect(isMediaKey('other/123e4567-e89b-42d3-a456-426614174000')).toBe(false)
    expect(isMediaKey(null)).toBe(false)
  })
})

describe('isReceiptKey', () => {
  it('accepts a new receipt key, which is not a key /api/media serves', () => {
    const key = newReceiptKey()
    expect(isReceiptKey(key)).toBe(true)
    expect(isMediaKey(key)).toBe(false)
  })
  it('rejects public image keys and anything else', () => {
    expect(isReceiptKey('photos/123e4567-e89b-42d3-a456-426614174000')).toBe(false)
    expect(isReceiptKey('receipts/../photos/x')).toBe(false)
    expect(isReceiptKey(null)).toBe(false)
  })
})

describe('sniffImageType', () => {
  it('recognises JPEG, PNG and WebP by their first bytes', () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      'image/png',
    )
    const webp = new TextEncoder().encode('RIFFxxxxWEBPVP8 ')
    expect(sniffImageType(webp)).toBe('image/webp')
  })
  it('rejects anything else', () => {
    expect(sniffImageType(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull()
  })
})
