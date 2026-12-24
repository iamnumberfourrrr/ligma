/** Pure club rules shared by server and UI: form validation, poll tallies, leaderboard. */
import { CITIES, GENRES, type GenreId, ONLINE, THEMES, type ThemeId } from './catalog'

export const CLUB_NAME_MAX = 80
export const CLUB_TEXT_MAX = 1000
export const CLUB_LINE_MAX = 200
export const CLUB_PERK_MAX = 80
export const CLUB_PERKS_MAX = 6
export const CLUB_PRICE_MAX = 10_000_000
export const POLL_QUESTION_MAX = 120
export const POLL_OPTIONS_MAX = 6
export const POST_MAX = 4000

/** The names and perks a new club's tiers start with (the reference's wording). */
export const DEFAULT_TIERS = {
  free: { name: 'Bạn đọc', perks: ['Xem lịch CLB', 'Đăng ký buổi đọc'] },
  paid: { name: 'Hội viên tháng', perks: ['Giữ chỗ trước', 'Mượn sách tủ CLB'] },
} as const

export const DEFAULT_PAID_PRICE = 100_000

export type ClubInput = {
  name: string
  genre: GenreId
  /** One of CITIES or "Online". */
  city: string
  theme: ThemeId
  description: string
  schedule: string
  venue: string
  rules: string
  /** The book the club reads first / now; null to choose later. */
  currentBookId: string | null
  /** Whether the club has a paid monthly tier, with its price and perks. */
  paid: boolean
  priceVnd: number
  perks: string[]
  /** New members wait for an admin to approve them. */
  joinApproval: boolean
}

export const EMPTY_CLUB: ClubInput = {
  name: '',
  genre: 'vn',
  city: CITIES[0],
  theme: 'teal',
  description: '',
  schedule: '',
  venue: '',
  rules: '',
  currentBookId: null,
  paid: false,
  priceVnd: DEFAULT_PAID_PRICE,
  perks: [...DEFAULT_TIERS.paid.perks],
  joinApproval: false,
}

const line = (value: unknown, max: number) =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, max)

/** One perk per line of a textarea; blanks dropped. */
export function parsePerks(text: string | readonly string[]): string[] {
  const lines = typeof text === 'string' ? text.split('\n') : text
  return lines
    .map((perk) => line(perk, CLUB_PERK_MAX))
    .filter(Boolean)
    .slice(0, CLUB_PERKS_MAX)
}

/**
 * Cleans what the club form sends. Throws INVALID_NAME for an empty name and
 * INVALID_PRICE for a paid tier without a price; anything else unknown falls back.
 */
export function parseClubInput(input: Partial<ClubInput> | null | undefined): ClubInput {
  const name = line(input?.name, CLUB_NAME_MAX)
  if (!name) throw new Error('INVALID_NAME')
  const paid = Boolean(input?.paid)
  const priceVnd = Math.round(Number(input?.priceVnd) || 0)
  if (paid && (priceVnd <= 0 || priceVnd > CLUB_PRICE_MAX)) throw new Error('INVALID_PRICE')
  const perks = parsePerks(Array.isArray(input?.perks) ? input.perks : [])
  const city = String(input?.city ?? '')
  return {
    name,
    genre: GENRES.find((g) => g.id === input?.genre)?.id ?? EMPTY_CLUB.genre,
    city: city === ONLINE ? ONLINE : (CITIES.find((c) => c === city) ?? CITIES[0]),
    theme: THEMES.find((t) => t.id === input?.theme)?.id ?? EMPTY_CLUB.theme,
    description: String(input?.description ?? '')
      .trim()
      .slice(0, CLUB_TEXT_MAX),
    schedule: line(input?.schedule, CLUB_LINE_MAX),
    venue: line(input?.venue, CLUB_LINE_MAX),
    rules: line(input?.rules, CLUB_LINE_MAX * 2),
    currentBookId: input?.currentBookId ? String(input.currentBookId).slice(0, 64) : null,
    paid,
    priceVnd: paid ? priceVnd : 0,
    perks: paid ? (perks.length > 0 ? perks : [...DEFAULT_TIERS.paid.perks]) : [],
    joinApproval: Boolean(input?.joinApproval),
  }
}

/** The option a closed poll crowns: most votes; a tie goes to the one listed first. */
export function pollWinner<T extends { votes: number; position: number }>(
  options: readonly T[],
): T | null {
  let best: T | null = null
  for (const option of options) {
    if (
      !best ||
      option.votes > best.votes ||
      (option.votes === best.votes && option.position < best.position)
    ) {
      best = option
    }
  }
  return best
}

export type LeaderboardRow = {
  rank: number
  /** Null on a row the viewer's plan does not show. */
  id: string | null
  name: string
  hue: number | null
  image: string | null
  books: number
  points: number
  me: boolean
  locked: boolean
}

/**
 * Ranks members by reader points. Without the full board, rows after `freeRows` are
 * locked: their name and figures are blanked here, on the server, so the blur in the
 * page hides nothing real. The viewer's own row always stays readable.
 */
export function rankLeaderboard(
  members: readonly {
    id: string
    name: string
    hue: number | null
    image: string | null
    books: number
    points: number
  }[],
  options: { viewerId: string | null; full: boolean; freeRows: number },
): LeaderboardRow[] {
  return [...members]
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'vi'))
    .map((member, index) => {
      const me = member.id === options.viewerId
      const locked = !options.full && index >= options.freeRows && !me
      return locked
        ? {
            rank: index + 1,
            id: null,
            name: '•••••• ••••',
            hue: null,
            image: null,
            books: 0,
            points: 0,
            me,
            locked,
          }
        : { rank: index + 1, ...member, me, locked }
    })
}

/** Midnight of 1 January of the current year in Vietnam (UTC+7), in milliseconds. */
export function yearStart(now: number = Date.now()): number {
  const year = new Date(now + 7 * 3_600_000).getUTCFullYear()
  return Date.UTC(year, 0, 1) - 7 * 3_600_000
}
