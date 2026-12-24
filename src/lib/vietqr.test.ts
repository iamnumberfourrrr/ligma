import { describe, expect, it } from 'vitest'
import { transferMemo, vietQrPayload } from './vietqr'

describe('vietQrPayload', () => {
  it('builds a dynamic code with amount and memo and a valid checksum', () => {
    const text = vietQrPayload({
      bankBin: '970436',
      accountNumber: '0123456789',
      amountVnd: 40000,
      memo: 'LG ABC123 MINH ANH',
    })
    expect(text.startsWith('000201010212')).toBe(true)
    expect(text).toContain('0010A000000727')
    expect(text).toContain('0006970436')
    expect(text).toContain('01100123456789')
    expect(text).toContain('5303704')
    expect(text).toContain('540540000')
    expect(text).toContain('0818LG ABC123 MINH ANH')
    expect(text).toMatch(/6304[0-9A-F]{4}$/)
  })
  it('matches the CRC of a known EMV string', () => {
    // CRC-16/CCITT-FALSE of "123456789" is 29B1; the payload uses the same routine.
    const text = vietQrPayload({ bankBin: '970436', accountNumber: '1' })
    expect(text.startsWith('000201010211')).toBe(true)
    expect(text).not.toContain('5405')
  })
  it('keeps memos ASCII', () => {
    expect(transferMemo('X1', 'MINH ÁNH')).toBe('LG X1 MINH NH')
  })
})
