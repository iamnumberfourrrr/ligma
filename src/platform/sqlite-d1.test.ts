import { DatabaseSync } from 'node:sqlite'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from '../../docker/migrate'
import * as schema from '../db/schema'
import { d1FromSqlite } from './sqlite-d1'

describe('d1FromSqlite', () => {
  let sqlite: DatabaseSync
  let d1: D1Database

  beforeEach(() => {
    sqlite = new DatabaseSync(':memory:')
    sqlite.exec('create table book (id integer primary key, title text not null, read integer)')
    d1 = d1FromSqlite(sqlite)
  })

  it('reports what a write changed', async () => {
    const result = await d1
      .prepare('insert into book (title, read) values (?, ?)')
      .bind('Dune', true)
      .run()
    expect(result.success).toBe(true)
    expect(result.meta.changes).toBe(1)
    expect(result.meta.last_row_id).toBe(1)
  })

  it('reads rows as objects, as arrays, and one at a time', async () => {
    await d1.prepare('insert into book (title, read) values (?, ?)').bind('Dune', false).run()
    const select = d1.prepare('select id, title, read from book where id = ?').bind(1)

    expect((await select.all()).results).toEqual([{ id: 1, title: 'Dune', read: 0 }])
    expect(await select.raw()).toEqual([[1, 'Dune', 0]])
    expect(await select.raw({ columnNames: true })).toEqual([
      ['id', 'title', 'read'],
      [1, 'Dune', 0],
    ])
    expect(await select.first()).toEqual({ id: 1, title: 'Dune', read: 0 })
    expect(await select.first('title')).toBe('Dune')
    expect(await d1.prepare('select * from book where id = 99').first()).toBeNull()
  })

  it('keeps both columns when a join repeats a name', async () => {
    await d1.prepare('insert into book (title) values (?)').bind('Dune').run()
    const rows = await d1.prepare('select a.id, b.id from book a join book b').raw()
    expect(rows).toEqual([[1, 1]])
  })

  it('returns rows from a write with RETURNING', async () => {
    const result = await d1
      .prepare('insert into book (title) values (?) returning id, title')
      .bind('Emma')
      .all()
    expect(result.results).toEqual([{ id: 1, title: 'Emma' }])
    expect(result.meta.changes).toBe(1)
  })

  it('undoes the whole batch when one statement fails', async () => {
    const insert = d1.prepare('insert into book (title) values (?)')
    await expect(d1.batch([insert.bind('Dune'), insert.bind(null)])).rejects.toThrow()
    expect((await d1.prepare('select * from book').all()).results).toEqual([])

    const results = await d1.batch([insert.bind('Dune'), insert.bind('Emma')])
    expect(results.map((result) => result.meta.last_row_id)).toEqual([1, 2])
  })

  it('refuses undefined, as D1 does', () => {
    expect(() => d1.prepare('select ?').bind(undefined)).toThrow(TypeError)
  })
})

describe('the app schema on SQLite', () => {
  it('migrates once and works through Drizzle', async () => {
    const sqlite = new DatabaseSync(':memory:')
    sqlite.exec('pragma foreign_keys = on')
    expect(migrate(sqlite, 'drizzle').length).toBeGreaterThan(0)
    expect(migrate(sqlite, 'drizzle')).toEqual([])

    const db = drizzle(d1FromSqlite(sqlite), { schema })
    const now = new Date()
    const [created] = await db
      .insert(schema.user)
      .values({ id: 'u1', name: 'Thiện', email: 't@example.com', createdAt: now, updatedAt: now })
      .returning()
    expect(created?.emailVerified).toBe(false)

    await db.update(schema.user).set({ name: 'Thien' }).where(eq(schema.user.id, 'u1'))
    const found = await db.query.user.findFirst({ where: eq(schema.user.id, 'u1') })
    expect(found?.name).toBe('Thien')
  })
})
