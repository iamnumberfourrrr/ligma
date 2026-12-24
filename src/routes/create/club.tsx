import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { ClubForm } from '#/components/club-form'
import { useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { CITIES, ONLINE } from '#/lib/catalog'
import { EMPTY_CLUB } from '#/lib/club'
import { listBooks } from '#/server/books'
import { createClub } from '#/server/clubs'

export const Route = createFileRoute('/create/club')({
  beforeLoad: ({ context }) => {
    if (!context.user) throw redirect({ to: '/signin', search: { redirect: '/create/club' } })
  },
  loader: () => listBooks(),
  component: NewClub,
})

function NewClub() {
  const { t } = useI18n()
  const router = useRouter()
  const toast = useToast()
  const books = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const home = user?.city
  const city = home === ONLINE ? ONLINE : (CITIES.find((c) => c === home) ?? EMPTY_CLUB.city)
  return (
    <AppFrame title={t('label.createClub')} back="/create" tab="create" noAd>
      <ClubForm
        mode="create"
        books={books}
        initial={{ ...EMPTY_CLUB, city }}
        onSubmit={async (club) => {
          const { slug } = await createClub({ data: club })
          toast(t('club.form.created'))
          await router.invalidate()
          await router.navigate({ to: '/c/$slug', params: { slug }, replace: true })
        }}
      />
    </AppFrame>
  )
}
