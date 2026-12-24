import { createFileRoute, useRouter } from '@tanstack/react-router'
import { AppFrame, NeedSignIn } from '#/components/app-frame'
import { EMPTY_EVENT_FORM, EventForm } from '#/components/event-form'
import { useI18n } from '#/i18n'
import { listManagedClubs } from '#/server/clubs'
import { createEvent } from '#/server/events'

export const Route = createFileRoute('/create/event')({
  validateSearch: (search: Record<string, unknown>): { club?: string } =>
    typeof search.club === 'string' && search.club ? { club: search.club.slice(0, 64) } : {},
  loader: () => listManagedClubs(),
  component: CreatePage,
})

function CreatePage() {
  const { user } = Route.useRouteContext()
  const { t } = useI18n()
  return (
    // TODO(create): replace the form with the reference's session form (V.create, lines 1031-1087).
    <AppFrame title={t('label.createEvent')} back="/create" tab="create" noAd>
      {user ? (
        <div className="-mx-4">
          <CreateForm />
        </div>
      ) : (
        <NeedSignIn action={t('create.signIn')}>{t('create.signedOut')}</NeedSignIn>
      )}
    </AppFrame>
  )
}

function CreateForm() {
  const { t } = useI18n()
  const router = useRouter()
  const clubs = Route.useLoaderData()
  const { club: preselected } = Route.useSearch()
  return (
    <EventForm
      initial={{
        ...EMPTY_EVENT_FORM,
        clubId: clubs.find((club) => club.id === preselected)?.id ?? null,
      }}
      clubs={clubs}
      submitLabel={t('create.publish')}
      busyLabel={t('create.publishing')}
      onSave={async (form) => {
        const { slug } = await createEvent({ data: form })
        await router.invalidate()
        await router.navigate({ to: '/e/$slug', params: { slug } })
        return { ok: true }
      }}
    />
  )
}
