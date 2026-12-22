import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from '#/db'
import { event, notification, rateLimit, registration, user } from '#/db/schema'
import { createTestDb } from '#/test/d1'
import { pruneExpired, queueReminders, sendPendingEmails } from './jobs.server'

let db: Db
let close: () => Promise<void>

beforeAll(async () => {
  ;({ db, close } = await createTestDb())
})
afterAll(() => close())

const HOUR = 3_600_000
const NOW = Date.UTC(2027, 0, 10, 3, 0, 0)
let counter = 0
async function person(fields: Partial<typeof user.$inferInsert> = {}): Promise<string> {
  const id = `user-${++counter}`
  await db.insert(user).values({ id, name: id, email: `${id}@test.invalid`, ...fields })
  return id
}
async function makeEvent(hostId: string, startsAt: number): Promise<string> {
  const id = `event-${++counter}`
  await db.insert(event).values({
    id,
    hostId,
    slug: id,
    title: `Title ${id}`,
    startsAt: new Date(startsAt),
    timezone: 'Asia/Ho_Chi_Minh',
    locationName: 'Quán sách',
  })
  return id
}
async function register(eventId: string, userId: string, status: 'confirmed' | 'pending') {
  const at = new Date(NOW - 5 * HOUR)
  await db.insert(registration).values({ eventId, userId, status, createdAt: at, updatedAt: at })
}
const remindersFor = (eventId: string) =>
  db.select().from(notification).where(eq(notification.eventId, eventId))

describe('queueReminders', () => {
  it('reminds confirmed guests of events within a day, once', async () => {
    const [host, guest, waiting] = [await person(), await person(), await person()]
    const soon = await makeEvent(host, NOW + 20 * HOUR)
    const far = await makeEvent(host, NOW + 30 * HOUR)
    const imminent = await makeEvent(host, NOW + HOUR / 2)
    await register(soon, guest, 'confirmed')
    await register(soon, waiting, 'pending')
    await register(far, guest, 'confirmed')
    await register(imminent, guest, 'confirmed')

    await queueReminders(db, NOW)
    await queueReminders(db, NOW + 5 * 60_000)

    const rows = await remindersFor(soon)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ userId: guest, type: 'event_reminder', emailedAt: null })
    expect(await remindersFor(far)).toHaveLength(0)
    expect(await remindersFor(imminent)).toHaveLength(0)
  })
})

describe('sendPendingEmails', () => {
  async function pendingFor(userId: string, type: 'event_cancelled' | 'new_registration') {
    const host = await person()
    const eventId = await makeEvent(host, NOW + 20 * HOUR)
    const [row] = await db
      .insert(notification)
      .values({ userId, type, eventId, actorId: host, createdAt: new Date(NOW - HOUR) })
      .returning({ id: notification.id })
    return row?.id as string
  }
  const stateOf = async (id: string) =>
    (await db.select().from(notification).where(eq(notification.id, id)))[0]

  it('sends each waiting email once and leaves in-app-only kinds alone', async () => {
    // Earlier tests in this file left reminders waiting; settle them first.
    await db.update(notification).set({ emailedAt: new Date(NOW) })
    const guest = await person()
    const emailed = await pendingFor(guest, 'event_cancelled')
    const inApp = await pendingFor(guest, 'new_registration')
    const sent: { to: string; subject: string; text: string }[] = []
    const send = async (message: (typeof sent)[number]) => {
      sent.push(message)
    }
    const options = { send, appUrl: 'https://ligma.test', now: NOW }
    expect(await sendPendingEmails(db, options)).toEqual({ sent: 1, failed: 0 })
    expect(await sendPendingEmails(db, options)).toEqual({ sent: 0, failed: 0 })
    expect(sent).toHaveLength(1)
    expect(sent[0]?.to).toBe(`${guest}@test.invalid`)
    expect(sent[0]?.subject).toContain('Cancelled')
    expect(sent[0]?.text).toContain('https://ligma.test/settings/account')
    expect((await stateOf(emailed))?.emailedAt).not.toBeNull()
    expect((await stateOf(inApp))?.emailedAt).toBeNull()
  })

  it('retries a failed send three times, then gives up', async () => {
    const guest = await person()
    const id = await pendingFor(guest, 'event_cancelled')
    let calls = 0
    const send = async () => {
      calls += 1
      throw new Error('provider down')
    }
    for (let i = 0; i < 5; i++) {
      await sendPendingEmails(db, { send, appUrl: 'https://ligma.test', now: NOW })
    }
    expect(calls).toBe(3)
    expect(await stateOf(id)).toMatchObject({ emailedAt: null, emailAttempts: 3 })
  })

  it('sends nothing to people who turned emails off or deleted their account', async () => {
    const quiet = await person({ emailNotifications: false })
    const gone = await person({ deletedAt: new Date(NOW) })
    await pendingFor(quiet, 'event_cancelled')
    await pendingFor(gone, 'event_cancelled')
    let calls = 0
    const result = await sendPendingEmails(db, {
      send: async () => {
        calls += 1
      },
      appUrl: 'https://ligma.test',
      now: NOW,
    })
    expect(result.sent).toBe(0)
    expect(calls).toBe(0)
  })
})

describe('pruneExpired', () => {
  it('drops finished rate-limit windows and keeps current ones', async () => {
    await db.insert(rateLimit).values([
      { key: 'old', windowStart: NOW - 30 * HOUR, count: 3 },
      { key: 'current', windowStart: NOW - HOUR, count: 3 },
    ])
    await pruneExpired(db, NOW)
    const keys = (await db.select().from(rateLimit)).map((row) => row.key)
    expect(keys).toContain('current')
    expect(keys).not.toContain('old')
  })
})
