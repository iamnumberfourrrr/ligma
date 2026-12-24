import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import type { GenreId, ThemeId } from '#/lib/catalog'
import {
  type ClubInput,
  DEFAULT_TIERS,
  type LeaderboardRow,
  POLL_OPTIONS_MAX,
  POLL_QUESTION_MAX,
  POST_MAX,
  parseClubInput,
  pollWinner,
  rankLeaderboard,
  yearStart,
} from '#/lib/club'
import { eventRowVM } from '#/lib/event-list'
import { isMediaKey } from '#/lib/media'
import { clubAdminLimit, FREE_LEADERBOARD_ROWS, isSupporter, POINTS } from '#/lib/plans'
import { slugify } from '#/lib/slug'
import type { BookVM, ChallengeCardVM, EventRowVM, PersonVM } from '#/lib/view-models'
import { currentUser, requireUser, type SessionUser } from './auth.server'
import { disconnectFromShared } from './chat-socket.server'
import { clubMemberIds } from './club-queries.server'
import { hostActive, listColumns, upcoming } from './event-queries.server'
import { enforceLimit } from './limits.server'
import { notifyMany, notifyText } from './notify.server'
import { awardPoints } from './points.server'

export type { ClubInput }

const {
  book,
  challenge,
  club,
  clubFollow,
  clubMember,
  clubPhoto,
  clubPost,
  clubPostLike,
  clubTier,
  event,
  eventFeedback,
  poll,
  pollOption,
  pollVote,
  shelfEntry,
  user,
} = schema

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
            .where(
              and(
                eq(clubMember.userId, me.id),
                eq(clubMember.status, 'active'),
                isNull(club.removedAt),
              ),
            )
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
        and(
          eq(clubMember.userId, me.id),
          eq(clubMember.role, 'manager'),
          eq(clubMember.status, 'active'),
          isNull(club.removedAt),
        ),
      )
      .orderBy(asc(club.name))
  },
)

/** The club's own columns written by the form (tiers are separate rows). */
function clubColumns(data: ClubInput) {
  return {
    name: data.name,
    genre: data.genre,
    city: data.city,
    theme: data.theme,
    description: data.description || null,
    schedule: data.schedule || null,
    venue: data.venue || null,
    rules: data.rules || null,
    joinApproval: data.joinApproval,
  }
}

async function knownBook(bookId: string | null): Promise<string | null> {
  if (!bookId) return null
  const [row] = await getDb().select({ id: book.id }).from(book).where(eq(book.id, bookId)).limit(1)
  return row?.id ?? null
}

/** Registers a club; its creator becomes its first admin and follows its calendar. */
export const createClub = createServerFn({ method: 'POST' })
  .validator(parseClubInput)
  .handler(async ({ data }): Promise<{ slug: string }> => {
    const me = await requireUser()
    if (!me.profileComplete) throw new Error('PROFILE_INCOMPLETE')
    await enforceLimit(me, 'createClub')
    const db = getDb()
    const tail = crypto.randomUUID().replace(/-/g, '').slice(0, 6)
    const slug = [slugify(data.name, 48), tail].filter(Boolean).join('-')
    const [created] = await db
      .insert(club)
      .values({
        ...clubColumns(data),
        currentBookId: await knownBook(data.currentBookId),
        ownerId: me.id,
        slug,
      })
      .returning({ id: club.id })
    if (!created) throw new Error('CREATE_FAILED')
    await db.insert(clubTier).values({
      clubId: created.id,
      name: DEFAULT_TIERS.free.name,
      priceVnd: 0,
      perks: [...DEFAULT_TIERS.free.perks],
      position: 0,
    })
    if (data.paid) {
      await db.insert(clubTier).values({
        clubId: created.id,
        name: DEFAULT_TIERS.paid.name,
        priceVnd: data.priceVnd,
        perks: data.perks,
        position: 1,
      })
    }
    await db.insert(clubMember).values({ clubId: created.id, userId: me.id, role: 'manager' })
    await db.insert(clubFollow).values({ clubId: created.id, userId: me.id }).onConflictDoNothing()
    return { slug }
  })

type Membership = { role: 'manager' | 'member'; status: 'active' | 'pending' }

async function membership(clubId: string, userId: string): Promise<Membership | null> {
  const [row] = await getDb()
    .select({ role: clubMember.role, status: clubMember.status })
    .from(clubMember)
    .innerJoin(club, eq(club.id, clubMember.clubId))
    .where(
      and(eq(clubMember.clubId, clubId), eq(clubMember.userId, userId), isNull(club.removedAt)),
    )
    .limit(1)
  return row ?? null
}

/** The signed-in user, who must be an admin of the club. */
async function requireManager(clubId: string): Promise<SessionUser> {
  const me = await requireUser()
  const mine = await membership(clubId, me.id)
  if (mine?.role !== 'manager' || mine.status !== 'active') throw new Error('NOT_MANAGER')
  return me
}

/** The signed-in user, who must be an active member (or admin) of the club. */
async function requireMember(clubId: string): Promise<SessionUser> {
  const me = await requireUser()
  const mine = await membership(clubId, me.id)
  if (mine?.status !== 'active') throw new Error('NOT_MEMBER')
  return me
}

/** An admin edits the club: details, cloth, tiers and whether joining needs approval. */
export const updateClub = createServerFn({ method: 'POST' })
  .validator((input: ClubInput & { clubId: string }) => ({
    clubId: String(input.clubId).slice(0, 64),
    fields: parseClubInput(input),
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    await requireManager(data.clubId)
    const db = getDb()
    const { fields } = data
    await db
      .update(club)
      .set({ ...clubColumns(fields), currentBookId: await knownBook(fields.currentBookId) })
      .where(eq(club.id, data.clubId))
    const tiers = await db
      .select({ id: clubTier.id, priceVnd: clubTier.priceVnd })
      .from(clubTier)
      .where(eq(clubTier.clubId, data.clubId))
      .orderBy(asc(clubTier.position))
    if (!tiers.some((tier) => tier.priceVnd === 0)) {
      await db.insert(clubTier).values({
        clubId: data.clubId,
        name: DEFAULT_TIERS.free.name,
        priceVnd: 0,
        perks: [...DEFAULT_TIERS.free.perks],
        position: 0,
      })
    }
    const paid = tiers.find((tier) => tier.priceVnd > 0)
    if (fields.paid && paid) {
      await db
        .update(clubTier)
        .set({ priceVnd: fields.priceVnd, perks: fields.perks })
        .where(eq(clubTier.id, paid.id))
    } else if (fields.paid) {
      await db.insert(clubTier).values({
        clubId: data.clubId,
        name: DEFAULT_TIERS.paid.name,
        priceVnd: fields.priceVnd,
        perks: fields.perks,
        position: 1,
      })
    } else if (paid) {
      // Members on the paid tier fall back to the free one (tier_id is set null).
      await db
        .delete(clubTier)
        .where(and(eq(clubTier.clubId, data.clubId), sql`${clubTier.priceVnd} > 0`))
    }
    return { ok: true }
  })

export type ClubTierVM = { id: string; name: string; priceVnd: number; perks: string[] }

export type ClubMemberVM = PersonVM & {
  city: string | null
  role: 'manager' | 'member'
  isOwner: boolean
  booksThisYear: number
  /** Name of a paid tier the member is on. */
  tierName: string | null
}

export type ClubPostVM = {
  id: string
  body: string
  createdAt: Date
  author: PersonVM
  /** R2 key of the post's photo; without one a cloth placeholder is shown. */
  photo: string | null
  theme: ThemeId
  likes: number
  liked: boolean
  /** The viewer wrote it, or is an admin: they may delete it. */
  canDelete: boolean
}

export type ClubPollVM = {
  id: string
  question: string
  open: boolean
  options: { id: string; book: BookVM; votes: number }[]
  myOptionId: string | null
}

export type ClubDetail = {
  id: string
  slug: string
  name: string
  description: string | null
  avatarKey: string | null
  theme: ThemeId
  genre: GenreId | null
  city: string | null
  schedule: string | null
  venue: string | null
  rules: string | null
  joinApproval: boolean
  /** Active members. */
  members: number
  /** Average stars and number of reviews across the club's sessions; null with none. */
  rating: number | null
  reviews: number
  responseMinutes: number | null
  onTimePercent: number | null
  /** The viewer's ties to the club. */
  my: {
    role: 'manager' | 'member' | null
    /** pending: a join request waiting for an admin. */
    status: 'active' | 'pending' | null
    following: boolean
    isOwner: boolean
    supporter: boolean
  }
  tiers: ClubTierVM[]
  /** Where a paid tier's monthly fee goes (the owner's bank), when they entered one. */
  payTo: {
    bankBin: string
    bankName: string | null
    accountNumber: string
    accountName: string | null
  } | null
  admins: PersonVM[]
  /** Admins the club may have, by its owner's plan. */
  adminLimit: number
  /** Join requests; only filled for admins. */
  pending: (PersonVM & { booksThisYear: number })[]
  events: EventRowVM[]
  challenges: ChallengeCardVM[]
  currentBook: (BookVM & { myPage: number | null }) | null
  poll: ClubPollVM | null
  people: ClubMemberVM[]
  posts: ClubPostVM[]
  leaderboard: LeaderboardRow[]
}

const bookColumns = {
  id: book.id,
  slug: book.slug,
  title: book.title,
  author: book.author,
  genre: book.genre,
  pages: book.pages,
  year: book.year,
  theme: book.theme,
}

/** The club's newest poll with its options, tallies and the viewer's vote. */
async function latestPoll(clubId: string, viewerId: string | null): Promise<ClubPollVM | null> {
  const db = getDb()
  const [row] = await db
    .select({ id: poll.id, question: poll.question, open: poll.open })
    .from(poll)
    .where(eq(poll.clubId, clubId))
    .orderBy(desc(poll.createdAt), desc(poll.id))
    .limit(1)
  if (!row) return null
  const [options, mine] = await Promise.all([
    db
      .select({
        ...bookColumns,
        optionId: pollOption.id,
        votes: sql<number>`(select count(*) from poll_vote where poll_vote.option_id = poll_option.id)`,
      })
      .from(pollOption)
      .innerJoin(book, eq(book.id, pollOption.bookId))
      .where(eq(pollOption.pollId, row.id))
      .orderBy(asc(pollOption.position)),
    viewerId
      ? db
          .select({ optionId: pollVote.optionId })
          .from(pollVote)
          .where(and(eq(pollVote.pollId, row.id), eq(pollVote.userId, viewerId)))
          .limit(1)
      : Promise.resolve([]),
  ])
  return {
    ...row,
    options: options.map(({ optionId, votes, ...bookRow }) => ({
      id: optionId,
      votes,
      book: bookRow,
    })),
    myOptionId: mine[0]?.optionId ?? null,
  }
}

/** Everything the club page shows across its six tabs. Null when missing or taken down. */
export const getClub = createServerFn({ method: 'GET' })
  .validator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 120) }))
  .handler(async ({ data }): Promise<ClubDetail | null> => {
    const db = getDb()
    const [row] = await db.select().from(club).where(eq(club.slug, data.slug)).limit(1)
    if (!row || row.removedAt) return null
    const me = await currentUser()
    const since = yearStart()
    const booksThisYear = sql<number>`(
      select count(*) from shelf_entry
      where shelf_entry.user_id = "user"."id" and shelf_entry.status = 'done'
        and shelf_entry.finished_at >= ${since}
    )`

    const [tiers, memberRows, follow, posts, events, challenges, feedback, current, owner, vote] =
      await Promise.all([
        db
          .select({
            id: clubTier.id,
            name: clubTier.name,
            priceVnd: clubTier.priceVnd,
            perks: clubTier.perks,
          })
          .from(clubTier)
          .where(eq(clubTier.clubId, row.id))
          .orderBy(asc(clubTier.position), asc(clubTier.priceVnd)),
        db
          .select({
            id: user.id,
            name: user.name,
            image: user.image,
            hue: user.avatarHue,
            city: user.city,
            points: user.readerPoints,
            role: clubMember.role,
            status: clubMember.status,
            tierId: clubMember.tierId,
            booksThisYear,
          })
          .from(clubMember)
          .innerJoin(user, eq(user.id, clubMember.userId))
          .where(and(eq(clubMember.clubId, row.id), isNull(user.deletedAt)))
          .orderBy(asc(clubMember.role), asc(clubMember.createdAt))
          .limit(300),
        me
          ? db
              .select({ id: clubFollow.id })
              .from(clubFollow)
              .where(and(eq(clubFollow.clubId, row.id), eq(clubFollow.userId, me.id)))
              .limit(1)
          : Promise.resolve([]),
        db
          .select({
            id: clubPost.id,
            body: clubPost.body,
            createdAt: clubPost.createdAt,
            theme: clubPost.theme,
            authorId: user.id,
            authorName: user.name,
            authorImage: user.image,
            authorHue: user.avatarHue,
            photo: sql<string | null>`(
              select club_photo.image_key from club_photo
              where club_photo.post_id = club_post.id
              order by club_photo.created_at, club_photo.id limit 1
            )`,
            likes: sql<number>`(
              select count(*) from club_post_like where club_post_like.post_id = club_post.id
            )`,
            liked: me
              ? sql<number>`exists (
                  select 1 from club_post_like
                  where club_post_like.post_id = club_post.id
                    and club_post_like.user_id = ${me.id}
                )`
              : sql<number>`0`,
          })
          .from(clubPost)
          .innerJoin(user, eq(user.id, clubPost.authorId))
          .where(
            and(
              eq(clubPost.clubId, row.id),
              isNull(clubPost.removedAt),
              // A suspended author's posts are hidden until the suspension is lifted.
              isNull(user.suspendedAt),
            ),
          )
          .orderBy(desc(clubPost.createdAt), desc(clubPost.id))
          .limit(50),
        db
          .select(listColumns)
          .from(event)
          .innerJoin(user, eq(user.id, event.hostId))
          .where(
            and(
              eq(event.clubId, row.id),
              eq(event.status, 'published'),
              eq(event.visibility, 'public'),
              upcoming(),
              hostActive(),
            ),
          )
          .orderBy(asc(event.startsAt))
          .limit(100),
        db
          .select({
            id: challenge.id,
            title: challenge.title,
            kind: challenge.kind,
            target: challenge.target,
            theme: challenge.theme,
            endsAt: challenge.endsAt,
            participants: sql<number>`(
              select count(*) from challenge_participant
              where challenge_participant.challenge_id = challenge.id
            )`,
            myProgress: me
              ? sql<number | null>`(
                  select challenge_participant.progress from challenge_participant
                  where challenge_participant.challenge_id = challenge.id
                    and challenge_participant.user_id = ${me.id}
                )`
              : sql<number | null>`null`,
          })
          .from(challenge)
          .where(
            and(
              eq(challenge.clubId, row.id),
              isNull(challenge.removedAt),
              gte(challenge.endsAt, new Date()),
            ),
          )
          .orderBy(asc(challenge.endsAt))
          .limit(20),
        db
          .select({
            stars: sql<number | null>`avg(${eventFeedback.stars})`,
            n: sql<number>`count(*)`,
          })
          .from(eventFeedback)
          .innerJoin(event, eq(event.id, eventFeedback.eventId))
          .where(eq(event.clubId, row.id)),
        row.currentBookId
          ? db.select(bookColumns).from(book).where(eq(book.id, row.currentBookId)).limit(1)
          : Promise.resolve([]),
        db
          .select({
            orgPlan: user.orgPlan,
            bankBin: user.bankBin,
            bankName: user.bankName,
            accountNumber: user.bankAccountNumber,
            accountName: user.bankAccountName,
          })
          .from(user)
          .where(eq(user.id, row.ownerId))
          .limit(1),
        latestPoll(row.id, me?.id ?? null),
      ])

    const active = memberRows.filter((m) => m.status === 'active')
    const mine = memberRows.find((m) => m.id === me?.id)
    const isManager = mine?.role === 'manager' && mine.status === 'active'
    const tierName = new Map(tiers.filter((t) => t.priceVnd > 0).map((t) => [t.id, t.name]))
    const person = (m: (typeof memberRows)[number]): PersonVM => ({
      id: m.id,
      name: m.name,
      hue: m.hue,
      image: m.image,
    })

    const currentBook = current[0]
    let myPage: number | null = null
    if (me && currentBook) {
      const [entry] = await db
        .select({ page: shelfEntry.page })
        .from(shelfEntry)
        .where(and(eq(shelfEntry.userId, me.id), eq(shelfEntry.bookId, currentBook.id)))
        .limit(1)
      myPage = entry?.page ?? null
    }
    const ownerRow = owner[0]
    const stars = feedback[0]?.stars

    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      avatarKey: row.avatarKey,
      theme: row.theme,
      genre: row.genre,
      city: row.city,
      schedule: row.schedule,
      venue: row.venue,
      rules: row.rules,
      joinApproval: row.joinApproval,
      members: active.length,
      rating: stars == null ? null : Math.round(stars * 10) / 10,
      reviews: feedback[0]?.n ?? 0,
      responseMinutes: row.responseMinutes,
      onTimePercent: row.onTimePercent,
      my: {
        role: mine?.role ?? null,
        status: mine?.status ?? null,
        following: follow.length > 0,
        isOwner: me?.id === row.ownerId,
        supporter: isSupporter(me),
      },
      tiers,
      payTo:
        // Bank details are for people about to pay, not for every visitor: a club with
        // no paid tier has nothing to pay for, so it shows none.
        me && tiers.some((tier) => tier.priceVnd > 0) && ownerRow?.bankBin && ownerRow.accountNumber
          ? {
              bankBin: ownerRow.bankBin,
              bankName: ownerRow.bankName,
              accountNumber: ownerRow.accountNumber,
              accountName: ownerRow.accountName,
            }
          : null,
      admins: active.filter((m) => m.role === 'manager').map(person),
      adminLimit: clubAdminLimit(ownerRow),
      pending: isManager
        ? memberRows
            .filter((m) => m.status === 'pending')
            .map((m) => ({ ...person(m), booksThisYear: m.booksThisYear }))
        : [],
      events: events.map(eventRowVM),
      challenges: challenges.map((c) => ({ ...c, clubName: null })),
      currentBook: currentBook ? { ...currentBook, myPage } : null,
      poll: vote,
      people: active.map((m) => ({
        ...person(m),
        city: m.city,
        role: m.role,
        isOwner: m.id === row.ownerId,
        booksThisYear: m.booksThisYear,
        tierName: (m.tierId && tierName.get(m.tierId)) || null,
      })),
      posts: posts.map((post) => ({
        id: post.id,
        body: post.body,
        createdAt: post.createdAt,
        author: {
          id: post.authorId,
          name: post.authorName,
          image: post.authorImage,
          hue: post.authorHue,
        },
        photo: post.photo,
        theme: post.theme ?? row.theme,
        likes: post.likes,
        liked: Boolean(post.liked),
        canDelete: Boolean(me) && (post.authorId === me?.id || isManager),
      })),
      leaderboard: rankLeaderboard(
        active.map((m) => ({
          ...person(m),
          hue: m.hue,
          image: m.image,
          books: m.booksThisYear,
          points: m.points,
        })),
        {
          viewerId: me?.id ?? null,
          full: isSupporter(me),
          freeRows: FREE_LEADERBOARD_ROWS.club,
        },
      ),
    }
  })

/** What the edit form starts from. Null unless the viewer is an admin of the club. */
export const getClubForEdit = createServerFn({ method: 'GET' })
  .validator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 120) }))
  .handler(async ({ data }): Promise<{ id: string; slug: string; input: ClubInput } | null> => {
    const me = await currentUser()
    if (!me) return null
    const db = getDb()
    const [row] = await db.select().from(club).where(eq(club.slug, data.slug)).limit(1)
    if (!row || row.removedAt) return null
    const mine = await membership(row.id, me.id)
    if (mine?.role !== 'manager' || mine.status !== 'active') return null
    const [paid] = await db
      .select({ priceVnd: clubTier.priceVnd, perks: clubTier.perks })
      .from(clubTier)
      .where(and(eq(clubTier.clubId, row.id), sql`${clubTier.priceVnd} > 0`))
      .orderBy(asc(clubTier.position))
      .limit(1)
    return {
      id: row.id,
      slug: row.slug,
      input: {
        name: row.name,
        genre: row.genre ?? 'vn',
        city: row.city ?? 'TP.HCM',
        theme: row.theme,
        description: row.description ?? '',
        schedule: row.schedule ?? '',
        venue: row.venue ?? '',
        rules: row.rules ?? '',
        currentBookId: row.currentBookId,
        paid: Boolean(paid),
        priceVnd: paid?.priceVnd ?? 100_000,
        perks: paid?.perks ?? [...DEFAULT_TIERS.paid.perks],
        joinApproval: row.joinApproval,
      },
    }
  })

/**
 * Joins a club on one of its tiers. A club with join approval records a request that an
 * admin answers; otherwise the person is a member at once and follows the calendar.
 */
export const joinClub = createServerFn({ method: 'POST' })
  .validator((input: { clubId: string; tierId?: string | null }) => ({
    clubId: String(input.clubId).slice(0, 64),
    tierId: input.tierId ? String(input.tierId).slice(0, 64) : null,
  }))
  .handler(async ({ data }): Promise<{ status: 'active' | 'pending' }> => {
    const me = await requireUser()
    await enforceLimit(me, 'clubAction')
    const db = getDb()
    const [row] = await db
      .select({ id: club.id, name: club.name, slug: club.slug, joinApproval: club.joinApproval })
      .from(club)
      .where(and(eq(club.id, data.clubId), isNull(club.removedAt)))
      .limit(1)
    if (!row) throw new Error('NOT_FOUND')
    const existing = await membership(row.id, me.id)
    if (existing) return { status: existing.status }
    let tierId: string | null = null
    if (data.tierId) {
      const [tier] = await db
        .select({ id: clubTier.id })
        .from(clubTier)
        .where(and(eq(clubTier.id, data.tierId), eq(clubTier.clubId, row.id)))
        .limit(1)
      tierId = tier?.id ?? null
    }
    const status = row.joinApproval ? 'pending' : 'active'
    await db
      .insert(clubMember)
      .values({ clubId: row.id, userId: me.id, role: 'member', status, tierId })
      .onConflictDoNothing()
    if (status === 'pending') {
      const admins = await db
        .select({ userId: clubMember.userId })
        .from(clubMember)
        .where(
          and(
            eq(clubMember.clubId, row.id),
            eq(clubMember.role, 'manager'),
            eq(clubMember.status, 'active'),
          ),
        )
      await notifyMany(
        admins.map((admin) => admin.userId),
        'approve',
        `${me.name} xin tham gia ${row.name}.`,
        `/c/${row.slug}`,
      )
    } else {
      await db.insert(clubFollow).values({ clubId: row.id, userId: me.id }).onConflictDoNothing()
      await notifyText(me.id, 'club', `Chào mừng bạn đến ${row.name}!`, `/c/${row.slug}`)
    }
    return { status }
  })

/**
 * Leaves a club, or withdraws a join request. The owner stays, so a club is never left
 * without an admin.
 */
export const leaveClub = createServerFn({ method: 'POST' })
  .validator((input: { clubId: string }) => ({ clubId: String(input.clubId).slice(0, 64) }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    const db = getDb()
    const [row] = await db
      .select({ ownerId: club.ownerId })
      .from(club)
      .where(eq(club.id, data.clubId))
      .limit(1)
    if (!row) return { ok: true }
    if (row.ownerId === me.id) throw new Error('OWNER_STAYS')
    await db
      .delete(clubMember)
      .where(and(eq(clubMember.clubId, data.clubId), eq(clubMember.userId, me.id)))
    await disconnectFromShared({ clubId: data.clubId }, me.id)
    return { ok: true }
  })

/** Follows or unfollows a club's calendar. Independent of membership. */
export const followClub = createServerFn({ method: 'POST' })
  .validator((input: { clubId: string; follow: boolean }) => ({
    clubId: String(input.clubId).slice(0, 64),
    follow: Boolean(input.follow),
  }))
  .handler(async ({ data }): Promise<{ following: boolean }> => {
    const me = await requireUser()
    await enforceLimit(me, 'clubAction')
    const db = getDb()
    if (data.follow) {
      const [row] = await db
        .select({ id: club.id })
        .from(club)
        .where(and(eq(club.id, data.clubId), isNull(club.removedAt)))
        .limit(1)
      if (!row) throw new Error('NOT_FOUND')
      await db.insert(clubFollow).values({ clubId: row.id, userId: me.id }).onConflictDoNothing()
    } else {
      await db
        .delete(clubFollow)
        .where(and(eq(clubFollow.clubId, data.clubId), eq(clubFollow.userId, me.id)))
    }
    return { following: data.follow }
  })

/** An admin approves or declines a join request. */
export const answerJoinRequest = createServerFn({ method: 'POST' })
  .validator((input: { clubId: string; userId: string; approve: boolean }) => ({
    clubId: String(input.clubId).slice(0, 64),
    userId: String(input.userId).slice(0, 64),
    approve: Boolean(input.approve),
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireManager(data.clubId)
    await enforceLimit(me, 'clubAction')
    const db = getDb()
    const request = and(
      eq(clubMember.clubId, data.clubId),
      eq(clubMember.userId, data.userId),
      eq(clubMember.status, 'pending'),
    )
    if (!data.approve) {
      await db.delete(clubMember).where(request)
      return { ok: true }
    }
    const approved = await db
      .update(clubMember)
      .set({ status: 'active' })
      .where(request)
      .returning({ id: clubMember.id })
    if (approved.length > 0) {
      const [row] = await db
        .select({ name: club.name, slug: club.slug })
        .from(club)
        .where(eq(club.id, data.clubId))
        .limit(1)
      await db
        .insert(clubFollow)
        .values({ clubId: data.clubId, userId: data.userId })
        .onConflictDoNothing()
      if (row) {
        await notifyText(
          data.userId,
          'ok',
          `${me.name} đã duyệt bạn tham gia ${row.name}.`,
          `/c/${row.slug}`,
          { actorId: me.id },
        )
      }
    }
    return { ok: true }
  })

/**
 * An admin changes a member: make them an admin (within the plan's limit), make an
 * admin a plain member again (the owner only), or remove them from the club.
 */
export const updateClubMember = createServerFn({ method: 'POST' })
  .validator(
    (input: { clubId: string; userId: string; action: 'promote' | 'demote' | 'remove' }) => ({
      clubId: String(input.clubId).slice(0, 64),
      userId: String(input.userId).slice(0, 64),
      action:
        (['promote', 'demote', 'remove'] as const).find((a) => a === input.action) ?? 'promote',
    }),
  )
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireManager(data.clubId)
    await enforceLimit(me, 'clubAction')
    const db = getDb()
    const [row] = await db
      .select({ ownerId: club.ownerId })
      .from(club)
      .where(eq(club.id, data.clubId))
      .limit(1)
    if (!row) throw new Error('NOT_FOUND')
    if (data.userId === row.ownerId || data.userId === me.id) throw new Error('FORBIDDEN')
    const target = await membership(data.clubId, data.userId)
    if (target?.status !== 'active') throw new Error('NOT_MEMBER')
    const where = and(eq(clubMember.clubId, data.clubId), eq(clubMember.userId, data.userId))

    if (data.action === 'promote') {
      const [owner] = await db
        .select({ orgPlan: user.orgPlan })
        .from(user)
        .where(eq(user.id, row.ownerId))
        .limit(1)
      const [count] = await db
        .select({ n: sql<number>`count(*)` })
        .from(clubMember)
        .where(
          and(
            eq(clubMember.clubId, data.clubId),
            eq(clubMember.role, 'manager'),
            eq(clubMember.status, 'active'),
          ),
        )
      if ((count?.n ?? 0) >= clubAdminLimit(owner)) throw new Error('ADMIN_LIMIT')
      await db.update(clubMember).set({ role: 'manager' }).where(where)
      return { ok: true }
    }
    // Only the owner may touch another admin.
    if (target.role === 'manager' && me.id !== row.ownerId) throw new Error('FORBIDDEN')
    if (data.action === 'demote') {
      await db.update(clubMember).set({ role: 'member' }).where(where)
    } else {
      await db.delete(clubMember).where(where)
      await disconnectFromShared({ clubId: data.clubId }, data.userId)
    }
    return { ok: true }
  })

/** A member shares a post in the club, with one photo if they like. */
export const createClubPost = createServerFn({ method: 'POST' })
  .validator((input: { clubId: string; body: string; photoKeys?: string[] }) => {
    const body = String(input.body ?? '')
      .trim()
      .slice(0, POST_MAX)
    if (!body) throw new Error('EMPTY_POST')
    return {
      clubId: String(input.clubId).slice(0, 64),
      body,
      photoKeys: (Array.isArray(input.photoKeys) ? input.photoKeys : [])
        .filter((key) => isMediaKey(key, 'photos'))
        .slice(0, 1),
    }
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireMember(data.clubId)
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

/** Deletes a post: its author may, and so may an admin of the club. */
export const deleteClubPost = createServerFn({ method: 'POST' })
  .validator((input: { postId: string }) => ({ postId: String(input.postId).slice(0, 64) }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    const db = getDb()
    const [post] = await db
      .select({ clubId: clubPost.clubId, authorId: clubPost.authorId })
      .from(clubPost)
      .where(eq(clubPost.id, data.postId))
      .limit(1)
    if (!post) return { ok: true }
    if (post.authorId !== me.id) {
      const mine = await membership(post.clubId, me.id)
      if (mine?.role !== 'manager' || mine.status !== 'active') throw new Error('FORBIDDEN')
    }
    await db.delete(clubPost).where(eq(clubPost.id, data.postId))
    return { ok: true }
  })

/** Likes a post, or takes the like back. */
export const likeClubPost = createServerFn({ method: 'POST' })
  .validator((input: { postId: string; like: boolean }) => ({
    postId: String(input.postId).slice(0, 64),
    like: Boolean(input.like),
  }))
  .handler(async ({ data }): Promise<{ liked: boolean }> => {
    const me = await requireUser()
    await enforceLimit(me, 'clubAction')
    const db = getDb()
    if (data.like) {
      const [post] = await db
        .select({ id: clubPost.id })
        .from(clubPost)
        .innerJoin(club, eq(club.id, clubPost.clubId))
        .where(
          and(eq(clubPost.id, data.postId), isNull(clubPost.removedAt), isNull(club.removedAt)),
        )
        .limit(1)
      if (!post) throw new Error('NOT_FOUND')
      await db.insert(clubPostLike).values({ postId: post.id, userId: me.id }).onConflictDoNothing()
    } else {
      await db
        .delete(clubPostLike)
        .where(and(eq(clubPostLike.postId, data.postId), eq(clubPostLike.userId, me.id)))
    }
    return { liked: data.like }
  })

/** An admin opens a vote on the next book. One open vote per club at a time. */
export const openClubPoll = createServerFn({ method: 'POST' })
  .validator((input: { clubId: string; question: string; bookIds: string[] }) => {
    const question = String(input.question ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, POLL_QUESTION_MAX)
    if (!question) throw new Error('EMPTY_QUESTION')
    const bookIds = [...new Set((Array.isArray(input.bookIds) ? input.bookIds : []).map(String))]
    if (bookIds.length < 2) throw new Error('TOO_FEW_OPTIONS')
    return {
      clubId: String(input.clubId).slice(0, 64),
      question,
      bookIds: bookIds.slice(0, POLL_OPTIONS_MAX),
    }
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireManager(data.clubId)
    await enforceLimit(me, 'clubPoll')
    const db = getDb()
    const [open] = await db
      .select({ id: poll.id })
      .from(poll)
      .where(and(eq(poll.clubId, data.clubId), eq(poll.open, true)))
      .limit(1)
    if (open) throw new Error('POLL_OPEN')
    const books = await db.select({ id: book.id }).from(book).where(inArray(book.id, data.bookIds))
    const known = new Set(books.map((b) => b.id))
    const bookIds = data.bookIds.filter((id) => known.has(id))
    if (bookIds.length < 2) throw new Error('TOO_FEW_OPTIONS')
    const [created] = await db
      .insert(poll)
      .values({ clubId: data.clubId, question: data.question })
      .returning({ id: poll.id })
    if (!created) throw new Error('CREATE_FAILED')
    await db
      .insert(pollOption)
      .values(bookIds.map((bookId, position) => ({ pollId: created.id, bookId, position })))
    const [row] = await db
      .select({ name: club.name, slug: club.slug })
      .from(club)
      .where(eq(club.id, data.clubId))
      .limit(1)
    if (row) {
      await notifyMany(
        await clubMemberIds(data.clubId, me.id),
        'poll',
        `${row.name} mở bình chọn: ${data.question}`,
        `/c/${row.slug}?tab=book`,
      )
    }
    return { ok: true }
  })

/** An admin adds one more book to the open vote. */
export const addPollOption = createServerFn({ method: 'POST' })
  .validator((input: { pollId: string; bookId: string }) => ({
    pollId: String(input.pollId).slice(0, 64),
    bookId: String(input.bookId).slice(0, 64),
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const db = getDb()
    const [row] = await db
      .select({ clubId: poll.clubId, open: poll.open })
      .from(poll)
      .where(eq(poll.id, data.pollId))
      .limit(1)
    if (!row?.clubId) throw new Error('NOT_FOUND')
    const me = await requireManager(row.clubId)
    await enforceLimit(me, 'clubAction')
    if (!row.open) throw new Error('POLL_CLOSED')
    const options = await db
      .select({ position: pollOption.position })
      .from(pollOption)
      .where(eq(pollOption.pollId, data.pollId))
    if (options.length >= POLL_OPTIONS_MAX) throw new Error('TOO_MANY_OPTIONS')
    if (!(await knownBook(data.bookId))) throw new Error('NOT_FOUND')
    await db
      .insert(pollOption)
      .values({
        pollId: data.pollId,
        bookId: data.bookId,
        position: Math.max(-1, ...options.map((o) => o.position)) + 1,
      })
      .onConflictDoNothing()
    return { ok: true }
  })

/** A member votes in the club's open poll; voting again moves the vote. */
export const voteClubPoll = createServerFn({ method: 'POST' })
  .validator((input: { optionId: string }) => ({ optionId: String(input.optionId).slice(0, 64) }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const db = getDb()
    const [option] = await db
      .select({ pollId: poll.id, clubId: poll.clubId, open: poll.open })
      .from(pollOption)
      .innerJoin(poll, eq(poll.id, pollOption.pollId))
      .where(eq(pollOption.id, data.optionId))
      .limit(1)
    if (!option?.clubId) throw new Error('NOT_FOUND')
    const me = await requireMember(option.clubId)
    await enforceLimit(me, 'clubAction')
    if (!option.open) throw new Error('POLL_CLOSED')
    const first = await db
      .insert(pollVote)
      .values({ pollId: option.pollId, optionId: data.optionId, userId: me.id })
      .onConflictDoNothing()
      .returning({ id: pollVote.id })
    if (first.length > 0) {
      // Points are for taking part, so only the first vote in a poll earns them.
      await awardPoints(me.id, POINTS.vote)
    } else {
      await db
        .update(pollVote)
        .set({ optionId: data.optionId })
        .where(and(eq(pollVote.pollId, option.pollId), eq(pollVote.userId, me.id)))
    }
    return { ok: true }
  })

/** An admin closes the vote; the book with most votes becomes the club's current book. */
export const closeClubPoll = createServerFn({ method: 'POST' })
  .validator((input: { pollId: string }) => ({ pollId: String(input.pollId).slice(0, 64) }))
  .handler(async ({ data }): Promise<{ winner: string }> => {
    const db = getDb()
    const [row] = await db
      .select({ clubId: poll.clubId, open: poll.open })
      .from(poll)
      .where(eq(poll.id, data.pollId))
      .limit(1)
    if (!row?.clubId) throw new Error('NOT_FOUND')
    const clubId = row.clubId
    const me = await requireManager(clubId)
    if (!row.open) throw new Error('POLL_CLOSED')
    const options = await db
      .select({
        bookId: pollOption.bookId,
        title: book.title,
        position: pollOption.position,
        votes: sql<number>`(select count(*) from poll_vote where poll_vote.option_id = poll_option.id)`,
      })
      .from(pollOption)
      .innerJoin(book, eq(book.id, pollOption.bookId))
      .where(eq(pollOption.pollId, data.pollId))
    const winner = pollWinner(options)
    if (!winner) throw new Error('NO_OPTIONS')
    await db
      .update(poll)
      .set({ open: false, closedAt: new Date(), winnerBookId: winner.bookId })
      .where(eq(poll.id, data.pollId))
    await db.update(club).set({ currentBookId: winner.bookId }).where(eq(club.id, clubId))
    const [target] = await db
      .select({ name: club.name, slug: club.slug })
      .from(club)
      .where(eq(club.id, clubId))
      .limit(1)
    if (target) {
      await notifyMany(
        await clubMemberIds(clubId, me.id),
        'poll',
        `${target.name} chốt sách tiếp theo: ${winner.title}.`,
        `/c/${target.slug}?tab=book`,
      )
    }
    return { winner: winner.title }
  })
