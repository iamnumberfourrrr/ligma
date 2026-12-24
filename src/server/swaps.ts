import { createServerFn } from '@tanstack/react-start'
import { and, asc, eq, isNull, ne, or, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import { CITIES } from '#/lib/catalog'
import { POINTS } from '#/lib/plans'
import type { BookVM, PersonVM, SwapRowVM } from '#/lib/view-models'
import { currentUser, requireUser } from './auth.server'
import { bookColumns, listed } from './catalogue.server'
import { upcoming } from './event-queries.server'
import { blockedAmong } from './moderation.server'
import { notifyText } from './notify.server'
import { awardBadge, awardPointsCapped } from './points.server'
import { limitReading } from './shelf.server'
import { LEND_DAYS, requestedBy, swapRows } from './swaps.server'

const { swapListing, swapRequest, book, user, event, shelfEntry } = schema

const KINDS = ['lend', 'swap', 'give'] as const
type Kind = (typeof KINDS)[number]
const short = (value: unknown, max: number) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
const idOf = (value: unknown) => String(value ?? '').slice(0, 64)

const SWAP_LINK = '/discover?tab=swap'
const ASK: Record<Kind, string> = { lend: 'mượn', swap: 'đổi', give: 'nhận' }
const OFFER: Record<Kind, string> = { lend: 'cho mượn', swap: 'đổi', give: 'tặng' }
const ACCEPTED: Record<Kind, string> = {
  lend: 'cho bạn mượn',
  swap: 'đổi',
  give: 'tặng bạn',
}

export type SwapLists = {
  /** The viewer's own listings, whatever their state. */
  mine: SwapRowVM[]
  /** Other people's listings the viewer asked for. */
  requested: SwapRowVM[]
  /** Open listings of other people the viewer has not asked for. */
  available: SwapRowVM[]
}

/** swapRows joins `user` as the owner: a suspended owner's listings are not offered. */
const ownerActive = isNull(user.suspendedAt)

/** Everything the Swap tab lists. The kind and city chips filter `available` in the browser. */
export const listSwaps = createServerFn({ method: 'GET' }).handler(async (): Promise<SwapLists> => {
  const me = await currentUser()
  if (!me) {
    return {
      mine: [],
      requested: [],
      available: await swapRows(and(eq(swapListing.status, 'open'), ownerActive), null),
    }
  }
  const [mine, requested, available] = await Promise.all([
    swapRows(eq(swapListing.ownerId, me.id), me.id),
    swapRows(and(ne(swapListing.ownerId, me.id), requestedBy(me.id)), me.id),
    swapRows(
      and(
        eq(swapListing.status, 'open'),
        ne(swapListing.ownerId, me.id),
        ownerActive,
        sql`not ${requestedBy(me.id)}`,
      ),
      me.id,
    ),
  ])
  return { mine, requested, available }
})

export type SwapDetail = SwapRowVM & {
  bookId: string
  owner: PersonVM
  note: string | null
  pickup: { slug: string; title: string; startsAt: Date; timezone: string } | null
  isMine: boolean
  /** For the owner: the people waiting for an answer, oldest first. */
  requests: { user: PersonVM; at: Date }[]
  /** For the owner of a lent book: who has it. */
  borrower: PersonVM | null
}

/** One listing for its sheet, or null when it is gone. */
export const getSwap = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => ({ id: idOf(input.id) }))
  .handler(async ({ data }): Promise<SwapDetail | null> => {
    const me = await currentUser()
    const db = getDb()
    const [row] = await swapRows(eq(swapListing.id, data.id), me?.id ?? null, db, 1)
    if (!row) return null
    const [extra] = await db
      .select({
        bookId: swapListing.bookId,
        note: swapListing.note,
        borrowerId: swapListing.borrowerId,
        ownerHue: user.avatarHue,
        ownerImage: user.image,
        pickupSlug: event.slug,
        pickupTitle: event.title,
        pickupStartsAt: event.startsAt,
        pickupTimezone: event.timezone,
        pickupStatus: event.status,
      })
      .from(swapListing)
      .innerJoin(user, eq(user.id, swapListing.ownerId))
      .leftJoin(event, eq(event.id, swapListing.pickupEventId))
      .where(eq(swapListing.id, data.id))
      .limit(1)
    if (!extra) return null
    const isMine = me?.id === row.ownerId
    const requests = isMine
      ? await db
          .select({
            id: user.id,
            name: user.name,
            hue: user.avatarHue,
            image: user.image,
            at: swapRequest.createdAt,
          })
          .from(swapRequest)
          .innerJoin(user, eq(user.id, swapRequest.userId))
          .where(and(eq(swapRequest.listingId, data.id), eq(swapRequest.status, 'pending')))
          .orderBy(asc(swapRequest.createdAt))
          .limit(50)
      : []
    const { ownerId, ...vm } = row
    return {
      ...vm,
      bookId: extra.bookId,
      owner: { id: ownerId, name: row.ownerName, hue: extra.ownerHue, image: extra.ownerImage },
      note: extra.note,
      pickup:
        extra.pickupSlug &&
        extra.pickupTitle &&
        extra.pickupStartsAt &&
        extra.pickupStatus === 'published'
          ? {
              slug: extra.pickupSlug,
              title: extra.pickupTitle,
              startsAt: extra.pickupStartsAt,
              timezone: extra.pickupTimezone ?? 'Asia/Ho_Chi_Minh',
            }
          : null,
      isMine,
      requests: requests.map(({ at, ...person }) => ({ user: person, at })),
      borrower:
        isMine && extra.borrowerId && row.borrowerName
          ? { id: extra.borrowerId, name: row.borrowerName }
          : null,
    }
  })

async function openListing(id: string) {
  const [row] = await getDb()
    .select({
      id: swapListing.id,
      ownerId: swapListing.ownerId,
      kind: swapListing.kind,
      status: swapListing.status,
      title: book.title,
    })
    .from(swapListing)
    .innerJoin(book, eq(book.id, swapListing.bookId))
    .where(and(eq(swapListing.id, id), isNull(swapListing.removedAt)))
    .limit(1)
  return row ?? null
}

/** Asks the owner for a book on offer. The owner is told. */
export const requestSwap = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: idOf(input.id) }))
  .handler(async ({ data }): Promise<{ ownerId: string; kind: Kind; title: string }> => {
    const me = await requireUser()
    const db = getDb()
    const listing = await openListing(data.id)
    if (!listing) throw new Error('NOT_FOUND')
    if (listing.ownerId === me.id) throw new Error('OWN_LISTING')
    if (listing.status !== 'open') throw new Error('NOT_OPEN')
    if ((await blockedAmong(db, me.id, [listing.ownerId])).size > 0) throw new Error('BLOCKED')
    await limitReading(me, 'swapRequest')
    const rows = await db
      .insert(swapRequest)
      .values({ listingId: listing.id, userId: me.id })
      .onConflictDoNothing()
      .returning({ id: swapRequest.id })
    if (rows.length > 0) {
      await notifyText(
        listing.ownerId,
        'swap',
        `${me.name} muốn ${ASK[listing.kind]} cuốn ${listing.title} bạn đang ${OFFER[listing.kind]}.`,
        SWAP_LINK,
        { actorId: me.id },
      )
    }
    return { ownerId: listing.ownerId, kind: listing.kind, title: listing.title }
  })

/** Takes back a request the owner has not answered yet. */
export const cancelSwapRequest = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: idOf(input.id) }))
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const me = await requireUser()
    const rows = await getDb()
      .delete(swapRequest)
      .where(
        and(
          eq(swapRequest.listingId, data.id),
          eq(swapRequest.userId, me.id),
          eq(swapRequest.status, 'pending'),
        ),
      )
      .returning({ id: swapRequest.id })
    return { ok: rows.length > 0 }
  })

/**
 * The owner says yes to one person: a lent book goes out for three weeks, a swapped or
 * given one is gone. Everyone else who asked is turned down. The chosen person is told.
 */
export const acceptSwapRequest = createServerFn({ method: 'POST' })
  .validator((input: { id: string; userId: string }) => ({
    id: idOf(input.id),
    userId: idOf(input.userId),
  }))
  .handler(async ({ data }): Promise<{ name: string }> => {
    const me = await requireUser()
    const db = getDb()
    const listing = await openListing(data.id)
    if (!listing || listing.ownerId !== me.id) throw new Error('NOT_FOUND')
    if (listing.status !== 'open') throw new Error('NOT_OPEN')
    await limitReading(me, 'swapAnswer')
    const [request] = await db
      .select({ id: swapRequest.id, name: user.name })
      .from(swapRequest)
      .innerJoin(user, eq(user.id, swapRequest.userId))
      .where(
        and(
          eq(swapRequest.listingId, listing.id),
          eq(swapRequest.userId, data.userId),
          eq(swapRequest.status, 'pending'),
        ),
      )
      .limit(1)
    if (!request) throw new Error('NO_REQUEST')
    const lend = listing.kind === 'lend'
    // Only one answer can win: the listing must still be open when it is taken.
    const taken = await db
      .update(swapListing)
      .set(
        lend
          ? {
              status: 'lent',
              borrowerId: data.userId,
              dueAt: new Date(Date.now() + LEND_DAYS * 86_400_000),
            }
          : { status: 'given', borrowerId: data.userId, dueAt: null },
      )
      .where(and(eq(swapListing.id, listing.id), eq(swapListing.status, 'open')))
      .returning({ id: swapListing.id })
    if (taken.length === 0) throw new Error('NOT_OPEN')
    await db.update(swapRequest).set({ status: 'ok' }).where(eq(swapRequest.id, request.id))
    await db
      .update(swapRequest)
      .set({ status: 'no' })
      .where(and(eq(swapRequest.listingId, listing.id), ne(swapRequest.id, request.id)))
    // A book handed back and lent out again, or passed to and fro between two people,
    // earns once a day per listing and per pair, and a few times a day in all.
    await awardPointsCapped(me.id, POINTS.lend, [
      { key: `lend-listing:${listing.id}`, window: 86_400, max: 1 },
      { key: `lend-pair:${me.id}:${data.userId}`, window: 86_400, max: 1 },
      { key: `lend:${me.id}`, window: 86_400, max: 3 },
    ])
    if (lend) await awardBadge(me.id, 'lender')
    await notifyText(
      data.userId,
      'swap',
      `${me.name} đồng ý ${ACCEPTED[listing.kind]} cuốn ${listing.title}.`,
      SWAP_LINK,
      { actorId: me.id },
    )
    return { name: request.name }
  })

/** The owner has the lent book back: the listing is on offer again with no requests. */
export const returnSwap = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: idOf(input.id) }))
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const me = await requireUser()
    const db = getDb()
    const rows = await db
      .update(swapListing)
      .set({ status: 'open', borrowerId: null, dueAt: null })
      .where(
        and(
          eq(swapListing.id, data.id),
          eq(swapListing.ownerId, me.id),
          eq(swapListing.status, 'lent'),
        ),
      )
      .returning({ id: swapListing.id })
    if (rows.length === 0) return { ok: false }
    await db.delete(swapRequest).where(eq(swapRequest.listingId, data.id))
    return { ok: true }
  })

/** The owner removes a listing, and with it every request. */
export const deleteSwap = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: idOf(input.id) }))
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const me = await requireUser()
    const rows = await getDb()
      .delete(swapListing)
      .where(and(eq(swapListing.id, data.id), eq(swapListing.ownerId, me.id)))
      .returning({ id: swapListing.id })
    return { ok: rows.length > 0 }
  })

export type SwapFormOptions = {
  books: (BookVM & { done: boolean })[]
  /** Upcoming in-person sessions a hand-over can be arranged at, soonest first. */
  events: { id: string; title: string; startsAt: Date; timezone: string; city: string | null }[]
  city: string | null
}

/** What the "list a book" form offers: the catalogue and upcoming in-person sessions. */
export const getSwapFormOptions = createServerFn({ method: 'GET' }).handler(
  async (): Promise<SwapFormOptions> => {
    const me = await requireUser()
    const db = getDb()
    const [books, done, events] = await Promise.all([
      db.select(bookColumns).from(book).where(listed()).orderBy(asc(book.title)).limit(500),
      db
        .select({ bookId: shelfEntry.bookId })
        .from(shelfEntry)
        .where(and(eq(shelfEntry.userId, me.id), eq(shelfEntry.status, 'done'))),
      db
        .select({
          id: event.id,
          title: event.title,
          startsAt: event.startsAt,
          timezone: event.timezone,
          city: event.city,
        })
        .from(event)
        .where(
          and(
            eq(event.status, 'published'),
            eq(event.visibility, 'public'),
            isNull(event.onlineKind),
            upcoming(),
          ),
        )
        .orderBy(asc(event.startsAt))
        .limit(120),
    ])
    const finished = new Set(done.map((entry) => entry.bookId))
    return {
      books: books.map((b) => ({ ...b, done: finished.has(b.id) })),
      events,
      city: me.city,
    }
  },
)

/** Lists a book to lend, swap or give away. */
export const createSwap = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      bookId: string
      kind: Kind
      condition?: string
      city?: string
      note?: string
      pickupEventId?: string | null
    }) => {
      const kind = KINDS.find((k) => k === input.kind)
      if (!kind) throw new Error('INVALID_KIND')
      const city = CITIES.find((c) => c === input.city)
      if (!city) throw new Error('INVALID_CITY')
      return {
        bookId: idOf(input.bookId),
        kind,
        city,
        condition: short(input.condition, 80) || null,
        note: short(input.note, 200) || null,
        pickupEventId: input.pickupEventId ? idOf(input.pickupEventId) : null,
      }
    },
  )
  .handler(async ({ data }): Promise<{ id: string }> => {
    const me = await requireUser()
    const db = getDb()
    const [target] = await db
      .select({ id: book.id })
      .from(book)
      .where(and(listed(), or(eq(book.id, data.bookId), eq(book.slug, data.bookId))))
      .limit(1)
    if (!target) throw new Error('NOT_FOUND')
    if (data.pickupEventId) {
      const [session] = await db
        .select({ id: event.id })
        .from(event)
        .where(
          and(
            eq(event.id, data.pickupEventId),
            eq(event.status, 'published'),
            eq(event.visibility, 'public'),
            upcoming(),
          ),
        )
        .limit(1)
      if (!session) throw new Error('INVALID_PICKUP')
    }
    await limitReading(me, 'swapList')
    const [created] = await db
      .insert(swapListing)
      .values({
        bookId: target.id,
        ownerId: me.id,
        kind: data.kind,
        condition: data.condition,
        city: data.city,
        note: data.note,
        pickupEventId: data.pickupEventId,
      })
      .returning({ id: swapListing.id })
    if (!created) throw new Error('CREATE_FAILED')
    return { id: created.id }
  })
