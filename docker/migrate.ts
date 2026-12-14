import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'

/**
 * Applies the SQL files in drizzle/ that this database has not seen yet, in name
 * order, each in its own transaction. Uses the same `d1_migrations` table as
 * `wrangler d1 migrations apply`, so a database copied from D1 carries on cleanly.
 */
export function migrate(db: DatabaseSync, dir: string): string[] {
  db.exec(`create table if not exists d1_migrations (
    id integer primary key autoincrement,
    name text unique,
    applied_at timestamp default current_timestamp not null
  )`)
  const done = new Set(
    db
      .prepare('select name from d1_migrations')
      .all()
      .map((row) => row.name),
  )
  const pending = readdirSync(dir)
    .filter((name) => name.endsWith('.sql') && !done.has(name))
    .sort()

  for (const name of pending) {
    db.exec('begin immediate')
    try {
      db.exec(readFileSync(join(dir, name), 'utf8'))
      db.prepare('insert into d1_migrations (name) values (?)').run(name)
      db.exec('commit')
    } catch (error) {
      db.exec('rollback')
      throw new Error(`Migration ${name} failed`, { cause: error })
    }
  }
  return pending
}
