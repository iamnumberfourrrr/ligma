/** Home: small rules shared by the server query and its tests. */
import { ONLINE } from './catalog'

const DAY_MS = 86_400_000

/** The day before a YYYY-MM-DD key. */
export function dayBefore(key: string): string {
  return new Date(new Date(`${key}T00:00:00Z`).getTime() - DAY_MS).toISOString().slice(0, 10)
}

/**
 * The streak to show today. The stored number only moves when a reading is logged, so
 * it is still alive when the last log was today or yesterday, and broken otherwise.
 */
export function liveStreak(streak: number, lastLogDay: string | null, today: string): number {
  if (!lastLogDay || streak <= 0) return 0
  return lastLogDay === today || lastLogDay === dayBefore(today) ? streak : 0
}

/** How far ahead each home list looks. */
export const NEAR_DAYS = 8
export const UPCOMING_DAYS = 13
export const NEAR_MAX = 7
export const FOLLOWED_MAX = 3

/**
 * "Around you this week": sessions in the reader's city or online. A visitor, or a
 * reader with no city yet, sees every city.
 */
export const isNear = (eventCity: string | null, myCity: string | null | undefined): boolean =>
  !myCity || eventCity === myCity || eventCity === ONLINE

export const startsWithin = (startsAt: Date | number, days: number, now: number): boolean =>
  new Date(startsAt).getTime() < now + days * DAY_MS
