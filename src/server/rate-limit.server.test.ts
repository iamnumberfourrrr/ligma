import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from '#/db'
import { EMAIL_PER_ADDRESS } from '#/lib/limits'
import { createTestDb } from '#/test/d1'
import { consume, mayEmailAddress, pruneRateLimits } from './rate-limit.server'

let db: Db
let close: () => Promise<void>

beforeAll(async () => {
  ;({ db, close } = await createTestDb())
})
afterAll(() => close())

const rule = { window: 60, max: 3 }

describe('consume', () => {
  it('allows up to the limit, then refuses with the time left', async () => {
    const t = 1_000_000
    for (let i = 0; i < 3; i++) expect((await consume(db, 'a', rule, t + i)).allowed).toBe(true)
    const refused = await consume(db, 'a', rule, t + 10_000)
    expect(refused).toEqual({ allowed: false, retryAfter: 50 })
  })

  it('starts again once the window has passed', async () => {
    const t = 2_000_000
    for (let i = 0; i < 4; i++) await consume(db, 'b', rule, t)
    expect((await consume(db, 'b', rule, t + 59_999)).allowed).toBe(false)
    expect((await consume(db, 'b', rule, t + 60_000)).allowed).toBe(true)
  })

  it('counts each key on its own', async () => {
    const t = 3_000_000
    for (let i = 0; i < 3; i++) await consume(db, 'c', rule, t)
    expect((await consume(db, 'c', rule, t)).allowed).toBe(false)
    expect((await consume(db, 'd', rule, t)).allowed).toBe(true)
  })

  it('lets exactly the limit through when requests arrive together', async () => {
    const t = 4_000_000
    const results = await Promise.all(
      Array.from({ length: 20 }, () => consume(db, 'e', { window: 60, max: 5 }, t)),
    )
    expect(results.filter((r) => r.allowed)).toHaveLength(5)
  })

  it('prunes only counters whose window is over', async () => {
    await consume(db, 'old', rule, 5_000_000)
    await consume(db, 'fresh', rule, 6_000_000)
    await pruneRateLimits(db, 5_500_000)
    // A pruned key starts from one again; a kept key carries on counting.
    for (let i = 0; i < 2; i++) await consume(db, 'fresh', rule, 6_000_000)
    expect((await consume(db, 'fresh', rule, 6_000_000)).allowed).toBe(false)
    for (let i = 0; i < 3; i++) {
      expect((await consume(db, 'old', rule, 5_000_001)).allowed).toBe(true)
    }
  })
})

describe('mayEmailAddress', () => {
  it('caps emails per address, whatever its case, and frees it after the window', async () => {
    const t = 9_000_000
    for (let i = 0; i < EMAIL_PER_ADDRESS.max; i++) {
      expect(await mayEmailAddress(db, 'Guest@Test.invalid', t)).toBe(true)
    }
    expect(await mayEmailAddress(db, ' guest@test.invalid ', t)).toBe(false)
    expect(await mayEmailAddress(db, 'other@test.invalid', t)).toBe(true)
    expect(
      await mayEmailAddress(db, 'guest@test.invalid', t + EMAIL_PER_ADDRESS.window * 1000),
    ).toBe(true)
  })
})
