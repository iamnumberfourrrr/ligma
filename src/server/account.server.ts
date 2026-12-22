import { and, asc, desc, eq, gt, ne, or, sql } from 'drizzle-orm'
import type { Db } from '#/db'
import {
  account,
  block,
  club,
  clubMember,
  clubPost,
  conversationMember,
  event,
  message,
  notification,
  registration,
  report,
  session,
  user,
  verification,
} from '#/db/schema'
import { notifyGuests } from './event-changes.server'

/**
 * Account export and deletion. Each function takes the database as an argument and
 * imports no bindings, so tests run them against a real local D1.
 */

/** What a deleted account's name reads as wherever it still appears. */
export const DELETED_NAME = 'Tài khoản đã xoá'

const MEDIA_PREFIX = '/api/media/'

/**
 * Deletes an account. Personal data goes: profile fields, email, sign-in records,
 * messages, club posts, memberships, notifications, blocks. The user row itself is kept
 * as an empty shell so that events the person hosted, and other people's history of
 * them, do not vanish with it.
 *
 * - Upcoming events they host are cancelled and the guests told.
 * - Their places at upcoming events are given up.
 * - A club they own passes to its longest-standing manager, else member; a club with
 *   nobody else in it is deleted.
 *
 * Returns the storage keys of images that are now orphaned, for the caller to delete.
 * False when the account does not exist or is already deleted.
 */
export async function deleteAccount(
  db: Db,
  userId: string,
  now: Date = new Date(),
): Promise<{ mediaKeys: string[] } | false> {
  const [me] = await db
    .select({ id: user.id, email: user.email, image: user.image, deletedAt: user.deletedAt })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  if (!me || me.deletedAt) return false
  const upcoming = gt(sql`coalesce(${event.endsAt}, ${event.startsAt})`, now.getTime())

  // Events they host that have not happened yet cannot go ahead without a host.
  const cancelled = await db
    .update(event)
    .set({ status: 'cancelled' })
    .where(and(eq(event.hostId, userId), eq(event.status, 'published'), upcoming))
    .returning({ id: event.id })
  for (const row of cancelled) {
    await notifyGuests(db, { eventId: row.id, type: 'event_cancelled', actorId: userId })
  }

  // Give up their places at events still to come. Past attendance stays as history.
  await db
    .update(registration)
    .set({ status: 'cancelled' })
    .where(
      and(
        eq(registration.userId, userId),
        ne(registration.status, 'cancelled'),
        sql`${registration.eventId} in (select id from event where ${upcoming})`,
      ),
    )

  // Clubs they own pass on, or go if nobody else is in them.
  const owned = await db.select({ id: club.id }).from(club).where(eq(club.ownerId, userId))
  for (const { id: clubId } of owned) {
    const [heir] = await db
      .select({ userId: clubMember.userId })
      .from(clubMember)
      .where(and(eq(clubMember.clubId, clubId), ne(clubMember.userId, userId)))
      .orderBy(desc(sql`${clubMember.role} = 'manager'`), asc(clubMember.createdAt))
      .limit(1)
    if (heir) {
      await db.update(club).set({ ownerId: heir.userId }).where(eq(club.id, clubId))
      await db
        .update(clubMember)
        .set({ role: 'manager' })
        .where(and(eq(clubMember.clubId, clubId), eq(clubMember.userId, heir.userId)))
    } else {
      await db.delete(club).where(eq(club.id, clubId))
    }
  }

  // What they wrote and where they belonged.
  await db.delete(message).where(eq(message.senderId, userId))
  await db.delete(clubPost).where(eq(clubPost.authorId, userId))
  await db.delete(clubMember).where(eq(clubMember.userId, userId))
  await db.delete(conversationMember).where(eq(conversationMember.userId, userId))
  await db.delete(notification).where(eq(notification.userId, userId))
  await db.delete(block).where(or(eq(block.blockerId, userId), eq(block.blockedId, userId)))
  await db.delete(report).where(and(eq(report.reporterId, userId), eq(report.status, 'open')))

  // Sign-in records, then the profile itself.
  await db.delete(session).where(eq(session.userId, userId))
  await db.delete(account).where(eq(account.userId, userId))
  await db.delete(verification).where(sql`${verification.identifier} like ${`%${me.email}%`}`)
  await db
    .update(user)
    .set({
      name: DELETED_NAME,
      // The address is freed: the same person can sign up again later as a new account.
      email: `deleted-${userId}@deleted.invalid`,
      emailVerified: false,
      image: null,
      gender: null,
      dateOfBirth: null,
      bio: null,
      facebookUrl: null,
      instagramUrl: null,
      deletedAt: now,
    })
    .where(eq(user.id, userId))

  const avatar = me.image?.startsWith(MEDIA_PREFIX) ? me.image.slice(MEDIA_PREFIX.length) : null
  return { mediaKeys: avatar ? [avatar] : [] }
}

export type AccountExport = Awaited<ReturnType<typeof exportAccount>>

/** Everything the app holds that this person gave it or wrote, as plain data. */
export async function exportAccount(db: Db, userId: string, now: Date = new Date()) {
  const [profile] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      gender: user.gender,
      dateOfBirth: user.dateOfBirth,
      bio: user.bio,
      facebookUrl: user.facebookUrl,
      instagramUrl: user.instagramUrl,
      emailNotifications: user.emailNotifications,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  if (!profile) return null
  const [hosted, registrations, clubs, posts, messages, reports, blocks] = await Promise.all([
    db
      .select({
        title: event.title,
        slug: event.slug,
        description: event.description,
        startsAt: event.startsAt,
        endsAt: event.endsAt,
        locationName: event.locationName,
        locationAddress: event.locationAddress,
        capacity: event.capacity,
        priceVnd: event.priceVnd,
        status: event.status,
        createdAt: event.createdAt,
      })
      .from(event)
      .where(eq(event.hostId, userId))
      .orderBy(asc(event.createdAt)),
    db
      .select({
        event: event.title,
        eventSlug: event.slug,
        startsAt: event.startsAt,
        status: registration.status,
        noShow: registration.noShow,
        registeredAt: registration.createdAt,
      })
      .from(registration)
      .innerJoin(event, eq(event.id, registration.eventId))
      .where(eq(registration.userId, userId))
      .orderBy(asc(registration.createdAt)),
    db
      .select({
        club: club.name,
        clubSlug: club.slug,
        role: clubMember.role,
        joinedAt: clubMember.createdAt,
      })
      .from(clubMember)
      .innerJoin(club, eq(club.id, clubMember.clubId))
      .where(eq(clubMember.userId, userId))
      .orderBy(asc(clubMember.createdAt)),
    db
      .select({ club: club.name, body: clubPost.body, createdAt: clubPost.createdAt })
      .from(clubPost)
      .innerJoin(club, eq(club.id, clubPost.clubId))
      .where(eq(clubPost.authorId, userId))
      .orderBy(asc(clubPost.createdAt)),
    db
      .select({
        conversationId: message.conversationId,
        body: message.body,
        sentAt: message.createdAt,
      })
      .from(message)
      .where(eq(message.senderId, userId))
      .orderBy(asc(message.createdAt))
      .limit(20_000),
    db
      .select({
        targetType: report.targetType,
        reason: report.reason,
        details: report.details,
        status: report.status,
        createdAt: report.createdAt,
      })
      .from(report)
      .where(eq(report.reporterId, userId)),
    db
      .select({ blockedUserId: block.blockedId, createdAt: block.createdAt })
      .from(block)
      .where(eq(block.blockerId, userId)),
  ])
  return {
    exportedAt: now,
    profile,
    eventsHosted: hosted,
    registrations,
    clubs,
    clubPosts: posts,
    messagesSent: messages,
    reportsFiled: reports,
    peopleBlocked: blocks,
  }
}
