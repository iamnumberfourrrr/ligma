import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, isNull, ne, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import type { ThemeId } from '#/lib/catalog'
import { isMediaKey } from '#/lib/media'
import { slugify } from '#/lib/slug'
import { currentUser, requireUser } from './auth.server'
import { disconnectFromShared } from './chat-socket.server'
import { listColumns } from './event-queries.server'
import type { EventListItem } from './events'
import { enforceLimit } from './limits.server'

const { club, clubMember, clubPost, clubPhoto, event, user } = schema

const memberCount = sql<number>`(
  select count(*) from club_member
  where club_member.club_id = club.id and club_member.status = 'active'
)`

export type ClubListItem = {
  id: string
  slug: string
  name: string
  description: string | null
  avatarKey: string | null
  members: number
  theme: ThemeId
  city: string | null
  currentBookTitle: string | null
}

const clubListColumns = {
  id: club.id,
  slug: club.slug,
  name: club.name,
  description: club.description,
  avatarKey: club.avatarKey,
  members: memberCount,
  theme: club.theme,
  city: club.city,
  currentBookTitle: sql<
    string | null
  >`(select book.title from book where book.id = club.current_book_id)`,
}

/** Every club, largest first, plus the ones the viewer belongs to. */
export const listClubs = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ all: ClubListItem[]; mine: ClubListItem[] }> => {
    const db = getDb()
    const me = await currentUser()
    const [all, mine] = await Promise.all([
      db
        .select(clubListColumns)
        .from(club)
        .where(isNull(club.removedAt))
        .orderBy(desc(memberCount), asc(club.name))
        .limit(100),
      me
        ? db
            .select(clubListColumns)
            .from(clubMember)
            .innerJoin(club, eq(club.id, clubMember.clubId))
            .where(and(eq(clubMember.userId, me.id), isNull(club.removedAt)))
            .orderBy(asc(club.name))
        : Promise.resolve([]),
    ])
    return { all, mine }
  },
)

/** Clubs the signed-in user manages, for the create-event form. */
export const listManagedClubs = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ id: string; name: string }[]> => {
    const me = await currentUser()
    if (!me) return []
    return getDb()
      .select({ id: club.id, name: club.name })
      .from(clubMember)
      .innerJoin(club, eq(club.id, clubMember.clubId))
      .where(
        and(eq(clubMember.userId, me.id), eq(clubMember.role, 'manager'), isNull(club.removedAt)),
      )
      .orderBy(asc(club.name))
  },
)

export type ClubInput = {
  name: string
  description: string
  avatarKey: string | null
  coverKey: string | null
}

function parseClub(input: ClubInput) {
  const name = String(input.name ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 80)
  if (!name) throw new Error('INVALID_NAME')
  return {
    name,
    description:
      String(input.description ?? '')
        .trim()
        .slice(0, 1000) || null,
    avatarKey: isMediaKey(input.avatarKey, 'avatars') ? input.avatarKey : null,
    coverKey: isMediaKey(input.coverKey, 'covers') ? input.coverKey : null,
  }
}

/** Registers a club; its creator becomes the manager (CLB-01). */
export const createClub = createServerFn({ method: 'POST' })
  .validator(parseClub)
  .handler(async ({ data }): Promise<{ slug: string }> => {
    const me = await requireUser()
    if (!me.profileComplete) throw new Error('PROFILE_INCOMPLETE')
    await enforceLimit(me, 'createClub')
    const db = getDb()
    const tail = crypto.randomUUID().replace(/-/g, '').slice(0, 6)
    const slug = [slugify(data.name, 48), tail].filter(Boolean).join('-')
    const [created] = await db
      .insert(club)
      .values({ ...data, ownerId: me.id, slug })
      .returning({ id: club.id })
    if (!created) throw new Error('CREATE_FAILED')
    await db.insert(clubMember).values({ clubId: created.id, userId: me.id, role: 'manager' })
    return { slug }
  })

/** The viewer's role in a club, or throws when they are not a manager. */
async function requireManager(clubId: string) {
  const me = await requireUser()
  const [row] = await getDb()
    .select({ role: clubMember.role })
    .from(clubMember)
    .innerJoin(club, eq(club.id, clubMember.clubId))
    .where(and(eq(clubMember.clubId, clubId), eq(clubMember.userId, me.id), isNull(club.removedAt)))
    .limit(1)
  if (row?.role !== 'manager') throw new Error('NOT_MANAGER')
  return me
}

/** A manager edits the club's name, description, avatar and cover (CLB-04). */
export const updateClub = createServerFn({ method: 'POST' })
  .validator((input: ClubInput & { clubId: string }) => ({
    clubId: String(input.clubId),
    fields: parseClub(input),
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    await requireManager(data.clubId)
    await getDb().update(club).set(data.fields).where(eq(club.id, data.clubId))
    return { ok: true }
  })

export type ClubPost = {
  id: string
  body: string
  createdAt: Date
  authorName: string
  photos: string[]
}

export type ClubDetail = {
  id: string
  slug: string
  name: string
  description: string | null
  avatarKey: string | null
  coverKey: string | null
  createdAt: Date
  /** The viewer's role, or null when they have not joined. */
  myRole: 'manager' | 'member' | null
  posts: ClubPost[]
  upcoming: EventListItem[]
  past: EventListItem[]
  members: { id: string; name: string; image: string | null; role: 'manager' | 'member' }[]
  photos: { id: string; imageKey: string }[]
}

/** Everything the club page shows across its four tabs (CLB-05). Null when missing. */
export const getClub = createServerFn({ method: 'GET' })
  .validator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 120) }))
  .handler(async ({ data }): Promise<ClubDetail | null> => {
    const db = getDb()
    const [row] = await db.select().from(club).where(eq(club.slug, data.slug)).limit(1)
    if (!row || row.removedAt) return null
    const me = await currentUser()

    const [posts, photos, members, events] = await Promise.all([
      db
        .select({
          id: clubPost.id,
          body: clubPost.body,
          createdAt: clubPost.createdAt,
          authorName: user.name,
        })
        .from(clubPost)
        .innerJoin(user, eq(user.id, clubPost.authorId))
        .where(and(eq(clubPost.clubId, row.id), isNull(clubPost.removedAt)))
        .orderBy(desc(clubPost.createdAt), desc(clubPost.id))
        .limit(50),
      db
        .select({ id: clubPhoto.id, imageKey: clubPhoto.imageKey, postId: clubPhoto.postId })
        .from(clubPhoto)
        .where(eq(clubPhoto.clubId, row.id))
        .orderBy(desc(clubPhoto.createdAt), desc(clubPhoto.id))
        .limit(200),
      db
        .select({ id: user.id, name: user.name, image: user.image, role: clubMember.role })
        .from(clubMember)
        .innerJoin(user, eq(user.id, clubMember.userId))
        .where(eq(clubMember.clubId, row.id))
        .orderBy(asc(clubMember.role), asc(clubMember.createdAt))
        .limit(200),
      db
        .select(listColumns)
        .from(event)
        .innerJoin(user, eq(user.id, event.hostId))
        .where(
          and(
            eq(event.clubId, row.id),
            eq(event.status, 'published'),
            eq(event.visibility, 'public'),
          ),
        )
        .orderBy(asc(event.startsAt))
        .limit(200),
    ])

    const now = Date.now()
    const isPast = (e: EventListItem) => (e.endsAt ?? e.startsAt).getTime() < now
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      avatarKey: row.avatarKey,
      coverKey: row.coverKey,
      createdAt: row.createdAt,
      myRole: members.find((m) => m.id === me?.id)?.role ?? null,
      posts: posts.map((post) => ({
        ...post,
        photos: photos
          .filter((photo) => photo.postId === post.id)
          .map((photo) => photo.imageKey)
          .reverse(),
      })),
      upcoming: events.filter((e) => !isPast(e)),
      past: events.filter(isPast).reverse(),
      members,
      photos: photos.map(({ id, imageKey }) => ({ id, imageKey })),
    }
  })

/** Joins (follows) a club as a member. */
export const joinClub = createServerFn({ method: 'POST' })
  .validator((input: { clubId: string }) => ({ clubId: String(input.clubId) }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    await getDb()
      .insert(clubMember)
      .values({ clubId: data.clubId, userId: me.id, role: 'member' })
      .onConflictDoNothing()
    return { ok: true }
  })

/** Leaves a club. The manager who owns it stays, so a club is never left without one. */
export const leaveClub = createServerFn({ method: 'POST' })
  .validator((input: { clubId: string }) => ({ clubId: String(input.clubId) }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    await getDb()
      .delete(clubMember)
      .where(
        and(
          eq(clubMember.clubId, data.clubId),
          eq(clubMember.userId, me.id),
          ne(clubMember.role, 'manager'),
        ),
      )
    await disconnectFromShared({ clubId: data.clubId }, me.id)
    return { ok: true }
  })

const photoKeys = (keys: unknown, max: number) =>
  (Array.isArray(keys) ? keys : []).filter((key) => isMediaKey(key, 'photos')).slice(0, max)

/** A manager publishes a post with text and up to six photos (CLB-02). */
export const createClubPost = createServerFn({ method: 'POST' })
  .validator((input: { clubId: string; body: string; photoKeys: string[] }) => {
    const body = String(input.body ?? '')
      .trim()
      .slice(0, 4000)
    if (!body) throw new Error('EMPTY_POST')
    return { clubId: String(input.clubId), body, photoKeys: photoKeys(input.photoKeys, 6) }
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireManager(data.clubId)
    await enforceLimit(me, 'clubPost')
    const db = getDb()
    const [post] = await db
      .insert(clubPost)
      .values({ clubId: data.clubId, authorId: me.id, body: data.body })
      .returning({ id: clubPost.id })
    if (post && data.photoKeys.length > 0) {
      await db.insert(clubPhoto).values(
        data.photoKeys.map((imageKey) => ({
          clubId: data.clubId,
          uploaderId: me.id,
          postId: post.id,
          imageKey,
        })),
      )
    }
    return { ok: true }
  })

/** A manager adds photos to the club's library (CLB-03). */
export const addClubPhotos = createServerFn({ method: 'POST' })
  .validator((input: { clubId: string; photoKeys: string[] }) => ({
    clubId: String(input.clubId),
    photoKeys: photoKeys(input.photoKeys, 12),
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireManager(data.clubId)
    if (data.photoKeys.length > 0) {
      await getDb()
        .insert(clubPhoto)
        .values(
          data.photoKeys.map((imageKey) => ({ clubId: data.clubId, uploaderId: me.id, imageKey })),
        )
    }
    return { ok: true }
  })
