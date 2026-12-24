import { createFileRoute, useRouter } from '@tanstack/react-router'
import { AppFrame, NeedSignIn } from '#/components/app-frame'
import { EventForm } from '#/components/event-form'
import { useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { newEventForm } from '#/lib/event-form'
import { createEvent, getEventFormOptions } from '#/server/events'

export const Route = createFileRoute('/create/event')({
  // `?club=<id>` posts to a club's calendar; `?book=<id>` starts a discussion of a book.
  validateSearch: (search: Record<string, unknown>): { club?: string; book?: string } => ({
    ...(typeof search.club === 'string' && search.club ? { club: search.club.slice(0, 64) } : {}),
    ...(typeof search.book === 'string' && search.book ? { book: search.book.slice(0, 64) } : {}),
  }),
  loader: () => getEventFormOptions(),
  // The form must start from what is saved now (clubs, bank details).
  staleTime: 0,
  component: CreatePage,
})

function CreatePage() {
  const { user } = Route.useRouteContext()
  const options = Route.useLoaderData()
  const { t } = useI18n()
  return (
    <AppFrame title={t('label.createEvent')} back="/create" tab="create" noAd>
      {user && options ? (
        <CreateForm />
      ) : (
        <NeedSignIn action={t('create.signIn')}>{t('create.signedOut')}</NeedSignIn>
      )}
    </AppFrame>
  )
}

function CreateForm() {
  const { t, locale } = useI18n()
  const router = useRouter()
  const toast = useToast()
  const options = Route.useLoaderData()
  const search = Route.useSearch()
  if (!options) return null
  const club = options.clubs.find((item) => item.id === search.club) ?? null
  const book = options.books.find((item) => item.id === search.book) ?? null
  return (
    <EventForm
      mode="create"
      options={options}
      initial={newEventForm({
        locale,
        city: options.city,
        club,
        book,
        clubBook: options.books.find((item) => item.id === club?.currentBookId) ?? null,
      })}
      submitLabel={t('create.event.publish')}
      onSave={async (form) => {
        const result = await createEvent({ data: form })
        if (!result.ok) return result
        toast(t('create.event.published'))
        await router.invalidate()
        await router.navigate({ to: '/e/$slug/manage', params: { slug: result.slug } })
        return result
      }}
    />
  )
}
