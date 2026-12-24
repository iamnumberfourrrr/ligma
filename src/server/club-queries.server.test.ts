import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Db } from '#/db'
import { club, clubFollow, clubMember, event, notification, user } from '#/db/schema'
import { createTestDb } from '#/test/d1'
import { clubMemberIds, notifyClubFollowers } from './club-queries.server'

// The module under test reads the request's database by default (cloudflare:workers);
// here every call passes the test database, so the default is never used.
vi.mock('#/db', async () => ({
  schema: await import('#/db/schema'),
  getDb: () => {
    throw new Error('pass the test database')
  },
}))

let db: Db
let close: () => Promise<void>

beforeAll(async () => {
  ;({ db, close } = await createTestDb())
})
afterAll(() => close())

let counter = 0
async function person(): Promise<string> {
  const id = `user-${++counter}`
  await db.insert(user).values({ id, name: id, email: `${id}@test.invalid` })
  return id
}

describe('notifyClubFollowers', () => {
  it('tells each follower except the host about a new session, linking to it', async () => {
    const [host, follower, other, stranger] = [
      await person(),
      await person(),
      await person(),
      await person(),
    ]
    await db.insert(club).values({ id: 'club-1', ownerId: host, slug: 'tho', name: 'Hội Thơ' })
    await db
      .insert(clubFollow)
      .values([host, follower, other].map((userId) => ({ clubId: 'club-1', userId })))
    await db.insert(event).values({
      id: 'event-1',
      hostId: host,
      clubId: 'club-1',
      slug: 'dem-tho',
      title: 'Đêm thơ',
      startsAt: new Date(Date.now() + 86_400_000),
      timezone: 'Asia/Ho_Chi_Minh',
    })
    await notifyClubFollowers('club-1', 'event-1', db)

    const rows = await db.select().from(notification)
    expect(rows.map((row) => row.userId).sort()).toEqual([follower, other].sort())
    expect(rows[0]).toMatchObject({
      type: 'club',
      link: '/e/dem-tho',
      body: 'Hội Thơ vừa mở buổi mới: Đêm thơ.',
    })
    expect(rows.some((row) => row.userId === stranger)).toBe(false)
  })

  it('does nothing for an event of another club', async () => {
    await db.delete(notification)
    const owner = await person()
    await db.insert(club).values({ id: 'club-2', ownerId: owner, slug: 'khac', name: 'Khác' })
    await db.insert(clubFollow).values({ clubId: 'club-2', userId: await person() })
    await notifyClubFollowers('club-2', 'event-1', db)
    expect(await db.select().from(notification)).toHaveLength(0)
  })
})

describe('clubMemberIds', () => {
  it('lists active members only, optionally without one person', async () => {
    const [a, b, waiting] = [await person(), await person(), await person()]
    await db.insert(clubMember).values([
      { clubId: 'club-2', userId: a, role: 'manager' },
      { clubId: 'club-2', userId: b },
      { clubId: 'club-2', userId: waiting, status: 'pending' },
    ])
    expect((await clubMemberIds('club-2', undefined, db)).sort()).toEqual([a, b].sort())
    expect(await clubMemberIds('club-2', a, db)).toEqual([b])
    expect(await db.select().from(clubMember).where(eq(clubMember.userId, waiting))).toHaveLength(1)
  })
})
