import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from '#/db'
import { event, registration, ticketType, user } from '#/db/schema'
import { createTestDb } from '#/test/d1'
import {
  cancelRegistrationRow,
  confirmWaitingGuest,
  createRegistration,
  insertRegistration,
  promoteWaitlist,
  reserveSeat,
} from './registration.server'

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
    waitlistEnabled?: boolean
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
    waitlistEnabled: options.waitlistEnabled ?? true,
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

async function pairTicket(eventId: string): Promise<string> {
  const id = `ticket-${++counter}`
  await db.insert(ticketType).values({ id, eventId, name: 'Pair', priceVnd: 90_000, groupSize: 2 })
  return id
}

describe('createRegistration', () => {
  it('counts seats, not rows: quantities and pair tickets', async () => {
    const eventId = await makeEvent({ capacity: 5 })
    const pair = await pairTicket(eventId)
    const [a, b, c] = (await people(3)) as [string, string, string]
    const first = await createRegistration(db, { eventId, userId: a, quantity: 3 })
    expect(first?.status).toBe('confirmed')
    // Two seats are left: a pair fits, and then a single seat does not.
    expect((await createRegistration(db, { eventId, userId: b, ticketTypeId: pair }))?.status).toBe(
      'confirmed',
    )
    expect((await createRegistration(db, { eventId, userId: c }))?.status).toBe('waitlisted')
  })

  it('waitlists a party that does not fit even while a seat is free', async () => {
    const eventId = await makeEvent({ capacity: 2 })
    const [a, b] = (await people(2)) as [string, string]
    await createRegistration(db, { eventId, userId: a })
    expect((await createRegistration(db, { eventId, userId: b, quantity: 2 }))?.status).toBe(
      'waitlisted',
    )
  })

  it('turns people away when full and the event keeps no waitlist', async () => {
    const eventId = await makeEvent({ capacity: 1, waitlistEnabled: false })
    const [a, b] = (await people(2)) as [string, string]
    expect((await createRegistration(db, { eventId, userId: a }))?.status).toBe('confirmed')
    expect(await createRegistration(db, { eventId, userId: b })).toBeNull()
    expect(await countByStatus(eventId)).toEqual({ confirmed: 1 })
  })

  it('registers guests without an account once per email, with their own tokens', async () => {
    const eventId = await makeEvent({ capacity: 10 })
    const guest = { name: 'Khách', email: 'khach@test.invalid' }
    const first = await createRegistration(db, {
      eventId,
      guest,
      amountVnd: 40_000,
      paymentState: 'receipt',
      paymentMethod: 'qr',
      receiptKey: 'photos/x',
      source: 'zalo',
    })
    expect(first?.status).toBe('confirmed')
    expect(first?.ticketToken).toMatch(/^[0-9a-f]{32}$/)
    expect(await createRegistration(db, { eventId, guest })).toBeNull()
    const other = await createRegistration(db, {
      eventId,
      guest: { name: 'Khác', email: 'khac@test.invalid' },
    })
    expect(other?.ticketToken).not.toBe(first?.ticketToken)
    const [row] = await db
      .select()
      .from(registration)
      .where(eq(registration.id, first?.id ?? ''))
    expect(row).toMatchObject({
      userId: null,
      guestName: 'Khách',
      guestEmail: 'khach@test.invalid',
      amountVnd: 40_000,
      paymentState: 'receipt',
      source: 'zalo',
    })
    expect(await createRegistration(db, { eventId })).toBeNull()
  })

  it('never oversells when parties of different sizes register at once', async () => {
    const eventId = await makeEvent({ capacity: 9 })
    const guests = await people(20)
    await Promise.all(
      guests.map((userId, i) => createRegistration(db, { eventId, userId, quantity: (i % 3) + 1 })),
    )
    const rows = await db
      .select({ status: registration.status, quantity: registration.quantity })
      .from(registration)
      .where(eq(registration.eventId, eventId))
    const seats = rows
      .filter((row) => row.status === 'confirmed')
      .reduce((sum, row) => sum + row.quantity, 0)
    expect(seats).toBeLessThanOrEqual(9)
    expect(rows).toHaveLength(20)
  })
})

describe('promoteWaitlist', () => {
  async function fullEvent(capacity: number, waiting: number) {
    const eventId = await makeEvent({ capacity })
    const guests = await people(capacity + waiting)
    const rows = []
    let at = Date.now() - 100_000
    for (const userId of guests) {
      rows.push(await createRegistration(db, { eventId, userId, now: new Date(at++) }))
    }
    return { eventId, guests, ids: rows.map((row) => row?.id ?? '') }
  }

  it('moves the oldest waiting guest up when a confirmed guest cancels', async () => {
    const { eventId, guests, ids } = await fullEvent(2, 2)
    expect(await promoteWaitlist(db, { eventId })).toEqual([])
    expect(await cancelRegistrationRow(db, { id: ids[0] as string, from: 'confirmed' })).toBe(true)
    // A second cancel of the same row changes nothing.
    expect(await cancelRegistrationRow(db, { id: ids[0] as string, from: 'confirmed' })).toBe(false)
    const promoted = await promoteWaitlist(db, { eventId })
    expect(promoted.map((guest) => guest.userId)).toEqual([guests[2]])
    expect(await countByStatus(eventId)).toEqual({ cancelled: 1, confirmed: 2, waitlisted: 1 })
  })

  it('fills every freed seat, and promotes each person once under concurrent calls', async () => {
    const { eventId, ids } = await fullEvent(3, 4)
    await cancelRegistrationRow(db, { id: ids[0] as string, from: 'confirmed' })
    await cancelRegistrationRow(db, { id: ids[1] as string, from: 'confirmed' })
    const results = await Promise.all([
      promoteWaitlist(db, { eventId }),
      promoteWaitlist(db, { eventId }),
      promoteWaitlist(db, { eventId }),
    ])
    expect(results.flat()).toHaveLength(2)
    expect(new Set(results.flat().map((guest) => guest.id)).size).toBe(2)
    expect(await countByStatus(eventId)).toEqual({ cancelled: 2, confirmed: 3, waitlisted: 2 })
  })

  it('holds the queue behind a waiting pair that does not fit', async () => {
    const eventId = await makeEvent({ capacity: 2 })
    const pair = await pairTicket(eventId)
    const [a, b, c, d] = (await people(4)) as [string, string, string, string]
    const at = Date.now() - 50_000
    const first = await createRegistration(db, { eventId, userId: a, now: new Date(at) })
    await createRegistration(db, { eventId, userId: b, now: new Date(at + 1) })
    await createRegistration(db, { eventId, userId: c, ticketTypeId: pair, now: new Date(at + 2) })
    await createRegistration(db, { eventId, userId: d, now: new Date(at + 3) })
    await cancelRegistrationRow(db, { id: first?.id ?? '', from: 'confirmed' })
    expect(await promoteWaitlist(db, { eventId })).toEqual([])
  })

  it('does nothing when the event keeps no waitlist or is over', async () => {
    const { eventId, ids } = await fullEvent(1, 1)
    await cancelRegistrationRow(db, { id: ids[0] as string, from: 'confirmed' })
    await db.update(event).set({ waitlistEnabled: false }).where(eq(event.id, eventId))
    expect(await promoteWaitlist(db, { eventId })).toEqual([])
    await db.update(event).set({ waitlistEnabled: true }).where(eq(event.id, eventId))
    const later = new Date(Date.now() + 3 * 86_400_000)
    expect(await promoteWaitlist(db, { eventId, now: later })).toEqual([])
    expect(await promoteWaitlist(db, { eventId })).toHaveLength(1)
  })
})
