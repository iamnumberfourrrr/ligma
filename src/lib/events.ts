/** Pure event rules shared by server and UI. No bindings, safe to unit test. */

export type Capacity = {
  /** Confirmed registrations. */
  taken: number
  /** Null means unlimited. */
  total: number | null
}

export type CapacityState = 'open' | 'almost-full' | 'full' | 'unlimited'

/** An event is "almost full" when five or fewer slots, or a fifth of them, remain. */
export function capacityState({ taken, total }: Capacity): CapacityState {
  if (total === null) return 'unlimited'
  const left = total - taken
  if (left <= 0) return 'full'
  if (left <= Math.max(1, Math.min(5, Math.ceil(total / 5)))) return 'almost-full'
  return 'open'
}

export function slotsLeft({ taken, total }: Capacity): number | null {
  return total === null ? null : Math.max(0, total - taken)
}

export type RegistrationStatus = 'pending' | 'confirmed' | 'waitlisted' | 'cancelled'

/**
 * Status a new registration gets. Approval-mode events hold everyone as
 * pending for the host; otherwise a guest is confirmed while slots remain and
 * waitlisted once the event is full.
 */
export function initialRegistrationStatus(
  event: { requiresApproval: boolean },
  capacity: Capacity,
): RegistrationStatus {
  if (event.requiresApproval) return 'pending'
  return capacityState(capacity) === 'full' ? 'waitlisted' : 'confirmed'
}

/** Calendar day (YYYY-MM-DD) of an instant in a given IANA time zone. */
export function dayKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** Groups events (already sorted by start) into consecutive calendar days. */
export function groupByDay<T extends { startsAt: Date; timezone: string }>(
  events: T[],
): { day: string; events: T[] }[] {
  const groups: { day: string; events: T[] }[] = []
  for (const event of events) {
    const day = dayKey(event.startsAt, event.timezone)
    const last = groups.at(-1)
    if (last && last.day === day) last.events.push(event)
    else groups.push({ day, events: [event] })
  }
  return groups
}

/** Google Maps search link for a venue (EVP-06). */
export function mapsUrl(name: string | null, address: string | null): string | null {
  const query = [name, address].filter(Boolean).join(', ')
  if (!query) return null
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

/** Cloth colours for cover-less events, carried over from the shelf direction. */
export const SPINES = ['oxblood', 'teal', 'mustard', 'ink', 'olive'] as const
export type Spine = (typeof SPINES)[number]

/** Stable colour for an event, so the same event always wears the same cloth. */
export function spineFor(key: string): Spine {
  let hash = 0
  for (const char of key) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  return SPINES[hash % SPINES.length] ?? 'oxblood'
}

/** The instant of a wall-clock time in a zone, e.g. 18:00 on 2026-12-12 in Asia/Ho_Chi_Minh. */
export function zonedTime(day: string, time: string, timeZone: string): Date {
  const guess = new Date(`${day}T${time}:00Z`)
  const shown = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(guess)
  const get = (type: string) => Number(shown.find((p) => p.type === type)?.value)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
  return new Date(guess.getTime() - (asUtc - guess.getTime()))
}
