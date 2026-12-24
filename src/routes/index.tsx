import { createFileRoute, Link } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { DayGroups, EventRow, Section } from '#/components/ui'
import { useI18n } from '#/i18n'
import { eventRowVM } from '#/lib/event-list'
import type { GuestState } from '#/lib/events'
import { listEvents, listMyEvents } from '#/server/events'

export const Route = createFileRoute('/')({
  loader: async () => {
    const [events, mine] = await Promise.all([listEvents({ data: {} }), listMyEvents()])
    return { events, mine }
  },
  component: Home,
})

const STATE: Record<string, GuestState> = {
  confirmed: 'going',
  pending: 'pending',
  waitlisted: 'wait',
}

/**
 * TODO(home): the reference's home (V.home, lines 729-756): intro guide band, "Reading"
 * with streak and progress cards, the "Around you this week" rail, tickets, hosting with
 * Manage buttons, "Waiting for your review", "From clubs you follow", then Upcoming.
 */
function Home() {
  const { t } = useI18n()
  const { user } = Route.useRouteContext()
  const { events, mine } = Route.useLoaderData()

  return (
    <AppFrame title={t('home.title')} tab="home">
      {!user && (
        <p className="note">
          {t('home.signedOutHint')}{' '}
          <Link to="/signin" search={{ redirect: '/' }}>
            {t('nav.signIn')}
          </Link>
        </p>
      )}
      {user && mine.registered.length > 0 && (
        <Section title={t('home.registered')}>
          {mine.registered.map((event) => {
            const state = STATE[event.status]
            return (
              <EventRow
                key={event.id}
                event={{
                  ...eventRowVM(event),
                  my: state ? { state, paymentState: 'free' } : null,
                }}
              />
            )
          })}
        </Section>
      )}
      {user && mine.hosting.length > 0 && (
        <Section title={t('home.hosting')}>
          {mine.hosting.map((event) => (
            <div className="hostrow" key={event.id}>
              <EventRow event={eventRowVM(event)} />
              <Link to="/e/$slug/manage" params={{ slug: event.slug }} className="btn s line">
                {t('ui.manage')}
              </Link>
            </div>
          ))}
        </Section>
      )}
      <Section title={t('ui.upcoming')} link={<Link to="/discover">{t('ui.seeAll')}</Link>}>
        <DayGroups events={events.map(eventRowVM)} empty={t('discover.empty')} />
      </Section>
    </AppFrame>
  )
}
