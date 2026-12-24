import { sql } from 'drizzle-orm'
import type { Db } from '#/db'
import { EMAIL_PER_ADDRESS } from '#/lib/limits'

export type Consumed = { allowed: boolean; retryAfter: number }

/**
 * Records one use of `key` and says whether it is within `max` uses per `window` seconds.
 *
 * One upsert does the check and the count together. Workers run many isolates, so a
 * counter in memory limits nothing, and a read followed by a write lets simultaneous
 * requests all pass. D1 runs one statement at a time, which makes this exact.
 *
 * Takes the database as an argument and imports no bindings, so tests run it against a
 * real local D1.
 */
export async function consume(
  db: Db,
  key: string,
  rule: { window: number; max: number },
  now: number = Date.now(),
): Promise<Consumed> {
  const windowMs = rule.window * 1000
  const expired = sql`window_start <= ${now - windowMs}`
  const rows = await db.all<{ count: number; window_start: number }>(sql`
    insert into rate_limit (key, window_start, count) values (${key.slice(0, 255)}, ${now}, 1)
    on conflict (key) do update set
      count = case when ${expired} then 1 else count + 1 end,
      window_start = case when ${expired} then ${now} else window_start end
    returning count, window_start
  `)
  const row = rows[0]
  if (!row) return { allowed: true, retryAfter: 0 }
  const allowed = row.count <= rule.max
  return {
    allowed,
    retryAfter: allowed ? 0 : Math.max(1, Math.ceil((row.window_start + windowMs - now) / 1000)),
  }
}

/**
 * Counts one email to an address somebody typed and says whether it may be sent. The
 * count is per address, whoever asks, so the app cannot be used to flood an inbox.
 */
export async function mayEmailAddress(db: Db, address: string, now?: number): Promise<boolean> {
  return (await consume(db, `mailTo:${address.trim().toLowerCase()}`, EMAIL_PER_ADDRESS, now))
    .allowed
}

/** Deletes counters whose window ended before `before` (milliseconds). */
export async function pruneRateLimits(db: Db, before: number): Promise<void> {
  await db.run(sql`delete from rate_limit where window_start < ${before}`)
}
