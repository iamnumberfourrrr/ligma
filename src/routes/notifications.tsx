import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame, NeedSignIn, refreshNavBadges } from '#/components/app-frame'
import { Icon, Section } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { NOTIFICATION_LOOK } from '#/lib/catalog'
import { ago } from '#/lib/format'
import { notificationLink, splitNotifications } from '#/lib/notifications'
import {
  listNotifications,
  markNotificationRead,
  markNotificationsRead,
  type NotificationItem,
} from '#/server/notifications'

export const Route = createFileRoute('/notifications')({
  loader: () => listNotifications(),
  staleTime: 0,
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

function NotificationsPage() {
  const loaded = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const { t } = useI18n()
  const router = useRouter()
  /** Ids read on this screen since it loaded, so a row settles before the reload lands. */
  const [readHere, setReadHere] = useState<ReadonlySet<string>>(new Set())
  const [allRead, setAllRead] = useState(false)

  const items = loaded.map((item) =>
    allRead || readHere.has(item.id) ? { ...item, read: true } : item,
  )
  const { fresh, earlier } = splitNotifications(items)

  async function readAll() {
    setAllRead(true)
    try {
      await markNotificationsRead()
      refreshNavBadges()
      await router.invalidate()
    } catch {
      setAllRead(false)
    }
  }

  async function open(item: NotificationItem) {
    const link = notificationLink(item)
    if (!item.read) {
      setReadHere((current) => new Set(current).add(item.id))
      try {
        await markNotificationRead({ data: { id: item.id } })
        refreshNavBadges()
      } catch {
        // The row stays unread on the server; opening it still works.
      }
    }
    if (link) router.history.push(link)
    else void router.invalidate()
  }

  // On a phone the top bar has no room for it beside the title, so it moves to the heading.
  const readAllButton = (place: 'top' | 'sec') => (
    <button type="button" className={`lang rdall-${place}`} onClick={readAll}>
      {t('notif.readAll')}
    </button>
  )

  return (
    <AppFrame
      title={t('notif.title')}
      tab="notifications"
      right={user && fresh.length > 0 ? readAllButton('top') : undefined}
    >
      {!user ? (
        <NeedSignIn>{t('notif.signedOut')}</NeedSignIn>
      ) : (
        <>
          {fresh.length > 0 && (
            <Section title={t('notif.groupNew')} link={readAllButton('sec')}>
              {fresh.map((item) => (
                <NotificationRow key={item.id} item={item} onOpen={open} />
              ))}
            </Section>
          )}
          <Section title={t('notif.groupEarlier')}>
            {earlier.length === 0 ? (
              <p className="muted">{items.length === 0 ? t('notif.empty') : '—'}</p>
            ) : (
              earlier.map((item) => <NotificationRow key={item.id} item={item} onOpen={open} />)
            )}
          </Section>
        </>
      )}
    </AppFrame>
  )
}

function NotificationRow({
  item,
  onOpen,
}: {
  item: NotificationItem
  onOpen: (item: NotificationItem) => void
}) {
  const { t, locale } = useI18n()
  const look = NOTIFICATION_LOOK[item.type]
  const key = TEXT[item.type]
  const text =
    item.body ??
    (key ? t(key, { name: item.actor?.name ?? '', event: item.event?.title ?? '' }) : '')
  return (
    <button
      type="button"
      className={item.read ? 'li note2' : 'li note2 un'}
      onClick={() => onOpen(item)}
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
    </button>
  )
}
