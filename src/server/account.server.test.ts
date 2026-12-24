import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Db } from '#/db'
import {
  book,
  club,
  clubMember,
  clubPost,
  conversation,
  event,
  message,
  notification,
  registration,
  session,
  swapListing,
  swapRequest,
  user,
} from '#/db/schema'
import { createTestDb } from '#/test/d1'
import { DELETED_NAME, deleteAccount, exportAccount } from './account.server'

let db: Db
let close: () => Promise<void>

beforeAll(async () => {
  ;({ db, close } = await createTestDb())
})
afterAll(() => close())

const DAY = 86_400_000
let counter = 0
async function person(image: string | null = null): Promise<string> {
  const id = `user-${++counter}`
  await db.insert(user).values({ id, name: id, email: `${id}@test.invalid`, image, bio: 'hi' })
  return id
}
async function makeEvent(hostId: string, startsIn: number): Promise<string> {
  const id = `event-${++counter}`
  await db.insert(event).values({
    id,
    hostId,
    slug: id,
    title: id,
    startsAt: new Date(Date.now() + startsIn),
    timezone: 'Asia/Ho_Chi_Minh',
  })
  return id
}
const statusOf = async (eventId: string) =>
  (await db.select().from(event).where(eq(event.id, eventId)))[0]?.status

describe('deleteAccount', () => {
  it('strips the profile, frees the email and signs the account out', async () => {
    const id = await person('/api/media/avatars/11111111-1111-1111-1111-111111111111')
    await db.insert(session).values({
      id: `s-${id}`,
      token: `t-${id}`,
      userId: id,
      expiresAt: new Date(Date.now() + DAY),
    })
    const result = await deleteAccount(db, id)
    expect(result).toEqual({ mediaKeys: ['avatars/11111111-1111-1111-1111-111111111111'] })
    const [row] = await db.select().from(user).where(eq(user.id, id))
    expect(row?.name).toBe(DELETED_NAME)
    expect(row?.email).toBe(`deleted-${id}@deleted.invalid`)
    expect(row?.image).toBeNull()
    expect(row?.bio).toBeNull()
    expect(row?.deletedAt).not.toBeNull()
    expect(await db.select().from(session).where(eq(session.userId, id))).toHaveLength(0)
    // The same address can sign up again as a new account.
    await db.insert(user).values({ id: `${id}-again`, name: 'again', email: `${id}@test.invalid` })
    expect(await deleteAccount(db, id)).toBe(false)
  })

  it('cancels upcoming hosted events, tells guests, and keeps past ones', async () => {
    const [host, guest] = [await person(), await person()]
    const future = await makeEvent(host, DAY)
    const past = await makeEvent(host, -DAY)
    await db.insert(registration).values({ eventId: future, userId: guest, status: 'confirmed' })
    await deleteAccount(db, host)
    expect(await statusOf(future)).toBe('cancelled')
    expect(await statusOf(past)).toBe('published')
    const told = await db.select().from(notification).where(eq(notification.userId, guest))
    expect(told.map((n) => n.type)).toEqual(['event_cancelled'])
  })

  it('gives up places at upcoming events but keeps past attendance', async () => {
    const [host, guest] = [await person(), await person()]
    const future = await makeEvent(host, DAY)
    const past = await makeEvent(host, -DAY)
    await db.insert(registration).values([
      { eventId: future, userId: guest, status: 'confirmed' },
      { eventId: past, userId: guest, status: 'confirmed' },
    ])
    await deleteAccount(db, guest)
    const rows = await db.select().from(registration).where(eq(registration.userId, guest))
    expect(rows.find((r) => r.eventId === future)?.status).toBe('cancelled')
    expect(rows.find((r) => r.eventId === past)?.status).toBe('confirmed')
  })

  it('hands an owned club to another member, or deletes an empty one', async () => {
    const [owner, member] = [await person(), await person()]
    const [shared] = await db
      .insert(club)
      .values({ ownerId: owner, slug: `c-${++counter}`, name: 'Shared' })
      .returning({ id: club.id })
    const [solo] = await db
      .insert(club)
      .values({ ownerId: owner, slug: `c-${++counter}`, name: 'Solo' })
      .returning({ id: club.id })
    const sharedId = shared?.id as string
    const soloId = solo?.id as string
    await db.insert(clubMember).values([
      { clubId: sharedId, userId: owner, role: 'manager' },
      { clubId: sharedId, userId: member, role: 'member' },
      { clubId: soloId, userId: owner, role: 'manager' },
    ])
    await db.insert(clubPost).values({ clubId: sharedId, authorId: owner, body: 'post' })
    // Someone still asking to join is no member: the club never passes to them, however
    // early they asked.
    const [waiting] = await db
      .insert(club)
      .values({ ownerId: owner, slug: `c-${++counter}`, name: 'Waiting' })
      .returning({ id: club.id })
    const waitingId = waiting?.id as string
    await db.insert(clubMember).values([
      { clubId: waitingId, userId: owner, role: 'manager' },
      { clubId: waitingId, userId: await person(), role: 'member', status: 'pending' },
    ])
    await deleteAccount(db, owner)
    expect(await db.select().from(club).where(eq(club.id, waitingId))).toHaveLength(0)
    const [kept] = await db.select().from(club).where(eq(club.id, sharedId))
    expect(kept?.ownerId).toBe(member)
    const [role] = await db.select().from(clubMember).where(eq(clubMember.clubId, sharedId))
    expect(role).toMatchObject({ userId: member, role: 'manager' })
    expect(await db.select().from(club).where(eq(club.id, soloId))).toHaveLength(0)
    expect(await db.select().from(clubPost).where(eq(clubPost.clubId, sharedId))).toHaveLength(0)
  })

  it('deletes the messages they sent and leaves other people’s', async () => {
    const [a, b] = [await person(), await person()]
    const [chat] = await db
      .insert(conversation)
      .values({ kind: 'group' })
      .returning({ id: conversation.id })
    const conversationId = chat?.id as string
    await db.insert(message).values([
      { conversationId, senderId: a, body: 'from a' },
      { conversationId, senderId: b, body: 'from b' },
    ])
    await deleteAccount(db, a)
    const left = await db.select().from(message).where(eq(message.conversationId, conversationId))
    expect(left.map((m) => m.body)).toEqual(['from b'])
  })
})

describe('exportAccount', () => {
  it('returns the person’s own data and nothing for a missing account', async () => {
    const [host, guest] = [await person(), await person()]
    const eventId = await makeEvent(host, DAY)
    await db.insert(registration).values({ eventId, userId: guest, status: 'pending' })
    const data = await exportAccount(db, guest)
    expect(data?.profile.email).toBe(`${guest}@test.invalid`)
    expect(data?.registrations).toHaveLength(1)
    expect(data?.registrations[0]?.status).toBe('pending')
    expect(data?.eventsHosted).toHaveLength(0)
    expect((await exportAccount(db, host))?.eventsHosted).toHaveLength(1)
    expect(await exportAccount(db, 'nobody')).toBeNull()
  })
  it('includes the swap listings a person made and the books they asked for', async () => {
    const [owner, asker] = [await person(), await person()]
    const bookId = `book-${++counter}`
    await db.insert(book).values({
      id: bookId,
      slug: bookId,
      title: 'Lent book',
      author: 'A',
      genre: 'world',
      pages: 100,
    })
    const [listing] = await db
      .insert(swapListing)
      .values({ ownerId: owner, bookId, kind: 'lend' })
      .returning({ id: swapListing.id })
    await db.insert(swapRequest).values({ listingId: listing?.id as string, userId: asker })
    expect((await exportAccount(db, owner))?.swapListings).toMatchObject([{ book: 'Lent book' }])
    expect((await exportAccount(db, owner))?.swapRequests).toEqual([])
    expect((await exportAccount(db, asker))?.swapRequests).toMatchObject([
      { book: 'Lent book', kind: 'lend', status: 'pending' },
    ])
  })
})
