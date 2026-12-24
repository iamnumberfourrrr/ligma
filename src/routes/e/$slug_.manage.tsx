import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { Avatar } from '#/components/avatar'
import { BackIcon } from '#/components/icons'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { MANAGE_TABS, type ManageTab, tabSearch } from '#/lib/tabs'
import { cancelEvent } from '#/server/events'
import {
  getManagedEvent,
  type ManagedEvent,
  type ManagedGuest,
  reserveSlot,
  setGuestStatus,
  setNoShow,
} from '#/server/host'

export const Route = createFileRoute('/e/$slug_/manage')({
  validateSearch: (search: Record<string, unknown>): { tab?: ManageTab } =>
    tabSearch(MANAGE_TABS, search.tab),
  loader: ({ params }) => getManagedEvent({ data: { slug: params.slug } }),
  component: ManagePage,
})

function ManagePage() {
  const event = Route.useLoaderData()
  const { slug } = Route.useParams()
  const { t } = useI18n()
  if (!event) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
        <h1 className="font-serif text-2xl font-bold">{t('manage.notHost')}</h1>
        <p className="mt-2 text-ink-soft">{t('manage.notHostHint')}</p>
        <Link to="/e/$slug" params={{ slug }} className="btn btn-primary mt-6 self-start">
          {t('manage.backToEvent')}
        </Link>
      </main>
    )
  }
  return <ManageView event={event} />
}

function ManageView({ event }: { event: ManagedEvent }) {
  const { t } = useI18n()
  const router = useRouter()
  /** The guest whose row is waiting on the server, so only that row shows as busy. */
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<MessageKey | null>(null)

  const pending = event.guests.filter((g) => g.status === 'pending')
  const confirmed = event.guests.filter((g) => g.status === 'confirmed')
  const waitlisted = event.guests.filter((g) => g.status === 'waitlisted')
  /** Guests can still be moved around: the event has not ended and is not cancelled. */
  const open = !event.ended && !event.cancelled

  async function act(guestId: string, action: () => Promise<{ ok: boolean; reason?: string }>) {
    setBusyId(guestId)
    setNotice(null)
    try {
      const result = await action()
      if (!result.ok) setNotice('manage.errorFull')
      await router.invalidate()
    } catch {
      setNotice('manage.errorAction')
    } finally {
      setBusyId(null)
    }
  }
  const setStatus = (guest: ManagedGuest, status: 'confirmed' | 'waitlisted') =>
    act(guest.id, () => setGuestStatus({ data: { eventId: event.id, userId: guest.id, status } }))

  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-10">
      <header className="flex items-center gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Link
          to="/e/$slug"
          params={{ slug: event.slug }}
          aria-label={t('manage.backToEvent')}
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-sunken"
        >
          <BackIcon />
        </Link>
        <div className="min-w-0">
          <h1 className="font-serif text-xl leading-tight font-bold">{t('manage.title')}</h1>
          <p className="truncate text-sm text-ink-soft">{event.title}</p>
        </div>
      </header>

      <main className="px-4">
        <p className="mt-4 font-medium tabular-nums">
          {event.capacity === null
            ? t('attendees.confirmedCount', { n: event.taken })
            : t('attendees.confirmedOf', { n: event.taken, total: event.capacity })}
          {event.cancelled ? (
            <span className="text-ink-soft"> · {t('event.cancelled')}</span>
          ) : (
            event.ended && <span className="text-ink-soft"> · {t('event.ended')}</span>
          )}
        </p>
        <p role="alert" className="mt-1 text-sm font-medium text-danger">
          {notice ? t(notice) : ''}
        </p>

        {open && <ReserveForm event={event} />}

        {event.guests.length === 0 && <p className="mt-6 text-ink-soft">{t('manage.empty')}</p>}

        {pending.length > 0 && (
          <GuestSection title={t('manage.requests', { n: pending.length })}>
            {pending.map((guest) => (
              <GuestRow key={guest.id} guest={guest}>
                {open && (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    className="btn btn-primary min-h-11 px-3 py-2 text-sm"
                    onClick={() => setStatus(guest, 'confirmed')}
                  >
                    {busyId === guest.id ? t('reg.working') : t('manage.approve')}
                  </button>
                )}
              </GuestRow>
            ))}
          </GuestSection>
        )}

        {confirmed.length > 0 && (
          <GuestSection
            title={t('manage.confirmed', { n: confirmed.length })}
            hint={event.ended ? t('manage.noShowHint') : undefined}
          >
            {confirmed.map((guest) => (
              <GuestRow key={guest.id} guest={guest}>
                {event.cancelled ? null : event.ended ? (
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-bold">
                    <input
                      type="checkbox"
                      checked={guest.noShow}
                      disabled={busyId !== null}
                      className="size-5"
                      onChange={(e) =>
                        act(guest.id, () =>
                          setNoShow({
                            data: {
                              eventId: event.id,
                              userId: guest.id,
                              noShow: e.target.checked,
                            },
                          }),
                        )
                      }
                    />
                    {t('manage.noShow')}
                  </label>
                ) : (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    className="btn btn-quiet min-h-11 px-3 py-2 text-sm"
                    onClick={() => setStatus(guest, 'waitlisted')}
                  >
                    {busyId === guest.id ? t('reg.working') : t('manage.toWaitlist')}
                  </button>
                )}
              </GuestRow>
            ))}
          </GuestSection>
        )}

        {waitlisted.length > 0 && (
          <GuestSection title={t('manage.waitlist', { n: waitlisted.length })}>
            {waitlisted.map((guest) => (
              <GuestRow key={guest.id} guest={guest}>
                {open && (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    className="btn btn-primary min-h-11 px-3 py-2 text-sm"
                    onClick={() => setStatus(guest, 'confirmed')}
                  >
                    {busyId === guest.id ? t('reg.working') : t('manage.confirm')}
                  </button>
                )}
              </GuestRow>
            ))}
          </GuestSection>
        )}

        {open && <EventActions event={event} />}
      </main>
    </div>
  )
}

/** Edit and cancel, below the guest list so they are never hit by accident. */
function EventActions({ event }: { event: ManagedEvent }) {
  const { t } = useI18n()
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const keep = useRef<HTMLButtonElement>(null)

  // The safe choice takes focus when the question appears.
  useEffect(() => {
    if (confirming) keep.current?.focus()
  }, [confirming])

  async function cancel() {
    setBusy(true)
    setFailed(false)
    try {
      await cancelEvent({ data: { eventId: event.id } })
      await router.invalidate()
      await router.navigate({ to: '/e/$slug', params: { slug: event.slug } })
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <section className="mt-10 border-t border-line pt-6">
      <h2 className="font-serif text-xl font-bold">{t('manage.event')}</h2>
      {confirming ? (
        <div className="mt-3 rounded-lg border border-line bg-surface p-4">
          <p className="font-bold text-pretty">
            {t('manage.cancelConfirm', { event: event.title })}
          </p>
          <p className="mt-1 text-sm text-ink-soft">{t('manage.cancelConsequence')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              ref={keep}
              type="button"
              disabled={busy}
              className="btn btn-quiet"
              onClick={() => setConfirming(false)}
            >
              {t('manage.cancelNo')}
            </button>
            <button type="button" disabled={busy} className="btn btn-danger" onClick={cancel}>
              {busy ? t('manage.cancelling') : t('manage.cancelYes')}
            </button>
          </div>
          <p role="alert" className="mt-1.5 text-sm font-medium text-danger">
            {failed ? t('manage.cancelFailed') : ''}
          </p>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to="/e/$slug/edit" params={{ slug: event.slug }} className="btn btn-quiet">
            {t('manage.edit')}
          </Link>
          <button type="button" className="btn btn-danger" onClick={() => setConfirming(true)}>
            {t('manage.cancel')}
          </button>
        </div>
      )}
    </section>
  )
}

function GuestSection({
  title,
  hint,
  children,
}: {
  title: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <section className="mt-7">
      <h2 className="font-serif text-xl font-bold tabular-nums">{title}</h2>
      {hint && <p className="mt-1 text-sm text-ink-soft">{hint}</p>}
      <ul className="mt-1 divide-y divide-line">{children}</ul>
    </section>
  )
}

function GuestRow({ guest, children }: { guest: ManagedGuest; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Link
        to="/u/$id"
        params={{ id: guest.id }}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg"
      >
        <Avatar name={guest.name} image={guest.image} className="size-10 text-base" />
        <span className="truncate font-bold">{guest.name}</span>
      </Link>
      <div className="shrink-0">{children}</div>
    </li>
  )
}

const RESERVE_ERROR: Record<'full' | 'noAccount' | 'self' | 'already' | 'failed', MessageKey> = {
  full: 'manage.errorFull',
  noAccount: 'manage.reserveNoAccount',
  self: 'manage.reserveSelf',
  already: 'manage.reserveAlready',
  failed: 'manage.errorAction',
}

/** Gives a place to a chosen account, found by its email (HST-01). */
function ReserveForm({ event }: { event: ManagedEvent }) {
  const { t } = useI18n()
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)
  const [reserved, setReserved] = useState<string | null>(null)

  async function submit() {
    if (!email.trim()) return
    setBusy(true)
    setError(null)
    setReserved(null)
    try {
      const result = await reserveSlot({ data: { eventId: event.id, email } })
      if (result.ok) {
        setReserved(result.name)
        setEmail('')
        await router.invalidate()
      } else setError(RESERVE_ERROR[result.reason])
    } catch {
      setError(RESERVE_ERROR.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      noValidate
      className="mt-5 rounded-lg border border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <label htmlFor="reserve-email" className="block font-bold">
        {t('manage.reserve')}
      </label>
      <p id="reserve-hint" className="mt-0.5 text-sm text-ink-soft">
        {t('manage.reserveHint')}
      </p>
      <div className="mt-2 flex gap-2">
        <input
          id="reserve-email"
          type="email"
          inputMode="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="ten@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby="reserve-hint reserve-result"
          className="field-input min-w-0 flex-1"
        />
        <button type="submit" disabled={busy} className="btn btn-primary shrink-0">
          {busy ? t('reg.working') : t('manage.reserveAction')}
        </button>
      </div>
      <p
        id="reserve-result"
        role="status"
        className={`mt-1.5 text-sm font-medium ${error ? 'text-danger' : ''}`}
      >
        {error ? t(error) : reserved ? t('manage.reserved', { name: reserved }) : ''}
      </p>
    </form>
  )
}
