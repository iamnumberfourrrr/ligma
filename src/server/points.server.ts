import { and, eq, isNull, sql } from 'drizzle-orm'
import { type Db, getDb, schema } from '#/db'
import { BADGES, type BadgeId } from '#/lib/catalog'
import { notifyText } from './notify.server'
import { consume } from './rate-limit.server'

/**
 * Reader points, badges and challenge progress: the one place that writes
 * user.reader_points, user_badge and challenge_participant.progress, so every feature
 * rewards readers the same way. Amounts are in POINTS (src/lib/plans.ts).
 *
 * Each function takes the database last and defaults to the request's, so tests can pass
 * a local D1 (src/test/d1.ts).
 */

/** Adds (or, with a negative number, takes back) reader points. Never goes below 0. */
export async function awardPoints(userId: string, points: number, db: Db = getDb()): Promise<void> {
  if (!points) return
  await db
    .update(schema.user)
    .set({ readerPoints: sql`max(0, ${schema.user.readerPoints} + ${Math.round(points)})` })
    .where(eq(schema.user.id, userId))
}

/**
 * Adds points for something a person can repeat at will (replying, lending the same book
 * to the same friend again): each cap is `max` paid uses of `key` per `window` seconds,
 * and the points are given only while every cap has room. Returns whether they were.
 */
export async function awardPointsCapped(
  userId: string,
  points: number,
  caps: { key: string; window: number; max: number }[],
  db: Db = getDb(),
): Promise<boolean> {
  let allowed = true
  for (const cap of caps) {
    if (!(await consume(db, `pts-${cap.key}`, cap)).allowed) allowed = false
  }
  if (allowed) await awardPoints(userId, points, db)
  return allowed
}

/**
 * Gives a badge once. Returns true when it was new, and then also tells the person
 * (a `badge` notification linking to their badges). Safe to call on every qualifying action.
 */
export async function awardBadge(
  userId: string,
  badge: BadgeId,
  db: Db = getDb(),
): Promise<boolean> {
  const rows = await db
    .insert(schema.userBadge)
    .values({ userId, badge })
    .onConflictDoNothing()
    .returning({ id: schema.userBadge.id })
  if (rows.length === 0) return false
  const name = BADGES.find((item) => item.id === badge)?.vi ?? badge
  await notifyText(userId, 'badge', `Bạn nhận huy hiệu "${name}".`, '/profile?tab=badges', { db })
  return true
}

export async function hasBadge(userId: string, badge: BadgeId, db: Db = getDb()): Promise<boolean> {
  const [row] = await db
    .select({ id: schema.userBadge.id })
    .from(schema.userBadge)
    .where(and(eq(schema.userBadge.userId, userId), eq(schema.userBadge.badge, badge)))
    .limit(1)
  return Boolean(row)
}

/**
 * Moves the person's progress in every running challenge of one kind that they joined.
 * `books`: pass `{ add: 1 }` when a book is finished (or -1 when un-finished).
 * `streak`: pass `{ set: streak }` after a reading log.
 * `finish`: pass `{ set: page, bookId }` after a reading log of that book.
 * The first time progress reaches the target, the challenge is marked complete and the
 * person gets `completionPoints` (give POINTS.challengeDone).
 */
export async function bumpChallenges(
  userId: string,
  kind: 'books' | 'streak' | 'finish',
  change: { add: number } | { set: number; bookId?: string },
  completionPoints = 0,
  db: Db = getDb(),
): Promise<void> {
  const { challenge, challengeParticipant } = schema
  const now = Date.now()
  const rows = await db
    .select({
      id: challengeParticipant.id,
      progress: challengeParticipant.progress,
      completedAt: challengeParticipant.completedAt,
      target: challenge.target,
      title: challenge.title,
      challengeId: challenge.id,
    })
    .from(challengeParticipant)
    .innerJoin(challenge, eq(challenge.id, challengeParticipant.challengeId))
    .where(
      and(
        eq(challengeParticipant.userId, userId),
        eq(challenge.kind, kind),
        isNull(challenge.removedAt),
        sql`${challenge.startsAt} <= ${now} and ${challenge.endsAt} >= ${now}`,
        'bookId' in change && change.bookId ? eq(challenge.bookId, change.bookId) : undefined,
      ),
    )
  for (const row of rows) {
    const progress = Math.max(0, 'add' in change ? row.progress + change.add : change.set)
    const done = progress >= row.target && !row.completedAt
    await db
      .update(challengeParticipant)
      .set({ progress, ...(done ? { completedAt: new Date(now) } : {}) })
      .where(eq(challengeParticipant.id, row.id))
    if (done) {
      await awardPoints(userId, completionPoints, db)
      await notifyText(
        userId,
        'ch',
        `Bạn đã hoàn thành thử thách "${row.title}".`,
        `/ch/${row.challengeId}`,
        { db },
      )
    }
  }
}
