import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import type { DiscoverClub, DiscoverEvent } from '#/lib/discover'
import { currentUser } from './auth.server'
import { hostActive, upcoming } from './event-queries.server'
import { loadViewer, selectEvents, toDiscoverEvent } from './event-rows.server'

const { club, clubFollow, clubMember, event } = schema

/**
 * Every upcoming public session with what the Discover chips filter on, plus the
 * viewer's own status and page for the status and spoiler tags. The screen filters this
 * list itself, so a chip responds at once.
 */
export const listDiscoverEvents = createServerFn({ method: 'GET' }).handler(
  async (): Promise<DiscoverEvent[]> => {
    const db = getDb()
    const me = await currentUser()
    const [events, viewer] = await Promise.all([
      selectEvents(
        db,
        and(
          eq(event.status, 'published'),
          eq(event.visibility, 'public'),
          upcoming(),
          hostActive(),
        ),
      ),
      loadViewer(db, me?.id ?? null),
    ])
    return events.map((item) => toDiscoverEvent(item, viewer))
  },
)

const memberCount = sql<number>`(
  select count(*) from club_member
  where club_member.club_id = club.id and club_member.status = 'active'
)`

/** Every club, largest first, with the viewer's tie to each: admin, member or following. */
export const listDiscoverClubs = createServerFn({ method: 'GET' }).handler(
  async (): Promise<DiscoverClub[]> => {
    const db = getDb()
    const me = await currentUser()
    const [clubs, memberships, follows] = await Promise.all([
      db
        .select({
          id: club.id,
          slug: club.slug,
          name: club.name,
          description: club.description,
          theme: club.theme,
          avatarKey: club.avatarKey,
          members: memberCount,
          city: club.city,
          genre: club.genre,
          currentBookTitle: sql<
            string | null
          >`(select book.title from book where book.id = club.current_book_id)`,
        })
        .from(club)
        .where(isNull(club.removedAt))
        .orderBy(desc(memberCount), asc(club.name))
        .limit(200),
      me
        ? db
            .select({ clubId: clubMember.clubId, role: clubMember.role })
            .from(clubMember)
            .where(and(eq(clubMember.userId, me.id), eq(clubMember.status, 'active')))
        : Promise.resolve([]),
      me
        ? db
            .select({ clubId: clubFollow.clubId })
            .from(clubFollow)
            .where(eq(clubFollow.userId, me.id))
        : Promise.resolve([]),
    ])
    const role = new Map(memberships.map((row) => [row.clubId, row.role]))
    const following = new Set(follows.map((row) => row.clubId))
    return clubs.map((row) => ({
      ...row,
      my:
        role.get(row.id) === 'manager'
          ? 'admin'
          : role.has(row.id)
            ? 'member'
            : following.has(row.id)
              ? 'following'
              : null,
    }))
  },
)
