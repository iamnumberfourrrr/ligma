import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { EventForm } from '#/components/event-form'
import { BackIcon } from '#/components/icons'
import { useI18n } from '#/i18n'
import { listManagedClubs } from '#/server/clubs'
import { getEventForEdit, updateEvent } from '#/server/events'

export const Route = createFileRoute('/e/$slug_/edit')({
  loader: async ({ params }) => {
    const [event, clubs] = await Promise.all([
      getEventForEdit({ data: { slug: params.slug } }),
      listManagedClubs(),
    ])
    return { event, clubs }
  },
  // Always load fresh: the form must start from what is saved now.
  staleTime: 0,
  component: EditPage,
})

function EditPage() {
  const { event, clubs } = Route.useLoaderData()
  const { slug } = Route.useParams()
  const { t } = useI18n()
  const router = useRouter()

  if (!event) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
        <h1 className="font-serif text-2xl font-bold">{t('edit.notEditable')}</h1>
        <p className="mt-2 text-ink-soft">{t('edit.notEditableHint')}</p>
        <Link to="/e/$slug" params={{ slug }} className="btn btn-primary mt-6 self-start">
          {t('manage.backToEvent')}
        </Link>
      </main>
    )
  }

  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-10">
      <header className="flex items-center gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Link
          to="/e/$slug/manage"
          params={{ slug: event.slug }}
          aria-label={t('event.back')}
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-sunken"
        >
          <BackIcon />
        </Link>
        <div className="min-w-0">
          <h1 className="font-serif text-xl leading-tight font-bold">{t('edit.title')}</h1>
          <p className="truncate text-sm text-ink-soft">{event.form.title}</p>
        </div>
      </header>
      <main className="pt-3">
        <EventForm
          initial={event.form}
          clubs={clubs}
          submitLabel={t('edit.save')}
          busyLabel={t('edit.saving')}
          note={t('edit.notifyNote')}
          keepStart={event.startsAt}
          confirmed={event.confirmed}
          onSave={async (form) => {
            const result = await updateEvent({ data: { eventId: event.id, form } })
            if (!result.ok) return result
            await router.invalidate()
            await router.navigate({ to: '/e/$slug', params: { slug: result.slug } })
            return { ok: true }
          }}
        />
      </main>
    </div>
  )
}
