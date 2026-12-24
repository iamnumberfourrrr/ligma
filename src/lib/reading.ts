/**
 * Pure rules of the reading log, the shelf and their statistics. Shared by the server
 * functions (src/server/shelf.server.ts, reader.ts) and the screens; no bindings.
 */

const DAY_MS = 86_400_000

export const MAX_THREAD_TITLE = 140
export const MAX_REPLY = 1000
export const MAX_QUOTE = 280

/** The calendar day before a YYYY-MM-DD key. */
export function previousDay(day: string): string {
  const at = new Date(`${day}T00:00:00Z`).getTime() - DAY_MS
  return new Date(at).toISOString().slice(0, 10)
}

/**
 * The streak after a reading log on `today`: unchanged when today was already logged,
 * one more when yesterday was the last day, otherwise it starts again at 1.
 */
export function nextStreak(streak: number, lastLogDay: string | null, today: string): number {
  if (lastLogDay === today) return Math.max(1, streak)
  if (lastLogDay === previousDay(today)) return Math.max(0, streak) + 1
  return 1
}

/** The streak to show: a streak is gone once a whole day passed without a log. */
export function currentStreak(streak: number, lastLogDay: string | null, today: string): number {
  if (!lastLogDay) return 0
  return lastLogDay === today || lastLogDay === previousDay(today) ? Math.max(0, streak) : 0
}

/** A page number kept inside the book. */
export function clampPage(page: number, pages: number): number {
  if (!Number.isFinite(page)) return 0
  return Math.max(0, Math.min(Math.max(0, pages), Math.round(page)))
}

/** Reader points for newly read pages: one per ten, rounded up. */
export const pagePoints = (pages: number, per10 = 1): number =>
  pages > 0 ? Math.ceil(pages / 10) * per10 : 0

/** A thread's page range from the form: inside the book, and never ending before it starts. */
export function threadRange(from: number, to: number, pages: number): [number, number] {
  const a = Math.max(1, clampPage(from || 1, pages))
  const b = Math.max(a, clampPage(to || a, pages))
  return [a, b]
}

/** The default range offered for a new thread: the forty pages up to where the reader is. */
export function defaultThreadRange(myPage: number | null | undefined): [number, number] {
  const page = myPage || 1
  return [Math.max(1, page - 40), page]
}

export type RatingSummary = {
  count: number
  /** 0 when nobody rated. */
  average: number
  /** How many gave 5, 4, 3, 2, 1 stars, in that order. */
  distribution: [number, number][]
}

export function ratingSummary(ratings: number[]): RatingSummary {
  const valid = ratings.filter((r) => Number.isInteger(r) && r >= 1 && r <= 5)
  const total = valid.reduce((sum, r) => sum + r, 0)
  return {
    count: valid.length,
    average: valid.length ? total / valid.length : 0,
    distribution: [5, 4, 3, 2, 1].map((stars) => [stars, valid.filter((r) => r === stars).length]),
  }
}

/** "4,6" in Vietnamese, "4.6" in English. */
export const averageText = (average: number, locale: 'vi' | 'en'): string =>
  locale === 'vi' ? average.toFixed(1).replace('.', ',') : average.toFixed(1)

/** The last `count` months ending with the month of `today` (YYYY-MM-DD), oldest first. */
export function lastMonths(today: string, count = 6): { key: string; month: number }[] {
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const list: { key: string; month: number }[] = []
  for (let back = count - 1; back >= 0; back--) {
    const index = year * 12 + (month - 1) - back
    const y = Math.floor(index / 12)
    const m = (index % 12) + 1
    list.push({ key: `${y}-${String(m).padStart(2, '0')}`, month: m })
  }
  return list
}

/** Pages read in each of the last six months, from logs keyed by day. */
export function pagesByMonth(
  logs: { day: string; pages: number }[],
  today: string,
  count = 6,
): { key: string; month: number; pages: number }[] {
  const sums = new Map<string, number>()
  for (const log of logs) {
    const key = log.day.slice(0, 7)
    sums.set(key, (sums.get(key) ?? 0) + Math.max(0, log.pages))
  }
  return lastMonths(today, count).map((m) => ({ ...m, pages: sums.get(m.key) ?? 0 }))
}

/**
 * Average pages on a day with reading, and the hour of day most logs were made at.
 * Null when there is nothing to go on.
 */
export function paceStats(logs: { day: string; pages: number; hour: number }[]): {
  pagesPerDay: number | null
  usualHour: number | null
} {
  const days = new Map<string, number>()
  const hours = new Map<number, number>()
  for (const log of logs) {
    days.set(log.day, (days.get(log.day) ?? 0) + Math.max(0, log.pages))
    hours.set(log.hour, (hours.get(log.hour) ?? 0) + 1)
  }
  const readDays = [...days.values()].filter((pages) => pages > 0)
  const pagesPerDay = readDays.length
    ? Math.round(readDays.reduce((a, b) => a + b, 0) / readDays.length)
    : null
  let usualHour: number | null = null
  let best = 0
  for (const [hour, n] of [...hours.entries()].sort((a, b) => a[0] - b[0])) {
    if (n > best) {
      best = n
      usualHour = hour
    }
  }
  return { pagesPerDay, usualHour }
}

/** Whole days left until an instant; never negative. */
export const daysLeft = (endsAt: Date | number, now: number = Date.now()): number =>
  Math.max(0, Math.ceil((new Date(endsAt).getTime() - now) / DAY_MS))

/** Told to every self-fetching list of this area when a shelf, swap or challenge changed. */
export const READING_CHANGED = 'ligma:reading-changed'
export function announceReadingChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(READING_CHANGED))
}
