import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import { ClubForm } from '#/components/club-form'
import { BackIcon } from '#/components/icons'
import { useI18n } from '#/i18n'
import { createClub } from '#/server/clubs'

export const Route = createFileRoute('/clubs/new')({
  beforeLoad: ({ context }) => {
    if (!context.user) throw redirect({ to: '/signin', search: { redirect: '/clubs/new' } })
  },
  component: NewClub,
})

function NewClub() {
  const { t } = useI18n()
  const router = useRouter()
  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-10">
      <header className="flex items-center gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Link
          to="/discover/clubs"
          aria-label={t('event.back')}
          className="grid size-11 place-items-center rounded-full hover:bg-sunken"
        >
          <BackIcon />
        </Link>
        <h1 className="font-serif text-2xl leading-tight font-bold">{t('club.create')}</h1>
      </header>
      <main className="mt-4 px-4">
        <ClubForm
          initial={{ name: '', description: '', avatarKey: null, coverKey: null }}
          submitLabel={t('club.createAction')}
          onSubmit={async (club) => {
            const { slug } = await createClub({ data: club })
            await router.invalidate()
            await router.navigate({ to: '/c/$slug', params: { slug } })
          }}
        />
      </main>
    </div>
  )
}
