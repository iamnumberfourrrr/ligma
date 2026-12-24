import { describe, expect, it } from 'vitest'
import {
  clampQuantity,
  initialPayment,
  normalizeCode,
  orderTotal,
  parseDiscountCode,
  parseGuest,
  sourceOf,
} from './registration'

describe('clampQuantity', () => {
  it('keeps 1 to 4, and 1 for a pair ticket', () => {
    expect([0, 1, 3, 9, Number.NaN].map((n) => clampQuantity(n))).toEqual([1, 1, 3, 4, 1])
    expect(clampQuantity(3, 2)).toBe(1)
  })
})

describe('orderTotal', () => {
  it('multiplies by the quantity and rounds the discount', () => {
    expect(orderTotal({ priceVnd: 40_000, quantity: 3, discountPercent: 10 })).toEqual({
      subtotal: 120_000,
      discount: 12_000,
      total: 108_000,
      quantity: 3,
      seats: 3,
    })
    expect(orderTotal({ priceVnd: 33_333, discountPercent: 10 }).discount).toBe(3333)
  })
  it('charges a pair ticket once for two seats', () => {
    expect(orderTotal({ priceVnd: 140_000, groupSize: 2, quantity: 4 })).toMatchObject({
      subtotal: 140_000,
      quantity: 1,
      seats: 2,
    })
  })
  it('never goes below zero', () => {
    expect(orderTotal({ priceVnd: 50_000, discountPercent: 250 }).total).toBe(0)
  })
})

describe('initialPayment', () => {
  it('follows the amount, the method and the receipt', () => {
    expect(initialPayment(0, 'qr', true)).toEqual({ paymentState: 'free', paymentMethod: null })
    expect(initialPayment(50_000, 'qr', true)).toEqual({
      paymentState: 'receipt',
      paymentMethod: 'qr',
    })
    expect(initialPayment(50_000, 'cash', true)).toEqual({
      paymentState: 'none',
      paymentMethod: 'cash',
    })
    expect(initialPayment(50_000, null, false)).toEqual({
      paymentState: 'none',
      paymentMethod: null,
    })
  })
})

describe('parseGuest, normalizeCode, sourceOf', () => {
  it('cleans a guest and rejects unusable ones', () => {
    expect(parseGuest({ name: '  Trần   Thị B ', email: ' B@Example.com ' })).toEqual({
      name: 'Trần Thị B',
      email: 'b@example.com',
    })
    expect(parseGuest({ name: 'A', email: 'a@b.co' })).toBeNull()
    expect(parseGuest({ name: 'An Bình', email: 'nope' })).toBeNull()
    expect(parseGuest(null)).toBeNull()
  })
  it('normalises codes and sources', () => {
    expect(normalizeCode(' kimke10 ')).toBe('KIMKE10')
    // What a host creates is what a guest's entry is looked up by: dashes are kept.
    expect(parseDiscountCode(' ban-moi_10 ')).toBe('BAN-MOI_10')
    expect(parseDiscountCode('ban-moi_10')).toBe(normalizeCode('BAN-MOI_10'))
    expect(parseDiscountCode('a')).toBeNull()
    expect(parseDiscountCode('ban moi')).toBeNull()
    // Cut at 24 characters, exactly as a guest's entry is.
    expect(parseDiscountCode('x'.repeat(25))).toBe(normalizeCode('x'.repeat(25)))
    expect(sourceOf('zalo')).toBe('zalo')
    expect(sourceOf('<script>')).toBe('link')
  })
})
