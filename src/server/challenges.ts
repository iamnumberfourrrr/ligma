import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, gte, isNull, type SQL, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import { THEMES, type ThemeId } from '#/lib/catalog'
import { todayKey } from '#/lib/format'
import { FREE_LEADERBOARD_ROWS, isSupporter } from '#/lib/plans'
import { currentStreak } from '#/lib/reading'
import type { ChallengeCardVM, PersonVM } from '#/lib/view-models'
import { currentUser, requireUser } from './auth.server'
import { listed } from './catalogue.server'
import { managesClub } from './club-queries.server'
import { limitReading, setShelfStatus } from './shelf.server'

const { challenge, challengeParticipant, book, club, user, shelfEntry } = schema

const KINDS = ['books', 'streak', 'finish'] as const
type Kind = (typeof KINDS)[number]
const idOf = (value: unknown) => String(value ?? '').slice(0, 64)

const participants = sql<number>`(
  select count(*) from challenge_participant
  where challenge_participant.challenge_id = challenge.id
)`
const clubName = sql<
  string | null
>`(select club.name from club where club.id = challenge.club_id and club.removed_at is null)`

async function cards(where: SQL | undefined, viewerId: string | null): Promise<ChallengeCardVM[]> {
  const rows = await getDb()
    .select({
      id: challenge.id,
      title: challenge.title,
      kind: challenge.kind,
      target: challenge.target,
      theme: challenge.theme,
      endsAt: challenge.endsAt,
      clubName,
      participants,
      myProgress: sql<number | null>`(
        select challenge_participant.progress from challenge_participant
        where challenge_participant.challenge_id = challenge.id
          and challenge_participant.user_id = ${viewerId ?? ''}
      )`,
    })
    .from(challenge)
    .where(and(isNull(challenge.removedAt), where))
    .orderBy(asc(challenge.endsAt))
    .limit(100)
  return rows.map((row) => ({ ...row, myProgress: viewerId ? row.myProgress : null }))
}

/** Challenges still running: the ones the viewer joined, and the rest. */
export const listChallenges = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ joined: ChallengeCardVM[]; others: ChallengeCardVM[] }> => {
    const me = await currentUser()
    const all = await cards(
      and(
        gte(challenge.endsAt, new Date()),
        // A suspended creator's challenges are not offered; people in them keep them.
        sql`(not exists (
          select 1 from "user" u where u.id = challenge.creator_id and u.suspended_at is not null
        ) or exists (
          select 1 from challenge_participant p
          where p.challenge_id = challenge.id and p.user_id = ${me?.id ?? ''}
        ))`,
      ),
      me?.id ?? null,
    )
    return {
      joined: all.filter((c) => c.myProgress != null),
      others: all.filter((c) => c.myProgress == null),
    }
  },
)

/** Running challenges of one club, for the club's page. */
export const listClubChallenges = createServerFn({ method: 'GET' })
  .validator((input: { clubId: string }) => ({ clubId: idOf(input.clubId) }))
  .handler(async ({ data }): Promise<ChallengeCardVM[]> => {
    const me = await currentUser()
    return cards(
      and(eq(challenge.clubId, data.clubId), gte(challenge.endsAt, new Date())),
      me?.id ?? null,
    )
  })

export type ChallengeDetail = ChallengeCardVM & {
  description: string | null
  startsAt: Date
  club: { slug: string; name: string } | null
  book: { id: string; slug: string; title: string } | null
  joined: boolean
  /** The creator may not be reported by themselves. */
  isCreator: boolean
  /**
   * The top ten. Rows past the free limit come without a name unless the viewer is a
   * Supporter (the page blurs them); the viewer's own row is always whole.
   */
  leaderboard: { rank: number; progress: number; person: PersonVM | null; me: boolean }[]
  locked: boolean
}

export const getChallenge = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => ({ id: idOf(input.id) }))
  .handler(async ({ data }): Promise<ChallengeDetail | null> => {
    const me = await currentUser()
    const db = getDb()
    const [card] = await cards(eq(challenge.id, data.id), me?.id ?? null)
    if (!card) return null
    const [[row], board] = await Promise.all([
      db
        .select({
          description: challenge.description,
          startsAt: challenge.startsAt,
          creatorId: challenge.creatorId,
          clubSlug: club.slug,
          clubName: club.name,
          clubRemoved: club.removedAt,
          bookId: book.id,
          bookSlug: book.slug,
          bookTitle: book.title,
        })
        .from(challenge)
        .leftJoin(club, eq(club.id, challenge.clubId))
        .leftJoin(book, eq(book.id, challenge.bookId))
        .where(eq(challenge.id, data.id))
        .limit(1),
      db
        .select({
          progress: challengeParticipant.progress,
          id: user.id,
          name: user.name,
          hue: user.avatarHue,
          image: user.image,
        })
        .from(challengeParticipant)
        .innerJoin(user, eq(user.id, challengeParticipant.userId))
        .where(eq(challengeParticipant.challengeId, data.id))
        .orderBy(desc(challengeParticipant.progress), asc(challengeParticipant.createdAt))
        .limit(10),
    ])
    if (!row) return null
    const locked = !isSupporter(me)
    return {
      ...card,
      description: row.description,
      startsAt: row.startsAt,
      club:
        row.clubSlug && row.clubName && !row.clubRemoved
          ? { slug: row.clubSlug, name: row.clubName }
          : null,
      book:
        row.bookId && row.bookSlug && row.bookTitle
          ? { id: row.bookId, slug: row.bookSlug, title: row.bookTitle }
          : null,
      joined: card.myProgress != null,
      isCreator: me?.id === row.creatorId,
      locked,
      leaderboard: board.map(({ progress, ...person }, index) => {
        const mine = person.id === me?.id
        const hidden = locked && index >= FREE_LEADERBOARD_ROWS.challenge && !mine
        return { rank: index + 1, progress, person: hidden ? null : person, me: mine }
      }),
    }
  })

/** Where a person starts in a challenge: what they have already done inside its window. */
async function startingProgress(
  userId: string,
  target: { kind: Kind; bookId: string | null; startsAt: Date },
): Promise<number> {
  const db = getDb()
  if (target.kind === 'streak') {
    const [row] = await db
      .select({ streak: user.streak, lastLogDay: user.lastLogDay })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1)
    return currentStreak(row?.streak ?? 0, row?.lastLogDay ?? null, todayKey())
  }
  if (target.kind === 'finish') {
    if (!target.bookId) return 0
    const [row] = await db
      .select({ page: shelfEntry.page })
      .from(shelfEntry)
      .where(and(eq(shelfEntry.userId, userId), eq(shelfEntry.bookId, target.bookId)))
      .limit(1)
    // Joining puts the book on the shelf, ready to log.
    if (!row) await setShelfStatus(userId, target.bookId, 'reading')
    return row?.page ?? 0
  }
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(shelfEntry)
    .where(
      and(
        eq(shelfEntry.userId, userId),
        eq(shelfEntry.status, 'done'),
        gte(shelfEntry.finishedAt, target.startsAt),
      ),
    )
  return row?.n ?? 0
}

async function join(
  userId: string,
  row: { id: string; kind: Kind; bookId: string | null; startsAt: Date; target: number },
): Promise<void> {
  const progress = await startingProgress(userId, row)
  await getDb()
    .insert(challengeParticipant)
    .values({
      challengeId: row.id,
      userId,
      progress,
      // Already there: no reward is due for work done before joining.
      completedAt: progress >= row.target ? new Date() : null,
    })
    .onConflictDoNothing()
}

export const joinChallenge = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: idOf(input.id) }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    const [row] = await getDb()
      .select({
        id: challenge.id,
        kind: challenge.kind,
        bookId: challenge.bookId,
        startsAt: challenge.startsAt,
        endsAt: challenge.endsAt,
        target: challenge.target,
      })
      .from(challenge)
      .where(and(eq(challenge.id, data.id), isNull(challenge.removedAt)))
      .limit(1)
    if (!row) throw new Error('NOT_FOUND')
    if (row.endsAt.getTime() < Date.now()) throw new Error('ENDED')
    await limitReading(me, 'challengeJoin')
    await join(me.id, row)
    return { ok: true }
  })

/**
 * Leaves a challenge. A completed one stays: the row is the record that its reward was
 * paid, and deleting it would let leaving and joining again earn the reward twice.
 * `ok` is false when the challenge was kept for that reason.
 */
export const leaveChallenge = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: idOf(input.id) }))
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const me = await requireUser()
    const db = getDb()
    const mine = and(
      eq(challengeParticipant.challengeId, data.id),
      eq(challengeParticipant.userId, me.id),
    )
    await db.delete(challengeParticipant).where(and(mine, isNull(challengeParticipant.completedAt)))
    const [kept] = await db
      .select({ id: challengeParticipant.id })
      .from(challengeParticipant)
      .where(mine)
      .limit(1)
    return { ok: !kept }
  })

export type ChallengeInput = {
  title: string
  kind: Kind
  target?: number
  bookId?: string | null
  clubId?: string | null
  /** YYYY-MM-DD, the last day (Vietnam time). */
  endDay?: string
  theme: ThemeId
  description?: string
}

/** Opens a challenge and joins its creator. A club's challenge needs a manager of the club. */
export const createChallenge = createServerFn({ method: 'POST' })
  .validator((input: ChallengeInput) => {
    const title = String(input.title ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100)
    if (!title) throw new Error('INVALID_TITLE')
    const kind = KINDS.find((k) => k === input.kind)
    if (!kind) throw new Error('INVALID_KIND')
    const theme = THEMES.find((item) => item.id === input.theme)?.id ?? 'mustard'
    const target = Math.round(Number(input.target ?? 1))
    const day = String(input.endDay ?? '')
    // 23:59 in Vietnam on the chosen day; thirty days from now when no day was given.
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(day)
      ? Date.parse(`${day}T23:59:00+07:00`)
      : Number.NaN
    const endsAt = Number.isNaN(parsed) ? Date.now() + 30 * 86_400_000 : parsed
    if (endsAt <= Date.now()) throw new Error('INVALID_END')
    if (endsAt > Date.now() + 730 * 86_400_000) throw new Error('INVALID_END')
    return {
      title,
      kind,
      theme,
      target: Number.isFinite(target)
        ? Math.max(1, Math.min(kind === 'streak' ? 366 : 1000, target))
        : 1,
      bookId: kind === 'finish' ? idOf(input.bookId) : null,
      clubId: input.clubId ? idOf(input.clubId) : null,
      endsAt,
      description:
        String(input.description ?? '')
          .trim()
          .slice(0, 1000) || null,
    }
  })
  .handler(async ({ data }): Promise<{ id: string }> => {
    const me = await requireUser()
    const db = getDb()
    let target = data.target
    if (data.kind === 'finish') {
      const [chosen] = await db
        .select({ pages: book.pages })
        .from(book)
        .where(and(eq(book.id, data.bookId ?? ''), listed()))
        .limit(1)
      if (!chosen) throw new Error('INVALID_BOOK')
      target = chosen.pages
    }
    if (data.clubId && !(await managesClub(me.id, data.clubId))) throw new Error('FORBIDDEN')
    await limitReading(me, 'challenge')
    const startsAt = new Date()
    const [created] = await db
      .insert(challenge)
      .values({
        creatorId: me.id,
        title: data.title,
        kind: data.kind,
        target,
        bookId: data.bookId,
        clubId: data.clubId,
        startsAt,
        endsAt: new Date(data.endsAt),
        theme: data.theme,
        description: data.description,
      })
      .returning({ id: challenge.id })
    if (!created) throw new Error('CREATE_FAILED')
    await join(me.id, {
      id: created.id,
      kind: data.kind,
      bookId: data.bookId,
      // A new challenge counts from now: nothing read earlier is carried in.
      startsAt,
      target,
    })
    return { id: created.id }
  })
