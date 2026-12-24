import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from '#/db'
import { club, clubMember, event, registration, ticketType, user } from '#/db/schema'
import { createTestDb } from '#/test/d1'
import {
  blastEmailOf,
  checkInByScan,
  confirmRegistration,
  insertInvitedGuest,
  inviteAccount,
  invitesSent,
  isClubAdmin,
  receiptKeyFor,
  sendEmails,
} from './manage.server'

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

async function makeEvent(capacity: number | null): Promise<{ id: string; pair: string }> {
  const hostId = await person()
  const id = `event-${++counter}`
  await db.insert(event).values({
    id,
    hostId,
    slug: id,
    title: id,
    startsAt: new Date(Date.now() + 86_400_000),
    capacity,
  })
  const pair = `${id}-pair`
  await db.insert(ticketType).values({ id: pair, eventId: id, name: 'Pair', groupSize: 2 })
  return { id, pair }
}

async function guest(
  eventId: string,
  status: 'pending' | 'confirmed' | 'waitlisted' | 'cancelled',
  extra: { ticketTypeId?: string; quantity?: number; token?: string } = {},
): Promise<string> {
  const id = `reg-${++counter}`
  await db.insert(registration).values({
    id,
    eventId,
    userId: await person(),
    status,
    ticketTypeId: extra.ticketTypeId ?? null,
    quantity: extra.quantity ?? 1,
    ticketToken: extra.token ?? `${String(counter).padStart(6, '0')}${'f'.repeat(26)}`,
  })
  return id
}

const statusOf = async (id: string) =>
  (await db.select().from(registration).where(eq(registration.id, id)))[0]

describe('confirmRegistration', () => {
  it('confirms while every seat of the registration fits', async () => {
    const target = await makeEvent(3)
    await guest(target.id, 'confirmed')
    const pair = await guest(target.id, 'pending', { ticketTypeId: target.pair })
    expect(await confirmRegistration(db, { eventId: target.id, registrationId: pair })).toBe(true)
    expect((await statusOf(pair))?.status).toBe('confirmed')
  })
  it('refuses a pair when one seat is left', async () => {
    const target = await makeEvent(2)
    await guest(target.id, 'confirmed')
    const pair = await guest(target.id, 'waitlisted', { ticketTypeId: target.pair })
    const single = await guest(target.id, 'pending')
    expect(await confirmRegistration(db, { eventId: target.id, registrationId: pair })).toBe(false)
    expect((await statusOf(pair))?.status).toBe('waitlisted')
    expect(await confirmRegistration(db, { eventId: target.id, registrationId: single })).toBe(true)
  })
  it('never overfills when two approvals race', async () => {
    const target = await makeEvent(1)
    const a = await guest(target.id, 'pending')
    const b = await guest(target.id, 'pending')
    const results = await Promise.all([
      confirmRegistration(db, { eventId: target.id, registrationId: a }),
      confirmRegistration(db, { eventId: target.id, registrationId: b }),
    ])
    expect(results.filter(Boolean)).toHaveLength(1)
  })
  it('ignores a guest of another event, and unlimited events always fit', async () => {
    const one = await makeEvent(null)
    const other = await makeEvent(5)
    const reg = await guest(one.id, 'pending', { quantity: 40 })
    expect(await confirmRegistration(db, { eventId: other.id, registrationId: reg })).toBe(false)
    expect(await confirmRegistration(db, { eventId: one.id, registrationId: reg })).toBe(true)
  })
})

describe('insertInvitedGuest', () => {
  const invite = (eventId: string, email: string, token: string) =>
    insertInvitedGuest(db, {
      eventId,
      name: 'Khách Mời',
      email,
      ticketTypeId: null,
      amountVnd: 50_000,
      token,
    })
  it('adds a confirmed guest with a ticket token, once per email', async () => {
    const target = await makeEvent(2)
    const added = await invite(target.id, 'a@test.invalid', 'tok-a')
    expect(added.ok).toBe(true)
    if (!added.ok) return
    const row = await statusOf(added.id)
    expect(row).toMatchObject({
      status: 'confirmed',
      userId: null,
      guestName: 'Khách Mời',
      guestEmail: 'a@test.invalid',
      ticketToken: 'tok-a',
      paymentState: 'none',
      paymentMethod: 'cash',
      amountVnd: 50_000,
      source: 'invite',
    })
    expect(await invite(target.id, 'a@test.invalid', 'tok-a2')).toEqual({
      ok: false,
      reason: 'already',
    })
  })
  it('refuses when the event is full, and re-invites a cancelled guest', async () => {
    const target = await makeEvent(1)
    const first = await invite(target.id, 'b@test.invalid', 'tok-b')
    expect(first.ok).toBe(true)
    expect(await invite(target.id, 'c@test.invalid', 'tok-c')).toEqual({
      ok: false,
      reason: 'full',
    })
    if (!first.ok) return
    await db.update(registration).set({ status: 'cancelled' }).where(eq(registration.id, first.id))
    const again = await invite(target.id, 'b@test.invalid', 'tok-b2')
    expect(again).toEqual({ ok: true, id: first.id })
    expect((await statusOf(first.id))?.ticketToken).toBe('tok-b2')
  })
})

describe('checkInByScan', () => {
  it('checks in by token, by ticket link and by short code, once', async () => {
    const target = await makeEvent(10)
    const token = 'abc123'.padEnd(32, '0')
    const reg = await guest(target.id, 'confirmed', { token })
    const first = await checkInByScan(db, { eventId: target.id, raw: token, now: 1000 })
    expect(first).toEqual({ result: 'ok', registrationId: reg, checkedInAt: 1000 })
    expect((await statusOf(reg))?.checkedInAt?.getTime()).toBe(1000)
    for (const raw of [`https://x.test/t/${token}`, 'LG-ABC123']) {
      expect(await checkInByScan(db, { eventId: target.id, raw, now: 2000 })).toEqual({
        result: 'already',
        registrationId: reg,
        checkedInAt: 1000,
      })
    }
  })
  it('does not check in a ticket of another event, or one without a seat', async () => {
    const target = await makeEvent(10)
    const other = await makeEvent(10)
    const token = 'def456'.padEnd(32, '0')
    await guest(other.id, 'confirmed', { token })
    expect(await checkInByScan(db, { eventId: target.id, raw: token })).toEqual({
      result: 'notFound',
    })
    const waiting = await guest(target.id, 'waitlisted', { token: 'aaa111'.padEnd(32, '1') })
    expect(await checkInByScan(db, { eventId: target.id, raw: 'LG-AAA111' })).toEqual({
      result: 'notConfirmed',
      registrationId: waiting,
      status: 'waitlisted',
    })
    expect((await statusOf(waiting))?.checkedInAt).toBeNull()
  })
  it('refuses unreadable input and short codes two tickets share', async () => {
    const target = await makeEvent(10)
    await guest(target.id, 'confirmed', { token: 'bbb222'.padEnd(32, '1') })
    await guest(target.id, 'confirmed', { token: 'bbb222'.padEnd(32, '2') })
    expect(await checkInByScan(db, { eventId: target.id, raw: 'hello world' })).toEqual({
      result: 'unreadable',
    })
    expect(await checkInByScan(db, { eventId: target.id, raw: 'LG-BBB222' })).toEqual({
      result: 'ambiguous',
    })
  })
})

describe('isClubAdmin', () => {
  it('is true for the owner and active managers only', async () => {
    const owner = await person()
    const manager = await person()
    const member = await person()
    const pending = await person()
    await db.insert(club).values({ id: 'club-1', ownerId: owner, slug: 'club-1', name: 'Club' })
    await db.insert(clubMember).values({ clubId: 'club-1', userId: manager, role: 'manager' })
    await db.insert(clubMember).values({ clubId: 'club-1', userId: member, role: 'member' })
    await db
      .insert(clubMember)
      .values({ clubId: 'club-1', userId: pending, role: 'manager', status: 'pending' })
    expect(await isClubAdmin(db, owner, 'club-1')).toBe(true)
    expect(await isClubAdmin(db, manager, 'club-1')).toBe(true)
    expect(await isClubAdmin(db, member, 'club-1')).toBe(false)
    expect(await isClubAdmin(db, pending, 'club-1')).toBe(false)
    expect(await isClubAdmin(db, owner, 'club-missing')).toBe(false)
  })
})

describe('sendEmails', () => {
  const messages = Array.from({ length: 230 }, (_, i) => ({
    to: `p${i}@test.invalid`,
    subject: 's',
    text: 't',
  }))
  it('hands each message to the fallback without a key', async () => {
    const seen: string[] = []
    const sent = await sendEmails(messages.slice(0, 3), {
      fallback: async (message) => {
        if (message.to === 'p1@test.invalid') throw new Error('down')
        seen.push(message.to)
      },
    })
    expect(sent).toBe(2)
    expect(seen).toEqual(['p0@test.invalid', 'p2@test.invalid'])
  })
  it('sends in batches of 100 with a key and skips a failed batch', async () => {
    const sizes: number[] = []
    const sent = await sendEmails(messages, {
      apiKey: 'key',
      from: 'Ligma <a@b.c>',
      fallback: async () => {
        throw new Error('not used')
      },
      fetcher: (async (_url: unknown, init?: RequestInit) => {
        const batch = JSON.parse(String(init?.body)) as { from: string }[]
        sizes.push(batch.length)
        expect(batch[0]?.from).toBe('Ligma <a@b.c>')
        return new Response('{}', { status: sizes.length === 2 ? 500 : 200 })
      }) as typeof fetch,
    })
    expect(sizes).toEqual([100, 100, 30])
    expect(sent).toBe(130)
  })
})

describe('inviteAccount', () => {
  const invite = (eventId: string, userId: string, ticketTypeId: string | null = null) =>
    inviteAccount(db, {
      eventId,
      userId,
      ticketTypeId,
      amountVnd: 0,
      token: `${String(++counter).padStart(6, '0')}${'e'.repeat(26)}`,
    })
  const rowOf = async (eventId: string, userId: string) =>
    (await db.select().from(registration).where(eq(registration.eventId, eventId))).find(
      (row) => row.userId === userId,
    )

  it('gives a confirmed place marked as an invitation', async () => {
    const target = await makeEvent(2)
    const who = await person()
    expect(await invite(target.id, who)).toEqual({ ok: true })
    expect(await rowOf(target.id, who)).toMatchObject({ status: 'confirmed', source: 'invite' })
    expect(await invite(target.id, who)).toEqual({ ok: false, reason: 'already' })
    expect(await invitesSent(db, target.id)).toBe(1)
  })
  it('counts every seat of the ticket, so a pair cannot overfill', async () => {
    const target = await makeEvent(2)
    await guest(target.id, 'confirmed')
    const who = await person()
    expect(await invite(target.id, who, target.pair)).toEqual({ ok: false, reason: 'full' })
    expect(await rowOf(target.id, who)).toBeUndefined()
    expect(await invite(target.id, who)).toEqual({ ok: true })
  })
  it('gives the last seat once when two invitations race', async () => {
    const target = await makeEvent(1)
    const [a, b] = [await person(), await person()]
    const results = await Promise.all([invite(target.id, a), invite(target.id, b)])
    expect(results.filter((result) => result.ok)).toHaveLength(1)
  })
  it('confirms someone waiting as they registered', async () => {
    const target = await makeEvent(4)
    const id = await guest(target.id, 'pending', { ticketTypeId: target.pair, quantity: 1 })
    await db
      .update(registration)
      .set({ paymentState: 'receipt', amountVnd: 90_000, source: 'club' })
      .where(eq(registration.id, id))
    const row = await statusOf(id)
    expect(await invite(target.id, row?.userId ?? '')).toEqual({ ok: true })
    expect(await statusOf(id)).toMatchObject({
      status: 'confirmed',
      ticketTypeId: target.pair,
      paymentState: 'receipt',
      amountVnd: 90_000,
      source: 'club',
    })
  })
  it('does not confirm a waiting pair that no longer fits', async () => {
    const target = await makeEvent(2)
    await guest(target.id, 'confirmed')
    const id = await guest(target.id, 'waitlisted', { ticketTypeId: target.pair })
    const row = await statusOf(id)
    expect(await invite(target.id, row?.userId ?? '')).toEqual({ ok: false, reason: 'full' })
    expect((await statusOf(id))?.status).toBe('waitlisted')
  })
  it('leaves someone who cancelled or was declined alone', async () => {
    const target = await makeEvent(null)
    const id = await guest(target.id, 'cancelled')
    const row = await statusOf(id)
    expect(await invite(target.id, row?.userId ?? '')).toEqual({ ok: false, reason: 'declined' })
    expect((await statusOf(id))?.status).toBe('cancelled')
  })
})

describe('blastEmailOf', () => {
  const account = {
    userId: 'u1',
    email: 'reader@test.invalid',
    emailNotifications: true,
    suspendedAt: null,
    deletedAt: null,
    guestEmail: null,
    source: 'invite',
  }
  const visitor = { ...account, userId: null, email: null, guestEmail: 'guest@test.invalid' }
  it('emails an account unless it opted out or is gone', () => {
    expect(blastEmailOf(account)).toBe('reader@test.invalid')
    expect(blastEmailOf({ ...account, emailNotifications: false })).toBeNull()
    expect(blastEmailOf({ ...account, suspendedAt: new Date() })).toBeNull()
    expect(blastEmailOf({ ...account, deletedAt: new Date() })).toBeNull()
  })
  it('emails a guest who registered themselves, never an address the host typed', () => {
    expect(blastEmailOf({ ...visitor, source: 'link' })).toBe('guest@test.invalid')
    expect(blastEmailOf({ ...visitor, source: null })).toBe('guest@test.invalid')
    expect(blastEmailOf({ ...visitor, source: 'invite' })).toBeNull()
  })
})

describe('invitesSent', () => {
  it('counts invitations of the event, cancelled ones included', async () => {
    const target = await makeEvent(null)
    const other = await makeEvent(null)
    const add = (eventId: string, email: string) =>
      insertInvitedGuest(db, {
        eventId,
        name: 'Guest',
        email,
        ticketTypeId: null,
        amountVnd: 0,
        token: `${String(++counter).padStart(6, '0')}${'d'.repeat(26)}`,
      })
    const first = await add(target.id, 'one@test.invalid')
    await add(target.id, 'two@test.invalid')
    await add(other.id, 'one@test.invalid')
    await guest(target.id, 'confirmed')
    if (first.ok) {
      await db
        .update(registration)
        .set({ status: 'cancelled' })
        .where(eq(registration.id, first.id))
    }
    expect(await invitesSent(db, target.id)).toBe(2)
  })
})

describe('receiptKeyFor', () => {
  it('gives the key to the host only, and only through the right event', async () => {
    const target = await makeEvent(null)
    const other = await makeEvent(null)
    const registrationId = await guest(target.id, 'confirmed')
    const receiptKey = 'receipts/00000000-0000-4000-8000-000000000000'
    await db.update(registration).set({ receiptKey }).where(eq(registration.id, registrationId))
    const hostOf = async (id: string) =>
      (await db.select().from(event).where(eq(event.id, id)))[0]?.hostId ?? ''
    const [host, stranger] = [await hostOf(target.id), await hostOf(other.id)]
    const ask = (userId: string, eventId: string) =>
      receiptKeyFor(db, { userId, eventId, registrationId })
    expect(await ask(host, target.id)).toBe(receiptKey)
    expect(await ask(stranger, target.id)).toBeNull()
    expect(await ask(stranger, other.id)).toBeNull()
  })
})
