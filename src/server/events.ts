import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, inArray, ne, or, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import type { FormatId, ThemeId } from '#/lib/catalog'
import { sendEmail } from '#/lib/email'
import {
  type EventFormErrors,
  type EventFormInput,
  eventToFormInput,
  parseEventForm,
  scheduleChanged,
} from '#/lib/event-form'
import { type GuestState, guestState, type RegistrationStatus, visibleGroups } from '#/lib/events'
import { isReceiptKey } from '#/lib/media'
import { initialPayment, normalizeCode, orderTotal, parseGuest, sourceOf } from '#/lib/registration'
import { eventPreviewable } from '#/lib/share-meta'
import { slugify } from '#/lib/slug'
import type { PaymentState } from '#/lib/view-models'
import { currentUser, requireUser } from './auth.server'
import { listed } from './catalogue.server'
import { disconnectFromShared } from './chat-socket.server'
import { managesClub, notifyClubFollowers } from './club-queries.server'
import {
  cancelEventRow,
  notifyGuests,
  saveTicketTypes,
  ticketsInUse,
  updateEventRow,
} from './event-changes.server'
import {
  confirmedCount,
  hostActive,
  listColumns,
  upcoming,
  waitingCount,
} from './event-queries.server'
import { enforceLimit, RATE_LIMITED } from './limits.server'
import { notifyText } from './notify.server'
import { consume, mayEmailAddress } from './rate-limit.server'
import {
  cancelRegistrationRow,
  createRegistration,
  type PromotedGuest,
  promoteWaitlist,
} from './registration.server'
import { clientIp, rememberedTickets, rememberTicket, siteOrigin } from './ticket-cookie.server'

const {
  event,
  registration,
  user,
  club,
  book,
  ticketType,
  discountCode,
  shelfEntry,
  clubFollow,
  clubMember,
  eventFeedback,
  eventGroup,
  eventGroupMember,
} = schema

export type EventListItem = {
  id: string
  slug: string
  title: string
  startsAt: Date
  endsAt: Date | null
  timezone: string
  locationName: string | null
  capacity: number | null
  priceVnd: number
  coverImageKey: string | null
  hostName: string
  taken: number
  format: FormatId
  theme: ThemeId | null
  city: string | null
  onlineKind: 'meet' | 'zoom' | null
  priceMaxVnd: number
  clubName: string | null
}

/** Escapes LIKE wildcards so a search for "100%" matches literally. */
const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

/** Upcoming public events, optionally filtered by a search query (HOME-01, DISC-01). */
export const listEvents = createServerFn({ method: 'GET' })
  .validator((input: { q?: string } | undefined) => ({
    q: (input?.q ?? '').trim().slice(0, 80),
  }))
  .handler(async ({ data }): Promise<EventListItem[]> => {
    const pattern = likePattern(data.q)
    const matches = data.q
      ? or(
          sql`${event.title} like ${pattern} escape '\\'`,
          sql`${event.description} like ${pattern} escape '\\'`,
          sql`${event.locationName} like ${pattern} escape '\\'`,
          sql`${event.locationAddress} like ${pattern} escape '\\'`,
        )
      : undefined
    return getDb()
      .select(listColumns)
      .from(event)
      .innerJoin(user, eq(user.id, event.hostId))
      .where(
        and(
          eq(event.status, 'published'),
          eq(event.visibility, 'public'),
          upcoming(),
          hostActive(),
          matches,
        ),
      )
      .orderBy(asc(event.startsAt))
      .limit(60)
  })

/** The signed-in user's upcoming registrations and hosted events (HOME-02). */
export const listMyEvents = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{
    registered: (EventListItem & { status: RegistrationStatus })[]
    hosting: EventListItem[]
  }> => {
    const me = await currentUser()
    if (!me) return { registered: [], hosting: [] }
    const db = getDb()
    const [registered, hosting] = await Promise.all([
      db
        .select({ ...listColumns, status: registration.status })
        .from(registration)
        .innerJoin(event, eq(event.id, registration.eventId))
        .innerJoin(user, eq(user.id, event.hostId))
        .where(
          and(
            eq(registration.userId, me.id),
            ne(registration.status, 'cancelled'),
            inArray(event.status, ['published', 'cancelled']),
            upcoming(),
          ),
        )
        .orderBy(asc(event.startsAt)),
      db
        .select(listColumns)
        .from(event)
        .innerJoin(user, eq(user.id, event.hostId))
        .where(
          and(eq(event.hostId, me.id), inArray(event.status, ['draft', 'published']), upcoming()),
        )
        .orderBy(asc(event.startsAt)),
    ])
    return { registered, hosting }
  },
)

// ---------------------------------------------------------------------------
// The event page
// ---------------------------------------------------------------------------

export type EventPerson = {
  /** The registration's id: guests without an account have no user id. */
  id: string
  userId: string | null
  name: string
  image: string | null
  hue: number | null
  city: string | null
  booksThisYear: number
}

export type MyRegistration = {
  id: string
  status: Exclude<RegistrationStatus, 'cancelled'>
  state: GuestState
  paymentState: PaymentState
  paymentMethod: 'qr' | 'cash' | null
  quantity: number
  amountVnd: number
  ticketName: string | null
  /** The secret in the ticket's QR and link. */
  ticketToken: string
  /** 1-based place in the waitlist; 0 when not waiting. */
  waitlistPosition: number
  /** The name on the ticket. */
  name: string
}

export type EventTicket = { id: string; name: string; priceVnd: number; groupSize: number }

export type EventDetail = {
  id: string
  slug: string
  title: string
  description: string | null
  startsAt: Date
  endsAt: Date | null
  timezone: string
  locationName: string | null
  locationAddress: string | null
  city: string | null
  format: FormatId
  theme: ThemeId | null
  coverImageKey: string | null
  onlineKind: 'meet' | 'zoom' | null
  /** The meeting link: sent only to the host and to confirmed guests. */
  onlineUrl: string | null
  capacity: number | null
  requiresApproval: boolean
  waitlistEnabled: boolean
  showGuests: boolean
  priceVnd: number
  priceMaxVnd: number
  costBreakdown: { label: string; amountVnd: number }[]
  bring: string | null
  cancellationPolicy: string | null
  visibility: 'public' | 'unlisted'
  status: 'draft' | 'published' | 'cancelled'
  /** Link previews may show its details (see src/lib/share-meta.ts). */
  previewable: boolean
  ended: boolean
  book: { id: string; slug: string; title: string; author: string; pages: number } | null
  pageFrom: number | null
  pageTo: number | null
  /** The viewer's page in the book: null when not on their shelf, undefined signed out. */
  myPage: number | null | undefined
  /** True when the book is on the viewer's shelf (any status). */
  bookOnShelf: boolean
  club: { id: string; slug: string; name: string; following: boolean } | null
  host: {
    id: string
    name: string
    image: string | null
    hue: number | null
    hostedCount: number
    /** Average of real reviews, one decimal; null before the first review. */
    rating: number | null
    reviews: number
    responseMinutes: number | null
    onTimePercent: number | null
  }
  tickets: EventTicket[]
  taken: number
  waitlisted: number
  /** Guests still waiting for the host's approval. */
  pending: number
  /** Confirmed guests, oldest first; empty when the host keeps the list private. */
  guests: EventPerson[]
  /** How many confirmed registrations there are, whether or not the list is shown. */
  guestCount: number
  guestsHidden: boolean
  /**
   * Discussion groups, once the host has made them; null before, and after the event.
   * With the guest list hidden, only the viewer's own group.
   */
  groups:
    | {
        number: number
        prompt: string
        members: { id: string; name: string; hue: number | null; image: string | null }[]
      }[]
    | null
  /** The viewer's own review, and everyone else's. */
  myFeedback: { stars: number; body: string | null } | null
  feedback: {
    id: string
    name: string
    hue: number | null
    image: string | null
    stars: number
    body: string | null
  }[]
  /** True when the viewer checked in to this past event and has not reviewed it. */
  canReview: boolean
  /** Up to two more upcoming sessions of the same club. */
  others: EventListItem[]
  /** The viewer's own registration, if any. */
  my: MyRegistration | null
  viewerIsHost: boolean
}

type Viewer = { id: string } | null

/** The condition that finds the viewer's registration: their account, or a remembered ticket. */
function viewerRegistration(me: Viewer) {
  if (me) return eq(registration.userId, me.id)
  const tokens = rememberedTickets()
  return tokens.length > 0 ? inArray(registration.ticketToken, tokens) : null
}

const booksThisYear = () => {
  const start = Date.UTC(new Date().getUTCFullYear(), 0, 1) - 7 * 3_600_000
  return sql<number>`(
    select count(*) from shelf_entry
    where shelf_entry.user_id = registration.user_id and shelf_entry.status = 'done'
      and shelf_entry.finished_at >= ${start}
  )`
}

/** One event by slug, readable signed out (PLAT-02, EVP-01). Null when missing. */
export const getEvent = createServerFn({ method: 'GET' })
  .validator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 120) }))
  .handler(async ({ data }): Promise<EventDetail | null> => {
    const db = getDb()
    const [row] = await db
      .select({
        event,
        hostName: user.name,
        hostImage: user.image,
        hostHue: user.avatarHue,
        hostResponseMinutes: user.hostResponseMinutes,
        hostOnTimePercent: user.hostOnTimePercent,
        hostSuspendedAt: user.suspendedAt,
        taken: confirmedCount,
        waitlisted: waitingCount,
        pending: sql<number>`(
          select count(*) from registration
          where registration.event_id = event.id and registration.status = 'pending'
        )`,
      })
      .from(event)
      .innerJoin(user, eq(user.id, event.hostId))
      .where(eq(event.slug, data.slug))
      .limit(1)
    if (!row) return null

    const me = await currentUser()
    const e = row.event
    const viewerIsHost = me?.id === e.hostId
    // A removed event reads as missing to everyone, its host included.
    if (e.status === 'removed') return null
    if (e.status === 'draft' && !viewerIsHost) return null
    const ended = (e.endsAt ?? e.startsAt).getTime() < Date.now()
    const mineWhere = viewerRegistration(me)

    const [
      clubRows,
      bookRows,
      tickets,
      [hosted],
      [rated],
      mineRows,
      shelfRows,
      followRows,
      confirmed,
      groupRows,
      feedbackRows,
    ] = await Promise.all([
      e.clubId
        ? db
            .select({
              id: club.id,
              slug: club.slug,
              name: club.name,
              responseMinutes: club.responseMinutes,
              onTimePercent: club.onTimePercent,
              removedAt: club.removedAt,
            })
            .from(club)
            .where(eq(club.id, e.clubId))
            .limit(1)
        : Promise.resolve([]),
      e.bookId
        ? db
            .select({
              id: book.id,
              slug: book.slug,
              title: book.title,
              author: book.author,
              pages: book.pages,
            })
            .from(book)
            .where(eq(book.id, e.bookId))
            .limit(1)
        : Promise.resolve([]),
      db
        .select({
          id: ticketType.id,
          name: ticketType.name,
          priceVnd: ticketType.priceVnd,
          groupSize: ticketType.groupSize,
        })
        .from(ticketType)
        .where(eq(ticketType.eventId, e.id))
        .orderBy(asc(ticketType.position), asc(ticketType.createdAt)),
      db
        .select({ n: sql<number>`count(*)` })
        .from(event)
        .where(and(eq(event.hostId, e.hostId), eq(event.status, 'published'))),
      // The public rating: every review of the club's sessions, or of this host's.
      db
        .select({
          average: sql<number | null>`avg(${eventFeedback.stars})`,
          n: sql<number>`count(*)`,
        })
        .from(eventFeedback)
        .innerJoin(event, eq(event.id, eventFeedback.eventId))
        .where(e.clubId ? eq(event.clubId, e.clubId) : eq(event.hostId, e.hostId)),
      mineWhere
        ? db
            .select({
              id: registration.id,
              status: registration.status,
              checkedInAt: registration.checkedInAt,
              paymentState: registration.paymentState,
              paymentMethod: registration.paymentMethod,
              quantity: registration.quantity,
              amountVnd: registration.amountVnd,
              ticketToken: registration.ticketToken,
              guestName: registration.guestName,
              createdAt: registration.createdAt,
              ticketName: sql<string | null>`(
                select ticket_type.name from ticket_type
                where ticket_type.id = registration.ticket_type_id
              )`,
            })
            .from(registration)
            .where(
              and(eq(registration.eventId, e.id), mineWhere, ne(registration.status, 'cancelled')),
            )
            .limit(1)
        : Promise.resolve([]),
      me && e.bookId
        ? db
            .select({ page: shelfEntry.page, status: shelfEntry.status })
            .from(shelfEntry)
            .where(and(eq(shelfEntry.userId, me.id), eq(shelfEntry.bookId, e.bookId)))
            .limit(1)
        : Promise.resolve([]),
      me && e.clubId
        ? db
            .select({ id: clubFollow.id })
            .from(clubFollow)
            .where(and(eq(clubFollow.userId, me.id), eq(clubFollow.clubId, e.clubId)))
            .limit(1)
        : Promise.resolve([]),
      db
        .select({
          id: registration.id,
          userId: registration.userId,
          name: sql<string>`coalesce(${user.name}, ${registration.guestName}, '')`,
          image: user.image,
          hue: user.avatarHue,
          city: user.city,
          booksThisYear: booksThisYear(),
        })
        .from(registration)
        .leftJoin(user, eq(user.id, registration.userId))
        .where(and(eq(registration.eventId, e.id), eq(registration.status, 'confirmed')))
        .orderBy(asc(registration.createdAt))
        .limit(200),
      ended
        ? Promise.resolve([])
        : db
            .select({ id: eventGroup.id, prompt: eventGroup.prompt })
            .from(eventGroup)
            .where(eq(eventGroup.eventId, e.id))
            .orderBy(asc(eventGroup.position)),
      db
        .select({
          id: eventFeedback.id,
          userId: eventFeedback.userId,
          name: user.name,
          hue: user.avatarHue,
          image: user.image,
          stars: eventFeedback.stars,
          body: eventFeedback.body,
        })
        .from(eventFeedback)
        .innerJoin(user, eq(user.id, eventFeedback.userId))
        .where(eq(eventFeedback.eventId, e.id))
        .orderBy(desc(eventFeedback.createdAt))
        .limit(50),
    ])

    const clubRow = clubRows[0] && !clubRows[0].removedAt ? clubRows[0] : null
    const mine = mineRows[0] && mineRows[0].status !== 'cancelled' ? mineRows[0] : null
    const [groupMembers, others, [ahead]] = await Promise.all([
      groupRows.length > 0
        ? db
            .select({
              groupId: eventGroupMember.groupId,
              id: registration.id,
              name: sql<string>`coalesce(${user.name}, ${registration.guestName}, '')`,
              hue: user.avatarHue,
              image: user.image,
            })
            .from(eventGroupMember)
            // By the event, not by a list of group ids: D1 binds 100 values at most.
            .innerJoin(eventGroup, eq(eventGroup.id, eventGroupMember.groupId))
            .innerJoin(registration, eq(registration.id, eventGroupMember.registrationId))
            .leftJoin(user, eq(user.id, registration.userId))
            .where(and(eq(eventGroup.eventId, e.id), eq(registration.status, 'confirmed')))
        : Promise.resolve([]),
      clubRow
        ? db
            .select(listColumns)
            .from(event)
            .innerJoin(user, eq(user.id, event.hostId))
            .where(
              and(
                eq(event.clubId, clubRow.id),
                ne(event.id, e.id),
                eq(event.status, 'published'),
                eq(event.visibility, 'public'),
                upcoming(),
                hostActive(),
              ),
            )
            .orderBy(asc(event.startsAt))
            .limit(2)
        : Promise.resolve([]),
      mine?.status === 'waitlisted'
        ? db
            .select({ n: sql<number>`count(*)` })
            .from(registration)
            .where(
              and(
                eq(registration.eventId, e.id),
                eq(registration.status, 'waitlisted'),
                sql`${registration.createdAt} <= ${mine.createdAt.getTime()}`,
              ),
            )
        : Promise.resolve([{ n: 0 }]),
    ])

    const state = mine ? guestState(mine) : null
    const my: MyRegistration | null =
      mine && state
        ? {
            id: mine.id,
            status: mine.status as MyRegistration['status'],
            state,
            paymentState: mine.paymentState,
            paymentMethod: mine.paymentMethod,
            quantity: mine.quantity,
            amountVnd: mine.amountVnd,
            ticketName: mine.ticketName,
            ticketToken: mine.ticketToken ?? '',
            waitlistPosition: ahead?.n ?? 0,
            name: me?.name ?? mine.guestName ?? '',
          }
        : null
    const myFeedback = me ? (feedbackRows.find((item) => item.userId === me.id) ?? null) : null
    const guestsShown = e.showGuests || viewerIsHost
    // Groups name guests, so they follow the guest list: with the list hidden, a confirmed
    // guest sees the group they are in and nobody sees the others.
    const groups = visibleGroups(
      groupRows.map((group) => ({
        prompt: group.prompt,
        members: groupMembers
          .filter((member) => member.groupId === group.id)
          .map(({ id, name, hue, image }) => ({ id, name, hue, image })),
      })),
      { guestsShown, registrationId: my?.status === 'confirmed' ? my.id : null },
    )

    return {
      id: e.id,
      slug: e.slug,
      title: e.title,
      description: e.description,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
      timezone: e.timezone,
      locationName: e.locationName,
      locationAddress: e.locationAddress,
      city: e.city,
      format: e.format,
      theme: e.theme,
      coverImageKey: e.coverImageKey,
      onlineKind: e.onlineKind,
      onlineUrl: viewerIsHost || my?.status === 'confirmed' ? e.onlineUrl : null,
      capacity: e.capacity,
      requiresApproval: e.requiresApproval,
      waitlistEnabled: e.waitlistEnabled,
      showGuests: e.showGuests,
      priceVnd: e.priceVnd,
      priceMaxVnd: Math.max(e.priceVnd, e.priceMaxVnd),
      costBreakdown: e.costBreakdown ?? [],
      bring: e.bring,
      cancellationPolicy: e.cancellationPolicy,
      visibility: e.visibility,
      status: e.status as EventDetail['status'],
      previewable: eventPreviewable({
        visibility: e.visibility,
        status: e.status,
        hostSuspended: row.hostSuspendedAt !== null,
      }),
      ended,
      book: bookRows[0] ?? null,
      pageFrom: e.pageFrom,
      pageTo: e.pageTo,
      myPage: me ? (shelfRows[0]?.page ?? null) : undefined,
      bookOnShelf: shelfRows.length > 0,
      club: clubRow
        ? {
            id: clubRow.id,
            slug: clubRow.slug,
            name: clubRow.name,
            following: followRows.length > 0,
          }
        : null,
      host: {
        id: e.hostId,
        name: row.hostName,
        image: row.hostImage,
        hue: row.hostHue,
        hostedCount: hosted?.n ?? 0,
        rating: rated?.average == null ? null : Math.round(rated.average * 10) / 10,
        reviews: rated?.n ?? 0,
        responseMinutes: clubRow?.responseMinutes ?? row.hostResponseMinutes,
        onTimePercent: clubRow?.onTimePercent ?? row.hostOnTimePercent,
      },
      tickets,
      taken: row.taken,
      waitlisted: row.waitlisted,
      pending: row.pending,
      guests: guestsShown ? confirmed : [],
      guestCount: confirmed.length,
      guestsHidden: !guestsShown,
      groups,
      myFeedback: myFeedback ? { stars: myFeedback.stars, body: myFeedback.body } : null,
      feedback: feedbackRows
        .filter((item) => item.userId !== me?.id)
        .map(({ id, name, hue, image, stars, body }) => ({ id, name, hue, image, stars, body })),
      canReview: ended && state === 'in' && !myFeedback && Boolean(me),
      others,
      my,
      viewerIsHost,
    }
  })

// ---------------------------------------------------------------------------
// Registering and cancelling
// ---------------------------------------------------------------------------

export type RegisterInput = {
  eventId: string
  ticketTypeId?: string | null
  quantity?: number
  code?: string | null
  method?: 'qr' | 'cash' | null
  /** R2 key of the transfer receipt (see /api/receipt). */
  receiptKey?: string | null
  /** Name and email, for a guest without an account. */
  guest?: { name: string; email: string } | null
  /** Where the guest came from (`?src=`). */
  source?: string | null
}

export type RegisterResult = {
  status: RegistrationStatus
  paymentState: PaymentState
  /**
   * The secret in the ticket's QR and link. Empty when a guest without an account gave an
   * email that already holds a registration: the link was sent to that address instead.
   */
  ticketToken: string
  /** 1-based place in the waitlist; 0 when not waiting. */
  waitlistPosition: number
}

const GUEST_REGISTER = { window: 3600, max: 10 }

async function waitlistPlace(eventId: string, registrationId: string): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)` })
    .from(registration)
    .where(
      and(
        eq(registration.eventId, eventId),
        eq(registration.status, 'waitlisted'),
        sql`${registration.createdAt} <= (select r.created_at from registration r where r.id = ${registrationId})`,
      ),
    )
  return row?.n ?? 0
}

/**
 * Emails a guest without an account the link to their ticket. Never throws. The address
 * was typed by whoever registered, so it is capped per address: past the cap nothing is
 * sent (the guest still has the ticket on screen).
 */
async function emailTicket(input: {
  to: string
  name: string
  title: string
  status: RegistrationStatus
  token: string
}): Promise<void> {
  const link = `${siteOrigin()}/t/${input.token}`
  const line =
    input.status === 'confirmed'
      ? ['Bạn đã có chỗ tại', 'You have a place at']
      : input.status === 'waitlisted'
        ? ['Bạn đang ở danh sách chờ của', 'You are on the waitlist for']
        : ['Yêu cầu tham gia của bạn đã được gửi tới', 'Your request to join was sent for']
  try {
    if (!(await mayEmailAddress(getDb(), input.to))) return
    await sendEmail({
      to: input.to,
      subject: `Vé / Ticket: ${input.title}`,
      text: [
        `Chào ${input.name},`,
        `${line[0]} “${input.title}”. Vé và trạng thái đăng ký của bạn ở liên kết dưới đây. Hãy giữ liên kết này riêng tư.`,
        '',
        `${line[1]} “${input.title}”. Your ticket and registration status are at the link below. Keep this link private.`,
        '',
        link,
      ].join('\n'),
    })
  } catch (error) {
    console.error('ticket email failed', error)
  }
}

/** Tells the people a cancellation moved up from the waitlist: in the app, or by email. */
async function tellPromoted(
  promoted: PromotedGuest[],
  target: { id: string; slug: string; title: string },
): Promise<void> {
  for (const guest of promoted) {
    if (guest.userId) {
      await notifyText(
        guest.userId,
        'wait',
        `Có chỗ trống: bạn đã được đưa lên từ danh sách chờ của ${target.title}.`,
        `/e/${target.slug}`,
        { eventId: target.id },
      )
    } else if (guest.guestEmail) {
      await emailTicket({
        to: guest.guestEmail,
        name: guest.guestName ?? '',
        title: target.title,
        status: 'confirmed',
        token: guest.ticketToken,
      })
    }
  }
}

/**
 * Registers the caller: with their account, or with a name and an email when signed out.
 * Picks the ticket, applies a discount code, and lands confirmed, pending (the host
 * approves) or waitlisted (full) in one statement that also counts the seats (EVP-08).
 */
export const registerForEvent = createServerFn({ method: 'POST' })
  .validator((input: RegisterInput) => ({
    eventId: String(input.eventId),
    ticketTypeId: typeof input.ticketTypeId === 'string' ? input.ticketTypeId.slice(0, 64) : null,
    quantity: Number(input.quantity ?? 1),
    code: normalizeCode(input.code),
    method:
      input.method === 'cash' ? ('cash' as const) : input.method === 'qr' ? ('qr' as const) : null,
    receiptKey: isReceiptKey(input.receiptKey) ? input.receiptKey : null,
    guest: parseGuest(input.guest),
    source: sourceOf(input.source),
  }))
  .handler(async ({ data }): Promise<RegisterResult> => {
    const me = await currentUser()
    if (me?.suspended) throw new Error('SUSPENDED')
    if (!me && !data.guest) throw new Error('GUEST_REQUIRED')
    const db = getDb()
    const [target] = await db
      .select({
        id: event.id,
        slug: event.slug,
        title: event.title,
        hostId: event.hostId,
        status: event.status,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        priceVnd: event.priceVnd,
        hostSuspendedAt: user.suspendedAt,
      })
      .from(event)
      .innerJoin(user, eq(user.id, event.hostId))
      .where(eq(event.id, data.eventId))
      .limit(1)
    // A suspended host's event takes no new guests.
    if (target?.status !== 'published' || target.hostSuspendedAt) throw new Error('EVENT_NOT_OPEN')
    if ((target.endsAt ?? target.startsAt).getTime() < Date.now()) throw new Error('EVENT_ENDED')
    if (me && target.hostId === me.id) throw new Error('HOST_CANNOT_REGISTER')
    if (me) await enforceLimit(me, 'register')
    else if (!(await consume(db, `guestRegister:${clientIp()}`, GUEST_REGISTER)).allowed) {
      throw new Error(RATE_LIMITED)
    }

    const [tickets, codes] = await Promise.all([
      db
        .select()
        .from(ticketType)
        .where(eq(ticketType.eventId, target.id))
        .orderBy(asc(ticketType.position), asc(ticketType.createdAt)),
      data.code
        ? db
            .select({ code: discountCode.code, percent: discountCode.percent })
            .from(discountCode)
            .where(and(eq(discountCode.eventId, target.id), eq(discountCode.code, data.code)))
            .limit(1)
        : Promise.resolve([]),
    ])
    const ticket = tickets.find((item) => item.id === data.ticketTypeId) ?? tickets[0] ?? null
    const discount = codes[0] ?? null
    const order = orderTotal({
      priceVnd: ticket?.priceVnd ?? target.priceVnd,
      groupSize: ticket?.groupSize ?? 1,
      quantity: data.quantity,
      discountPercent: discount?.percent,
    })
    const payment = initialPayment(order.total, data.method, Boolean(data.receiptKey))

    const created = await createRegistration(db, {
      eventId: target.id,
      userId: me?.id ?? null,
      guest: me ? null : data.guest,
      ticketTypeId: ticket?.id ?? null,
      quantity: order.quantity,
      amountVnd: order.total,
      paymentState: payment.paymentState,
      paymentMethod: payment.paymentMethod,
      receiptKey: payment.paymentState === 'receipt' ? data.receiptKey : null,
      discountCode: discount?.code ?? null,
      discountPercent: discount?.percent ?? null,
      source: data.source,
    })
    if (!created) {
      // Nothing was written: this person is already registered, or the event is full
      // with no waitlist, or it stopped being open since it was read above.
      const [existing] = await db
        .select({
          id: registration.id,
          status: registration.status,
          paymentState: registration.paymentState,
          ticketToken: registration.ticketToken,
          guestName: registration.guestName,
        })
        .from(registration)
        .where(
          and(
            eq(registration.eventId, target.id),
            me
              ? eq(registration.userId, me.id)
              : eq(registration.guestEmail, data.guest?.email ?? ''),
          ),
        )
        .limit(1)
      if (existing && existing.status !== 'cancelled') {
        if (!me) {
          // A guest's ticket is a secret: it is not handed to whoever types their email,
          // and the answer does not say what that address holds. The link goes to the
          // address itself (capped per address), so its owner finds the ticket again.
          if (data.guest && existing.ticketToken) {
            await emailTicket({
              to: data.guest.email,
              name: existing.guestName ?? data.guest.name,
              title: target.title,
              status: existing.status,
              token: existing.ticketToken,
            })
          }
          return { status: 'confirmed', paymentState: 'free', ticketToken: '', waitlistPosition: 0 }
        }
        return {
          status: existing.status,
          paymentState: existing.paymentState,
          ticketToken: existing.ticketToken ?? '',
          waitlistPosition:
            existing.status === 'waitlisted' ? await waitlistPlace(target.id, existing.id) : 0,
        }
      }
      const [open] = await db
        .select({ status: event.status })
        .from(event)
        .where(eq(event.id, target.id))
        .limit(1)
      throw new Error(open?.status === 'published' ? 'EVENT_FULL' : 'EVENT_NOT_OPEN')
    }

    const who = me?.name || data.guest?.name || 'Một khách'
    const manage = `/e/${target.slug}/manage?tab=guests`
    if (created.status === 'pending') {
      await notifyText(target.hostId, 'approve', `${who} xin tham gia ${target.title}.`, manage, {
        actorId: me?.id,
        eventId: target.id,
      })
    } else if (created.status === 'waitlisted') {
      await notifyText(
        target.hostId,
        'wait',
        `${who} vào danh sách chờ của ${target.title}.`,
        manage,
        { actorId: me?.id, eventId: target.id },
      )
    } else if (payment.paymentState === 'receipt') {
      await notifyText(
        target.hostId,
        'pay',
        `${who} đã gửi biên lai chuyển khoản cho ${target.title}.`,
        manage,
        { actorId: me?.id, eventId: target.id },
      )
    } else {
      await notifyText(target.hostId, 'reg', `${who} đã đăng ký ${target.title}.`, manage, {
        actorId: me?.id,
        eventId: target.id,
      })
    }
    if (me) {
      await notifyText(
        me.id,
        created.status === 'pending' ? 'approve' : created.status === 'waitlisted' ? 'wait' : 'ok',
        created.status === 'pending'
          ? `Đã gửi yêu cầu tham gia ${target.title}.`
          : created.status === 'waitlisted'
            ? `Bạn đã vào danh sách chờ của ${target.title}.`
            : `Đăng ký thành công: ${target.title}.`,
        `/e/${target.slug}`,
        { eventId: target.id },
      )
    } else if (data.guest) {
      rememberTicket(created.ticketToken)
      await emailTicket({
        to: data.guest.email,
        name: data.guest.name,
        title: target.title,
        status: created.status,
        token: created.ticketToken,
      })
    }
    return {
      status: created.status,
      paymentState: payment.paymentState,
      ticketToken: created.ticketToken,
      waitlistPosition:
        created.status === 'waitlisted' ? await waitlistPlace(target.id, created.id) : 0,
    }
  })

/**
 * Withdraws the caller's registration: their account's, or the ticket named by `token`
 * (a guest without an account). When a confirmed guest leaves an event with a waitlist,
 * the next people waiting are moved up and told.
 */
export const cancelRegistration = createServerFn({ method: 'POST' })
  .validator((input: { eventId?: string; token?: string }) => ({
    eventId: input.eventId ? String(input.eventId) : null,
    token: input.token ? String(input.token).slice(0, 64) : null,
  }))
  .handler(async ({ data }): Promise<{ ok: true; promoted: string | null }> => {
    const me = await currentUser()
    if (me?.suspended) throw new Error('SUSPENDED')
    const db = getDb()
    // A token cancels exactly that ticket; otherwise the account's (or a remembered guest
    // ticket's) registration for the event.
    const who = data.token ? eq(registration.ticketToken, data.token) : viewerRegistration(me)
    if (!who || (!data.token && !data.eventId)) throw new Error('UNAUTHENTICATED')
    const [mine] = await db
      .select({
        id: registration.id,
        status: registration.status,
        userId: registration.userId,
        guestName: registration.guestName,
        eventId: event.id,
        slug: event.slug,
        title: event.title,
        hostId: event.hostId,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
      })
      .from(registration)
      .innerJoin(event, eq(event.id, registration.eventId))
      .where(and(who, data.eventId ? eq(registration.eventId, data.eventId) : undefined))
      .limit(1)
    if (!mine || mine.status === 'cancelled') return { ok: true, promoted: null }
    if ((mine.endsAt ?? mine.startsAt).getTime() < Date.now()) throw new Error('EVENT_ENDED')
    if (!(await cancelRegistrationRow(db, { id: mine.id, from: mine.status }))) {
      return { ok: true, promoted: null }
    }
    if (mine.userId) await disconnectFromShared({ eventId: mine.eventId }, mine.userId)
    const target = { id: mine.eventId, slug: mine.slug, title: mine.title }
    const promoted =
      mine.status === 'confirmed' ? await promoteWaitlist(db, { eventId: mine.eventId }) : []
    await tellPromoted(promoted, target)
    const name = me?.name || mine.guestName || 'Một khách'
    await notifyText(
      mine.hostId,
      'reg',
      promoted.length > 0
        ? `${name} đã hủy đăng ký ${mine.title}. Người chờ đầu tiên đã được đưa lên.`
        : `${name} đã hủy đăng ký ${mine.title}.`,
      `/e/${mine.slug}/manage?tab=guests`,
      { actorId: mine.userId, eventId: mine.eventId },
    )
    let promotedName: string | null = null
    const first = promoted[0]
    if (first) {
      promotedName = first.guestName
      if (first.userId) {
        const [person] = await db
          .select({ name: user.name })
          .from(user)
          .where(eq(user.id, first.userId))
          .limit(1)
        promotedName = person?.name ?? null
      }
    }
    return { ok: true, promoted: promotedName }
  })

// ---------------------------------------------------------------------------
// Creating and editing
// ---------------------------------------------------------------------------

export type EventFormOptions = {
  /** Clubs the host manages: a session can be posted to their calendar. */
  clubs: {
    id: string
    name: string
    city: string | null
    theme: ThemeId
    currentBookId: string | null
  }[]
  books: { id: string; title: string; pages: number }[]
  /** The host's saved bank details, masked; null when none. */
  bank: { bankName: string; accountEnding: string; accountName: string } | null
  city: string | null
}

/** What the session form needs to offer: the host's clubs, the catalogue, their bank. */
export const getEventFormOptions = createServerFn({ method: 'GET' }).handler(
  async (): Promise<EventFormOptions | null> => {
    const me = await currentUser()
    if (!me) return null
    const db = getDb()
    const [clubs, books, [mine]] = await Promise.all([
      db
        .select({
          id: club.id,
          name: club.name,
          city: club.city,
          theme: club.theme,
          currentBookId: club.currentBookId,
        })
        .from(clubMember)
        .innerJoin(club, eq(club.id, clubMember.clubId))
        .where(
          and(
            eq(clubMember.userId, me.id),
            eq(clubMember.role, 'manager'),
            eq(clubMember.status, 'active'),
            sql`${club.removedAt} is null`,
          ),
        )
        .orderBy(asc(club.name)),
      db
        .select({ id: book.id, title: book.title, pages: book.pages })
        .from(book)
        .where(listed())
        .orderBy(asc(book.title))
        .limit(500),
      db
        .select({
          bankBin: user.bankBin,
          bankName: user.bankName,
          bankAccountNumber: user.bankAccountNumber,
          bankAccountName: user.bankAccountName,
        })
        .from(user)
        .where(eq(user.id, me.id))
        .limit(1),
    ])
    return {
      clubs,
      books,
      bank:
        mine?.bankBin && mine.bankAccountNumber
          ? {
              bankName: mine.bankName ?? '',
              accountEnding: mine.bankAccountNumber.slice(-3),
              accountName: mine.bankAccountName ?? '',
            }
          : null,
      city: me.city,
    }
  },
)

async function hostHasBank(userId: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ bin: user.bankBin, account: user.bankAccountNumber })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  return Boolean(row?.bin && row.account)
}

async function bookPages(bookId: string | null): Promise<number | null | undefined> {
  if (!bookId) return null
  const [row] = await getDb()
    .select({ pages: book.pages })
    .from(book)
    .where(and(eq(book.id, bookId), listed()))
    .limit(1)
  // Undefined: no such book.
  return row?.pages
}

export type SaveEventResult =
  | { ok: true; slug: string }
  | { ok: false; reason: 'invalid'; errors: EventFormErrors }
  | { ok: false; reason: 'belowConfirmed' | 'ticketInUse' }

/** Publishes a new session hosted by the signed-in user (CRE-01, CRE-04). */
export const createEvent = createServerFn({ method: 'POST' })
  .validator((input: EventFormInput) => input)
  .handler(async ({ data }): Promise<SaveEventResult> => {
    const me = await requireUser()
    if (!me.profileComplete) throw new Error('PROFILE_INCOMPLETE')
    const pages = await bookPages(data.bookId)
    if (pages === undefined) throw new Error('INVALID_EVENT')
    const parsed = parseEventForm(data, new Date(), undefined, {
      bookPages: pages,
      hasBank: await hostHasBank(me.id),
    })
    if (!parsed.ok) return { ok: false, reason: 'invalid', errors: parsed.errors }
    const draft = parsed.value
    if (draft.clubId && !(await managesClub(me.id, draft.clubId))) throw new Error('NOT_MANAGER')
    await enforceLimit(me, 'createEvent')
    const db = getDb()
    if (parsed.bank) await db.update(user).set(parsed.bank).where(eq(user.id, me.id))
    // The random tail keeps slugs unique without a lookup and hard to guess for unlisted events.
    const tail = crypto.randomUUID().replace(/-/g, '').slice(0, 8)
    const slug = [slugify(draft.title, 48), tail].filter(Boolean).join('-')
    const id = crypto.randomUUID()
    await db.insert(event).values({
      ...draft,
      id,
      hostId: me.id,
      slug,
      status: 'published',
      integrations: draft.onlineKind ? { [draft.onlineKind]: true } : {},
    })
    await saveTicketTypes(db, { eventId: id, tickets: parsed.tickets })
    if (parsed.discount) {
      await db
        .insert(discountCode)
        .values({ eventId: id, ...parsed.discount })
        .onConflictDoNothing()
    }
    await notifyText(
      me.id,
      'ok',
      `Đã đăng: ${draft.title}. Chia sẻ link để mời mọi người.`,
      `/e/${slug}/manage`,
      { eventId: id },
    )
    if (draft.clubId) await notifyClubFollowers(draft.clubId, id)
    return { ok: true, slug }
  })

export type EditableEvent = {
  id: string
  slug: string
  form: EventFormInput
  /** The saved start: it may stay in the past while the event is under way. */
  startsAt: Date
  /** Seats already confirmed: the capacity cannot go below this. */
  confirmed: number
}

/** Loads a published event for its host to edit. Null for anyone else. */
export const getEventForEdit = createServerFn({ method: 'GET' })
  .validator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 120) }))
  .handler(async ({ data }): Promise<EditableEvent | null> => {
    const me = await currentUser()
    if (!me) return null
    const db = getDb()
    const [row] = await db
      .select({ event, confirmed: confirmedCount })
      .from(event)
      .innerJoin(user, eq(user.id, event.hostId))
      .where(eq(event.slug, data.slug))
      .limit(1)
    if (!row || row.event.hostId !== me.id || row.event.status !== 'published') return null
    if ((row.event.endsAt ?? row.event.startsAt).getTime() < Date.now()) return null
    const tickets = await db
      .select({
        id: ticketType.id,
        name: ticketType.name,
        priceVnd: ticketType.priceVnd,
        groupSize: ticketType.groupSize,
      })
      .from(ticketType)
      .where(eq(ticketType.eventId, row.event.id))
      .orderBy(asc(ticketType.position), asc(ticketType.createdAt))
    return {
      id: row.event.id,
      slug: row.event.slug,
      form: eventToFormInput(
        {
          ...row.event,
          theme: row.event.theme ?? 'oxblood',
          costBreakdown: row.event.costBreakdown ?? [],
        },
        tickets,
      ),
      startsAt: row.event.startsAt,
      confirmed: row.confirmed,
    }
  })

/**
 * Saves the host's edits to a published event that has not ended. Guests are told when
 * the time or the place changes.
 */
export const updateEvent = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; form: EventFormInput }) => ({
    eventId: String(input.eventId),
    form: input.form,
  }))
  .handler(async ({ data }): Promise<SaveEventResult> => {
    const me = await requireUser()
    const db = getDb()
    const [before] = await db.select().from(event).where(eq(event.id, data.eventId)).limit(1)
    if (!before || before.hostId !== me.id || before.status !== 'published') {
      throw new Error('NOT_EDITABLE')
    }
    if ((before.endsAt ?? before.startsAt).getTime() < Date.now()) throw new Error('EVENT_ENDED')

    const pages = await bookPages(data.form.bookId)
    if (pages === undefined) throw new Error('INVALID_EVENT')
    const parsed = parseEventForm(data.form, new Date(), before.timezone, {
      keepStart: before.startsAt,
      bookPages: pages,
      hasBank: await hostHasBank(me.id),
    })
    if (!parsed.ok) return { ok: false, reason: 'invalid', errors: parsed.errors }
    const draft = parsed.value
    if (draft.clubId && draft.clubId !== before.clubId) {
      if (!(await managesClub(me.id, draft.clubId))) throw new Error('NOT_MANAGER')
    }

    // Every refusal comes before the first write, so a refused save changes nothing: the
    // tickets are checked (read only), then the event row with its capacity check, and
    // only then are the ticket types written. A held ticket keeps its group size, so the
    // seats the capacity check counted are the seats after the ticket types are saved.
    const tickets = { eventId: before.id, tickets: parsed.tickets, replace: true }
    if (await ticketsInUse(db, tickets)) return { ok: false, reason: 'ticketInUse' }
    const result = await updateEventRow(db, { eventId: before.id, hostId: me.id, draft })
    if (result === 'belowConfirmed') return { ok: false, reason: 'belowConfirmed' }
    if (result !== 'ok') throw new Error('NOT_EDITABLE')
    if ((await saveTicketTypes(db, tickets)) === 'ticketInUse') {
      return { ok: false, reason: 'ticketInUse' }
    }
    if (parsed.bank) await db.update(user).set(parsed.bank).where(eq(user.id, me.id))
    // A bigger room may have space for people who were waiting.
    await tellPromoted(await promoteWaitlist(db, { eventId: before.id }), before)
    if (scheduleChanged(before, draft)) {
      await notifyGuests(db, { eventId: before.id, type: 'event_updated', actorId: me.id })
    }
    return { ok: true, slug: before.slug }
  })

/** Cancels a published event that has not ended and tells every guest. It cannot be undone. */
export const cancelEvent = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string }) => ({ eventId: String(input.eventId) }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    const db = getDb()
    const [target] = await db
      .select({ startsAt: event.startsAt, endsAt: event.endsAt })
      .from(event)
      .where(and(eq(event.id, data.eventId), eq(event.hostId, me.id)))
      .limit(1)
    if (!target) throw new Error('NOT_EDITABLE')
    if ((target.endsAt ?? target.startsAt).getTime() < Date.now()) throw new Error('EVENT_ENDED')
    // Only the request that actually cancels the event notifies, so a double tap tells guests once.
    if (await cancelEventRow(db, { eventId: data.eventId, hostId: me.id })) {
      await notifyGuests(db, { eventId: data.eventId, type: 'event_cancelled', actorId: me.id })
    }
    return { ok: true }
  })
