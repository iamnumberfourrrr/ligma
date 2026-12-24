import { createFileRoute, Link } from '@tanstack/react-router'
import { AppFrame, Missing, NeedSignIn } from '#/components/app-frame'
import { Blast } from '#/components/manage/blast'
import { CheckIn } from '#/components/manage/checkin'
import { Feedback } from '#/components/manage/feedback'
import { Groups } from '#/components/manage/groups'
import { Guests } from '#/components/manage/guests'
import { Overview } from '#/components/manage/overview'
import { Settings } from '#/components/manage/settings'
import { Vote } from '#/components/manage/vote'
import { Empty, EventCover, Icon, Tabs, Tag } from '#/components/ui'
import { useI18n } from '#/i18n'
import { hm, shortDate } from '#/lib/format'
import { GUEST_FILTERS, type GuestFilter } from '#/lib/manage'
import { MANAGE_TABS, type ManageTab, tabSearch } from '#/lib/tabs'
import { getManageData, type ManageData } from '#/server/manage'

export const Route = createFileRoute('/e/$slug_/manage')({
  validateSearch: (search: Record<string, unknown>): { tab?: ManageTab; filter?: GuestFilter } => {
    // `filter` preselects a chip of the Guests tab, e.g. ?tab=guests&filter=pending.
    const filter = GUEST_FILTERS.find((name) => name === search.filter)
    return { ...tabSearch(MANAGE_TABS, search.tab), ...(filter && filter !== 'all' && { filter }) }
  },
  loader: ({ params }) => getManageData({ data: { slug: params.slug } }),
  head: () => ({ meta: [{ name: 'robots', content: 'noindex' }] }),
  component: ManagePage,
})

function ManagePage() {
  const result = Route.useLoaderData()
  const { slug } = Route.useParams()
  const { t } = useI18n()
  const title = t('manage.heading')
  if (result.state === 'ok') return <ManageView data={result} />
  return (
    <AppFrame title={title} back tab="home" noAd={result.state === 'forbidden'}>
      {result.state === 'signedOut' ? (
        <NeedSignIn>{t('manage.signInFirst')}</NeedSignIn>
      ) : result.state === 'missing' ? (
        <Missing />
      ) : (
        <Empty
          icon="lock"
          action={
            <Link to="/e/$slug" params={{ slug }} className="btn">
              {t('manage.openEvent')}
            </Link>
          }
        >
          {t('manage.onlyHosts')}
        </Empty>
      )}
    </AppFrame>
  )
}

function ManageView({ data }: { data: ManageData }) {
  const { t, locale } = useI18n()
  const navigate = Route.useNavigate()
  const search = Route.useSearch()
  const tab = search.tab ?? 'overview'
  const { event } = data
  const pending = data.guests.filter((guest) => guest.status === 'pending').length

  return (
    <AppFrame title={t('manage.heading')} back={`/e/${event.slug}`} tab="home" noAd>
      <Link to="/e/$slug" params={{ slug: event.slug }} className="mhead">
        <EventCover event={event} size="xs" />
        <div className="grow">
          <b>{event.title}</b>
          <p className="muted sm">
            {shortDate(event.startsAt, locale, event.timezone)} ·{' '}
            {hm(event.startsAt, event.timezone)} ·{' '}
            {event.capacity === null
              ? t('ui.spotsUnlimited', { taken: event.taken })
              : t('ui.spots', { taken: event.taken, total: event.capacity })}
            {event.cancelled && (
              <>
                {' '}
                <Tag tone="hot">{t('status.cancelled')}</Tag>
              </>
            )}
          </p>
        </div>
        <Icon name="external-link" />
      </Link>
      <Tabs
        label={t('manage.heading')}
        value={tab}
        onChange={(next) =>
          navigate({ search: next === 'overview' ? {} : { tab: next }, replace: true })
        }
        items={MANAGE_TABS.map((id) => ({
          id,
          label: t(`manage.tab.${id}`),
          alert: id === 'guests' ? pending : null,
        }))}
      />
      {tab === 'overview' && <Overview data={data} />}
      {tab === 'guests' && (
        <Guests
          data={data}
          filter={search.filter ?? 'all'}
          onFilter={(filter) =>
            navigate({
              search: { tab: 'guests', ...(filter !== 'all' && { filter }) },
              replace: true,
            })
          }
        />
      )}
      {tab === 'checkin' && <CheckIn data={data} />}
      {tab === 'blast' && <Blast data={data} />}
      {tab === 'groups' && <Groups data={data} />}
      {tab === 'vote' && <Vote data={data} />}
      {tab === 'feedback' && <Feedback data={data} />}
      {tab === 'settings' && <Settings data={data} />}
    </AppFrame>
  )
}
