import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { EMPTY_EVENT_FORM, EventForm } from '#/components/event-form'
import { useI18n } from '#/i18n'
import { listManagedClubs } from '#/server/clubs'
import { createEvent } from '#/server/events'

export const Route = createFileRoute('/create')({
  validateSearch: (search: Record<string, unknown>): { club?: string } =>
    typeof search.club === 'string' && search.club ? { club: search.club.slice(0, 64) } : {},
  loader: () => listManagedClubs(),
  component: CreatePage,
})

function CreatePage() {
  const { user } = Route.useRouteContext()
  const { t } = useI18n()
  return (
    <AppFrame title={t('create.title')} user={user}>
      {user ? (
        <CreateForm />
      ) : (
        <div className="px-4 pt-6">
          <p className="max-w-[45ch] text-lg leading-relaxed">{t('create.signedOut')}</p>
          <Link to="/signin" search={{ redirect: '/create' }} className="btn btn-primary mt-6">
            {t('create.signIn')}
          </Link>
        </div>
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
