import { zonedTime } from './events'
import { isMediaKey } from './media'

/** Raw values of the create-event form (CRE-01), as the browser holds them. */
export type EventFormInput = {
  title: string
  /** `datetime-local` values: "2026-12-20T18:00". */
  startsAt: string
  endsAt: string
  locationName: string
  locationAddress: string
  description: string
  requiresApproval: boolean
  /** Digits, or empty for a free event (CRE-03). */
  price: string
  /** Digits, or empty for unlimited. */
  capacity: string
  visibility: string
  coverImageKey: string | null
  bankQrKey: string | null
  /** A club the host manages, when the event runs under it. */
  clubId: string | null
}

export type EventFormField = 'title' | 'startsAt' | 'endsAt' | 'price' | 'capacity'
export type EventFormError =
  | 'belowConfirmed'
  | 'required'
  | 'tooLong'
  | 'invalidTime'
  | 'inPast'
  | 'endBeforeStart'
  | 'invalidNumber'
export type EventFormErrors = Partial<Record<EventFormField, EventFormError>>

export type EventDraft = {
  title: string
  startsAt: Date
  endsAt: Date | null
  timezone: string
  locationName: string | null
  locationAddress: string | null
  description: string | null
  requiresApproval: boolean
  priceVnd: number
  capacity: number | null
  visibility: 'public' | 'unlisted'
  coverImageKey: string | null
  bankQrKey: string | null
  /** A club the host manages, when the event runs under it. */
  clubId: string | null
}

export const EVENT_TIMEZONE = 'Asia/Ho_Chi_Minh'
export const MAX_PRICE_VND = 100_000_000
export const MAX_CAPACITY = 10_000

function localTime(value: string, timeZone: string): Date | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(value)
  if (!match?.[1] || !match[2]) return null
  const date = zonedTime(match[1], match[2], timeZone)
  return Number.isNaN(date.getTime()) ? null : date
}

const clean = (value: string, max: number) => {
  const text = String(value ?? '').trim()
  return text ? text.slice(0, max) : null
}

/** "50.000" and "50,000" both mean 50000; anything else that is not digits is rejected. */
function wholeNumber(value: string): number | null {
  const digits = String(value ?? '')
    .trim()
    .replace(/[.,\s]/g, '')
  if (!/^\d{1,12}$/.test(digits)) return null
  return Number(digits)
}

/** A date as a `datetime-local` value ("2026-12-20T18:00") in the given time zone. */
export function toLocalInput(date: Date, timeZone: string = EVENT_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

/** The form values of a saved event, for the edit screen. */
export function eventToFormInput(event: EventDraft): EventFormInput {
  return {
    title: event.title,
    startsAt: toLocalInput(event.startsAt, event.timezone),
    endsAt: event.endsAt ? toLocalInput(event.endsAt, event.timezone) : '',
    locationName: event.locationName ?? '',
    locationAddress: event.locationAddress ?? '',
    description: event.description ?? '',
    requiresApproval: event.requiresApproval,
    price: event.priceVnd > 0 ? String(event.priceVnd) : '',
    capacity: event.capacity === null ? '' : String(event.capacity),
    visibility: event.visibility,
    coverImageKey: event.coverImageKey,
    bankQrKey: event.bankQrKey,
    clubId: event.clubId,
  }
}

/** True when guests need telling: the time or the place is different. */
export function scheduleChanged(before: EventDraft, after: EventDraft): boolean {
  return (
    before.startsAt.getTime() !== after.startsAt.getTime() ||
    (before.endsAt?.getTime() ?? null) !== (after.endsAt?.getTime() ?? null) ||
    before.locationName !== after.locationName ||
    before.locationAddress !== after.locationAddress
  )
}

/**
 * Validates the form the same way in the browser and on the server. When editing, pass
 * the saved start as `keepStart`: an event that has already begun can be saved without
 * moving its start, but a new start still has to be in the future.
 */
export function parseEventForm(
  input: EventFormInput,
  now: Date = new Date(),
  timeZone: string = EVENT_TIMEZONE,
  options: { keepStart?: Date } = {},
): { ok: true; value: EventDraft } | { ok: false; errors: EventFormErrors } {
  const errors: EventFormErrors = {}

  const title = String(input.title ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  if (!title) errors.title = 'required'
  else if (title.length > 120) errors.title = 'tooLong'

  const startsAt = localTime(input.startsAt, timeZone)
  if (!input.startsAt) errors.startsAt = 'required'
  else if (!startsAt) errors.startsAt = 'invalidTime'
  else if (
    startsAt.getTime() < now.getTime() &&
    startsAt.getTime() !== options.keepStart?.getTime()
  ) {
    errors.startsAt = 'inPast'
  }

  let endsAt: Date | null = null
  if (input.endsAt) {
    endsAt = localTime(input.endsAt, timeZone)
    if (!endsAt) errors.endsAt = 'invalidTime'
    else if (startsAt && endsAt.getTime() <= startsAt.getTime()) errors.endsAt = 'endBeforeStart'
  }

  let priceVnd = 0
  if (String(input.price ?? '').trim()) {
    const parsed = wholeNumber(input.price)
    if (parsed === null || parsed > MAX_PRICE_VND) errors.price = 'invalidNumber'
    else priceVnd = parsed
  }

  let capacity: number | null = null
  if (String(input.capacity ?? '').trim()) {
    const parsed = wholeNumber(input.capacity)
    if (parsed === null || parsed < 1 || parsed > MAX_CAPACITY) errors.capacity = 'invalidNumber'
    else capacity = parsed
  }

  if (Object.keys(errors).length > 0 || !startsAt) return { ok: false, errors }

  return {
    ok: true,
    value: {
      title,
      startsAt,
      endsAt,
      timezone: timeZone,
      locationName: clean(input.locationName, 120),
      locationAddress: clean(input.locationAddress, 200),
      description: clean(input.description, 4000),
      requiresApproval: input.requiresApproval === true,
      priceVnd,
      capacity,
      visibility: input.visibility === 'unlisted' ? 'unlisted' : 'public',
      coverImageKey: isMediaKey(input.coverImageKey, 'covers') ? input.coverImageKey : null,
      // A bank QR only means something on a paid event (CRE-02).
      bankQrKey: priceVnd > 0 && isMediaKey(input.bankQrKey, 'qr') ? input.bankQrKey : null,
      clubId: typeof input.clubId === 'string' && input.clubId ? input.clubId.slice(0, 64) : null,
    },
  }
}
