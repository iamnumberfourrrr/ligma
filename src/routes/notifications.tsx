import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect } from 'react'
import { AppFrame } from '#/components/app-frame'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { formatRelative } from '#/lib/format'
import {
  listNotifications,
  markNotificationsRead,
  type NotificationItem,
} from '#/server/notifications'

export const Route = createFileRoute('/notifications')({
  loader: () => listNotifications(),
  component: NotificationsPage,
})

const TEXT: Record<NotificationItem['type'], MessageKey> = {
  welcome: 'notif.welcome',
  new_registration: 'notif.newRegistration',
  registration_cancelled: 'notif.registrationCancelled',
  registration_confirmed: 'notif.registrationConfirmed',
  registration_waitlisted: 'notif.registrationWaitlisted',
  slot_reserved: 'notif.slotReserved',
  event_updated: 'notif.eventUpdated',
  event_cancelled: 'notif.eventCancelled',
  event_removed: 'notif.eventRemoved',
  event_reminder: 'notif.eventReminder',
}

/** Notifications a host receives open the guest list; the rest open the event. */
const FOR_HOST: ReadonlySet<NotificationItem['type']> = new Set([
  'new_registration',
  'registration_cancelled',
])

function NotificationsPage() {
  const items = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const { t } = useI18n()
  const hasUnread = items.some((item) => !item.read)

  // Opening the tab is what reads them. The list keeps its "new" marks until the next visit.
  useEffect(() => {
    if (hasUnread) void markNotificationsRead().catch(() => {})
  }, [hasUnread])

  return (
    <AppFrame title={t('notif.title')} user={user}>
      {!user ? (
        <div className="px-4 pt-6">
          <p className="max-w-[45ch] text-lg leading-relaxed">{t('notif.signedOut')}</p>
          <Link
            to="/signin"
            search={{ redirect: '/notifications' }}
            className="btn btn-primary mt-6"
          >
            {t('account.signIn')}
          </Link>
        </div>
      ) : items.length === 0 ? (
        <div className="px-4 pt-6">
          <p className="max-w-[45ch] text-lg leading-relaxed">{t('notif.empty')}</p>
          <Link to="/discover" className="btn btn-quiet mt-6">
            {t('soon.back')}
          </Link>
        </div>
      ) : (
        <ul className="pt-1">
          {items.map((item) => (
            <NotificationRow key={item.id} item={item} />
          ))}
        </ul>
      )}
    </AppFrame>
  )
}

function NotificationRow({ item }: { item: NotificationItem }) {
  const { t, locale } = useI18n()
  const body = (
    <>
      <span
        aria-hidden="true"
        className={`mt-2 size-2 shrink-0 rounded-full ${item.read ? 'bg-transparent' : 'bg-accent'}`}
      />
      <span className="min-w-0 flex-1">
        <span className={`block leading-snug ${item.read ? '' : 'font-bold'}`}>
          {!item.read && <span className="sr-only">{t('notif.new')} </span>}
          {t(TEXT[item.type], {
            name: item.actor?.name ?? '',
            event: item.event?.title ?? '',
          })}
        </span>
        <time
          dateTime={item.createdAt.toISOString()}
          className="mt-0.5 block text-sm text-ink-soft"
        >
          {Date.now() - item.createdAt.getTime() < 60_000
            ? t('notif.justNow')
            : formatRelative(item.createdAt, new Date(), locale)}
        </time>
      </span>
    </>
  )
  const className = 'flex gap-3 rounded-lg px-4 py-3 transition-colors hover:bg-sunken'
  return (
    <li>
      {item.event && item.type !== 'event_removed' ? (
        FOR_HOST.has(item.type) ? (
          <Link to="/e/$slug/manage" params={{ slug: item.event.slug }} className={className}>
            {body}
          </Link>
        ) : (
          <Link to="/e/$slug" params={{ slug: item.event.slug }} className={className}>
            {body}
          </Link>
        )
      ) : (
        <Link to="/discover" className={className}>
          {body}
        </Link>
      )}
    </li>
  )
}
