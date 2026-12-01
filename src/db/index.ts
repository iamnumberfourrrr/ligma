import { env } from 'cloudflare:workers'
import { drizzle } from 'drizzle-orm/d1'
import * as schema from './schema'

/** Drizzle client bound to the D1 database. Only call this on the server. */
export function getDb(database: D1Database = env.DB) {
  return drizzle(database, { schema })
}

export type Db = ReturnType<typeof getDb>
export { schema }
