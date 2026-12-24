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

/**
 * The discussion groups a viewer of the event page may see, each with its number. Groups
 * name guests, so they follow the guest list: when the host hides the list, a confirmed
 * guest sees only the group they are in, and everyone else sees none. Null when there is
 * nothing to show.
 */
export function visibleGroups<M extends { id: string }>(
  groups: { prompt: string; members: M[] }[],
  viewer: { guestsShown: boolean; registrationId: string | null },
): { number: number; prompt: string; members: M[] }[] | null {
  const shown = groups
    .map((group, index) => ({ number: index + 1, ...group }))
    .filter(
      (group) =>
        viewer.guestsShown ||
        (viewer.registrationId !== null &&
          group.members.some((member) => member.id === viewer.registrationId)),
    )
  return shown.length > 0 ? shown : null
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

// ---------------------------------------------------------------------------
// Guests, seats and spoilers
// ---------------------------------------------------------------------------

/**
 * How a guest shows in the UI. The database keeps `confirmed`/`waitlisted` and a
 * check-in time; this is the reference's going / pending / wait / in.
 */
export type GuestState = 'going' | 'pending' | 'wait' | 'in'

export function guestState(reg: {
  status: RegistrationStatus
  checkedInAt?: Date | number | null
}): GuestState | null {
  if (reg.status === 'pending') return 'pending'
  if (reg.status === 'waitlisted') return 'wait'
  if (reg.status === 'confirmed') return reg.checkedInAt ? 'in' : 'going'
  return null
}

type SeatHolder = { status: RegistrationStatus; quantity?: number; groupSize?: number | null }

/** Seats one registration takes: its quantity times the ticket's group size (a pair is 2). */
export const seatsOf = (reg: { quantity?: number; groupSize?: number | null }): number =>
  Math.max(1, reg.quantity ?? 1) * Math.max(1, reg.groupSize ?? 1)

/** Seats held by confirmed guests (checked-in ones included), counting quantities. */
export const goingCount = (regs: SeatHolder[]): number =>
  regs.reduce((sum, reg) => (reg.status === 'confirmed' ? sum + seatsOf(reg) : sum), 0)

/** Seats still free; null when the event has no limit. Never negative. */
export const seatsLeft = (capacity: number | null, taken: number): number | null =>
  capacity === null ? null : Math.max(0, capacity - taken)

/** True when `seats` more people fit. */
export const hasRoom = (capacity: number | null, taken: number, seats = 1): boolean =>
  capacity === null || taken + seats <= capacity

/**
 * 1-based place in the waitlist, oldest first; 0 when the registration is not waiting.
 * Pass every registration of the event (any order).
 */
export function waitlistPosition(
  regs: { id: string; status: RegistrationStatus; createdAt: Date | number }[],
  id: string,
): number {
  const waiting = regs
    .filter((reg) => reg.status === 'waitlisted')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
  return waiting.findIndex((reg) => reg.id === id) + 1
}

/** What the capacity tag says: full, the last few seats, or nothing worth a tag. */
export function spotsState(
  capacity: number | null,
  taken: number,
): { kind: 'full' } | { kind: 'few'; left: number } | null {
  const left = seatsLeft(capacity, taken)
  if (left === null) return null
  if (left <= 0) return { kind: 'full' }
  return left <= 3 ? { kind: 'few', left } : null
}

/**
 * Spoiler check for a session that covers a book up to `pageTo`, for a reader on `myPage`.
 * true: they have read that far. false: they have not. null: the book is not on their
 * shelf (or they are signed out), so nothing is known. A session with no page range fits
 * everyone.
 */
export function fits(pageTo: number | null | undefined, myPage: number | null | undefined) {
  if (pageTo == null) return true
  if (myPage == null) return null
  return myPage >= pageTo
}

/** Pages still to read before a session's range is covered; 0 when already there. */
export const pagesToGo = (pageTo: number, myPage: number): number => Math.max(0, pageTo - myPage)

/** A thread about pages up to `pageTo` is hidden from a reader who is not there yet. */
export const hidesThread = (pageTo: number, myPage: number | null | undefined): boolean =>
  myPage == null || myPage < pageTo

/** "LG-4F2A9C": the short code printed under a ticket's QR, from its secret token. */
export const ticketCode = (token: string): string => `LG-${token.slice(0, 6).toUpperCase()}`

/** Google Calendar "add event" link. */
export function calendarUrl(event: {
  title: string
  startsAt: Date
  endsAt: Date | null
  locationName: string | null
  locationAddress: string | null
  url?: string
}): string {
  const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '')
  const end = event.endsAt ?? new Date(event.startsAt.getTime() + 2 * 3_600_000)
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${stamp(event.startsAt)}/${stamp(end)}`,
    location: [event.locationName, event.locationAddress].filter(Boolean).join(', '),
    ...(event.url ? { details: event.url } : {}),
  })
  return `https://calendar.google.com/calendar/render?${query}`
}
