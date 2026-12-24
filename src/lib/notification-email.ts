import type { NOTIFICATION_TYPES } from '#/db/schema'
import { formatLongDate, formatTimeRange } from './format'

type NotificationType = (typeof NOTIFICATION_TYPES)[number]

/**
 * Notifications worth an email: things a guest must not miss even if they never open
 * the app. What a host hears about (new registrations) stays in the app, so a popular
 * event does not fill their inbox.
 */
export const EMAILED_TYPES = [
  'registration_confirmed',
  'slot_reserved',
  'event_updated',
  'event_cancelled',
  'event_removed',
  'event_reminder',
] as const satisfies readonly NotificationType[]

export type EmailedType = (typeof EMAILED_TYPES)[number]

export type EmailContext = {
  type: EmailedType
  eventTitle: string
  eventSlug: string
  startsAt: Date
  endsAt: Date | null
  timezone: string
  locationName: string | null
  locationAddress: string | null
  actorName: string | null
  /** Site address without a trailing slash, e.g. https://ligma.vn */
  appUrl: string
  /**
   * Set for a guest who registered without an account: the email links to their ticket,
   * where they can also cancel, instead of to settings they do not have.
   */
  guest?: { ticketToken: string | null }
}

const LINES: Record<EmailedType, { vi: string; en: string; link: boolean }> = {
  registration_confirmed: {
    vi: 'Chỗ của bạn tại “{event}” đã được xác nhận.',
    en: 'Your place at “{event}” is confirmed.',
    link: true,
  },
  slot_reserved: {
    vi: '{name} đã giữ một chỗ cho bạn tại “{event}”.',
    en: '{name} reserved a place for you at “{event}”.',
    link: true,
  },
  event_updated: {
    vi: 'Thời gian hoặc địa điểm của “{event}” đã thay đổi. Thông tin mới ở bên dưới.',
    en: 'The time or place of “{event}” has changed. The new details are below.',
    link: true,
  },
  event_cancelled: {
    vi: '“{event}” đã bị huỷ.',
    en: '“{event}” has been cancelled.',
    link: false,
  },
  event_removed: {
    vi: '“{event}” đã bị gỡ khỏi Ligma và sẽ không diễn ra trên nền tảng này.',
    en: '“{event}” was taken down from Ligma and will not go ahead here.',
    link: false,
  },
  event_reminder: {
    vi: 'Nhắc bạn: “{event}” sắp diễn ra.',
    en: 'A reminder: “{event}” is coming up.',
    link: true,
  },
}

const SUBJECT: Record<EmailedType, string> = {
  registration_confirmed: 'Đã xác nhận / Confirmed: {event}',
  slot_reserved: 'Bạn có một chỗ / A place for you: {event}',
  event_updated: 'Thay đổi / Changed: {event}',
  event_cancelled: 'Đã huỷ / Cancelled: {event}',
  event_removed: 'Đã gỡ / Taken down: {event}',
  event_reminder: 'Sắp diễn ra / Coming up: {event}',
}

/**
 * The email for one notification, in Vietnamese then English: the server does not know
 * which language the person reads, and a short message in both is clearer than a guess.
 */
export function notificationEmail(ctx: EmailContext): { subject: string; text: string } {
  const line = LINES[ctx.type]
  const fill = (text: string, fallbackName: string) =>
    text.replaceAll('{event}', ctx.eventTitle).replaceAll('{name}', ctx.actorName ?? fallbackName)
  const details = (locale: 'vi' | 'en') => {
    if (!line.link) return []
    const where = [ctx.locationName, ctx.locationAddress].filter(Boolean).join(', ')
    return [
      `${formatLongDate(ctx.startsAt, ctx.timezone, locale)}, ${formatTimeRange(ctx.startsAt, ctx.endsAt, ctx.timezone, locale)}`,
      ...(where ? [where] : []),
    ]
  }
  const page = ctx.guest?.ticketToken ? `t/${ctx.guest.ticketToken}` : `e/${ctx.eventSlug}`
  const link = line.link ? [`${ctx.appUrl}/${page}`] : []
  const footer = ctx.guest
    ? [
        'Bạn nhận email này vì đã đăng ký bằng địa chỉ này. Nếu không đến được, hãy huỷ chỗ ở liên kết trên.',
        'You get this email because you registered with this address. If you cannot come, cancel your place at the link above.',
      ]
    : [`Tắt email này / Turn these emails off: ${ctx.appUrl}/settings/account`]
  const text = [
    fill(line.vi, 'Người tổ chức'),
    ...details('vi'),
    '',
    fill(line.en, 'The host'),
    ...details('en'),
    ...(link.length ? ['', ...link] : []),
    '',
    ...footer,
  ].join('\n')
  return { subject: SUBJECT[ctx.type].replaceAll('{event}', ctx.eventTitle), text }
}
