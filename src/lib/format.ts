import type { Locale } from '#/i18n/messages'

const TAG: Record<Locale, string> = { vi: 'vi-VN', en: 'en-GB' }

/** "18:00" in the event's own time zone. */
export function formatTime(date: Date, timeZone: string, locale: Locale): string {
  return new Intl.DateTimeFormat(TAG[locale], {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date)
}

/** "18:00 – 20:00", or just the start when there is no end. */
export function formatTimeRange(
  start: Date,
  end: Date | null,
  timeZone: string,
  locale: Locale,
): string {
  const from = formatTime(start, timeZone, locale)
  return end ? `${from} – ${formatTime(end, timeZone, locale)}` : from
}

/** Day heading parts for a YYYY-MM-DD key: "12 tháng 12" and "Thứ Bảy". */
export function formatDay(day: string, locale: Locale): { date: string; weekday: string } {
  const noon = new Date(`${day}T12:00:00Z`)
  const date = new Intl.DateTimeFormat(TAG[locale], {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
  }).format(noon)
  const weekday = new Intl.DateTimeFormat(TAG[locale], { timeZone: 'UTC', weekday: 'long' }).format(
    noon,
  )
  return { date, weekday: weekday.charAt(0).toUpperCase() + weekday.slice(1) }
}

/** "Thứ Bảy, 12 tháng 12, 2026" in the event's zone. */
export function formatLongDate(date: Date, timeZone: string, locale: Locale): string {
  const text = new Intl.DateTimeFormat(TAG[locale], {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** "50.000 ₫"; callers show the "free" label for 0. */
export function formatVnd(amount: number, locale: Locale): string {
  return new Intl.NumberFormat(TAG[locale], {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount)
}

/** "5 phút trước", "hôm qua": how long ago something happened, in the coarsest fitting unit. */
export function formatRelative(date: Date, now: Date, locale: Locale): string {
  const seconds = Math.round((date.getTime() - now.getTime()) / 1000)
  const format = new Intl.RelativeTimeFormat(TAG[locale], { numeric: 'auto' })
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['minute', 60],
    ['hour', 3600],
    ['day', 86_400],
    ['week', 604_800],
    ['month', 2_629_800],
    ['year', 31_557_600],
  ]
  let chosen: [Intl.RelativeTimeFormatUnit, number] = ['minute', 60]
  for (const step of steps) if (Math.abs(seconds) >= step[1]) chosen = step
  return format.format(Math.trunc(seconds / chosen[1]), chosen[0])
}

// ---------------------------------------------------------------------------
// The compact formats of the redesign. Times are shown in the event's own zone;
// pass `VN` when something has no zone of its own.
// ---------------------------------------------------------------------------

export const VN = 'Asia/Ho_Chi_Minh'
const DAY_MS = 86_400_000

const WEEKDAYS: Record<Locale, string[]> = {
  vi: ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

type Stamp = Date | number

/** Calendar fields of an instant in a zone. `key` is YYYY-MM-DD, `weekday` 0 (Sunday) to 6. */
export function zoned(
  at: Stamp,
  timeZone: string = VN,
): {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  weekday: number
  key: string
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(at))
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const year = get('year')
  const month = get('month')
  const day = get('day')
  const pad = (n: number) => String(n).padStart(2, '0')
  return {
    year,
    month,
    day,
    hour: get('hour'),
    minute: get('minute'),
    weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
    key: `${year}-${pad(month)}-${pad(day)}`,
  }
}

/** Today's date (YYYY-MM-DD) in a zone: the `day` of reading logs and event views. */
export const todayKey = (timeZone: string = VN, now: Stamp = Date.now()): string =>
  zoned(now, timeZone).key

/** Whole days from today to the day of `at`, in a zone: 0 today, 1 tomorrow, -1 yesterday. */
export function daysFromToday(at: Stamp, timeZone: string = VN, now: Stamp = Date.now()): number {
  const a = zoned(at, timeZone)
  const b = zoned(now, timeZone)
  return Math.round(
    (Date.UTC(a.year, a.month - 1, a.day) - Date.UTC(b.year, b.month - 1, b.day)) / DAY_MS,
  )
}

/** "18:00". */
export function hm(at: Stamp, timeZone: string = VN): string {
  const z = zoned(at, timeZone)
  return `${String(z.hour).padStart(2, '0')}:${String(z.minute).padStart(2, '0')}`
}

/** "12 tháng 12" / "Dec 12". */
export function dmy(at: Stamp, locale: Locale, timeZone: string = VN): string {
  const z = zoned(at, timeZone)
  return locale === 'en' ? `${MONTHS[z.month - 1]} ${z.day}` : `${z.day} tháng ${z.month}`
}

/** Day heading parts: ["Hôm nay", "Thứ Bảy"], ["Ngày mai", …] or ["12 tháng 12", …]. */
export function dayLabel(
  at: Stamp,
  locale: Locale,
  timeZone: string = VN,
  now: Stamp = Date.now(),
): [label: string, weekday: string] {
  const diff = daysFromToday(at, timeZone, now)
  const label =
    diff === 0
      ? locale === 'en'
        ? 'Today'
        : 'Hôm nay'
      : diff === 1
        ? locale === 'en'
          ? 'Tomorrow'
          : 'Ngày mai'
        : dmy(at, locale, timeZone)
  return [label, WEEKDAYS[locale][zoned(at, timeZone).weekday] ?? '']
}

/** "T7, 12 tháng 12" / "Sat, Dec 12". */
export function shortDate(at: Stamp, locale: Locale, timeZone: string = VN): string {
  const weekday = zoned(at, timeZone).weekday
  const short =
    locale === 'en'
      ? (WEEKDAYS.en[weekday] ?? '').slice(0, 3)
      : (['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][weekday] ?? '')
  return `${short}, ${dmy(at, locale, timeZone)}`
}

/** "Thứ Bảy, 12 tháng 12, 2026" / "Saturday, Dec 12, 2026". */
export function fullDate(at: Stamp, locale: Locale, timeZone: string = VN): string {
  const z = zoned(at, timeZone)
  return `${WEEKDAYS[locale][z.weekday]}, ${dmy(at, locale, timeZone)}, ${z.year}`
}

/** "vừa xong", "5 phút", "3 giờ", "2 ngày" / "now", "5m", "3h", "2d". */
export function ago(at: Stamp, locale: Locale, now: Stamp = Date.now()): string {
  const en = locale === 'en'
  const minutes = Math.round((new Date(now).getTime() - new Date(at).getTime()) / 60_000)
  if (minutes < 1) return en ? 'now' : 'vừa xong'
  if (minutes < 60) return `${minutes}${en ? 'm' : ' phút'}`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}${en ? 'h' : ' giờ'}`
  return `${Math.round(hours / 24)}${en ? 'd' : ' ngày'}`
}

/** "1.240": Vietnamese grouping in both languages, as on Vietnamese price tags. */
export const num = (n: number): string => Math.round(n).toLocaleString('vi-VN')

/** "40.000đ", or the word for free when the amount is 0. */
export const money = (amountVnd: number, locale: Locale): string =>
  amountVnd > 0 ? `${num(amountVnd)}đ` : locale === 'en' ? 'Free' : 'Miễn phí'

/** "Miễn phí", "40.000đ" or "80.000đ – 140.000đ" from the lowest and highest ticket price. */
export const priceText = (minVnd: number, maxVnd: number, locale: Locale): string =>
  maxVnd > minVnd ? `${money(minVnd, locale)} – ${money(maxVnd, locale)}` : money(minVnd, locale)

/** A share between 0 and 100, for progress bars. */
export const pct = (value: number, max: number): number =>
  Math.max(0, Math.min(100, max ? (value / max) * 100 : 0))

/** "NGUYEN VAN A": a name without diacritics, upper case, as banks print it in transfer memos. */
export const bankText = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'D')
    .toUpperCase()
