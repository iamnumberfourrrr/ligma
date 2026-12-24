import { and, asc, eq, inArray, isNull } from 'drizzle-orm'
import { type Db, schema } from '#/db'
import { EXAMPLE_IDS, type Examples } from '#/lib/feature-map'
import type { SessionUser } from './auth.server'
import { upcoming } from './event-queries.server'

const { book, challenge, club, clubMember, event } = schema

/**
 * Looks the seeded examples up by id, so the guide and the feature map only link to
 * pages that exist. A manage link is given only for an event the viewer may manage; a
 * visitor gets it too, and the manage screen asks them to sign in.
 */
export async function loadExamples(db: Db, me: SessionUser | null): Promise<Examples> {
  const ids = (list: readonly string[]) => list.map((id) => `demo-${id}`)
  const eventIds = [...new Set([...EXAMPLE_IDS.events, ...EXAMPLE_IDS.manage])]
  const [events, books, clubs, challenges, managed] = await Promise.all([
    db
      .select({ id: event.id, slug: event.slug, hostId: event.hostId, clubId: event.clubId })
      .from(event)
      .where(and(inArray(event.id, ids(eventIds)), eq(event.status, 'published'))),
    db
      .select({ id: book.id, slug: book.slug })
      .from(book)
      .where(inArray(book.id, [...EXAMPLE_IDS.books])),
    db
      .select({ id: club.id, slug: club.slug })
      .from(club)
      .where(and(inArray(club.id, ids(EXAMPLE_IDS.clubs)), isNull(club.removedAt))),
    db
      .select({ id: challenge.id })
      .from(challenge)
      .where(and(inArray(challenge.id, ids(EXAMPLE_IDS.challenges)), isNull(challenge.removedAt))),
    me
      ? db
          .select({ clubId: clubMember.clubId })
          .from(clubMember)
          .where(
            and(
              eq(clubMember.userId, me.id),
              eq(clubMember.role, 'manager'),
              eq(clubMember.status, 'active'),
            ),
          )
      : Promise.resolve([]),
  ])
  const managedClubs = new Set(managed.map((row) => row.clubId))
  const eventById = new Map(events.map((row) => [row.id, row]))
  const out: Examples = { events: {}, manage: {}, books: {}, clubs: {}, challenges: {} }
  for (const id of EXAMPLE_IDS.events) out.events[id] = eventById.get(`demo-${id}`)?.slug ?? null
  for (const id of EXAMPLE_IDS.manage) {
    const row = eventById.get(`demo-${id}`)
    const may =
      row && (!me || row.hostId === me.id || (row.clubId !== null && managedClubs.has(row.clubId)))
    out.manage[id] = row && may ? row.slug : null
  }
  for (const id of EXAMPLE_IDS.books) {
    out.books[id] = books.find((row) => row.id === id)?.slug ?? null
  }
  for (const id of EXAMPLE_IDS.clubs) {
    out.clubs[id] = clubs.find((row) => row.id === `demo-${id}`)?.slug ?? null
  }
  for (const id of EXAMPLE_IDS.challenges) {
    out.challenges[id] = challenges.some((row) => row.id === `demo-${id}`) ? `demo-${id}` : null
  }
  // Someone who hosts, but not the seeded sessions: their own next session stands in.
  if (me && EXAMPLE_IDS.manage.some((id) => !out.manage[id])) {
    const [own] = await db
      .select({ slug: event.slug })
      .from(event)
      .where(and(eq(event.hostId, me.id), eq(event.status, 'published'), upcoming()))
      .orderBy(asc(event.startsAt))
      .limit(1)
    if (own) for (const id of EXAMPLE_IDS.manage) out.manage[id] ??= own.slug
  }
  return out
}
