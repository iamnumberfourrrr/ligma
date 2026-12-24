/** Pure rules of the host's Manage screen, shared by server and UI. No bindings. */
import { GROUP_PROMPTS } from './catalog'
import type { RegistrationStatus } from './events'
import { VN, zoned } from './format'

export const BLAST_CHANNELS = ['email', 'push', 'sms', 'zalo'] as const
export type BlastChannel = (typeof BLAST_CHANNELS)[number]
export const BLAST_AUDIENCES = [
  'all',
  'confirmed',
  'waitlisted',
  'pending',
  'behind',
  'followers',
] as const
export type BlastAudience = (typeof BLAST_AUDIENCES)[number]
export const BLAST_MAX_LENGTH = 600
/** Most people one blast reaches; the rest of a very large audience is left out. */
export const BLAST_MAX_RECIPIENTS = 2000

/** Invitations a host may send for one event: each emails an address the host typed. */
export const MAX_INVITES_PER_EVENT = 50
/** Discussion groups one event may be split into. */
export const MAX_GROUPS = 60

export const GROUP_SIZES = [4, 5, 6, 8] as const
export const INTEGRATION_KEYS = ['zoom', 'meet', 'zapier', 'api'] as const
export type IntegrationKey = (typeof INTEGRATION_KEYS)[number]
/** Integrations only the Pro plan may switch on. */
export const PRO_INTEGRATIONS: readonly IntegrationKey[] = ['zapier', 'api']

export const GUEST_FILTERS = ['all', 'going', 'pending', 'wait', 'receipt', 'in'] as const
export type GuestFilter = (typeof GUEST_FILTERS)[number]

type GuestLike = {
  status: RegistrationStatus
  checkedIn: boolean
  paymentState: 'free' | 'none' | 'receipt' | 'ok'
}

/** Whether a guest belongs under a filter chip of the Guests tab. */
export function matchesFilter(guest: GuestLike, filter: GuestFilter): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'going':
      return guest.status === 'confirmed' && !guest.checkedIn
    case 'pending':
      return guest.status === 'pending'
    case 'wait':
      return guest.status === 'waitlisted'
    case 'receipt':
      return guest.paymentState === 'receipt'
    case 'in':
      return guest.status === 'confirmed' && guest.checkedIn
  }
}

/**
 * The ticket token inside whatever a scanner or a host's keyboard produced: the bare
 * 32-character token, a link ending in /t/<token>, or the short code printed under the
 * QR ("LG-4F2A9C", the token's first six characters). Null when it is none of these.
 */
export function parseTicketScan(
  raw: string,
): { kind: 'token'; token: string } | { kind: 'code'; prefix: string } | null {
  const text = raw.trim()
  if (!text || text.length > 400) return null
  const link = /\/t\/([0-9a-z]{16,64})\/?(?:[?#].*)?$/i.exec(text)
  if (link?.[1]) return { kind: 'token', token: link[1].toLowerCase() }
  if (/^[0-9a-z]{16,64}$/i.test(text)) return { kind: 'token', token: text.toLowerCase() }
  const code = /^(?:LG[-\s]?)?([0-9a-z]{6})$/i.exec(text)
  if (code?.[1]) return { kind: 'code', prefix: code[1].toLowerCase() }
  return null
}

/** One CSV cell: quoted when it holds a comma, a quote or a line break. */
const cell = (value: string | number): string => {
  const text = String(value)
  // A leading = + - @ would run as a formula when the list is pasted into a spreadsheet.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** The guest list as CSV text, header first. */
export function guestsCsv(header: string[], rows: (string | number)[][]): string {
  return [header, ...rows].map((row) => row.map(cell).join(',')).join('\n')
}

/** Registrations per day for the last `days` days in Vietnam time, oldest first. */
export function registrationsByDay(
  createdAt: (Date | number)[],
  days = 10,
  now: Date | number = Date.now(),
): { key: string; day: number; count: number }[] {
  const counts = new Map<string, number>()
  for (const at of createdAt) {
    const key = zoned(at, VN).key
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const end = new Date(now).getTime()
  return Array.from({ length: days }, (_, i) => {
    const z = zoned(end - (days - 1 - i) * 86_400_000, VN)
    return { key: z.key, day: z.day, count: counts.get(z.key) ?? 0 }
  })
}

/** How many guests came from each source, most first. Unknown sources count as "link". */
export function sourceCounts(sources: (string | null)[]): { source: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const source of sources) {
    const key = source || 'link'
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source))
}

const hash = (text: string): number => {
  let h = 0
  for (const char of text) h = (h * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  return h
}

/**
 * Splits people into discussion groups of about `size`. People are ranked by how far
 * they have read (ties in random order, so a reshuffle differs) and dealt out in a
 * snake, which puts finished and unfinished readers in every group. Each group gets a
 * prompt, starting at a place fixed by the event. A very large room gets MAX_GROUPS
 * groups at most, each larger than `size`.
 */
export function splitGroups<T extends { id: string; progress: number }>(
  people: T[],
  size: number,
  eventId: string,
  random: () => number = Math.random,
): { prompt: string; members: T[] }[] {
  if (people.length === 0) return []
  const ranked = people
    .map((person) => ({ person, tie: random() }))
    .sort((a, b) => b.person.progress - a.person.progress || a.tie - b.tie)
    .map((entry) => entry.person)
  const count = Math.min(MAX_GROUPS, Math.max(1, Math.ceil(ranked.length / Math.max(2, size))))
  const start = hash(eventId)
  const groups = Array.from({ length: count }, (_, i) => ({
    prompt: GROUP_PROMPTS[(start + i) % GROUP_PROMPTS.length] ?? GROUP_PROMPTS[0],
    members: [] as T[],
  }))
  ranked.forEach((person, i) => {
    const round = Math.floor(i / count)
    const slot = i % count
    groups[round % 2 ? count - 1 - slot : slot]?.members.push(person)
  })
  return groups
}

/** Whether a guest is in a blast's audience. `followers` are not guests and are looked up apart. */
export function inAudience(
  guest: { status: RegistrationStatus; page: number | null },
  audience: Exclude<BlastAudience, 'followers'>,
  pageTo: number | null,
): boolean {
  if (guest.status === 'cancelled') return false
  switch (audience) {
    case 'all':
      return true
    case 'confirmed':
      return guest.status === 'confirmed'
    case 'waitlisted':
      return guest.status === 'waitlisted'
    case 'pending':
      return guest.status === 'pending'
    case 'behind':
      // Without a page range nobody is behind; a book missing from a shelf counts as page 0.
      return guest.status === 'confirmed' && pageTo != null && (guest.page ?? 0) < pageTo
  }
}

/** The average of the stars and how many reviews gave each of 5..1. */
export function feedbackSummary(stars: number[]): {
  average: number
  distribution: { stars: number; count: number }[]
} {
  const average = stars.length ? stars.reduce((a, b) => a + b, 0) / stars.length : 0
  return {
    average,
    distribution: [5, 4, 3, 2, 1].map((n) => ({
      stars: n,
      count: stars.filter((s) => Math.round(s) === n).length,
    })),
  }
}
