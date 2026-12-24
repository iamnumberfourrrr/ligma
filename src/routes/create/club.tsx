import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { ClubForm } from '#/components/club-form'
import { useI18n } from '#/i18n'
import { createClub } from '#/server/clubs'

export const Route = createFileRoute('/create/club')({
  beforeLoad: ({ context }) => {
    if (!context.user) throw redirect({ to: '/signin', search: { redirect: '/create/club' } })
  },
  component: NewClub,
})

function NewClub() {
  const { t } = useI18n()
  const router = useRouter()
  return (
    // TODO(create): replace the form with the reference's club form (createClub, lines 1088-1105).
    <AppFrame title={t('label.createClub')} back="/create" tab="create" noAd>
      <div>
        <ClubForm
          initial={{ name: '', description: '', avatarKey: null, coverKey: null }}
          submitLabel={t('club.createAction')}
          onSubmit={async (club) => {
            const { slug } = await createClub({ data: club })
            await router.invalidate()
            await router.navigate({ to: '/c/$slug', params: { slug } })
          }}
        />
      </div>
    </AppFrame>
  )
}
