import type { Locale } from '#/i18n/messages'
import { CITIES, FORMATS, type FormatId, formatName, ONLINE, THEMES, type ThemeId } from './catalog'
import { zonedTime } from './events'
import { bankText, money, zoned } from './format'
import { parseDiscountCode } from './registration'
import { BANKS } from './vietqr'

/** One ticket type row of the session form. */
export type TicketInput = {
  /** Set for a saved ticket type when editing. */
  id?: string
  name: string
  /** Digits; empty or 0 is free. A pair ticket's price is for the pair. */
  price: string
  /** People one ticket admits: 1, or 2 for a pair ticket. */
  groupSize: number
}

/** One line of "what the price covers". */
export type CostInput = { label: string; amount: string }

export type BankInput = { bin: string; accountNumber: string; accountName: string }

/** Raw values of the session form, as the browser holds them. */
export type EventFormInput = {
  title: string
  format: string
  bookId: string | null
  pageFrom: string
  pageTo: string
  /** "2026-12-20". */
  date: string
  /** "19:00". */
  start: string
  end: string
  /** A club the host manages, when the session is posted to its calendar. */
  clubId: string | null
  online: boolean
  onlineKind: string
  onlineUrl: string
  city: string
  venue: string
  address: string
  /** Digits, or empty for unlimited. */
  capacity: string
  requiresApproval: boolean
  waitlistEnabled: boolean
  showGuests: boolean
  tickets: TicketInput[]
  discountCode: string
  discountPercent: string
  cost: CostInput[]
  bring: string
  cancellationPolicy: string
  description: string
  theme: string
  /** Where guests pay the host; only read when a ticket has a price. Null: keep what is saved. */
  bank: BankInput | null
}

export type EventFormField =
  | 'title'
  | 'date'
  | 'capacity'
  | 'tickets'
  | 'cost'
  | 'onlineUrl'
  | 'discount'
  | 'bank'
export type EventFormError =
  | 'belowConfirmed'
  | 'required'
  | 'tooLong'
  | 'invalidTime'
  | 'inPast'
  | 'invalidNumber'
  | 'invalidUrl'
export type EventFormErrors = Partial<Record<EventFormField, EventFormError>>

/** The columns of `event` the form writes. Cover image and visibility are left alone. */
export type EventDraft = {
  title: string
  startsAt: Date
  endsAt: Date | null
  timezone: string
  locationName: string | null
  locationAddress: string | null
  city: string | null
  format: FormatId
  bookId: string | null
  pageFrom: number | null
  pageTo: number | null
  onlineKind: 'meet' | 'zoom' | null
  onlineUrl: string | null
  theme: ThemeId
  description: string | null
  requiresApproval: boolean
  waitlistEnabled: boolean
  showGuests: boolean
  /** Lowest and highest ticket price. */
  priceVnd: number
  priceMaxVnd: number
  costBreakdown: { label: string; amountVnd: number }[]
  bring: string | null
  cancellationPolicy: string | null
  capacity: number | null
  clubId: string | null
}

export type TicketDraft = { id: string | null; name: string; priceVnd: number; groupSize: number }
export type BankDraft = {
  bankBin: string
  bankName: string
  bankAccountNumber: string
  bankAccountName: string
}

export type ParsedEventForm = {
  ok: true
  value: EventDraft
  tickets: TicketDraft[]
  discount: { code: string; percent: number } | null
  /** Bank details to save on the host; null when none were sent. */
  bank: BankDraft | null
  /** True when at least one ticket has a price. */
  paid: boolean
}

export const EVENT_TIMEZONE = 'Asia/Ho_Chi_Minh'
export const MAX_PRICE_VND = 100_000_000
export const MIN_CAPACITY = 2
export const MAX_CAPACITY = 2000
export const MAX_TICKET_TYPES = 6
export const MAX_COST_LINES = 8
export const DEFAULT_CANCELLATION = {
  vi: 'Hủy trước 12 giờ để nhường chỗ cho người khác.',
  en: 'Cancel 12 hours ahead to free your spot for someone else.',
} as const

const clean = (value: unknown, max: number) => {
  const text = String(value ?? '').trim()
  return text ? text.slice(0, max) : null
}

/** "50.000" and "50,000" both mean 50000; anything else that is not digits is rejected. */
function wholeNumber(value: unknown): number | null {
  const digits = String(value ?? '')
    .trim()
    .replace(/[.,\s]/g, '')
  if (!/^\d{1,12}$/.test(digits)) return null
  return Number(digits)
}

const FORMAT_IDS = FORMATS.map((item) => item.id)
const THEME_IDS = THEMES.map((item) => item.id)

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  list.some((item) => item === value)

/** The date ("2026-12-20") and time ("18:00") of an instant in a zone, for the form's inputs. */
export function toLocalParts(
  date: Date,
  timeZone: string = EVENT_TIMEZONE,
): { date: string; time: string } {
  const z = zoned(date, timeZone)
  const pad = (n: number) => String(n).padStart(2, '0')
  return { date: z.key, time: `${pad(z.hour)}:${pad(z.minute)}` }
}

/** A date as a `datetime-local` value ("2026-12-20T18:00") in the given time zone. */
export function toLocalInput(date: Date, timeZone: string = EVENT_TIMEZONE): string {
  const parts = toLocalParts(date, timeZone)
  return `${parts.date}T${parts.time}`
}

/**
 * The form a host starts from (the reference's newDraft): three days out at 19:00, a free
 * seat ticket, the club's cloth, city and current book when posting to a club.
 */
export function newEventForm(
  options: {
    now?: Date
    locale?: Locale
    city?: string | null
    club?: { id: string; city: string | null; theme: string; currentBookId: string | null } | null
    book?: { id: string; pages: number } | null
    clubBook?: { id: string; pages: number } | null
  } = {},
): EventFormInput {
  const { club, book } = options
  const locale = options.locale ?? 'vi'
  const day = toLocalParts(new Date((options.now ?? new Date()).getTime() + 3 * 86_400_000)).date
  const chosen = book ?? options.clubBook ?? null
  const clubCity = club?.city && club.city !== ONLINE ? club.city : null
  const city = clubCity ?? options.city ?? CITIES[0]
  return {
    title: '',
    format: book ? 'discuss' : 'silent',
    bookId: chosen?.id ?? null,
    pageFrom: '1',
    pageTo: String(book ? Math.round(book.pages / 2) : Math.min(120, chosen?.pages ?? 120)),
    date: day,
    start: '19:00',
    end: '21:00',
    clubId: club?.id ?? null,
    online: false,
    onlineKind: 'meet',
    onlineUrl: '',
    city: isOneOf(CITIES, city) ? city : CITIES[0],
    venue: '',
    address: '',
    capacity: '20',
    requiresApproval: false,
    waitlistEnabled: true,
    showGuests: true,
    tickets: [{ name: locale === 'en' ? 'Seat' : 'Chỗ ngồi', price: '0', groupSize: 1 }],
    discountCode: '',
    discountPercent: '10',
    cost: [],
    bring: locale === 'en' ? 'The book you are reading' : 'Cuốn sách bạn đang đọc',
    cancellationPolicy: DEFAULT_CANCELLATION[locale],
    description: '',
    theme: isOneOf(THEME_IDS, club?.theme) ? club.theme : 'oxblood',
    bank: null,
  }
}

/** The form values of a saved event with its ticket types, for the edit screen. */
export function eventToFormInput(
  event: EventDraft,
  tickets: { id: string; name: string; priceVnd: number; groupSize: number }[] = [],
): EventFormInput {
  const start = toLocalParts(event.startsAt, event.timezone)
  const end = event.endsAt ? toLocalParts(event.endsAt, event.timezone).time : ''
  return {
    title: event.title,
    format: event.format,
    bookId: event.bookId,
    pageFrom: event.pageFrom === null ? '1' : String(event.pageFrom),
    pageTo: event.pageTo === null ? '' : String(event.pageTo),
    date: start.date,
    start: start.time,
    end,
    clubId: event.clubId,
    online: event.onlineKind !== null,
    onlineKind: event.onlineKind ?? 'meet',
    onlineUrl: event.onlineUrl ?? '',
    city: event.city && event.city !== ONLINE ? event.city : CITIES[0],
    venue: event.onlineKind ? '' : (event.locationName ?? ''),
    address: event.onlineKind ? '' : (event.locationAddress ?? ''),
    capacity: event.capacity === null ? '' : String(event.capacity),
    requiresApproval: event.requiresApproval,
    waitlistEnabled: event.waitlistEnabled,
    showGuests: event.showGuests,
    tickets: tickets.length
      ? tickets.map((ticket) => ({
          id: ticket.id,
          name: ticket.name,
          price: String(ticket.priceVnd),
          groupSize: ticket.groupSize,
        }))
      : [{ name: 'Chỗ ngồi', price: String(event.priceVnd), groupSize: 1 }],
    discountCode: '',
    discountPercent: '10',
    cost: event.costBreakdown.map((line) => ({
      label: line.label,
      amount: String(line.amountVnd),
    })),
    bring: event.bring ?? '',
    cancellationPolicy: event.cancellationPolicy ?? '',
    description: event.description ?? '',
    theme: event.theme,
    bank: null,
  }
}

type Schedule = Pick<EventDraft, 'startsAt' | 'endsAt' | 'locationName' | 'locationAddress'>

/** True when guests need telling: the time or the place is different. */
export function scheduleChanged(before: Schedule, after: Schedule): boolean {
  return (
    before.startsAt.getTime() !== after.startsAt.getTime() ||
    (before.endsAt?.getTime() ?? null) !== (after.endsAt?.getTime() ?? null) ||
    before.locationName !== after.locationName ||
    before.locationAddress !== after.locationAddress
  )
}

/** The sum of the cost lines, reading each amount leniently (blank is 0). */
export const costSum = (cost: CostInput[]): number =>
  cost.reduce((sum, line) => sum + (wholeNumber(line.amount) ?? 0), 0)

/**
 * The cost check under the breakdown: nothing while no costs are listed, otherwise
 * whether they add up to the first ticket's price.
 */
export function costCheck(
  cost: CostInput[],
  tickets: TicketInput[],
): { ok: boolean; sum: number; price: number } | null {
  const sum = costSum(cost)
  if (!sum) return null
  const price = wholeNumber(tickets[0]?.price ?? '') ?? 0
  return { ok: sum === price, sum, price }
}

/** The "clear description" template the form can fill in (the reference's descTpl). */
export function descriptionTemplate(
  locale: Locale,
  input: { format: string; book?: { title: string } | null; pageFrom?: string; pageTo?: string },
): string {
  const format = formatName(input.format, locale)
  const { book } = input
  if (locale === 'en') {
    return [
      `Format: ${format}.`,
      ...(book
        ? [
            `Book: ${book.title}, pages ${input.pageFrom}–${input.pageTo}. Not there yet? Come anyway, but expect spoilers.`,
          ]
        : []),
      'Who it is for: anyone who loves books, no prep needed.',
      'Schedule: arrive 10 minutes early, we start on time.',
      'Cancellation: cancel 12 hours ahead to free your spot.',
    ].join('\n')
  }
  return [
    `Hình thức: ${format}.`,
    ...(book
      ? [
          `Sách: ${book.title}, bàn từ trang ${input.pageFrom} đến ${input.pageTo}. Chưa đọc tới vẫn có thể đến nghe, nhưng sẽ có spoiler.`,
        ]
      : []),
    'Dành cho: ai yêu sách, không cần chuẩn bị gì.',
    'Lịch trình: có mặt trước 10 phút, bắt đầu đúng giờ.',
    'Hủy: báo trước 12 giờ để nhường chỗ cho người chờ.',
  ].join('\n')
}

/** "Tổng chi phí 30.000đ, giá vé 40.000đ" and its matching line, for the cost check tag. */
export function costCheckText(
  check: { ok: boolean; sum: number; price: number },
  locale: Locale,
): string {
  if (check.ok) {
    return `${locale === 'en' ? 'Costs add up to the ticket price' : 'Tổng chi phí khớp giá vé'} (${money(check.sum, locale)})`
  }
  return locale === 'en'
    ? `Costs total ${money(check.sum, locale)}, ticket is ${money(check.price, locale)}`
    : `Tổng chi phí ${money(check.sum, locale)}, giá vé ${money(check.price, locale)}`
}

function parseBank(input: BankInput | null): BankDraft | null | 'invalid' {
  if (!input) return null
  const bank = BANKS.find((item) => item.bin === input.bin)
  const accountNumber = String(input.accountNumber ?? '').replace(/[\s.-]/g, '')
  const accountName = bankText(String(input.accountName ?? '').trim()).replace(/[^A-Z0-9 ]/g, '')
  if (!bank || !/^[0-9A-Za-z]{4,24}$/.test(accountNumber) || accountName.length < 2) {
    return 'invalid'
  }
  return {
    bankBin: bank.bin,
    bankName: bank.name,
    bankAccountNumber: accountNumber,
    bankAccountName: accountName.slice(0, 60),
  }
}

function parseUrl(value: string): string | null | 'invalid' {
  const text = String(value ?? '').trim()
  if (!text) return null
  const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text}`
  try {
    const url = new URL(withScheme)
    if (url.protocol !== 'https:' || !url.hostname.includes('.') || withScheme.length > 300) {
      return 'invalid'
    }
    return url.toString()
  } catch {
    return 'invalid'
  }
}

/**
 * Validates the form the same way in the browser and on the server. When editing, pass
 * the saved start as `keepStart`: an event that has already begun can be saved without
 * moving its start, but a new start still has to be in the future. `bookPages` clamps
 * the page range to the chosen book; `hasBank` says the host already has bank details.
 */
export function parseEventForm(
  input: EventFormInput,
  now: Date = new Date(),
  timeZone: string = EVENT_TIMEZONE,
  options: { keepStart?: Date; bookPages?: number | null; hasBank?: boolean } = {},
): ParsedEventForm | { ok: false; errors: EventFormErrors } {
  const errors: EventFormErrors = {}

  const title = String(input.title ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  if (!title) errors.title = 'required'
  else if (title.length > 120) errors.title = 'tooLong'

  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(input.date ?? '')
  const timeOk = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value ?? '')
  let startsAt: Date | null = null
  if (!input.date || !input.start) errors.date = 'required'
  else if (!dateOk || !timeOk(input.start)) errors.date = 'invalidTime'
  else {
    startsAt = zonedTime(input.date, input.start, timeZone)
    if (Number.isNaN(startsAt.getTime())) {
      startsAt = null
      errors.date = 'invalidTime'
    } else if (
      startsAt.getTime() < now.getTime() &&
      startsAt.getTime() !== options.keepStart?.getTime()
    ) {
      errors.date = 'inPast'
    }
  }
  // As in the reference: an end that is missing or not after the start means two hours.
  let endsAt: Date | null = null
  if (startsAt) {
    const end = timeOk(input.end) ? zonedTime(input.date, input.end, timeZone) : null
    endsAt =
      end && end.getTime() > startsAt.getTime() ? end : new Date(startsAt.getTime() + 2 * 3_600_000)
  }

  let capacity: number | null = null
  if (String(input.capacity ?? '').trim()) {
    const parsed = wholeNumber(input.capacity)
    if (parsed === null || parsed < MIN_CAPACITY || parsed > MAX_CAPACITY) {
      errors.capacity = 'invalidNumber'
    } else capacity = parsed
  }

  const tickets: TicketDraft[] = []
  const rows = Array.isArray(input.tickets) ? input.tickets.slice(0, MAX_TICKET_TYPES) : []
  if (rows.length === 0) errors.tickets = 'required'
  for (const row of rows) {
    const price = String(row.price ?? '').trim() ? wholeNumber(row.price) : 0
    if (price === null || price > MAX_PRICE_VND) {
      errors.tickets = 'invalidNumber'
      continue
    }
    tickets.push({
      id: typeof row.id === 'string' && row.id ? row.id.slice(0, 64) : null,
      name: clean(row.name, 60) ?? 'Vé',
      priceVnd: price,
      groupSize: Number(row.groupSize) === 2 ? 2 : 1,
    })
  }
  const prices = tickets.map((ticket) => ticket.priceVnd)
  const paid = prices.some((price) => price > 0)

  const costBreakdown: { label: string; amountVnd: number }[] = []
  for (const line of Array.isArray(input.cost) ? input.cost.slice(0, MAX_COST_LINES) : []) {
    const label = clean(line.label, 80)
    if (!label) continue
    const amount = String(line.amount ?? '').trim() ? wholeNumber(line.amount) : 0
    if (amount === null || amount > MAX_PRICE_VND) errors.cost = 'invalidNumber'
    else costBreakdown.push({ label, amountVnd: amount })
  }

  const online = input.online === true
  const onlineUrl = online ? parseUrl(input.onlineUrl) : null
  if (onlineUrl === 'invalid') errors.onlineUrl = 'invalidUrl'
  const onlineKind = online ? (input.onlineKind === 'zoom' ? 'zoom' : 'meet') : null

  let discount: { code: string; percent: number } | null = null
  if (String(input.discountCode ?? '').trim()) {
    const code = parseDiscountCode(input.discountCode)
    const percent = wholeNumber(input.discountPercent) ?? 10
    if (!code || percent < 1 || percent > 100) {
      errors.discount = 'invalidNumber'
    } else discount = { code, percent }
  }

  const bank = parseBank(input.bank)
  if (paid && (bank === 'invalid' || (bank === null && !options.hasBank))) {
    errors.bank = bank === 'invalid' ? 'invalidNumber' : 'required'
  }

  const bookId = typeof input.bookId === 'string' && input.bookId ? input.bookId.slice(0, 64) : null
  let pageFrom: number | null = null
  let pageTo: number | null = null
  if (bookId) {
    const max = options.bookPages ?? 100_000
    pageFrom = Math.min(max, Math.max(1, wholeNumber(input.pageFrom) ?? 1))
    pageTo = Math.min(max, Math.max(pageFrom, wholeNumber(input.pageTo) ?? max))
  }

  if (Object.keys(errors).length > 0 || !startsAt) return { ok: false, errors }

  return {
    ok: true,
    value: {
      title,
      startsAt,
      endsAt,
      timezone: timeZone,
      locationName: online
        ? onlineKind === 'zoom'
          ? 'Zoom'
          : 'Google Meet'
        : clean(input.venue, 120),
      locationAddress: online ? null : clean(input.address, 200),
      city: online ? ONLINE : isOneOf(CITIES, input.city) ? input.city : CITIES[0],
      format: isOneOf(FORMAT_IDS, input.format) ? input.format : 'silent',
      bookId,
      pageFrom,
      pageTo,
      onlineKind,
      onlineUrl: onlineUrl as string | null,
      theme: isOneOf(THEME_IDS, input.theme) ? input.theme : 'oxblood',
      description: clean(input.description, 4000),
      requiresApproval: input.requiresApproval === true,
      waitlistEnabled: input.waitlistEnabled !== false,
      showGuests: input.showGuests !== false,
      priceVnd: Math.min(...prices),
      priceMaxVnd: Math.max(...prices),
      costBreakdown,
      bring: clean(input.bring, 200),
      cancellationPolicy: clean(input.cancellationPolicy, 300),
      capacity,
      clubId: typeof input.clubId === 'string' && input.clubId ? input.clubId.slice(0, 64) : null,
    },
    tickets,
    discount,
    bank: paid && bank !== 'invalid' ? bank : null,
    paid,
  }
}
