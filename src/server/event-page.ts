import { createServerFn } from '@tanstack/react-start'
import { and, eq, ne, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import type { FormatId, ThemeId } from '#/lib/catalog'
import { type GuestState, guestState } from '#/lib/events'
import { todayKey } from '#/lib/format'
import { isReceiptKey } from '#/lib/media'
import { POINTS } from '#/lib/plans'
import { normalizeCode, sourceOf } from '#/lib/registration'
import type { PaymentState } from '#/lib/view-models'
import { currentUser, requireUser } from './auth.server'
import { enforceLimit, RATE_LIMITED } from './limits.server'
import { notifyText } from './notify.server'
import { awardPoints } from './points.server'
import { consume } from './rate-limit.server'
import { clientIp } from './ticket-cookie.server'

const {
  event,
  registration,
  user,
  club,
  clubFollow,
  ticketType,
  discountCode,
  eventFeedback,
  eventView,
} = schema

/**
 * Counts one view of an event page: the running total on the event and the per-day,
 * per-source row behind the host's Overview. The host's own visits are not counted, and
 * one address counts a handful of times a minute at most.
 */
export const recordEventView = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; source?: string | null }) => ({
    eventId: String(input.eventId).slice(0, 64),
    source: sourceOf(input.source),
  }))
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const db = getDb()
    const me = await currentUser()
    const [target] = await db
      .select({ id: event.id, hostId: event.hostId, status: event.status })
      .from(event)
      .where(eq(event.id, data.eventId))
      .limit(1)
    if (target?.status !== 'published' || target.hostId === me?.id) return { ok: false }
    const key = `view:${target.id}:${me?.id ?? clientIp()}`
    if (!(await consume(db, key, { window: 60, max: 3 })).allowed) return { ok: false }
    await db
      .insert(eventView)
      .values({ eventId: target.id, day: todayKey(), source: data.source, count: 1 })
      .onConflictDoUpdate({
        target: [eventView.eventId, eventView.day, eventView.source],
        set: { count: sql`${eventView.count} + 1` },
      })
    await db
      .update(event)
      .set({ viewCount: sql`${event.viewCount} + 1`, updatedAt: sql`${event.updatedAt}` })
      .where(eq(event.id, target.id))
    return { ok: true }
  })

/** Checks a discount code for an event: its percentage, or null when it does not exist. */
export const checkDiscountCode = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; code: string }) => ({
    eventId: String(input.eventId).slice(0, 64),
    code: normalizeCode(input.code),
  }))
  .handler(async ({ data }): Promise<{ code: string; percent: number } | null> => {
    if (!data.code) return null
    const db = getDb()
    // Codes are short: guessing them is capped per address.
    if (!(await consume(db, `code:${clientIp()}`, { window: 600, max: 20 })).allowed) {
      throw new Error(RATE_LIMITED)
    }
    const [row] = await db
      .select({ code: discountCode.code, percent: discountCode.percent })
      .from(discountCode)
      .where(and(eq(discountCode.eventId, data.eventId), eq(discountCode.code, data.code)))
      .limit(1)
    return row ?? null
  })

export type PaymentInfo = {
  bankBin: string
  bankName: string
  accountNumber: string
  accountName: string
}

/**
 * Where guests pay the host of a paid, open event: what the VietQR code is built from.
 * Null when the host has not entered bank details (guests can then only pay cash).
 */
export const getPaymentInfo = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string }) => ({ eventId: String(input.eventId).slice(0, 64) }))
  .handler(async ({ data }): Promise<PaymentInfo | null> => {
    const db = getDb()
    if (!(await consume(db, `payinfo:${clientIp()}`, { window: 600, max: 30 })).allowed) {
      throw new Error(RATE_LIMITED)
    }
    const [row] = await db
      .select({
        status: event.status,
        priceMaxVnd: event.priceMaxVnd,
        priceVnd: event.priceVnd,
        bankBin: user.bankBin,
        bankName: user.bankName,
        accountNumber: user.bankAccountNumber,
        accountName: user.bankAccountName,
        hostSuspendedAt: user.suspendedAt,
      })
      .from(event)
      .innerJoin(user, eq(user.id, event.hostId))
      .where(eq(event.id, data.eventId))
      .limit(1)
    if (row?.status !== 'published' || Math.max(row.priceVnd, row.priceMaxVnd) <= 0) {
      return null
    }
    // Nobody is sent to pay a suspended host.
    if (row.hostSuspendedAt) return null
    if (!row.bankBin || !row.accountNumber) return null
    return {
      bankBin: row.bankBin,
      bankName: row.bankName ?? '',
      accountNumber: row.accountNumber,
      accountName: row.accountName ?? '',
    }
  })

/**
 * Attaches a transfer receipt to a confirmed registration that still owes the host
 * (approved or moved up from the waitlist after registering, or chose to pay later).
 * The ticket's secret token names the registration, so guests without an account can too.
 */
export const submitReceipt = createServerFn({ method: 'POST' })
  .validator((input: { token: string; receiptKey: string }) => {
    if (!isReceiptKey(input.receiptKey)) throw new Error('INVALID_RECEIPT')
    return { token: String(input.token).slice(0, 64), receiptKey: input.receiptKey }
  })
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const db = getDb()
    const updated = await db
      .update(registration)
      .set({ paymentState: 'receipt', paymentMethod: 'qr', receiptKey: data.receiptKey })
      .where(
        and(
          eq(registration.ticketToken, data.token),
          eq(registration.status, 'confirmed'),
          eq(registration.paymentState, 'none'),
          sql`${registration.amountVnd} > 0`,
        ),
      )
      .returning({
        eventId: registration.eventId,
        userId: registration.userId,
        guestName: registration.guestName,
      })
    const row = updated[0]
    if (!row) return { ok: false }
    const [target] = await db
      .select({ slug: event.slug, title: event.title, hostId: event.hostId })
      .from(event)
      .where(eq(event.id, row.eventId))
      .limit(1)
    if (target) {
      const [person] = row.userId
        ? await db.select({ name: user.name }).from(user).where(eq(user.id, row.userId)).limit(1)
        : []
      await notifyText(
        target.hostId,
        'pay',
        `${person?.name ?? row.guestName ?? 'Một khách'} đã gửi biên lai chuyển khoản cho ${target.title}.`,
        `/e/${target.slug}/manage?tab=guests`,
        { actorId: row.userId, eventId: row.eventId },
      )
    }
    return { ok: true }
  })

/**
 * A review of a past session by someone who checked in to it: 1 to 5 stars and a few
 * words. One per person per event; it feeds the host's public rating and earns points.
 */
export const submitFeedback = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; stars: number; body: string }) => {
    const stars = Math.round(Number(input.stars))
    if (!(stars >= 1 && stars <= 5)) throw new Error('INVALID_STARS')
    return {
      eventId: String(input.eventId).slice(0, 64),
      stars,
      body: String(input.body ?? '')
        .trim()
        .slice(0, 1000),
    }
  })
  .handler(async ({ data }): Promise<{ ok: true; points: number }> => {
    const me = await requireUser()
    const db = getDb()
    const [row] = await db
      .select({
        slug: event.slug,
        title: event.title,
        hostId: event.hostId,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        checkedInAt: registration.checkedInAt,
      })
      .from(registration)
      .innerJoin(event, eq(event.id, registration.eventId))
      .where(
        and(
          eq(registration.eventId, data.eventId),
          eq(registration.userId, me.id),
          eq(registration.status, 'confirmed'),
        ),
      )
      .limit(1)
    if (!row?.checkedInAt) throw new Error('NOT_CHECKED_IN')
    if ((row.endsAt ?? row.startsAt).getTime() > Date.now()) throw new Error('EVENT_NOT_ENDED')
    await enforceLimit(me, 'clubPost')
    const inserted = await db
      .insert(eventFeedback)
      .values({ eventId: data.eventId, userId: me.id, stars: data.stars, body: data.body || null })
      .onConflictDoNothing()
      .returning({ id: eventFeedback.id })
    if (inserted.length === 0) return { ok: true, points: 0 }
    await awardPoints(me.id, POINTS.feedback, db)
    await notifyText(
      row.hostId,
      'review',
      `${me.name} đã đánh giá ${data.stars} sao cho ${row.title}.`,
      `/e/${row.slug}/manage?tab=feedback`,
      { actorId: me.id, eventId: data.eventId },
    )
    return { ok: true, points: POINTS.feedback }
  })

/** Follows or unfollows a club's calendar from an event page. Returns the new state. */
export const setClubFollowed = createServerFn({ method: 'POST' })
  .validator((input: { clubId: string; following: boolean }) => ({
    clubId: String(input.clubId).slice(0, 64),
    following: input.following === true,
  }))
  .handler(async ({ data }): Promise<{ following: boolean }> => {
    const me = await requireUser()
    const db = getDb()
    if (!data.following) {
      await db
        .delete(clubFollow)
        .where(and(eq(clubFollow.clubId, data.clubId), eq(clubFollow.userId, me.id)))
      return { following: false }
    }
    const [target] = await db
      .select({ id: club.id, removedAt: club.removedAt })
      .from(club)
      .where(eq(club.id, data.clubId))
      .limit(1)
    if (!target || target.removedAt) throw new Error('CLUB_NOT_FOUND')
    await db.insert(clubFollow).values({ clubId: target.id, userId: me.id }).onConflictDoNothing()
    return { following: true }
  })

export type TicketView = {
  token: string
  status: 'pending' | 'confirmed' | 'waitlisted' | 'cancelled'
  /** Null once cancelled. */
  state: GuestState | null
  paymentState: PaymentState
  paymentMethod: 'qr' | 'cash' | null
  amountVnd: number
  quantity: number
  ticketName: string | null
  name: string
  /** True for a registration made without an account. */
  guest: boolean
  waitlistPosition: number
  event: {
    id: string
    slug: string
    title: string
    startsAt: Date
    endsAt: Date | null
    timezone: string
    locationName: string | null
    locationAddress: string | null
    onlineKind: 'meet' | 'zoom' | null
    /** Only while the ticket is confirmed. */
    onlineUrl: string | null
    theme: ThemeId | null
    coverImageKey: string | null
    format: FormatId
    status: string
    ended: boolean
  }
}

/** A ticket by its secret token: the page behind the link in a guest's email. */
export const getTicket = createServerFn({ method: 'GET' })
  .validator((input: { token: string }) => ({ token: String(input.token).slice(0, 64) }))
  .handler(async ({ data }): Promise<TicketView | null> => {
    if (!/^[0-9a-z]{16,64}$/.test(data.token)) return null
    const db = getDb()
    // Tokens are long and random; the cap only blunts blind scanning.
    if (!(await consume(db, `ticket:${clientIp()}`, { window: 600, max: 120 })).allowed) {
      throw new Error(RATE_LIMITED)
    }
    const [row] = await db
      .select({
        registration,
        event,
        userName: user.name,
        ticketName: ticketType.name,
      })
      .from(registration)
      .innerJoin(event, eq(event.id, registration.eventId))
      .leftJoin(user, eq(user.id, registration.userId))
      .leftJoin(ticketType, eq(ticketType.id, registration.ticketTypeId))
      .where(and(eq(registration.ticketToken, data.token), ne(event.status, 'removed')))
      .limit(1)
    if (!row) return null
    const r = row.registration
    const e = row.event
    let waitlistPosition = 0
    if (r.status === 'waitlisted') {
      const [ahead] = await db
        .select({ n: sql<number>`count(*)` })
        .from(registration)
        .where(
          and(
            eq(registration.eventId, e.id),
            eq(registration.status, 'waitlisted'),
            sql`${registration.createdAt} <= ${r.createdAt.getTime()}`,
          ),
        )
      waitlistPosition = ahead?.n ?? 0
    }
    return {
      token: data.token,
      status: r.status,
      state: guestState(r),
      paymentState: r.paymentState,
      paymentMethod: r.paymentMethod,
      amountVnd: r.amountVnd,
      quantity: r.quantity,
      ticketName: row.ticketName,
      name: row.userName ?? r.guestName ?? '',
      guest: !r.userId,
      waitlistPosition,
      event: {
        id: e.id,
        slug: e.slug,
        title: e.title,
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        timezone: e.timezone,
        locationName: e.locationName,
        locationAddress: e.locationAddress,
        onlineKind: e.onlineKind,
        onlineUrl: r.status === 'confirmed' ? e.onlineUrl : null,
        theme: e.theme,
        coverImageKey: e.coverImageKey,
        format: e.format,
        status: e.status,
        ended: (e.endsAt ?? e.startsAt).getTime() < Date.now(),
      },
    }
  })
