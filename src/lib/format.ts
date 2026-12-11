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
