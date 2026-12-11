import { createFileRoute, Link } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { EventDayList, EventRow } from '#/components/event-list'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import type { RegistrationStatus } from '#/lib/events'
import { listEvents, listMyEvents } from '#/server/events'

export const Route = createFileRoute('/')({
  loader: async () => {
    const [events, mine] = await Promise.all([listEvents({ data: {} }), listMyEvents()])
    return { events, mine }
  },
  component: Home,
})

const STATUS_NOTE: Partial<Record<RegistrationStatus, MessageKey>> = {
  waitlisted: 'reg.waitlisted',
  pending: 'reg.pending',
}

function Home() {
  const { t } = useI18n()
  const { user } = Route.useRouteContext()
  const { events, mine } = Route.useLoaderData()
  const hasMine = mine.registered.length > 0 || mine.hosting.length > 0

  return (
    <AppFrame title={t('home.title')} user={user} ad>
      {user && hasMine && (
        <section className="mt-6" aria-labelledby="mine">
          <h2 id="mine" className="px-4 font-serif text-xl font-bold">
            {t('home.mine')}
          </h2>
          {mine.registered.length > 0 && (
            <>
              <h3 className="mt-3 px-4 text-sm font-bold text-ink-soft">{t('home.registered')}</h3>
              <ul>
                {mine.registered.map((event) => {
                  const note = STATUS_NOTE[event.status]
                  return <EventRow key={event.id} event={event} note={note && t(note)} />
                })}
              </ul>
            </>
          )}
          {mine.hosting.length > 0 && (
            <>
              <h3 className="mt-3 px-4 text-sm font-bold text-ink-soft">{t('home.hosting')}</h3>
              <ul>
                {mine.hosting.map((event) => (
                  <EventRow key={event.id} event={event} />
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {!user && (
        <p className="mx-4 mt-5 text-sm text-ink-soft">
          {t('home.signedOutHint')}{' '}
          <Link to="/signin" search={{ redirect: '/' }} className="font-bold text-accent underline">
            {t('account.signIn')}
          </Link>
        </p>
      )}

      <section className="mt-7" aria-labelledby="upcoming">
        <h2 id="upcoming" className="px-4 pb-3 font-serif text-xl font-bold">
          {t('home.upcoming')}
        </h2>
        {events.length > 0 ? (
          <EventDayList events={events} />
        ) : (
          <p className="px-4 text-ink-soft">{t('discover.empty')}</p>
        )}
      </section>
    </AppFrame>
  )
}
