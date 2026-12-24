import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { ClubForm } from '#/components/club-form'
import { Empty, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { listBooks } from '#/server/books'
import { getClubForEdit, updateClub } from '#/server/clubs'

export const Route = createFileRoute('/c/$slug_/edit')({
  loader: async ({ params }) => {
    const [club, books] = await Promise.all([
      getClubForEdit({ data: { slug: params.slug } }),
      listBooks(),
    ])
    return { club, books }
  },
  staleTime: 0,
  component: EditClub,
})

function EditClub() {
  const { club, books } = Route.useLoaderData()
  const { slug } = Route.useParams()
  const { t } = useI18n()
  const router = useRouter()
  const toast = useToast()
  return (
    <AppFrame title={t('club.edit')} back={`/c/${slug}`} tab="discover" noAd>
      {!club ? (
        <Empty
          icon="lock"
          action={
            <Link to="/c/$slug" params={{ slug }} className="btn">
              {t('club.backToClub')}
            </Link>
          }
        >
          {t('club.notManager')}
        </Empty>
      ) : (
        <ClubForm
          mode="edit"
          books={books}
          initial={club.input}
          onSubmit={async (fields) => {
            await updateClub({ data: { ...fields, clubId: club.id } })
            toast(t('ui.saved'))
            await router.invalidate()
            await router.navigate({ to: '/c/$slug', params: { slug }, replace: true })
          }}
        />
      )}
    </AppFrame>
  )
}
