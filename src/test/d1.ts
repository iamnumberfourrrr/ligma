import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { drizzle } from 'drizzle-orm/d1'
import { getPlatformProxy } from 'wrangler'
import type { Db } from '#/db'
import * as schema from '#/db/schema'

const MIGRATIONS = join(import.meta.dirname, '../../drizzle')

/**
 * A fresh local D1 with every migration applied, for tests of code that takes the
 * database as an argument. Call `close` when the test file is done.
 */
export async function createTestDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  // Wrangler runs the bindings from wrangler.jsonc locally; without persistence each
  // call gets an empty in-memory database.
  const proxy = await getPlatformProxy<{ DB: D1Database }>({ persist: false })
  const d1 = proxy.env.DB
  const files = readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .sort()
  for (const file of files) {
    const statements = readFileSync(join(MIGRATIONS, file), 'utf8')
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim())
      .filter(Boolean)
    for (const statement of statements) await d1.prepare(statement).run()
  }
  return { db: drizzle(d1, { schema }), close: () => proxy.dispose() }
}
