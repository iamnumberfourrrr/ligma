import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { AppFrame, NeedSignIn, refreshNavBadges } from '#/components/app-frame'
import { Empty, Icon } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { NOTIFICATION_LOOK } from '#/lib/catalog'
import { ago } from '#/lib/format'
import {
  listNotifications,
  markNotificationsRead,
  type NotificationItem,
} from '#/server/notifications'

export const Route = createFileRoute('/notifications')({
  loader: () => listNotifications(),
  component: NotificationsPage,
})

/** Text for the types that are built from an event and an actor; the rest carry `body`. */
const TEXT: Partial<Record<NotificationItem['type'], MessageKey>> = {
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

/** Where a notification leads: its own link, or its event. */
function linkOf(item: NotificationItem): string {
  if (item.link?.startsWith('/')) return item.link
  if (item.event && item.type !== 'event_removed') {
    return FOR_HOST.has(item.type) ? `/e/${item.event.slug}/manage` : `/e/${item.event.slug}`
  }
  return '/discover'
}

/**
 * TODO(notifications): the reference's screen (V.notifications, lines 1251-1257): "New"
 * and "Earlier" sections, a "Mark all read" action in the top bar, and reading one
 * notification when it is opened rather than all on arrival.
 */
function NotificationsPage() {
  const items = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const { t } = useI18n()
  const hasUnread = items.some((item) => !item.read)

  // Opening the tab is what reads them. The list keeps its "new" marks until the next visit.
  useEffect(() => {
    if (hasUnread) {
      void markNotificationsRead()
        .then(refreshNavBadges)
        .catch(() => {})
    }
  }, [hasUnread])

  return (
    <AppFrame title={t('notif.title')} tab="notifications">
      {!user ? (
        <NeedSignIn>{t('notif.signedOut')}</NeedSignIn>
      ) : items.length === 0 ? (
        <Empty
          icon="bell"
          action={
            <Link to="/discover" className="btn line">
              {t('soon.back')}
            </Link>
          }
        >
          {t('notif.empty')}
        </Empty>
      ) : (
        <div>
          {items.map((item) => (
            <NotificationRow key={item.id} item={item} />
          ))}
        </div>
      )}
    </AppFrame>
  )
}

function NotificationRow({ item }: { item: NotificationItem }) {
  const { t, locale } = useI18n()
  const router = useRouter()
  const look = NOTIFICATION_LOOK[item.type]
  const key = TEXT[item.type]
  const text =
    item.body ??
    (key ? t(key, { name: item.actor?.name ?? '', event: item.event?.title ?? '' }) : '')
  const href = linkOf(item)
  return (
    <a
      href={href}
      className={item.read ? 'li note2' : 'li note2 un'}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return
        event.preventDefault()
        router.history.push(href)
      }}
    >
      <span className={`ni ${look?.tone ?? ''}`}>
        <Icon name={look?.icon ?? 'bell'} />
      </span>
      <span className="grow">
        <span className="sm">
          {!item.read && <span className="sr-only">{t('notif.new')} </span>}
          {text}
        </span>
        <time dateTime={item.createdAt.toISOString()} className="muted sm d">
          {ago(item.createdAt, locale)}
        </time>
      </span>
      {!item.read && <span className="dot" />}
    </a>
  )
}
