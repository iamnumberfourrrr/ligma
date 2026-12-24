import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { EventForm } from '#/components/event-form'
import { Empty, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { getEventForEdit, getEventFormOptions, updateEvent } from '#/server/events'

export const Route = createFileRoute('/e/$slug_/edit')({
  loader: async ({ params }) => {
    const [event, options] = await Promise.all([
      getEventForEdit({ data: { slug: params.slug } }),
      getEventFormOptions(),
    ])
    return { event, options }
  },
  // Always load fresh: the form must start from what is saved now.
  staleTime: 0,
  component: EditPage,
})

function EditPage() {
  const { event, options } = Route.useLoaderData()
  const { slug } = Route.useParams()
  const { t } = useI18n()
  const router = useRouter()
  const toast = useToast()

  if (!event || !options) {
    return (
      <AppFrame title={t('create.event.editTitle')} back={`/e/${slug}`} tab="create" noAd>
        <Empty
          icon="lock"
          action={
            <Link to="/e/$slug" params={{ slug }} className="btn">
              {t('create.event.backToEvent')}
            </Link>
          }
        >
          {t('create.event.notEditable')}
        </Empty>
      </AppFrame>
    )
  }

  return (
    <AppFrame title={t('create.event.editTitle')} back={`/e/${slug}/manage`} tab="create" noAd>
      <EventForm
        mode="edit"
        options={options}
        initial={event.form}
        submitLabel={t('create.event.save')}
        note={t('create.event.editNote')}
        keepStart={event.startsAt}
        confirmed={event.confirmed}
        onSave={async (form) => {
          const result = await updateEvent({ data: { eventId: event.id, form } })
          if (!result.ok) return result
          toast(t('ui.saved'))
          await router.invalidate()
          await router.navigate({ to: '/e/$slug', params: { slug: result.slug } })
          return result
        }}
      />
    </AppFrame>
  )
}
