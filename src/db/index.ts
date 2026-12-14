import { drizzle } from 'drizzle-orm/d1'
import { getDatabase } from '#/platform/runtime'
import * as schema from './schema'

/**
 * Drizzle client. The database is D1 on Cloudflare and a SQLite file behind the
 * same interface in Docker. Only call this on the server.
 */
export function getDb(database: D1Database = getDatabase()) {
  return drizzle(database, { schema })
}

export type Db = ReturnType<typeof getDb>
export { schema }
