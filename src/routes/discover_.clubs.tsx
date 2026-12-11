import { createFileRoute, Link } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { ClubRow, DiscoverTabs } from '#/components/club-list'
import { PlusIcon } from '#/components/icons'
import { useI18n } from '#/i18n'
import { listClubs } from '#/server/clubs'

export const Route = createFileRoute('/discover_/clubs')({
  loader: () => listClubs(),
  component: ClubsPage,
})

function ClubsPage() {
  const { all, mine } = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const { t } = useI18n()
  const mineIds = new Set(mine.map((club) => club.id))
  const others = all.filter((club) => !mineIds.has(club.id))
  return (
    <AppFrame title={t('discover.title')} user={user} ad>
      <div className="pt-3">
        <DiscoverTabs active="clubs" />
      </div>
      <div className="px-4 pt-4">
        <Link
          to={user ? '/clubs/new' : '/signin'}
          search={user ? undefined : { redirect: '/clubs/new' }}
          className="btn btn-quiet w-full"
        >
          <PlusIcon className="size-5" />
          {t('club.create')}
        </Link>
      </div>
      {mine.length > 0 && (
        <section className="mt-5">
          <h2 className="px-4 font-serif text-xl font-bold">{t('club.mine')}</h2>
          <ul className="mt-1">
            {mine.map((club) => (
              <ClubRow key={club.id} club={club} />
            ))}
          </ul>
        </section>
      )}
      <section className="mt-5">
        <h2 className="px-4 font-serif text-xl font-bold">
          {mine.length > 0 ? t('club.others') : t('club.all')}
        </h2>
        {others.length === 0 ? (
          <p className="mt-2 px-4 text-ink-soft">
            {all.length === 0 ? t('club.noneYet') : t('club.noOthers')}
          </p>
        ) : (
          <ul className="mt-1">
            {others.map((club) => (
              <ClubRow key={club.id} club={club} />
            ))}
          </ul>
        )}
      </section>
    </AppFrame>
  )
}
