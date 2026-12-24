import { and, eq, isNull, ne } from 'drizzle-orm'
import { type Db, getDb, schema } from '#/db'
import { notifyMany } from './notify.server'

const { club, clubFollow, clubMember, event } = schema

/** True when the user manages the club; used when an event is created under a club. */
export async function managesClub(userId: string, clubId: string): Promise<boolean> {
  const rows = await getDb()
    .select({ id: clubMember.id })
    .from(clubMember)
    .where(
      and(
        eq(clubMember.userId, userId),
        eq(clubMember.clubId, clubId),
        eq(clubMember.role, 'manager'),
        eq(clubMember.status, 'active'),
      ),
    )
    .limit(1)
  return rows.length > 0
}

/** Ids of a club's active members, optionally leaving one person out. */
export async function clubMemberIds(
  clubId: string,
  except?: string,
  db: Db = getDb(),
): Promise<string[]> {
  const rows = await db
    .select({ userId: clubMember.userId })
    .from(clubMember)
    .where(
      and(
        eq(clubMember.clubId, clubId),
        eq(clubMember.status, 'active'),
        except ? ne(clubMember.userId, except) : undefined,
      ),
    )
    .limit(500)
  return rows.map((row) => row.userId)
}

/**
 * Tells everyone who follows a club's calendar that a new session was published: a
 * `club` notification that opens the session. The host is left out. Call it once, right
 * after the event row is written as published. Never throws.
 */
export async function notifyClubFollowers(
  clubId: string,
  eventId: string,
  db: Db = getDb(),
): Promise<void> {
  try {
    const [row] = await db
      .select({ clubName: club.name, title: event.title, slug: event.slug, hostId: event.hostId })
      .from(event)
      .innerJoin(club, eq(club.id, event.clubId))
      .where(and(eq(event.id, eventId), eq(event.clubId, clubId), isNull(club.removedAt)))
      .limit(1)
    if (!row) return
    const followers = await db
      .select({ userId: clubFollow.userId })
      .from(clubFollow)
      .where(and(eq(clubFollow.clubId, clubId), ne(clubFollow.userId, row.hostId)))
      .limit(2000)
    await notifyMany(
      followers.map((follower) => follower.userId),
      'club',
      `${row.clubName} vừa mở buổi mới: ${row.title}.`,
      `/e/${row.slug}`,
      db,
    )
  } catch (error) {
    console.error('notifyClubFollowers failed', clubId, eventId, error)
  }
}
