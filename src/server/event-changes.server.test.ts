import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from '#/db'
import { event, notification, registration, ticketType, user } from '#/db/schema'
import type { EventDraft } from '#/lib/event-form'
import { createTestDb } from '#/test/d1'
import {
  cancelEventRow,
  notifyGuests,
  saveTicketTypes,
  ticketsInUse,
  updateEventRow,
} from './event-changes.server'
import { createRegistration, insertRegistration } from './registration.server'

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

const draft = (changes: Partial<EventDraft> = {}): EventDraft => ({
  title: 'Reading night',
  startsAt: new Date('2030-01-10T11:00:00Z'),
  endsAt: null,
  timezone: 'Asia/Ho_Chi_Minh',
  locationName: 'Library',
  locationAddress: null,
  city: 'TP.HCM',
  format: 'silent',
  bookId: null,
  pageFrom: null,
  pageTo: null,
  onlineKind: null,
  onlineUrl: null,
  theme: 'oxblood',
  description: null,
  requiresApproval: false,
  waitlistEnabled: true,
  showGuests: true,
  priceVnd: 0,
  priceMaxVnd: 0,
  costBreakdown: [],
  bring: null,
  cancellationPolicy: null,
  capacity: 3,
  clubId: null,
  ...changes,
})

async function hostedEvent(guests: number) {
  const hostId = await person()
  const eventId = `event-${++counter}`
  await db.insert(event).values({ ...draft(), id: eventId, hostId, slug: eventId })
  const guestIds: string[] = []
  for (let i = 0; i < guests; i++) {
    const userId = await person()
    await insertRegistration(db, { eventId, userId })
    guestIds.push(userId)
  }
  return { hostId, eventId, guestIds }
}

describe('updateEventRow', () => {
  it('saves the edits of the host', async () => {
    const { hostId, eventId } = await hostedEvent(0)
    const result = await updateEventRow(db, {
      eventId,
      hostId,
      draft: draft({ title: 'New title', capacity: null, locationName: 'Cafe' }),
    })
    expect(result).toBe('ok')
    const [row] = await db.select().from(event).where(eq(event.id, eventId))
    expect(row).toMatchObject({ title: 'New title', capacity: null, locationName: 'Cafe' })
  })

  it('refuses a capacity below the guests already confirmed', async () => {
    const { hostId, eventId } = await hostedEvent(3)
    expect(await updateEventRow(db, { eventId, hostId, draft: draft({ capacity: 2 }) })).toBe(
      'belowConfirmed',
    )
    expect(await updateEventRow(db, { eventId, hostId, draft: draft({ capacity: 3 }) })).toBe('ok')
    const [row] = await db.select().from(event).where(eq(event.id, eventId))
    expect(row?.capacity).toBe(3)
  })

  it('refuses anyone but the host, and a cancelled event', async () => {
    const { hostId, eventId } = await hostedEvent(0)
    const stranger = await person()
    expect(await updateEventRow(db, { eventId, hostId: stranger, draft: draft() })).toBe(
      'notEditable',
    )
    await cancelEventRow(db, { eventId, hostId })
    expect(await updateEventRow(db, { eventId, hostId, draft: draft() })).toBe('notEditable')
    expect(await updateEventRow(db, { eventId: 'missing', hostId, draft: draft() })).toBe(
      'notEditable',
    )
  })
})

describe('cancelEventRow', () => {
  it('cancels once, for the host only, and stops new registrations', async () => {
    const { hostId, eventId } = await hostedEvent(1)
    const stranger = await person()
    expect(await cancelEventRow(db, { eventId, hostId: stranger })).toBe(false)
    expect(await cancelEventRow(db, { eventId, hostId })).toBe(true)
    expect(await cancelEventRow(db, { eventId, hostId })).toBe(false)
    expect(await insertRegistration(db, { eventId, userId: stranger })).toBeNull()
  })
})

describe('notifyGuests', () => {
  it('tells every guest who still holds a registration, and nobody else', async () => {
    const { hostId, eventId, guestIds } = await hostedEvent(20)
    const [left] = guestIds as [string]
    await db.update(registration).set({ status: 'cancelled' }).where(eq(registration.userId, left))
    const told = await notifyGuests(db, { eventId, type: 'event_cancelled', actorId: hostId })
    expect(told).toBe(19)
    const rows = await db.select().from(notification).where(eq(notification.eventId, eventId))
    expect(rows).toHaveLength(19)
    expect(rows.every((row) => row.type === 'event_cancelled' && row.actorId === hostId)).toBe(true)
    expect(rows.some((row) => row.userId === left || row.userId === hostId)).toBe(false)
  })
})

describe('saveTicketTypes', () => {
  const list = (eventId: string) =>
    db
      .select({ id: ticketType.id, name: ticketType.name, priceVnd: ticketType.priceVnd })
      .from(ticketType)
      .where(eq(ticketType.eventId, eventId))
      .orderBy(ticketType.position)

  it('inserts, updates in place and removes unused types', async () => {
    const { eventId } = await hostedEvent(0)
    await saveTicketTypes(db, {
      eventId,
      tickets: [
        { id: null, name: 'Seat', priceVnd: 0, groupSize: 1 },
        { id: null, name: 'Pair', priceVnd: 90_000, groupSize: 2 },
      ],
    })
    const [seat, pair] = await list(eventId)
    expect([seat?.name, pair?.name]).toEqual(['Seat', 'Pair'])
    const result = await saveTicketTypes(db, {
      eventId,
      replace: true,
      tickets: [{ id: pair?.id ?? null, name: 'Duo', priceVnd: 80_000, groupSize: 2 }],
    })
    expect(result).toBe('ok')
    expect(await list(eventId)).toEqual([{ id: pair?.id, name: 'Duo', priceVnd: 80_000 }])
  })

  it('refuses to remove a type a guest still holds', async () => {
    const { eventId } = await hostedEvent(0)
    await saveTicketTypes(db, {
      eventId,
      tickets: [{ id: null, name: 'Seat', priceVnd: 0, groupSize: 1 }],
    })
    const [seat] = await list(eventId)
    await createRegistration(db, { eventId, userId: await person(), ticketTypeId: seat?.id })
    const result = await saveTicketTypes(db, {
      eventId,
      replace: true,
      tickets: [{ id: null, name: 'New', priceVnd: 0, groupSize: 1 }],
    })
    expect(result).toBe('ticketInUse')
    expect((await list(eventId)).map((row) => row.name)).toEqual(['Seat'])
  })

  it('refuses to change the group size of a type a guest holds, and writes nothing', async () => {
    const { eventId } = await hostedEvent(0)
    await saveTicketTypes(db, {
      eventId,
      tickets: [
        { id: null, name: 'Seat', priceVnd: 0, groupSize: 1 },
        { id: null, name: 'Spare', priceVnd: 0, groupSize: 1 },
      ],
    })
    const [seat, spare] = await list(eventId)
    await createRegistration(db, { eventId, userId: await person(), ticketTypeId: seat?.id })
    const resized = {
      eventId,
      tickets: [
        { id: spare?.id ?? null, name: 'Renamed', priceVnd: 0, groupSize: 1 },
        { id: seat?.id ?? null, name: 'Seat', priceVnd: 0, groupSize: 2 },
      ],
    }
    expect(await ticketsInUse(db, resized)).toBe(true)
    expect(await saveTicketTypes(db, { ...resized, replace: true })).toBe('ticketInUse')
    expect((await list(eventId)).map((row) => row.name)).toEqual(['Seat', 'Spare'])
    // A type nobody holds may change size, and a held one may change name and price.
    const allowed = {
      eventId,
      tickets: [
        { id: seat?.id ?? null, name: 'Chair', priceVnd: 10_000, groupSize: 1 },
        { id: spare?.id ?? null, name: 'Pair', priceVnd: 0, groupSize: 2 },
      ],
    }
    expect(await ticketsInUse(db, allowed)).toBe(false)
    expect(await saveTicketTypes(db, { ...allowed, replace: true })).toBe('ok')
    expect((await list(eventId)).map((row) => row.name)).toEqual(['Chair', 'Pair'])
  })
})
