import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import type { Db } from '#/db'
import {
  auditLog,
  block,
  book,
  bookThread,
  challenge,
  club,
  clubPost,
  event,
  message,
  notification,
  pollOption,
  quote,
  registration,
  report,
  session,
  swapListing,
  swapRequest,
  threadReply,
  user,
} from '#/db/schema'
import type { ReportReason, ReportTarget } from '#/lib/moderation'

/**
 * Reports, blocks and moderator actions. Every function takes the database as an
 * argument and imports no bindings, so tests run them against a real local D1.
 */

type Target = { type: ReportTarget; id: string }

export type TargetInfo = {
  /** The account answerable for the content: the host, the club owner, the author. */
  ownerId: string
  ownerName: string
  /** A short label for the moderator's list. */
  title: string
  /** Where a moderator can look at it; null when there is no page for it. */
  link: { to: 'event' | 'club' | 'user' | 'book'; value: string } | null
  removed: boolean
  ownerSuspended: boolean
}

const excerpt = (text: string) => (text.length > 140 ? `${text.slice(0, 140)}…` : text)

/** Looks a reported thing up. Null when it does not exist. */
export async function describeTarget(db: Db, target: Target): Promise<TargetInfo | null> {
  const owner = { ownerId: user.id, ownerName: user.name, suspendedAt: user.suspendedAt }
  if (target.type === 'user') {
    const [row] = await db.select(owner).from(user).where(eq(user.id, target.id)).limit(1)
    if (!row) return null
    return {
      ownerId: row.ownerId,
      ownerName: row.ownerName,
      title: row.ownerName,
      link: { to: 'user', value: row.ownerId },
      removed: false,
      ownerSuspended: row.suspendedAt !== null,
    }
  }
  if (target.type === 'event') {
    const [row] = await db
      .select({ ...owner, title: event.title, slug: event.slug, status: event.status })
      .from(event)
      .innerJoin(user, eq(user.id, event.hostId))
      .where(eq(event.id, target.id))
      .limit(1)
    if (!row) return null
    return {
      ownerId: row.ownerId,
      ownerName: row.ownerName,
      title: row.title,
      link: { to: 'event', value: row.slug },
      removed: row.status === 'removed',
      ownerSuspended: row.suspendedAt !== null,
    }
  }
  if (target.type === 'club') {
    const [row] = await db
      .select({ ...owner, title: club.name, slug: club.slug, removedAt: club.removedAt })
      .from(club)
      .innerJoin(user, eq(user.id, club.ownerId))
      .where(eq(club.id, target.id))
      .limit(1)
    if (!row) return null
    return {
      ownerId: row.ownerId,
      ownerName: row.ownerName,
      title: row.title,
      link: { to: 'club', value: row.slug },
      removed: row.removedAt !== null,
      ownerSuspended: row.suspendedAt !== null,
    }
  }
  if (target.type === 'club_post') {
    const [row] = await db
      .select({ ...owner, body: clubPost.body, slug: club.slug, removedAt: clubPost.removedAt })
      .from(clubPost)
      .innerJoin(user, eq(user.id, clubPost.authorId))
      .innerJoin(club, eq(club.id, clubPost.clubId))
      .where(eq(clubPost.id, target.id))
      .limit(1)
    if (!row) return null
    return {
      ownerId: row.ownerId,
      ownerName: row.ownerName,
      title: excerpt(row.body),
      link: { to: 'club', value: row.slug },
      removed: row.removedAt !== null,
      ownerSuspended: row.suspendedAt !== null,
    }
  }
  if (target.type === 'book') {
    // The starting catalogue has nobody answerable for it, so only added books match.
    const [row] = await db
      .select({
        ...owner,
        title: sql<string>`${book.title} || ' · ' || ${book.author}`,
        slug: book.slug,
        removedAt: book.removedAt,
      })
      .from(book)
      .innerJoin(user, eq(user.id, book.addedBy))
      .where(eq(book.id, target.id))
      .limit(1)
    if (!row) return null
    return {
      ownerId: row.ownerId,
      ownerName: row.ownerName,
      title: excerpt(row.title),
      link: row.removedAt ? null : { to: 'book', value: row.slug },
      removed: row.removedAt !== null,
      ownerSuspended: row.suspendedAt !== null,
    }
  }
  // The reading area's content has no page of its own for a moderator to open (a thread
  // or a listing shows in a sheet), so the label carries the book's title instead.
  if (
    target.type === 'book_thread' ||
    target.type === 'thread_reply' ||
    target.type === 'quote' ||
    target.type === 'swap_listing' ||
    target.type === 'challenge'
  ) {
    let row:
      | {
          ownerId: string
          ownerName: string
          suspendedAt: Date | null
          title: string
          removedAt: Date | null
        }
      | undefined
    if (target.type === 'book_thread') {
      ;[row] = await db
        .select({
          ...owner,
          title: sql<string>`${book.title} || ': ' || ${bookThread.title}`,
          removedAt: bookThread.removedAt,
        })
        .from(bookThread)
        .innerJoin(user, eq(user.id, bookThread.authorId))
        .innerJoin(book, eq(book.id, bookThread.bookId))
        .where(eq(bookThread.id, target.id))
        .limit(1)
    } else if (target.type === 'thread_reply') {
      ;[row] = await db
        .select({
          ...owner,
          title: sql<string>`${bookThread.title} || ': ' || ${threadReply.body}`,
          removedAt: threadReply.removedAt,
        })
        .from(threadReply)
        .innerJoin(user, eq(user.id, threadReply.authorId))
        .innerJoin(bookThread, eq(bookThread.id, threadReply.threadId))
        .where(eq(threadReply.id, target.id))
        .limit(1)
    } else if (target.type === 'quote') {
      ;[row] = await db
        .select({
          ...owner,
          title: sql<string>`${book.title} || ': ' || ${quote.body}`,
          removedAt: quote.removedAt,
        })
        .from(quote)
        .innerJoin(user, eq(user.id, quote.userId))
        .innerJoin(book, eq(book.id, quote.bookId))
        .where(eq(quote.id, target.id))
        .limit(1)
    } else if (target.type === 'swap_listing') {
      ;[row] = await db
        .select({
          ...owner,
          title: sql<string>`${book.title} || coalesce(': ' || ${swapListing.note}, '')`,
          removedAt: swapListing.removedAt,
        })
        .from(swapListing)
        .innerJoin(user, eq(user.id, swapListing.ownerId))
        .innerJoin(book, eq(book.id, swapListing.bookId))
        .where(eq(swapListing.id, target.id))
        .limit(1)
    } else {
      ;[row] = await db
        .select({ ...owner, title: challenge.title, removedAt: challenge.removedAt })
        .from(challenge)
        .innerJoin(user, eq(user.id, challenge.creatorId))
        .where(eq(challenge.id, target.id))
        .limit(1)
    }
    if (!row) return null
    return {
      ownerId: row.ownerId,
      ownerName: row.ownerName,
      title: excerpt(row.title),
      link: null,
      removed: row.removedAt !== null,
      ownerSuspended: row.suspendedAt !== null,
    }
  }
  const [row] = await db
    .select({ ...owner, body: message.body })
    .from(message)
    .innerJoin(user, eq(user.id, message.senderId))
    .where(eq(message.id, target.id))
    .limit(1)
  if (!row) return null
  return {
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    title: excerpt(row.body),
    link: null,
    removed: false,
    ownerSuspended: row.suspendedAt !== null,
  }
}

/**
 * Files a report, or updates the reporter's earlier report of the same thing and
 * reopens it. `notFound` when the thing does not exist, `self` for one's own content.
 */
export async function fileReport(
  db: Db,
  input: {
    reporterId: string
    target: Target
    reason: ReportReason
    details: string | null
  },
): Promise<'ok' | 'notFound' | 'self'> {
  const info = await describeTarget(db, input.target)
  if (!info) return 'notFound'
  if (info.ownerId === input.reporterId) return 'self'
  await db
    .insert(report)
    .values({
      reporterId: input.reporterId,
      targetType: input.target.type,
      targetId: input.target.id,
      reason: input.reason,
      details: input.details,
    })
    .onConflictDoUpdate({
      target: [report.reporterId, report.targetType, report.targetId],
      set: {
        reason: input.reason,
        details: input.details,
        status: 'open',
        resolvedBy: null,
        resolvedAt: null,
        createdAt: new Date(),
      },
    })
  return 'ok'
}

export type ReportGroup = {
  target: Target
  info: TargetInfo | null
  /** How many people reported it. */
  count: number
  latestAt: Date
  reports: { reason: ReportReason; details: string | null; reporterName: string; at: Date }[]
}

/** Open reports grouped by what they are about, most reported first. */
export async function listOpenReports(db: Db): Promise<ReportGroup[]> {
  const rows = await db
    .select({
      targetType: report.targetType,
      targetId: report.targetId,
      reason: report.reason,
      details: report.details,
      createdAt: report.createdAt,
      reporterName: user.name,
    })
    .from(report)
    .innerJoin(user, eq(user.id, report.reporterId))
    .where(eq(report.status, 'open'))
    .orderBy(desc(report.createdAt))
    .limit(300)
  const groups = new Map<string, ReportGroup>()
  for (const row of rows) {
    const key = `${row.targetType}:${row.targetId}`
    const group = groups.get(key) ?? {
      target: { type: row.targetType, id: row.targetId },
      info: null,
      count: 0,
      latestAt: row.createdAt,
      reports: [],
    }
    group.count += 1
    group.reports.push({
      reason: row.reason,
      details: row.details,
      reporterName: row.reporterName,
      at: row.createdAt,
    })
    groups.set(key, group)
  }
  const list = [...groups.values()]
    .sort((a, b) => b.count - a.count || b.latestAt.getTime() - a.latestAt.getTime())
    .slice(0, 50)
  for (const group of list) group.info = await describeTarget(db, group.target)
  return list
}

async function audit(
  db: Db,
  input: { actorId: string; action: string; target: Target; detail?: string },
): Promise<void> {
  await db.insert(auditLog).values({
    actorId: input.actorId,
    action: input.action,
    targetType: input.target.type,
    targetId: input.target.id,
    detail: input.detail ?? null,
  })
}

async function closeReports(
  db: Db,
  input: { actorId: string; target: Target; status: 'actioned' | 'dismissed' },
): Promise<void> {
  await db
    .update(report)
    .set({ status: input.status, resolvedBy: input.actorId, resolvedAt: new Date() })
    .where(
      and(
        eq(report.targetType, input.target.type),
        eq(report.targetId, input.target.id),
        eq(report.status, 'open'),
      ),
    )
}

/** Closes the open reports about something without acting on it. */
export async function dismissReports(
  db: Db,
  input: { actorId: string; target: Target },
): Promise<void> {
  await closeReports(db, { ...input, status: 'dismissed' })
  await audit(db, { actorId: input.actorId, action: 'dismiss', target: input.target })
}

/**
 * Takes an event, club, club post, thread, reply, quote, swap listing, challenge or book down,
 * or deletes a message. It then reads as missing to everyone. An event's host and guests are told. False when there is nothing to remove (already
 * removed, missing, or a kind that cannot be removed here).
 */
export async function removeContent(
  db: Db,
  input: { actorId: string; target: Target },
): Promise<boolean> {
  const { target } = input
  const now = new Date()
  let removed = false
  if (target.type === 'event') {
    const rows = await db
      .update(event)
      .set({ status: 'removed' })
      .where(and(eq(event.id, target.id), sql`${event.status} != 'removed'`))
      .returning({ hostId: event.hostId })
    const hostId = rows[0]?.hostId
    removed = hostId !== undefined
    if (hostId) {
      const guests = await db
        .select({ userId: registration.userId })
        .from(registration)
        .where(and(eq(registration.eventId, target.id), sql`${registration.status} != 'cancelled'`))
      const people = [...new Set([hostId, ...guests.flatMap((g) => (g.userId ? [g.userId] : []))])]
      // D1 allows 100 bound values per statement; each row binds a handful.
      for (let i = 0; i < people.length; i += 15) {
        await db.insert(notification).values(
          people.slice(i, i + 15).map((userId) => ({
            userId,
            type: 'event_removed' as const,
            eventId: target.id,
          })),
        )
      }
    }
  } else if (target.type === 'club') {
    const rows = await db
      .update(club)
      .set({ removedAt: now })
      .where(and(eq(club.id, target.id), sql`${club.removedAt} is null`))
      .returning({ id: club.id })
    removed = rows.length > 0
  } else if (target.type === 'club_post') {
    const rows = await db
      .update(clubPost)
      .set({ removedAt: now })
      .where(and(eq(clubPost.id, target.id), sql`${clubPost.removedAt} is null`))
      .returning({ id: clubPost.id })
    removed = rows.length > 0
  } else if (target.type === 'book_thread') {
    const rows = await db
      .update(bookThread)
      .set({ removedAt: now })
      .where(and(eq(bookThread.id, target.id), sql`${bookThread.removedAt} is null`))
      .returning({ id: bookThread.id })
    removed = rows.length > 0
  } else if (target.type === 'thread_reply') {
    const rows = await db
      .update(threadReply)
      .set({ removedAt: now })
      .where(and(eq(threadReply.id, target.id), sql`${threadReply.removedAt} is null`))
      .returning({ id: threadReply.id })
    removed = rows.length > 0
  } else if (target.type === 'quote') {
    const rows = await db
      .update(quote)
      .set({ removedAt: now })
      .where(and(eq(quote.id, target.id), sql`${quote.removedAt} is null`))
      .returning({ id: quote.id })
    removed = rows.length > 0
  } else if (target.type === 'swap_listing') {
    const rows = await db
      .update(swapListing)
      .set({ removedAt: now })
      .where(and(eq(swapListing.id, target.id), sql`${swapListing.removedAt} is null`))
      .returning({ id: swapListing.id })
    removed = rows.length > 0
    // Nobody is left waiting on a listing that is gone.
    if (removed) {
      await db
        .delete(swapRequest)
        .where(and(eq(swapRequest.listingId, target.id), eq(swapRequest.status, 'pending')))
    }
  } else if (target.type === 'challenge') {
    const rows = await db
      .update(challenge)
      .set({ removedAt: now })
      .where(and(eq(challenge.id, target.id), sql`${challenge.removedAt} is null`))
      .returning({ id: challenge.id })
    removed = rows.length > 0
  } else if (target.type === 'book') {
    const rows = await db
      .update(book)
      // Without its key, the real book can be added again; the photo goes for good.
      .set({ removedAt: now, matchKey: null, coverKey: null })
      .where(and(eq(book.id, target.id), sql`${book.addedBy} is not null`, isNull(book.removedAt)))
      .returning({ id: book.id })
    removed = rows.length > 0
    // It leaves every public place. Readers keep their own shelf entries and logs.
    if (removed) {
      await db.update(club).set({ currentBookId: null }).where(eq(club.currentBookId, target.id))
      await db
        .update(event)
        .set({ bookId: null, pageFrom: null, pageTo: null })
        .where(eq(event.bookId, target.id))
      await db.delete(pollOption).where(eq(pollOption.bookId, target.id))
      await db
        .update(swapListing)
        .set({ removedAt: now })
        .where(and(eq(swapListing.bookId, target.id), eq(swapListing.status, 'open')))
    }
  } else if (target.type === 'message') {
    const rows = await db
      .delete(message)
      .where(eq(message.id, target.id))
      .returning({ id: message.id })
    removed = rows.length > 0
  }
  if (!removed) return false
  await closeReports(db, { ...input, status: 'actioned' })
  await audit(db, { actorId: input.actorId, action: 'remove', target })
  return true
}

/**
 * Suspends an account: it is signed out everywhere and cannot sign in, post or register
 * until a moderator lifts it. Reports about the person are closed as acted on.
 */
export async function suspendUser(
  db: Db,
  input: { actorId: string; userId: string; detail?: string },
): Promise<boolean> {
  if (input.userId === input.actorId) return false
  const rows = await db
    .update(user)
    .set({ suspendedAt: new Date() })
    .where(and(eq(user.id, input.userId), sql`${user.suspendedAt} is null`))
    .returning({ id: user.id })
  if (rows.length === 0) return false
  await db.delete(session).where(eq(session.userId, input.userId))
  const target: Target = { type: 'user', id: input.userId }
  await closeReports(db, { actorId: input.actorId, target, status: 'actioned' })
  await audit(db, { actorId: input.actorId, action: 'suspend', target, detail: input.detail })
  return true
}

export async function unsuspendUser(
  db: Db,
  input: { actorId: string; userId: string },
): Promise<boolean> {
  const rows = await db
    .update(user)
    .set({ suspendedAt: null })
    .where(and(eq(user.id, input.userId), sql`${user.suspendedAt} is not null`))
    .returning({ id: user.id })
  if (rows.length === 0) return false
  await audit(db, {
    actorId: input.actorId,
    action: 'unsuspend',
    target: { type: 'user', id: input.userId },
  })
  return true
}

export type AuditEntry = {
  id: string
  action: string
  targetType: string
  targetId: string
  detail: string | null
  actorName: string | null
  at: Date
}

export async function recentAudit(db: Db, limit = 50): Promise<AuditEntry[]> {
  return db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      targetType: auditLog.targetType,
      targetId: auditLog.targetId,
      detail: auditLog.detail,
      actorName: user.name,
      at: auditLog.createdAt,
    })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorId))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(limit)
}

// --- Blocks ---------------------------------------------------------------

export async function setBlocked(
  db: Db,
  input: { blockerId: string; blockedId: string; blocked: boolean },
): Promise<void> {
  if (input.blockerId === input.blockedId) return
  if (input.blocked) {
    await db
      .insert(block)
      .values({ blockerId: input.blockerId, blockedId: input.blockedId })
      .onConflictDoNothing()
  } else {
    await db
      .delete(block)
      .where(and(eq(block.blockerId, input.blockerId), eq(block.blockedId, input.blockedId)))
  }
}

/** True when `blockerId` has blocked `blockedId`. */
export async function hasBlocked(db: Db, blockerId: string, blockedId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: block.id })
    .from(block)
    .where(and(eq(block.blockerId, blockerId), eq(block.blockedId, blockedId)))
    .limit(1)
  return Boolean(row)
}

/**
 * Of `others`, the people who have a block with `me` in either direction. A chat is
 * off between two people as soon as either one has blocked the other.
 */
export async function blockedAmong(db: Db, me: string, others: string[]): Promise<Set<string>> {
  const found = new Set<string>()
  // D1 allows 100 bound values per statement.
  for (let i = 0; i < others.length; i += 40) {
    const ids = others.slice(i, i + 40)
    const rows = await db
      .select({ blockerId: block.blockerId, blockedId: block.blockedId })
      .from(block)
      .where(
        or(
          and(eq(block.blockerId, me), inArray(block.blockedId, ids)),
          and(eq(block.blockedId, me), inArray(block.blockerId, ids)),
        ),
      )
    for (const row of rows) found.add(row.blockerId === me ? row.blockedId : row.blockerId)
  }
  return found
}

/** Everyone who has a block with `me` in either direction. */
export async function blockedWith(db: Db, me: string): Promise<Set<string>> {
  const rows = await db
    .select({ blockerId: block.blockerId, blockedId: block.blockedId })
    .from(block)
    .where(or(eq(block.blockerId, me), eq(block.blockedId, me)))
    .limit(1000)
  return new Set(rows.map((row) => (row.blockerId === me ? row.blockedId : row.blockerId)))
}

/** Accounts under suspension, newest first, for the moderators' screen. */
export async function listSuspended(
  db: Db,
): Promise<{ id: string; name: string; email: string; since: Date }[]> {
  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email, since: user.suspendedAt })
    .from(user)
    .where(sql`${user.suspendedAt} is not null`)
    .orderBy(desc(user.suspendedAt))
    .limit(100)
  return rows.flatMap((row) => (row.since ? [{ ...row, since: row.since }] : []))
}
