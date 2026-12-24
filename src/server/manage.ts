import { env } from 'cloudflare:workers'
import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm'
import { type Db, getDb, schema } from '#/db'
import type { ThemeId } from '#/lib/catalog'
import { sendEmail } from '#/lib/email'
import { MAX_CAPACITY } from '#/lib/event-form'
import { type RegistrationStatus, ticketCode } from '#/lib/events'
import {
  BLAST_AUDIENCES,
  BLAST_CHANNELS,
  BLAST_MAX_LENGTH,
  BLAST_MAX_RECIPIENTS,
  type BlastAudience,
  type BlastChannel,
  GROUP_SIZES,
  INTEGRATION_KEYS,
  type IntegrationKey,
  inAudience,
  MAX_INVITES_PER_EVENT,
  PRO_INTEGRATIONS,
  splitGroups,
} from '#/lib/manage'
import { MAX_UPLOAD_BYTES } from '#/lib/media'
import { blastQuota, isPro, POINTS } from '#/lib/plans'
import { parseDiscountCode } from '#/lib/registration'
import { slugify } from '#/lib/slug'
import { currentUser, requireUser, type SessionUser } from './auth.server'
import { cancelEventRow, notifyGuests } from './event-changes.server'
import { enforceLimit, RATE_LIMITED } from './limits.server'
import {
  blastEmailOf,
  checkInByScan,
  confirmRegistration,
  guestRows,
  insertInvitedGuest,
  inviteAccount,
  invitesSent,
  isClubAdmin,
  loadEvent,
  type OutgoingEmail,
  sendEmails,
  type Target,
} from './manage.server'
import { notify, notifyMany, notifyText } from './notify.server'
import { awardPoints } from './points.server'
import { consume, mayEmailAddress } from './rate-limit.server'
import { newTicketToken } from './registration.server'

const {
  book,
  club,
  clubFollow,
  clubMember,
  discountCode,
  event,
  eventBlast,
  eventFeedback,
  eventGroup,
  eventGroupMember,
  poll,
  pollOption,
  pollVote,
  registration,
  ticketType,
  user,
} = schema

const WEEK = 7 * 86_400_000
const HOUR = 3600

// ---------------------------------------------------------------------------
// What the screen shows
// ---------------------------------------------------------------------------

export type ManageGuest = {
  /** The registration's id: guests without an account have no user id. */
  id: string
  userId: string | null
  name: string
  hue: number | null
  image: string | null
  status: Exclude<RegistrationStatus, 'cancelled'>
  checkedInAt: Date | null
  ticketTypeId: string | null
  quantity: number
  paymentState: 'free' | 'none' | 'receipt' | 'ok'
  paymentMethod: 'qr' | 'cash' | null
  hasReceipt: boolean
  amountVnd: number
  source: string | null
  createdAt: Date
  /** Page of the session's book on the guest's shelf; null when unknown. */
  page: number | null
  /** The short code under the ticket's QR. */
  code: string | null
}

export type ManagePoll = {
  id: string
  question: string
  open: boolean
  /** The vote belongs to the event's club and is shared with the club page. */
  ofClub: boolean
  canEdit: boolean
  winnerBookId: string | null
  options: {
    id: string
    bookId: string
    title: string
    author: string
    theme: ThemeId
    votes: number
  }[]
}

export type ManageData = {
  event: {
    id: string
    slug: string
    title: string
    startsAt: Date
    endsAt: Date | null
    timezone: string
    theme: ThemeId | null
    coverImageKey: string | null
    locationName: string | null
    capacity: number | null
    /** Seats held by confirmed guests. */
    taken: number
    cancelled: boolean
    ended: boolean
    requiresApproval: boolean
    waitlistEnabled: boolean
    showGuests: boolean
    integrations: Partial<Record<IntegrationKey, boolean>>
    onlineKind: 'meet' | 'zoom' | null
    onlineUrl: string | null
    views: number
    pageTo: number | null
    book: { id: string; title: string; pages: number } | null
    club: { id: string; name: string; slug: string } | null
  }
  tickets: { id: string; name: string; priceVnd: number; groupSize: number }[]
  guests: ManageGuest[]
  codes: { id: string; code: string; percent: number }[]
  blasts: {
    id: string
    channels: BlastChannel[]
    audience: BlastAudience
    message: string
    sentCount: number
    createdAt: Date
  }[]
  quota: { used: number; cap: number }
  groups: { id: string; prompt: string; memberIds: string[] }[]
  poll: ManagePoll | null
  /** The catalogue, for adding options to the vote. */
  books: { id: string; title: string }[]
  feedback: {
    id: string
    name: string
    hue: number | null
    image: string | null
    stars: number
    body: string | null
    createdAt: Date
  }[]
  viewer: { pro: boolean }
}

export type ManageResult =
  | { state: 'signedOut' | 'missing' }
  | { state: 'forbidden'; slug: string }
  | ({ state: 'ok' } & ManageData)

const mayManage = async (db: Db, me: SessionUser, target: Target): Promise<boolean> =>
  target.hostId === me.id || (target.clubId ? isClubAdmin(db, me.id, target.clubId) : false)

const hasEnded = (target: Target): boolean =>
  (target.endsAt ?? target.startsAt).getTime() < Date.now()

/**
 * The gate of every write here: a signed-in host of the event, or an admin of the club
 * that runs it. Each write also counts against a per-person rate limit.
 */
async function guard(eventId: string, options: { live?: boolean } = {}) {
  const me = await requireUser()
  const db = getDb()
  const target = await loadEvent(db, { id: eventId })
  if (!target) throw new Error('EVENT_NOT_FOUND')
  if (!(await mayManage(db, me, target))) throw new Error('NOT_HOST')
  const used = await consume(db, `manage:${me.id}`, { window: 60, max: 120 })
  if (!used.allowed) throw new Error(RATE_LIMITED)
  if (options.live && target.status !== 'published') throw new Error('EVENT_CANCELLED')
  return { me, db, target }
}

const text = (value: unknown, max: number): string =>
  String(value ?? '')
    .trim()
    .slice(0, max)
const idOf = (value: unknown): string => text(value, 80)
const appUrl = () => env.BETTER_AUTH_URL.replace(/\/$/, '')

const deliver = (messages: OutgoingEmail[]) =>
  sendEmails(messages, {
    apiKey: env.RESEND_API_KEY || undefined,
    from: env.EMAIL_FROM,
    fallback: sendEmail,
  })

const seatsTaken = (eventId: string) => sql<number>`(
  select coalesce(sum(r.quantity * coalesce(
    (select t.group_size from ticket_type t where t.id = r.ticket_type_id), 1
  )), 0) from registration r
  where r.event_id = ${eventId} and r.status = 'confirmed'
)`

async function blastsThisWeek(db: Db, senderId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(eventBlast)
    .where(
      and(
        eq(eventBlast.senderId, senderId),
        gte(eventBlast.createdAt, new Date(Date.now() - WEEK)),
      ),
    )
  return row?.n ?? 0
}

const nameOf = (row: { userName: string | null; guestName: string | null }): string =>
  row.userName || row.guestName || '—'

/** The vote the Vote tab shows: the club's when a club runs the event, else the event's own. */
async function currentPoll(db: Db, target: Target) {
  const [row] = await db
    .select()
    .from(poll)
    .where(target.clubId ? eq(poll.clubId, target.clubId) : eq(poll.eventId, target.id))
    .orderBy(desc(poll.createdAt))
    .limit(1)
  return row ?? null
}

/** Everything the Manage screen shows, for the host or an admin of the event's club. */
export const getManageData = createServerFn({ method: 'GET' })
  .validator((input: { slug: string }) => ({ slug: text(input.slug, 120) }))
  .handler(async ({ data }): Promise<ManageResult> => {
    const me = await currentUser()
    if (!me) return { state: 'signedOut' }
    const db = getDb()
    const target = await loadEvent(db, { slug: data.slug })
    if (!target) return { state: 'missing' }
    if (!(await mayManage(db, me, target))) return { state: 'forbidden', slug: target.slug }

    const [
      rows,
      tickets,
      codes,
      blasts,
      used,
      groups,
      members,
      pollRow,
      books,
      feedback,
      [bookRow],
      [clubRow],
      [viewRow],
    ] = await Promise.all([
      guestRows(db, target),
      db
        .select({
          id: ticketType.id,
          name: ticketType.name,
          priceVnd: ticketType.priceVnd,
          groupSize: ticketType.groupSize,
        })
        .from(ticketType)
        .where(eq(ticketType.eventId, target.id))
        .orderBy(asc(ticketType.position)),
      db
        .select({ id: discountCode.id, code: discountCode.code, percent: discountCode.percent })
        .from(discountCode)
        .where(eq(discountCode.eventId, target.id))
        .orderBy(asc(discountCode.createdAt)),
      db
        .select({
          id: eventBlast.id,
          channels: eventBlast.channels,
          audience: eventBlast.audience,
          message: eventBlast.message,
          sentCount: eventBlast.sentCount,
          createdAt: eventBlast.createdAt,
        })
        .from(eventBlast)
        .where(eq(eventBlast.eventId, target.id))
        .orderBy(desc(eventBlast.createdAt))
        .limit(50),
      blastsThisWeek(db, me.id),
      db
        .select({ id: eventGroup.id, prompt: eventGroup.prompt })
        .from(eventGroup)
        .where(eq(eventGroup.eventId, target.id))
        .orderBy(asc(eventGroup.position)),
      db
        .select({
          groupId: eventGroupMember.groupId,
          registrationId: eventGroupMember.registrationId,
        })
        .from(eventGroupMember)
        .innerJoin(eventGroup, eq(eventGroup.id, eventGroupMember.groupId))
        .where(eq(eventGroup.eventId, target.id)),
      currentPoll(db, target),
      db.select({ id: book.id, title: book.title }).from(book).orderBy(asc(book.title)).limit(500),
      db
        .select({
          id: eventFeedback.id,
          name: user.name,
          hue: user.avatarHue,
          image: user.image,
          stars: eventFeedback.stars,
          body: eventFeedback.body,
          createdAt: eventFeedback.createdAt,
        })
        .from(eventFeedback)
        .innerJoin(user, eq(user.id, eventFeedback.userId))
        .where(eq(eventFeedback.eventId, target.id))
        .orderBy(desc(eventFeedback.createdAt))
        .limit(200),
      target.bookId
        ? db
            .select({ id: book.id, title: book.title, pages: book.pages })
            .from(book)
            .where(eq(book.id, target.bookId))
            .limit(1)
        : Promise.resolve([]),
      target.clubId
        ? db
            .select({ id: club.id, name: club.name, slug: club.slug })
            .from(club)
            .where(eq(club.id, target.clubId))
            .limit(1)
        : Promise.resolve([]),
      db.all<{ n: number }>(
        sql`select coalesce(sum(count), 0) as n from event_view where event_id = ${target.id}`,
      ),
    ])

    let managePoll: ManagePoll | null = null
    if (pollRow) {
      const options = await db
        .select({
          id: pollOption.id,
          bookId: book.id,
          title: book.title,
          author: book.author,
          theme: book.theme,
          votes: sql<number>`(select count(*) from poll_vote v where v.option_id = ${pollOption.id})`,
        })
        .from(pollOption)
        .innerJoin(book, eq(book.id, pollOption.bookId))
        .where(eq(pollOption.pollId, pollRow.id))
        .orderBy(asc(pollOption.position))
      managePoll = {
        id: pollRow.id,
        question: pollRow.question,
        open: pollRow.open,
        ofClub: Boolean(pollRow.clubId),
        // A club's vote is the club admins' to change, even when someone else hosts.
        canEdit: pollRow.clubId ? await isClubAdmin(db, me.id, pollRow.clubId) : true,
        winnerBookId: pollRow.winnerBookId,
        options,
      }
    }

    const guests = rows.flatMap((row): ManageGuest[] =>
      row.status === 'cancelled'
        ? []
        : [
            {
              id: row.id,
              userId: row.userId,
              name: nameOf(row),
              hue: row.hue,
              image: row.image,
              status: row.status,
              checkedInAt: row.checkedInAt,
              ticketTypeId: row.ticketTypeId,
              quantity: row.quantity,
              paymentState: row.paymentState,
              paymentMethod: row.paymentMethod,
              hasReceipt: Boolean(row.receiptKey),
              amountVnd: row.amountVnd,
              source: row.source,
              createdAt: row.createdAt,
              page: row.page,
              code: row.ticketToken ? ticketCode(row.ticketToken) : null,
            },
          ],
    )
    const sizes = new Map(tickets.map((ticket) => [ticket.id, ticket.groupSize]))
    const taken = guests.reduce(
      (sum, guest) =>
        guest.status === 'confirmed'
          ? sum + guest.quantity * (sizes.get(guest.ticketTypeId ?? '') ?? 1)
          : sum,
      0,
    )

    return {
      state: 'ok',
      event: {
        id: target.id,
        slug: target.slug,
        title: target.title,
        startsAt: target.startsAt,
        endsAt: target.endsAt,
        timezone: target.timezone,
        theme: target.theme,
        coverImageKey: target.coverImageKey,
        locationName: target.locationName,
        capacity: target.capacity,
        taken,
        cancelled: target.status === 'cancelled',
        ended: hasEnded(target),
        requiresApproval: target.requiresApproval,
        waitlistEnabled: target.waitlistEnabled,
        showGuests: target.showGuests,
        integrations: target.integrations,
        onlineKind: target.onlineKind,
        onlineUrl: target.onlineUrl,
        // The per-day rows and the running total are written together; take the larger
        // in case one of them was seeded or backfilled without the other.
        views: Math.max(target.viewCount, viewRow?.n ?? 0),
        pageTo: target.bookId ? target.pageTo : null,
        book: bookRow ?? null,
        club: clubRow ?? null,
      },
      tickets,
      guests,
      codes,
      blasts,
      quota: { used, cap: blastQuota(me) },
      groups: groups.map((group) => ({
        id: group.id,
        prompt: group.prompt,
        memberIds: members
          .filter((member) => member.groupId === group.id)
          .map((member) => member.registrationId),
      })),
      poll: managePoll,
      books,
      feedback,
      viewer: { pro: isPro(me) },
    }
  })

// ---------------------------------------------------------------------------
// Guests
// ---------------------------------------------------------------------------

type Reached = {
  userId: string | null
  guestEmail: string | null
  ticketToken: string | null
}

/**
 * Tells one guest something: a notification in the app for an account, an email with
 * the ticket link for a guest who registered without one.
 */
async function tell(
  target: Target,
  guest: Reached,
  type: 'ok' | 'wait' | 'pay' | 'approve' | 'remind',
  body: string,
  actorId: string,
): Promise<void> {
  if (guest.userId) {
    await notifyText(guest.userId, type, body, `/e/${target.slug}`, { actorId })
  } else if (guest.guestEmail) {
    const link = guest.ticketToken
      ? `${appUrl()}/t/${guest.ticketToken}`
      : `${appUrl()}/e/${target.slug}`
    await deliver([{ to: guest.guestEmail, subject: target.title, text: `${body}\n\n${link}` }])
  }
}

async function findGuest(db: Db, eventId: string, registrationId: string) {
  const [row] = await db
    .select({
      id: registration.id,
      userId: registration.userId,
      userName: user.name,
      guestName: registration.guestName,
      guestEmail: registration.guestEmail,
      ticketToken: registration.ticketToken,
      ticketTypeId: registration.ticketTypeId,
      status: registration.status,
      paymentState: registration.paymentState,
      receiptKey: registration.receiptKey,
      checkedInAt: registration.checkedInAt,
    })
    .from(registration)
    .leftJoin(user, eq(user.id, registration.userId))
    .where(and(eq(registration.id, registrationId), eq(registration.eventId, eventId)))
    .limit(1)
  if (!row || row.status === 'cancelled') throw new Error('GUEST_NOT_FOUND')
  return row
}

/**
 * Approve a request, decline it, or move someone up from the waitlist. Approving when
 * the seats no longer fit puts the guest on the waitlist instead.
 */
export const decideGuest = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; registrationId: string; action: string }) => {
    if (!['approve', 'decline', 'moveUp'].includes(input.action)) throw new Error('INVALID_ACTION')
    return {
      eventId: idOf(input.eventId),
      registrationId: idOf(input.registrationId),
      action: input.action as 'approve' | 'decline' | 'moveUp',
    }
  })
  .handler(
    async ({
      data,
    }): Promise<{ result: 'confirmed' | 'waitlisted' | 'declined' | 'full'; name: string }> => {
      const { me, db, target } = await guard(data.eventId, { live: true })
      const guest = await findGuest(db, target.id, data.registrationId)
      const name = nameOf(guest)
      if (data.action === 'decline') {
        if (guest.status === 'confirmed') throw new Error('GUEST_NOT_WAITING')
        await db
          .update(registration)
          .set({ status: 'cancelled' })
          .where(and(eq(registration.id, guest.id), ne(registration.status, 'confirmed')))
        await tell(
          target,
          guest,
          'approve',
          `Rất tiếc, yêu cầu tham gia “${target.title}” của bạn chưa được duyệt.`,
          me.id,
        )
        return { result: 'declined', name }
      }
      if (guest.status === 'confirmed') return { result: 'confirmed', name }
      if (await confirmRegistration(db, { eventId: target.id, registrationId: guest.id })) {
        await tell(
          target,
          guest,
          'ok',
          data.action === 'moveUp'
            ? `Bạn đã được đưa lên từ danh sách chờ: có chỗ tại “${target.title}”.`
            : `Yêu cầu tham gia “${target.title}” của bạn đã được duyệt.`,
          me.id,
        )
        return { result: 'confirmed', name }
      }
      if (data.action === 'moveUp' || guest.status === 'waitlisted') return { result: 'full', name }
      // Approved, but the seats are gone: hold the place in the queue instead.
      await db
        .update(registration)
        .set({ status: 'waitlisted' })
        .where(and(eq(registration.id, guest.id), eq(registration.status, 'pending')))
      await tell(
        target,
        guest,
        'wait',
        `“${target.title}” đã hết chỗ. Bạn được duyệt và đang ở danh sách chờ.`,
        me.id,
      )
      return { result: 'waitlisted', name }
    },
  )

/** The host answers an uploaded transfer receipt: money received, or please check again. */
export const reviewReceipt = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; registrationId: string; received: boolean }) => ({
    eventId: idOf(input.eventId),
    registrationId: idOf(input.registrationId),
    received: input.received === true,
  }))
  .handler(async ({ data }): Promise<{ ok: true; name: string }> => {
    const { me, db, target } = await guard(data.eventId)
    const guest = await findGuest(db, target.id, data.registrationId)
    if (guest.paymentState !== 'receipt') throw new Error('NO_RECEIPT')
    await db
      .update(registration)
      .set(data.received ? { paymentState: 'ok' } : { paymentState: 'none', receiptKey: null })
      .where(and(eq(registration.id, guest.id), eq(registration.paymentState, 'receipt')))
    await tell(
      target,
      guest,
      'pay',
      data.received
        ? `Người tổ chức đã xác nhận thanh toán của bạn cho “${target.title}”.`
        : `Người tổ chức chưa thấy khoản chuyển cho “${target.title}”. Nhờ bạn kiểm tra và gửi lại biên lai.`,
      me.id,
    )
    return { ok: true, name: nameOf(guest) }
  })

/** The uploaded receipt as a data URL, for the host only: receipts show bank details. */
export const getReceiptImage = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; registrationId: string }) => ({
    eventId: idOf(input.eventId),
    registrationId: idOf(input.registrationId),
  }))
  .handler(async ({ data }): Promise<{ url: string | null }> => {
    const { db, target } = await guard(data.eventId)
    const guest = await findGuest(db, target.id, data.registrationId)
    if (!guest.receiptKey) return { url: null }
    const object = await env.MEDIA.get(guest.receiptKey)
    if (!object || object.size > MAX_UPLOAD_BYTES * 2) return { url: null }
    const type = object.httpMetadata?.contentType ?? ''
    if (!type.startsWith('image/')) return { url: null }
    const bytes = new Uint8Array(await object.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    }
    return { url: `data:${type};base64,${btoa(binary)}` }
  })

/**
 * Invites a guest by name and email: they get a confirmed place on the first ticket and
 * the ticket link by email. Someone who already has an account with that email gets the
 * place on their account instead, and the usual "a place was reserved" notification.
 */
export const inviteGuest = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; name: string; email: string }) => {
    const name = text(input.name, 80)
    const email = text(input.email, 254).toLowerCase()
    if (!name) throw new Error('INVALID_NAME')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('INVALID_EMAIL')
    return { eventId: idOf(input.eventId), name, email }
  })
  .handler(
    async ({
      data,
    }): Promise<
      | { ok: true }
      | { ok: false; reason: 'full' | 'already' | 'self' | 'limit' | 'many' | 'declined' }
    > => {
      const { me, db, target } = await guard(data.eventId, { live: true })
      if (hasEnded(target)) throw new Error('EVENT_ENDED')
      // Each invitation sends an email to an address the host typed, so it is capped.
      const limit = await consume(db, `manageInvite:${me.id}`, {
        window: HOUR,
        max: me.isNew ? 10 : 60,
      })
      if (!limit.allowed) return { ok: false, reason: 'limit' }
      if (data.email === me.email.toLowerCase()) return { ok: false, reason: 'self' }
      if ((await invitesSent(db, target.id)) >= MAX_INVITES_PER_EVENT) {
        return { ok: false, reason: 'many' }
      }
      // And per address, whoever invites: many hosts cannot flood one inbox either.
      if (!(await mayEmailAddress(db, data.email))) return { ok: false, reason: 'limit' }
      const [ticket] = await db
        .select({ id: ticketType.id, priceVnd: ticketType.priceVnd })
        .from(ticketType)
        .where(eq(ticketType.eventId, target.id))
        .orderBy(asc(ticketType.position))
        .limit(1)
      const amountVnd = ticket?.priceVnd ?? 0

      const [account] = await db
        .select({ id: user.id })
        .from(user)
        .where(and(eq(sql`lower(${user.email})`, data.email), sql`${user.deletedAt} is null`))
        .limit(1)
      if (account) {
        const invited = await inviteAccount(db, {
          eventId: target.id,
          userId: account.id,
          ticketTypeId: ticket?.id ?? null,
          amountVnd,
          token: newTicketToken(),
        })
        if (!invited.ok) return invited
        // An event-typed notification: the scheduled job emails it from the outbox.
        await notify({
          userId: account.id,
          type: 'slot_reserved',
          eventId: target.id,
          actorId: me.id,
        })
        return { ok: true }
      }

      const token = newTicketToken()
      const added = await insertInvitedGuest(db, {
        eventId: target.id,
        name: data.name,
        email: data.email,
        ticketTypeId: ticket?.id ?? null,
        amountVnd,
        token,
      })
      if (!added.ok) return added
      const link = `${appUrl()}/t/${token}`
      await deliver([
        {
          to: data.email,
          subject: `Lời mời / Invitation: ${target.title}`,
          text: [
            `Chào ${data.name},`,
            `${me.name} mời bạn tham gia “${target.title}” và đã giữ sẵn một chỗ cho bạn. Vé của bạn:`,
            link,
            '',
            `${me.name} invited you to “${target.title}” and saved you a place. Your ticket:`,
            link,
          ].join('\n'),
        },
      ])
      return { ok: true }
    },
  )

// ---------------------------------------------------------------------------
// Check-in
// ---------------------------------------------------------------------------

/** Checks a confirmed guest in, or undoes it, from the list. */
export const setCheckIn = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; registrationId: string; checkedIn: boolean }) => ({
    eventId: idOf(input.eventId),
    registrationId: idOf(input.registrationId),
    checkedIn: input.checkedIn === true,
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { db, target } = await guard(data.eventId, { live: true })
    await db
      .update(registration)
      .set(data.checkedIn ? { checkedInAt: new Date(), noShow: false } : { checkedInAt: null })
      .where(
        and(
          eq(registration.id, data.registrationId),
          eq(registration.eventId, target.id),
          eq(registration.status, 'confirmed'),
        ),
      )
    return { ok: true }
  })

export type ScanResult =
  | {
      result: 'ok' | 'already'
      name: string
      ticket: string | null
      code: string | null
      receiptPending: boolean
      at: Date
    }
  | { result: 'notConfirmed'; name: string; status: 'pending' | 'waitlisted' | 'cancelled' }
  | { result: 'notFound' | 'unreadable' | 'ambiguous' }

/** Checks a ticket in from its QR (the token, or a link ending in /t/<token>) or its short code. */
export const scanTicket = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; code: string }) => ({
    eventId: idOf(input.eventId),
    code: text(input.code, 400),
  }))
  .handler(async ({ data }): Promise<ScanResult> => {
    const { db, target } = await guard(data.eventId, { live: true })
    const outcome = await checkInByScan(db, { eventId: target.id, raw: data.code })
    if (!('registrationId' in outcome)) return outcome
    const [row] = await db
      .select({
        userName: user.name,
        guestName: registration.guestName,
        ticket: ticketType.name,
        token: registration.ticketToken,
        paymentState: registration.paymentState,
      })
      .from(registration)
      .leftJoin(user, eq(user.id, registration.userId))
      .leftJoin(ticketType, eq(ticketType.id, registration.ticketTypeId))
      .where(eq(registration.id, outcome.registrationId))
      .limit(1)
    const name = row ? nameOf(row) : '—'
    if (outcome.result === 'notConfirmed') {
      const status =
        outcome.status === 'pending' || outcome.status === 'waitlisted'
          ? outcome.status
          : 'cancelled'
      return { result: 'notConfirmed', name, status }
    }
    return {
      result: outcome.result,
      name,
      ticket: row?.ticket ?? null,
      code: row?.token ? ticketCode(row.token) : null,
      receiptPending: row?.paymentState === 'receipt',
      at: new Date(outcome.checkedInAt),
    }
  })

// ---------------------------------------------------------------------------
// Blasts
// ---------------------------------------------------------------------------

type Recipient = { userId: string | null; email: string | null; token: string | null }

async function audienceOf(
  db: Db,
  target: Target,
  audience: BlastAudience,
  senderId: string,
): Promise<Recipient[]> {
  if (audience === 'followers') {
    if (!target.clubId) return []
    const rows = await db
      .select({
        userId: user.id,
        email: user.email,
        emailNotifications: user.emailNotifications,
      })
      .from(clubFollow)
      .innerJoin(user, eq(user.id, clubFollow.userId))
      .where(
        and(
          eq(clubFollow.clubId, target.clubId),
          sql`${user.deletedAt} is null and ${user.suspendedAt} is null`,
        ),
      )
      .limit(BLAST_MAX_RECIPIENTS + 1)
    return rows
      .filter((row) => row.userId !== senderId)
      .map((row) => ({
        userId: row.userId,
        email: row.emailNotifications ? row.email : null,
        token: null,
      }))
  }
  const rows = await guestRows(db, target)
  return rows
    .filter((row) => row.userId !== senderId && inAudience(row, audience, target.pageTo))
    .map((row) => ({ userId: row.userId, email: blastEmailOf(row), token: row.ticketToken }))
}

/**
 * Sends a message to a group of guests. It always lands in the app's notifications of
 * everyone with an account, and by email when that channel is chosen. Push, SMS and
 * Zalo have no provider yet: the choice is recorded with the blast and nothing is sent
 * on them. Each blast counts against the sender's weekly quota.
 */
export const sendBlast = createServerFn({ method: 'POST' })
  .validator(
    (input: { eventId: string; channels: string[]; audience: string; message: string }) => {
      const channels = BLAST_CHANNELS.filter((channel) => input.channels?.includes(channel))
      const audience = BLAST_AUDIENCES.find((item) => item === input.audience)
      const message = text(input.message, BLAST_MAX_LENGTH)
      if (channels.length === 0) throw new Error('NO_CHANNEL')
      if (!audience) throw new Error('INVALID_AUDIENCE')
      if (!message) throw new Error('EMPTY_MESSAGE')
      return { eventId: idOf(input.eventId), channels, audience, message }
    },
  )
  .handler(
    async ({
      data,
    }): Promise<
      | { ok: true; count: number; emailed: number }
      | { ok: false; reason: 'quota' | 'nobody' | 'limit' }
    > => {
      const { me, db, target } = await guard(data.eventId)
      if ((await blastsThisWeek(db, me.id)) >= blastQuota(me)) return { ok: false, reason: 'quota' }
      const recipients = (await audienceOf(db, target, data.audience, me.id)).slice(
        0,
        BLAST_MAX_RECIPIENTS,
      )
      if (recipients.length === 0) return { ok: false, reason: 'nobody' }
      const limit = await consume(db, `manageBlast:${me.id}`, {
        window: HOUR,
        max: me.isNew ? 3 : 20,
      })
      if (!limit.allowed) return { ok: false, reason: 'limit' }

      await db.insert(eventBlast).values({
        eventId: target.id,
        senderId: me.id,
        channels: data.channels,
        audience: data.audience,
        message: data.message,
        sentCount: recipients.length,
      })
      await notifyMany(
        recipients.flatMap((recipient) => (recipient.userId ? [recipient.userId] : [])),
        'remind',
        `${target.title}: ${data.message}`,
        `/e/${target.slug}`,
        db,
      )
      let emailed = 0
      if (data.channels.includes('email')) {
        emailed = await deliver(
          recipients.flatMap((recipient) =>
            recipient.email
              ? [
                  {
                    to: recipient.email,
                    subject: target.title,
                    text: `${data.message}\n\n— ${me.name} · ${target.title}\n${appUrl()}${
                      recipient.userId || !recipient.token
                        ? `/e/${target.slug}`
                        : `/t/${recipient.token}`
                    }`,
                  },
                ]
              : [],
          ),
        )
      }
      return { ok: true, count: recipients.length, emailed }
    },
  )

// ---------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------

/** Splits the confirmed guests into discussion groups, replacing any earlier split. */
export const makeGroups = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; size: number }) => {
    const size = GROUP_SIZES.find((item) => item === Number(input.size))
    if (!size) throw new Error('INVALID_SIZE')
    return { eventId: idOf(input.eventId), size }
  })
  .handler(async ({ data }): Promise<{ ok: true; groups: number }> => {
    const { db, target } = await guard(data.eventId)
    const rows = await guestRows(db, target)
    const people = rows
      .filter((row) => row.status === 'confirmed')
      .map((row) => ({ id: row.id, progress: row.page ?? 0 }))
    const groups = splitGroups(people, data.size, target.id)
    await db.delete(eventGroup).where(eq(eventGroup.eventId, target.id))
    for (const [position, group] of groups.entries()) {
      const groupId = crypto.randomUUID()
      await db
        .insert(eventGroup)
        .values({ id: groupId, eventId: target.id, position, prompt: group.prompt })
      // D1 allows 100 bound values per statement; each member binds three.
      for (let i = 0; i < group.members.length; i += 25) {
        await db.insert(eventGroupMember).values(
          group.members.slice(i, i + 25).map((member) => ({
            groupId,
            registrationId: member.id,
          })),
        )
      }
    }
    return { ok: true, groups: groups.length }
  })

/** Tells every grouped guest which group they are in, who else is in it and its prompt. */
export const announceGroups = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string }) => ({ eventId: idOf(input.eventId) }))
  .handler(async ({ data }): Promise<{ ok: true; count: number }> => {
    const { me, db, target } = await guard(data.eventId)
    const limit = await consume(db, `manageAnnounce:${me.id}`, { window: HOUR, max: 10 })
    if (!limit.allowed) throw new Error(RATE_LIMITED)
    const [groups, members, rows] = await Promise.all([
      db
        .select({ id: eventGroup.id, prompt: eventGroup.prompt })
        .from(eventGroup)
        .where(eq(eventGroup.eventId, target.id))
        .orderBy(asc(eventGroup.position)),
      db
        .select({
          groupId: eventGroupMember.groupId,
          registrationId: eventGroupMember.registrationId,
        })
        .from(eventGroupMember)
        .innerJoin(eventGroup, eq(eventGroup.id, eventGroupMember.groupId))
        .where(eq(eventGroup.eventId, target.id)),
      guestRows(db, target),
    ])
    if (groups.length === 0) throw new Error('NO_GROUPS')
    const byId = new Map(rows.map((row) => [row.id, row]))
    const emails: OutgoingEmail[] = []
    const summary: string[] = []
    let count = 0
    for (const [index, group] of groups.entries()) {
      const people = members
        .filter((member) => member.groupId === group.id)
        .flatMap((member) => {
          const row = byId.get(member.registrationId)
          return row ? [row] : []
        })
      const names = people.map(nameOf).join(', ')
      summary.push(`Nhóm ${index + 1}: ${names}`)
      const body = `${target.title} · Nhóm ${index + 1}: ${names}. Câu hỏi gợi mở: ${group.prompt}`
      await notifyMany(
        people.flatMap((row) => (row.userId && row.userId !== me.id ? [row.userId] : [])),
        'remind',
        body.slice(0, 900),
        `/e/${target.slug}`,
        db,
      )
      for (const row of people) {
        // Only guests who gave their address themselves: see blastEmailOf.
        const to = row.userId ? null : blastEmailOf(row)
        if (to) {
          emails.push({
            to,
            subject: target.title,
            text: `${body}\n\n${appUrl()}/t/${row.ticketToken ?? ''}`,
          })
        }
      }
      count += people.length
    }
    await deliver(emails)
    await db.insert(eventBlast).values({
      eventId: target.id,
      senderId: me.id,
      channels: ['push'],
      audience: 'confirmed',
      message: summary.join(' · ').slice(0, BLAST_MAX_LENGTH),
      sentCount: count,
    })
    return { ok: true, count }
  })

// ---------------------------------------------------------------------------
// Vote
// ---------------------------------------------------------------------------

/** The current vote of the event, for a caller allowed to change it. */
async function editablePoll(db: Db, me: SessionUser, target: Target) {
  const row = await currentPoll(db, target)
  if (!row) throw new Error('POLL_NOT_FOUND')
  if (row.clubId && !(await isClubAdmin(db, me.id, row.clubId))) throw new Error('NOT_CLUB_ADMIN')
  return row
}

/** Starts a next-book vote: the club's when a club runs the event, else the event's own. */
export const createEventPoll = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; question: string }) => ({
    eventId: idOf(input.eventId),
    question: text(input.question, 140) || 'Sách cho buổi sau?',
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { me, db, target } = await guard(data.eventId)
    const current = await currentPoll(db, target)
    if (current?.open) return { ok: true }
    if (target.clubId) {
      if (!(await isClubAdmin(db, me.id, target.clubId))) throw new Error('NOT_CLUB_ADMIN')
      // The same allowance as a vote started from the club page.
      await enforceLimit(me, 'clubPoll')
      await db.insert(poll).values({ clubId: target.clubId, question: data.question })
      return { ok: true }
    }
    // An event has one vote of its own. Starting again reopens it with its options and
    // its votes, so a first vote, and the points for it, happens once per guest.
    if (current) {
      await db
        .update(poll)
        .set({ open: true, closedAt: null, winnerBookId: null, question: data.question })
        .where(eq(poll.id, current.id))
    } else {
      await db.insert(poll).values({ eventId: target.id, question: data.question })
    }
    return { ok: true }
  })

export const addPollOption = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; bookId: string }) => ({
    eventId: idOf(input.eventId),
    bookId: idOf(input.bookId),
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { me, db, target } = await guard(data.eventId)
    const row = await editablePoll(db, me, target)
    if (!row.open) throw new Error('POLL_CLOSED')
    const [found] = await db
      .select({ id: book.id })
      .from(book)
      .where(eq(book.id, data.bookId))
      .limit(1)
    if (!found) throw new Error('BOOK_NOT_FOUND')
    const [last] = await db
      .select({ n: sql<number>`count(*)` })
      .from(pollOption)
      .where(eq(pollOption.pollId, row.id))
    if ((last?.n ?? 0) >= 12) throw new Error('TOO_MANY_OPTIONS')
    await db
      .insert(pollOption)
      .values({ pollId: row.id, bookId: found.id, position: last?.n ?? 0 })
      .onConflictDoNothing()
    return { ok: true }
  })

/**
 * Closes the vote; the option with most votes wins (the earliest added on a tie). A
 * club's vote also sets the club's current book and tells its members.
 */
export const closeEventPoll = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string }) => ({ eventId: idOf(input.eventId) }))
  .handler(
    async ({ data }): Promise<{ ok: true; winner: string } | { ok: false; reason: 'empty' }> => {
      const { me, db, target } = await guard(data.eventId)
      const row = await editablePoll(db, me, target)
      const options = await db
        .select({
          bookId: pollOption.bookId,
          title: book.title,
          votes: sql<number>`(select count(*) from poll_vote v where v.option_id = ${pollOption.id})`,
        })
        .from(pollOption)
        .innerJoin(book, eq(book.id, pollOption.bookId))
        .where(eq(pollOption.pollId, row.id))
        .orderBy(asc(pollOption.position))
      const winner = options.reduce<(typeof options)[number] | null>(
        (best, option) => (!best || option.votes > best.votes ? option : best),
        null,
      )
      if (!winner) return { ok: false, reason: 'empty' }
      const closed = await db
        .update(poll)
        .set({ open: false, closedAt: new Date(), winnerBookId: winner.bookId })
        .where(and(eq(poll.id, row.id), eq(poll.open, true)))
        .returning({ id: poll.id })
      if (closed.length > 0 && row.clubId) {
        const [clubRow] = await db
          .select({ name: club.name, slug: club.slug })
          .from(club)
          .where(eq(club.id, row.clubId))
          .limit(1)
        await db.update(club).set({ currentBookId: winner.bookId }).where(eq(club.id, row.clubId))
        const members = await db
          .select({ userId: clubMember.userId })
          .from(clubMember)
          .where(and(eq(clubMember.clubId, row.clubId), eq(clubMember.status, 'active')))
          .limit(BLAST_MAX_RECIPIENTS)
        if (clubRow) {
          await notifyMany(
            members.map((member) => member.userId).filter((id) => id !== me.id),
            'poll',
            `${clubRow.name} chốt sách tiếp theo: ${winner.title}.`,
            `/c/${clubRow.slug}?tab=book`,
            db,
          )
        }
      }
      return { ok: true, winner: winner.title }
    },
  )

/**
 * A guest's vote in an event's own next-book vote (not a club's: those are voted on the
 * club page). Open to the event's confirmed guests and to whoever manages it. Voting
 * again moves the vote; the first vote earns reader points.
 */
export const voteEventPoll = createServerFn({ method: 'POST' })
  .validator((input: { pollId: string; optionId: string }) => ({
    pollId: idOf(input.pollId),
    optionId: idOf(input.optionId),
  }))
  .handler(
    async ({
      data,
    }): Promise<{ ok: true } | { ok: false; reason: 'closed' | 'notGuest' | 'limit' }> => {
      const me = await requireUser()
      const db = getDb()
      const [row] = await db
        .select({ id: poll.id, eventId: poll.eventId, open: poll.open })
        .from(poll)
        .innerJoin(pollOption, eq(pollOption.pollId, poll.id))
        .where(and(eq(poll.id, data.pollId), eq(pollOption.id, data.optionId)))
        .limit(1)
      if (!row?.eventId) throw new Error('POLL_NOT_FOUND')
      if (!row.open) return { ok: false, reason: 'closed' }
      const target = await loadEvent(db, { id: row.eventId })
      if (!target) throw new Error('POLL_NOT_FOUND')
      const limit = await consume(db, `pollVote:${me.id}`, { window: 60, max: 30 })
      if (!limit.allowed) return { ok: false, reason: 'limit' }
      if (!(await mayManage(db, me, target))) {
        const [mine] = await db
          .select({ id: registration.id })
          .from(registration)
          .where(
            and(
              eq(registration.eventId, target.id),
              eq(registration.userId, me.id),
              eq(registration.status, 'confirmed'),
            ),
          )
          .limit(1)
        if (!mine) return { ok: false, reason: 'notGuest' }
      }
      // The insert decides who voted first, so two requests at once earn the points once.
      const first = await db
        .insert(pollVote)
        .values({ pollId: row.id, optionId: data.optionId, userId: me.id })
        .onConflictDoNothing()
        .returning({ id: pollVote.id })
      if (first.length > 0) {
        await awardPoints(me.id, POINTS.vote, db)
      } else {
        await db
          .update(pollVote)
          .set({ optionId: data.optionId })
          .where(and(eq(pollVote.pollId, row.id), eq(pollVote.userId, me.id)))
      }
      return { ok: true }
    },
  )

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

/** The switches, the capacity and (Pro) the custom address of the event. */
export const updateEventSettings = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      eventId: string
      requiresApproval?: boolean
      waitlistEnabled?: boolean
      showGuests?: boolean
      capacity?: number
      slug?: string
    }) => ({
      eventId: idOf(input.eventId),
      requiresApproval:
        typeof input.requiresApproval === 'boolean' ? input.requiresApproval : undefined,
      waitlistEnabled:
        typeof input.waitlistEnabled === 'boolean' ? input.waitlistEnabled : undefined,
      showGuests: typeof input.showGuests === 'boolean' ? input.showGuests : undefined,
      capacity:
        input.capacity === undefined
          ? undefined
          : Math.max(1, Math.min(MAX_CAPACITY, Math.floor(Number(input.capacity)) || 1)),
      slug: input.slug === undefined ? undefined : slugify(String(input.slug), 60),
    }),
  )
  .handler(
    async ({
      data,
    }): Promise<
      | { ok: true; slug: string }
      | { ok: false; reason: 'belowConfirmed' | 'slugTaken' | 'slugShort' | 'needsPro' }
    > => {
      const { me, db, target } = await guard(data.eventId)
      const { eventId: _eventId, slug, capacity, ...switches } = data
      const changes: Partial<typeof event.$inferInsert> = Object.fromEntries(
        Object.entries(switches).filter(([, value]) => value !== undefined),
      )
      if (slug !== undefined && slug !== target.slug) {
        if (!isPro(me)) return { ok: false, reason: 'needsPro' }
        if (slug.length < 3) return { ok: false, reason: 'slugShort' }
        const [clash] = await db
          .select({ id: event.id })
          .from(event)
          .where(eq(event.slug, slug))
          .limit(1)
        if (clash) return { ok: false, reason: 'slugTaken' }
        changes.slug = slug
      }
      if (capacity !== undefined) changes.capacity = capacity
      if (Object.keys(changes).length === 0) return { ok: true, slug: target.slug }
      try {
        const updated = await db
          .update(event)
          .set(changes)
          .where(
            and(
              eq(event.id, target.id),
              // In the same statement as the write, so a registration arriving now cannot
              // slip under a lowered capacity.
              capacity === undefined ? sql`1 = 1` : sql`${capacity} >= ${seatsTaken(target.id)}`,
            ),
          )
          .returning({ slug: event.slug })
        if (!updated[0]) return { ok: false, reason: 'belowConfirmed' }
        return { ok: true, slug: updated[0].slug }
      } catch (error) {
        // Two events asking for the same address at once: the unique index decides.
        if (changes.slug && String(error).includes('UNIQUE')) {
          return { ok: false, reason: 'slugTaken' }
        }
        throw error
      }
    },
  )

/** Switches an integration on or off. The flag is stored; see the Manage screen for what each does. */
export const setIntegration = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; key: string; on: boolean }) => {
    const key = INTEGRATION_KEYS.find((item) => item === input.key)
    if (!key) throw new Error('INVALID_INTEGRATION')
    return { eventId: idOf(input.eventId), key, on: input.on === true }
  })
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; reason: 'needsPro' }> => {
    const { me, db, target } = await guard(data.eventId)
    if (data.on && PRO_INTEGRATIONS.includes(data.key) && !isPro(me)) {
      return { ok: false, reason: 'needsPro' }
    }
    await db
      .update(event)
      .set({ integrations: { ...target.integrations, [data.key]: data.on } })
      .where(eq(event.id, target.id))
    return { ok: true }
  })

export const addDiscountCode = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; code: string; percent: number }) => {
    // The same rule registration looks a code up by, so a code with a dash still matches.
    const code = parseDiscountCode(input.code)
    const percent = Math.floor(Number(input.percent))
    if (!code) throw new Error('INVALID_CODE')
    if (!(percent >= 1 && percent <= 100)) throw new Error('INVALID_PERCENT')
    return { eventId: idOf(input.eventId), code, percent }
  })
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; reason: 'exists' | 'many' }> => {
    const { db, target } = await guard(data.eventId)
    const [count] = await db
      .select({ n: sql<number>`count(*)` })
      .from(discountCode)
      .where(eq(discountCode.eventId, target.id))
    if ((count?.n ?? 0) >= 20) return { ok: false, reason: 'many' }
    const added = await db
      .insert(discountCode)
      .values({ eventId: target.id, code: data.code, percent: data.percent })
      .onConflictDoNothing()
      .returning({ id: discountCode.id })
    return added.length > 0 ? { ok: true } : { ok: false, reason: 'exists' }
  })

export const removeDiscountCode = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; codeId: string }) => ({
    eventId: idOf(input.eventId),
    codeId: idOf(input.codeId),
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { db, target } = await guard(data.eventId)
    await db
      .delete(discountCode)
      .where(and(eq(discountCode.id, data.codeId), eq(discountCode.eventId, target.id)))
    return { ok: true }
  })

/**
 * Cancels the event and tells every guest (in the app, and by email through the
 * notification outbox). Uses the same steps as the host's cancel on the event page, and
 * also lets an admin of the event's club do it.
 */
export const cancelManagedEvent = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string }) => ({ eventId: idOf(input.eventId) }))
  .handler(async ({ data }): Promise<{ ok: true; notified: number }> => {
    const { me, db, target } = await guard(data.eventId)
    if (hasEnded(target)) throw new Error('EVENT_ENDED')
    // Only the request that actually cancels notifies, so a double tap tells guests once.
    if (!(await cancelEventRow(db, { eventId: target.id, hostId: target.hostId }))) {
      return { ok: true, notified: 0 }
    }
    const notified = await notifyGuests(db, {
      eventId: target.id,
      type: 'event_cancelled',
      actorId: me.id,
    })
    // Guests without an account have no inbox in the app: they hear by email.
    const guests = await db
      .select({ email: registration.guestEmail })
      .from(registration)
      .where(
        and(
          eq(registration.eventId, target.id),
          inArray(registration.status, ['confirmed', 'pending', 'waitlisted']),
          sql`${registration.userId} is null and ${registration.guestEmail} is not null`,
        ),
      )
      .limit(BLAST_MAX_RECIPIENTS)
    const emailed = await deliver(
      guests.flatMap((guest) =>
        guest.email
          ? [
              {
                to: guest.email,
                subject: `Đã huỷ / Cancelled: ${target.title}`,
                text: `Rất tiếc, “${target.title}” đã bị huỷ.\n\n“${target.title}” has been cancelled.`,
              },
            ]
          : [],
      ),
    )
    await db.insert(eventBlast).values({
      eventId: target.id,
      senderId: me.id,
      channels: ['email', 'push'],
      audience: 'all',
      message: `Rất tiếc, ${target.title} đã bị hủy.`,
      sentCount: notified + emailed,
    })
    return { ok: true, notified: notified + emailed }
  })
