import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { ClubForm } from '#/components/club-form'
import { BackIcon } from '#/components/icons'
import { useI18n } from '#/i18n'
import { getClub, updateClub } from '#/server/clubs'

export const Route = createFileRoute('/c/$slug_/edit')({
  loader: ({ params }) => getClub({ data: { slug: params.slug } }),
  component: EditClub,
})

function EditClub() {
  const club = Route.useLoaderData()
  const { slug } = Route.useParams()
  const { t } = useI18n()
  const router = useRouter()
  if (!club || club.myRole !== 'manager') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
        <h1 className="font-serif text-2xl font-bold">{t('club.notManager')}</h1>
        <Link to="/c/$slug" params={{ slug }} className="btn btn-primary mt-6 self-start">
          {t('club.backToClub')}
        </Link>
      </main>
    )
  }
  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-10">
      <header className="flex items-center gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Link
          to="/c/$slug"
          params={{ slug }}
          aria-label={t('club.backToClub')}
          className="grid size-11 place-items-center rounded-full hover:bg-sunken"
        >
          <BackIcon />
        </Link>
        <h1 className="font-serif text-2xl leading-tight font-bold">{t('club.edit')}</h1>
      </header>
      <main className="mt-4 px-4">
        <ClubForm
          initial={{
            name: club.name,
            description: club.description ?? '',
            avatarKey: club.avatarKey,
            coverKey: club.coverKey,
          }}
          submitLabel={t('club.save')}
          onSubmit={async (fields) => {
            await updateClub({ data: { ...fields, clubId: club.id } })
            await router.invalidate()
            await router.navigate({ to: '/c/$slug', params: { slug } })
          }}
        />
      </main>
    </div>
  )
}
