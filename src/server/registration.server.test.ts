import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from '#/db'
import { event, registration, user } from '#/db/schema'
import { createTestDb } from '#/test/d1'
import { confirmWaitingGuest, insertRegistration, reserveSeat } from './registration.server'

let db: Db
let close: () => Promise<void>

beforeAll(async () => {
  ;({ db, close } = await createTestDb())
})
afterAll(() => close())

let counter = 0
async function people(n: number): Promise<string[]> {
  const rows = Array.from({ length: n }, () => {
    const id = `user-${++counter}`
    return { id, name: id, email: `${id}@test.invalid` }
  })
  // D1 allows 100 bound values per statement, and every column with a default counts
  // as one for each row, so insert in small batches.
  for (let i = 0; i < rows.length; i += 4) await db.insert(user).values(rows.slice(i, i + 4))
  return rows.map((row) => row.id)
}

async function makeEvent(
  options: {
    capacity?: number | null
    requiresApproval?: boolean
    status?: 'draft' | 'published' | 'cancelled'
  } = {},
): Promise<string> {
  const [hostId] = await people(1)
  const id = `event-${++counter}`
  await db.insert(event).values({
    id,
    hostId: hostId as string,
    slug: id,
    title: id,
    startsAt: new Date(Date.now() + 86_400_000),
    capacity: options.capacity ?? null,
    requiresApproval: options.requiresApproval ?? false,
    status: options.status ?? 'published',
  })
  return id
}

async function countByStatus(eventId: string): Promise<Record<string, number>> {
  const rows = await db
    .select({ status: registration.status })
    .from(registration)
    .where(eq(registration.eventId, eventId))
  const counts: Record<string, number> = {}
  for (const row of rows) counts[row.status] = (counts[row.status] ?? 0) + 1
  return counts
}

describe('insertRegistration', () => {
  it('confirms exactly the capacity when 50 people register at once', async () => {
    const eventId = await makeEvent({ capacity: 10 })
    const guests = await people(50)
    const results = await Promise.all(
      guests.map((userId) => insertRegistration(db, { eventId, userId })),
    )
    expect(results.filter((status) => status === 'confirmed')).toHaveLength(10)
    expect(results.filter((status) => status === 'waitlisted')).toHaveLength(40)
    expect(await countByStatus(eventId)).toEqual({ confirmed: 10, waitlisted: 40 })
  })

  it('confirms everyone when there is no limit', async () => {
    const eventId = await makeEvent()
    const guests = await people(3)
    for (const userId of guests) {
      expect(await insertRegistration(db, { eventId, userId })).toBe('confirmed')
    }
  })

  it('holds everyone as pending when the host approves guests', async () => {
    const eventId = await makeEvent({ capacity: 5, requiresApproval: true })
    const [userId] = await people(1)
    expect(await insertRegistration(db, { eventId, userId: userId as string })).toBe('pending')
  })

  it('writes nothing for a second registration by the same person', async () => {
    const eventId = await makeEvent({ capacity: 1 })
    const [userId] = (await people(1)) as [string]
    expect(await insertRegistration(db, { eventId, userId })).toBe('confirmed')
    expect(await insertRegistration(db, { eventId, userId })).toBeNull()
    expect(await countByStatus(eventId)).toEqual({ confirmed: 1 })
  })

  it('lets someone who cancelled register again, by the current seat count', async () => {
    const eventId = await makeEvent({ capacity: 1 })
    const [first, second] = (await people(2)) as [string, string]
    await insertRegistration(db, { eventId, userId: first })
    await db.update(registration).set({ status: 'cancelled' }).where(eq(registration.userId, first))
    expect(await insertRegistration(db, { eventId, userId: second })).toBe('confirmed')
    expect(await insertRegistration(db, { eventId, userId: first })).toBe('waitlisted')
    expect(await countByStatus(eventId)).toEqual({ confirmed: 1, waitlisted: 1 })
  })

  it('writes nothing for an event that is not published or does not exist', async () => {
    const [userId] = (await people(1)) as [string]
    const draft = await makeEvent({ status: 'draft' })
    const cancelled = await makeEvent({ status: 'cancelled' })
    expect(await insertRegistration(db, { eventId: draft, userId })).toBeNull()
    expect(await insertRegistration(db, { eventId: cancelled, userId })).toBeNull()
    expect(await insertRegistration(db, { eventId: 'missing', userId })).toBeNull()
  })
})

describe('confirmWaitingGuest', () => {
  it('fills the last seat once when the host confirms several guests at once', async () => {
    const eventId = await makeEvent({ capacity: 2, requiresApproval: true })
    const guests = await people(6)
    for (const userId of guests) await insertRegistration(db, { eventId, userId })
    const results = await Promise.all(
      guests.map((userId) => confirmWaitingGuest(db, { eventId, userId })),
    )
    expect(results.filter(Boolean)).toHaveLength(2)
    expect(await countByStatus(eventId)).toEqual({ confirmed: 2, pending: 4 })
  })

  it('does nothing for someone who is not waiting', async () => {
    const eventId = await makeEvent({ capacity: 5 })
    const [confirmed, stranger] = (await people(2)) as [string, string]
    await insertRegistration(db, { eventId, userId: confirmed })
    expect(await confirmWaitingGuest(db, { eventId, userId: confirmed })).toBe(false)
    expect(await confirmWaitingGuest(db, { eventId, userId: stranger })).toBe(false)
  })
})

describe('reserveSeat', () => {
  it('gives a seat to someone new and to someone on the waitlist, until full', async () => {
    const eventId = await makeEvent({ capacity: 2 })
    const [a, b, c] = (await people(3)) as [string, string, string]
    expect(await reserveSeat(db, { eventId, userId: a })).toBe(true)
    await insertRegistration(db, { eventId, userId: b })
    expect(await reserveSeat(db, { eventId, userId: c })).toBe(false)
    expect(await countByStatus(eventId)).toEqual({ confirmed: 2 })
  })

  it('never exceeds the capacity when reservations race with registrations', async () => {
    const eventId = await makeEvent({ capacity: 5 })
    const guests = await people(20)
    await Promise.all(
      guests.map((userId, i) =>
        i % 2 === 0
          ? reserveSeat(db, { eventId, userId })
          : insertRegistration(db, { eventId, userId }),
      ),
    )
    expect((await countByStatus(eventId)).confirmed).toBe(5)
  })

  it('moves a waitlisted guest up when a seat has been freed', async () => {
    const eventId = await makeEvent({ capacity: 1 })
    const [a, b] = (await people(2)) as [string, string]
    await insertRegistration(db, { eventId, userId: a })
    await insertRegistration(db, { eventId, userId: b })
    expect(await reserveSeat(db, { eventId, userId: b })).toBe(false)
    await db.update(registration).set({ status: 'cancelled' }).where(eq(registration.userId, a))
    expect(await reserveSeat(db, { eventId, userId: b })).toBe(true)
    expect(await reserveSeat(db, { eventId, userId: b })).toBe(false)
  })
})
