import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from '#/db'
import { event, notification, rateLimit, registration, user } from '#/db/schema'
import { createTestDb } from '#/test/d1'
import { pruneExpired, queueReminders, sendGuestReminders, sendPendingEmails } from './jobs.server'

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
async function registerGuest(
  eventId: string,
  email: string,
  fields: Partial<typeof registration.$inferInsert> = {},
): Promise<string> {
  const at = new Date(NOW - 5 * HOUR)
  const id = `registration-${++counter}`
  await db.insert(registration).values({
    id,
    eventId,
    guestName: 'Khách',
    guestEmail: email,
    status: 'confirmed',
    ticketToken: `token-${id}`,
    createdAt: at,
    updatedAt: at,
    ...fields,
  })
  return id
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

  it('still reminds accounts when a guest without one is confirmed', async () => {
    const [host, guest] = [await person(), await person()]
    const shared = await makeEvent(host, NOW + 20 * HOUR)
    const other = await makeEvent(host, NOW + 21 * HOUR)
    await registerGuest(shared, 'no-account@test.invalid')
    await register(shared, guest, 'confirmed')
    await register(other, guest, 'confirmed')

    await queueReminders(db, NOW)

    expect((await remindersFor(shared)).map((row) => row.userId)).toEqual([guest])
    expect((await remindersFor(other)).map((row) => row.userId)).toEqual([guest])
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

describe('sendGuestReminders', () => {
  type Message = { to: string; subject: string; text: string }
  /** Runs the job, failing for `broken`; returns the addresses it tried. */
  async function run(broken: string[] = [], now = NOW, limit?: number) {
    const tried: Message[] = []
    const result = await sendGuestReminders(db, {
      send: async (message) => {
        tried.push(message)
        if (broken.includes(message.to)) throw new Error('bad address')
      },
      appUrl: 'https://ligma.test',
      now,
      limit,
    })
    return { ...result, tried, to: tried.map((message) => message.to).sort() }
  }
  /** Earlier tests left guests waiting; settle them first. */
  const settle = () => db.update(registration).set({ reminderEmailedAt: new Date(NOW) })

  it('emails guests without an account once, with their ticket link', async () => {
    await settle()
    const [host, account] = [await person(), await person()]
    const soon = await makeEvent(host, NOW + 20 * HOUR)
    const id = await registerGuest(soon, 'once@test.invalid')
    await register(soon, account, 'confirmed')

    const first = await run()
    expect(first).toMatchObject({ sent: 1, failed: 0, to: ['once@test.invalid'] })
    expect(first.tried[0]?.text).toContain(`https://ligma.test/t/token-${id}`)
    expect((await run([], NOW + 5 * 60_000)).tried).toHaveLength(0)
  })

  it('leaves out guests who are not confirmed, just joined, or whose event is not due', async () => {
    await settle()
    const host = await person()
    const soon = await makeEvent(host, NOW + 20 * HOUR)
    const far = await makeEvent(host, NOW + 30 * HOUR)
    const imminent = await makeEvent(host, NOW + HOUR / 2)
    const cancelled = await makeEvent(host, NOW + 20 * HOUR)
    await db.update(event).set({ status: 'cancelled' }).where(eq(event.id, cancelled))
    await registerGuest(soon, 'pending@test.invalid', { status: 'pending' })
    await registerGuest(soon, 'withdrew@test.invalid', { status: 'cancelled' })
    await registerGuest(soon, 'just-joined@test.invalid', { updatedAt: new Date(NOW - HOUR / 2) })
    await registerGuest(far, 'far@test.invalid')
    await registerGuest(imminent, 'imminent@test.invalid')
    await registerGuest(cancelled, 'cancelled@test.invalid')
    expect((await run()).to).toEqual([])
  })

  it('still reminds the others when one address fails, and gives up on it after three tries', async () => {
    await settle()
    const soon = await makeEvent(await person(), NOW + 20 * HOUR)
    const bad = 'bad@test.invalid'
    await registerGuest(soon, bad)
    await registerGuest(soon, 'good-1@test.invalid')
    await registerGuest(soon, 'good-2@test.invalid')

    expect(await run([bad])).toMatchObject({ sent: 2, failed: 1 })
    // One place per run: a guest not tried yet goes ahead of the one that failed.
    await registerGuest(soon, 'good-3@test.invalid')
    expect((await run([bad], NOW, 1)).to).toEqual(['good-3@test.invalid'])
    expect((await run([bad])).to).toEqual([bad])
    expect((await run([bad])).to).toEqual([bad])
    expect((await run([bad])).to).toEqual([])
  })

  it('does not flood one address registered for many events', async () => {
    await settle()
    const host = await person()
    for (let i = 0; i < 7; i++) {
      await registerGuest(await makeEvent(host, NOW + 20 * HOUR), 'flood@test.invalid')
    }
    expect((await run()).sent).toBe(5)
    expect((await run()).sent).toBe(0)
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
