import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from '#/db'
import {
  auditLog,
  club,
  clubPost,
  event,
  notification,
  registration,
  report,
  session,
  user,
} from '#/db/schema'
import { createTestDb } from '#/test/d1'
import {
  blockedAmong,
  blockedWith,
  dismissReports,
  fileReport,
  hasBlocked,
  listOpenReports,
  removeContent,
  setBlocked,
  suspendUser,
  unsuspendUser,
} from './moderation.server'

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

async function makeEvent(hostId: string): Promise<string> {
  const id = `event-${++counter}`
  await db.insert(event).values({
    id,
    hostId,
    slug: id,
    title: id,
    startsAt: new Date(Date.now() + 86_400_000),
    timezone: 'Asia/Ho_Chi_Minh',
  })
  return id
}

describe('reports', () => {
  it('keeps one report per person per thing and groups them for moderators', async () => {
    const [host, a, b] = [await person(), await person(), await person()]
    const eventId = await makeEvent(host)
    const target = { type: 'event' as const, id: eventId }
    expect(await fileReport(db, { reporterId: a, target, reason: 'spam', details: null })).toBe(
      'ok',
    )
    expect(await fileReport(db, { reporterId: a, target, reason: 'scam', details: 'again' })).toBe(
      'ok',
    )
    expect(await fileReport(db, { reporterId: b, target, reason: 'spam', details: null })).toBe(
      'ok',
    )

    const group = (await listOpenReports(db)).find((g) => g.target.id === eventId)
    expect(group?.count).toBe(2)
    expect(group?.info?.ownerId).toBe(host)
    expect(group?.reports.map((r) => r.reason).sort()).toEqual(['scam', 'spam'])
  })

  it('refuses a report of one’s own content or of something missing', async () => {
    const host = await person()
    const eventId = await makeEvent(host)
    expect(
      await fileReport(db, {
        reporterId: host,
        target: { type: 'event', id: eventId },
        reason: 'spam',
        details: null,
      }),
    ).toBe('self')
    expect(
      await fileReport(db, {
        reporterId: host,
        target: { type: 'club', id: 'nope' },
        reason: 'spam',
        details: null,
      }),
    ).toBe('notFound')
  })

  it('dismissing closes the reports and is recorded', async () => {
    const [host, reporter, admin] = [await person(), await person(), await person()]
    const target = { type: 'user' as const, id: host }
    await fileReport(db, { reporterId: reporter, target, reason: 'other', details: null })
    await dismissReports(db, { actorId: admin, target })
    const [row] = await db.select().from(report).where(eq(report.targetId, host))
    expect(row?.status).toBe('dismissed')
    expect(row?.resolvedBy).toBe(admin)
    const logged = await db.select().from(auditLog).where(eq(auditLog.targetId, host))
    expect(logged.map((l) => l.action)).toEqual(['dismiss'])
  })
})

describe('removeContent', () => {
  it('removes an event once, tells host and guests, and closes its reports', async () => {
    const [host, guest, gone, admin] = [
      await person(),
      await person(),
      await person(),
      await person(),
    ]
    const eventId = await makeEvent(host)
    await db.insert(registration).values([
      { eventId, userId: guest, status: 'confirmed' },
      { eventId, userId: gone, status: 'cancelled' },
    ])
    const target = { type: 'event' as const, id: eventId }
    await fileReport(db, { reporterId: guest, target, reason: 'scam', details: null })

    expect(await removeContent(db, { actorId: admin, target })).toBe(true)
    expect(await removeContent(db, { actorId: admin, target })).toBe(false)

    const [row] = await db.select().from(event).where(eq(event.id, eventId))
    expect(row?.status).toBe('removed')
    const told = await db.select().from(notification).where(eq(notification.eventId, eventId))
    expect(told.map((n) => n.userId).sort()).toEqual([host, guest].sort())
    expect(told.every((n) => n.type === 'event_removed')).toBe(true)
    const [filed] = await db.select().from(report).where(eq(report.targetId, eventId))
    expect(filed?.status).toBe('actioned')
  })

  it('removes a club and a club post', async () => {
    const [owner, admin] = [await person(), await person()]
    const [c] = await db
      .insert(club)
      .values({ ownerId: owner, slug: `club-${++counter}`, name: 'Club' })
      .returning({ id: club.id })
    const clubId = c?.id as string
    const [p] = await db
      .insert(clubPost)
      .values({ clubId, authorId: owner, body: 'hello' })
      .returning({ id: clubPost.id })
    const postId = p?.id as string
    expect(
      await removeContent(db, { actorId: admin, target: { type: 'club_post', id: postId } }),
    ).toBe(true)
    expect(await removeContent(db, { actorId: admin, target: { type: 'club', id: clubId } })).toBe(
      true,
    )
    const [post] = await db.select().from(clubPost).where(eq(clubPost.id, postId))
    const [row] = await db.select().from(club).where(eq(club.id, clubId))
    expect(post?.removedAt).not.toBeNull()
    expect(row?.removedAt).not.toBeNull()
  })
})

describe('suspendUser', () => {
  it('signs the account out everywhere and can be lifted', async () => {
    const [target, admin] = [await person(), await person()]
    await db.insert(session).values({
      id: `s-${target}`,
      token: `t-${target}`,
      userId: target,
      expiresAt: new Date(Date.now() + 86_400_000),
    })
    expect(await suspendUser(db, { actorId: admin, userId: target })).toBe(true)
    expect(await suspendUser(db, { actorId: admin, userId: target })).toBe(false)
    expect(await db.select().from(session).where(eq(session.userId, target))).toHaveLength(0)
    const [row] = await db.select().from(user).where(eq(user.id, target))
    expect(row?.suspendedAt).not.toBeNull()

    expect(await unsuspendUser(db, { actorId: admin, userId: target })).toBe(true)
    const [after] = await db.select().from(user).where(eq(user.id, target))
    expect(after?.suspendedAt).toBeNull()
  })

  it('does not let a moderator suspend themselves', async () => {
    const admin = await person()
    expect(await suspendUser(db, { actorId: admin, userId: admin })).toBe(false)
  })
})

describe('blocks', () => {
  it('count in both directions and can be undone', async () => {
    const [a, b, c] = [await person(), await person(), await person()]
    await setBlocked(db, { blockerId: a, blockedId: b, blocked: true })
    await setBlocked(db, { blockerId: a, blockedId: b, blocked: true })
    expect(await hasBlocked(db, a, b)).toBe(true)
    expect(await hasBlocked(db, b, a)).toBe(false)
    expect([...(await blockedAmong(db, b, [a, c]))]).toEqual([a])
    expect([...(await blockedWith(db, a))]).toEqual([b])
    await setBlocked(db, { blockerId: a, blockedId: b, blocked: false })
    expect((await blockedAmong(db, b, [a, c])).size).toBe(0)
  })
})
