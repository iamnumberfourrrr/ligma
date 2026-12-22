import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { Avatar } from '#/components/avatar'
import { CapacityBadge, Cover } from '#/components/event-list'
import {
  BackIcon,
  ChevronIcon,
  ClockIcon,
  PeopleIcon,
  PinIcon,
  ShareIcon,
  TicketIcon,
} from '#/components/icons'
import { OpenChatButton } from '#/components/open-chat-button'
import { ReportButton } from '#/components/report-button'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { capacityState, mapsUrl, type RegistrationStatus } from '#/lib/events'
import { formatLongDate, formatTimeRange, formatVnd } from '#/lib/format'
import { mediaUrl } from '#/lib/media'
import {
  type Attendee,
  cancelRegistration,
  type EventDetail,
  getEvent,
  registerForEvent,
} from '#/server/events'

export const Route = createFileRoute('/e/$slug')({
  loader: ({ params }) => getEvent({ data: { slug: params.slug } }),
  head: ({ loaderData }) => ({
    meta: loaderData
      ? [
          { title: `${loaderData.title} · Ligma` },
          { property: 'og:title', content: loaderData.title },
          { property: 'og:type', content: 'website' },
        ]
      : [],
  }),
  component: EventPage,
})

function EventPage() {
  const event = Route.useLoaderData()
  const { t } = useI18n()
  if (!event) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
        <h1 className="font-serif text-2xl font-bold">{t('event.notFound')}</h1>
        <p className="mt-2 text-ink-soft">{t('event.notFoundHint')}</p>
        <Link to="/discover" className="btn btn-primary mt-6 self-start">
          {t('event.browse')}
        </Link>
      </main>
    )
  }
  return <EventView event={event} />
}

function Fact({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="grid grid-cols-[1.5rem_1fr] gap-x-3 py-3.5">
      <span className="mt-0.5 text-accent">{icon}</span>
      <div className="min-w-0">
        <dt className="text-sm text-ink-soft">{label}</dt>
        <dd className="font-medium">{children}</dd>
      </div>
    </div>
  )
}

function EventView({ event }: { event: EventDetail }) {
  const { t, locale } = useI18n()
  const { user } = Route.useRouteContext()
  const router = useRouter()
  const [copied, setCopied] = useState(false)
  const map = mapsUrl(event.locationName, event.locationAddress)
  const ended = (event.endsAt ?? event.startsAt).getTime() < Date.now()

  async function share() {
    const url = window.location.href
    try {
      if (navigator.share) await navigator.share({ title: event.title, url })
      else {
        await navigator.clipboard.writeText(url)
        setCopied(true)
        setTimeout(() => setCopied(false), 2500)
      }
    } catch {
      // The reader closed the share sheet; nothing to report.
    }
  }

  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-[calc(6.5rem+env(safe-area-inset-bottom))]">
      <header className="flex items-center justify-between px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button
          type="button"
          aria-label={t('event.back')}
          onClick={() =>
            router.history.canGoBack() ? router.history.back() : router.navigate({ to: '/' })
          }
          className="grid size-11 place-items-center rounded-full hover:bg-sunken"
        >
          <BackIcon />
        </button>
        <div className="flex items-center gap-2">
          <span role="status" className="text-sm font-medium text-ink-soft">
            {copied ? t('event.shareCopied') : ''}
          </span>
          <button
            type="button"
            onClick={share}
            className="flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-bold hover:bg-sunken"
          >
            <ShareIcon className="size-5" />
            {t('event.share')}
          </button>
        </div>
      </header>

      <main className="px-4">
        <Cover
          slug={event.slug}
          title={event.title}
          imageKey={event.coverImageKey}
          className="mx-auto mt-2 aspect-[3/4] w-44 text-xl"
        />

        <div className="mt-6">
          {(event.status === 'cancelled' || ended) && (
            <p className="mb-3 inline-block rounded-sm bg-notice px-2 py-1 text-sm font-bold text-notice-ink">
              {t(event.status === 'cancelled' ? 'event.cancelled' : 'event.ended')}
            </p>
          )}
          <h1 className="font-serif text-3xl leading-[1.1] font-bold">{event.title}</h1>
          <p className="mt-2 text-ink-soft">{t('event.by', { name: event.host.name })}</p>
          {event.visibility === 'unlisted' && (
            <p className="mt-1 text-sm text-ink-soft">{t('event.unlistedNote')}</p>
          )}
        </div>

        <dl className="mt-4 divide-y divide-line border-y border-line">
          <Fact icon={<ClockIcon />} label={t('event.when')}>
            {formatLongDate(event.startsAt, event.timezone, locale)}
            <span className="block tabular-nums">
              {formatTimeRange(event.startsAt, event.endsAt, event.timezone, locale)}
            </span>
          </Fact>
          {(event.locationName || event.locationAddress) && (
            <Fact icon={<PinIcon />} label={t('event.where')}>
              {event.locationName}
              {event.locationAddress && (
                <span className="block font-normal text-ink-soft">{event.locationAddress}</span>
              )}
              {map && (
                <a
                  href={map}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-flex min-h-11 items-center font-bold text-accent underline"
                >
                  {t('event.openMap')}
                </a>
              )}
            </Fact>
          )}
          <Fact icon={<PeopleIcon />} label={t('event.slotsLabel')}>
            <span className="flex flex-wrap items-center gap-2 tabular-nums">
              {event.capacity === null
                ? t('event.slotsUnlimited', { taken: event.taken })
                : t('event.slots', { taken: event.taken, total: event.capacity })}
              <CapacityBadge taken={event.taken} total={event.capacity} />
            </span>
            {event.waitlisted > 0 && (
              <span className="block font-normal text-ink-soft tabular-nums">
                {t('event.waitlistCount', { n: event.waitlisted })}
              </span>
            )}
          </Fact>
          <Fact icon={<TicketIcon />} label={t('event.price')}>
            {event.priceVnd > 0 ? formatVnd(event.priceVnd, locale) : t('event.free')}
          </Fact>
        </dl>

        {event.description && (
          <section className="mt-6">
            <h2 className="font-serif text-xl font-bold">{t('event.about')}</h2>
            <p className="mt-2 max-w-[65ch] leading-relaxed whitespace-pre-line">
              {event.description}
            </p>
          </section>
        )}

        {event.bankQrKey && event.priceVnd > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-xl font-bold">{t('event.pay')}</h2>
            <p className="mt-2 max-w-[60ch] text-ink-soft">
              {t(event.viewerIsHost ? 'event.payHostNote' : 'event.payNote', {
                price: formatVnd(event.priceVnd, locale),
              })}
            </p>
            <img
              src={mediaUrl(event.bankQrKey)}
              alt={t('event.payQrAlt', { name: event.host.name })}
              className="mt-3 w-56 max-w-full rounded-md border border-line bg-white object-contain p-2"
            />
          </section>
        )}

        <section className="mt-6">
          <h2 className="font-serif text-xl font-bold">{t('event.host')}</h2>
          <PersonLink
            id={event.host.id}
            name={event.host.name}
            image={event.host.image}
            detail={t('event.hostedCount', { n: event.host.hostedCount })}
            className="mt-2 -mx-2"
          />
        </section>

        <Attendees event={event} />
        {user && !event.viewerIsHost && (
          <ReportButton
            targetType="event"
            targetId={event.id}
            label={t('report.event')}
            className="mt-6"
          />
        )}

        {(event.viewerIsHost || event.myStatus) && !ended && (
          <div className="mt-4">
            <OpenChatButton
              target={{ kind: 'event', slug: event.slug }}
              label={t('chat.openEvent')}
            />
          </div>
        )}
      </main>

      {event.status === 'published' && (!ended || event.viewerIsHost) && (
        <RegisterBar event={event} />
      )}
    </div>
  )
}

function PersonLink({
  id,
  name,
  image,
  detail,
  className = '',
}: {
  id: string
  name: string
  image: string | null
  detail?: string
  className?: string
}) {
  return (
    <Link
      to="/u/$id"
      params={{ id }}
      className={`flex min-h-14 items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-sunken ${className}`}
    >
      <Avatar name={name} image={image} className="size-11 text-lg" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{name}</span>
        {detail && <span className="block text-sm text-ink-soft tabular-nums">{detail}</span>}
      </span>
      <ChevronIcon className="size-5 shrink-0 text-ink-soft" />
    </Link>
  )
}

/** Who is coming: confirmed people first, then those still waiting (EVP-05, EVP-09). */
function Attendees({ event }: { event: EventDetail }) {
  const { t } = useI18n()
  const confirmed = event.attendees.filter((a) => a.status === 'confirmed')
  const waiting = event.attendees.filter((a) => a.status !== 'confirmed')
  // The counts come from the event, not the list: signed-out visitors get no list.
  const waitingCount = event.pending + event.waitlisted
  const nobody = event.taken + waitingCount === 0
  const waitingLabel: Record<Exclude<Attendee['status'], 'confirmed'>, MessageKey> = {
    pending: 'attendees.pending',
    waitlisted: 'attendees.waitlisted',
  }
  return (
    <section className="mt-6">
      <h2 className="font-serif text-xl font-bold">{t('attendees.title')}</h2>
      <p className="mt-1 text-ink-soft tabular-nums">
        {event.capacity === null
          ? t('attendees.confirmedCount', { n: event.taken })
          : t('attendees.confirmedOf', { n: event.taken, total: event.capacity })}
        {waitingCount > 0 && ` · ${t('attendees.waitingCount', { n: waitingCount })}`}
      </p>
      {nobody ? (
        <p className="mt-2 text-ink-soft">{t('attendees.empty')}</p>
      ) : event.attendeesHidden ? (
        <p className="mt-2 max-w-[45ch] text-ink-soft">
          <Link
            to="/signin"
            search={{ redirect: `/e/${event.slug}` }}
            className="font-bold text-accent underline"
          >
            {t('attendees.signIn')}
          </Link>{' '}
          {t('attendees.signInWhy')}
        </p>
      ) : (
        <>
          <ul className="mt-1 -mx-2">
            {confirmed.map((person) => (
              <li key={person.id}>
                <PersonLink id={person.id} name={person.name} image={person.image} />
              </li>
            ))}
          </ul>
          {waiting.length > 0 && (
            <>
              <h3 className="mt-4 text-sm font-bold">{t('attendees.waiting')}</h3>
              <ul className="mt-1 -mx-2">
                {waiting.map((person) => (
                  <li key={person.id}>
                    <PersonLink
                      id={person.id}
                      name={person.name}
                      image={person.image}
                      detail={t(
                        waitingLabel[person.status as Exclude<Attendee['status'], 'confirmed'>],
                      )}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}

const STATUS_LABEL: Record<Exclude<RegistrationStatus, 'cancelled'>, MessageKey> = {
  confirmed: 'reg.confirmed',
  waitlisted: 'reg.waitlisted',
  pending: 'reg.pending',
}

/** The one action on the page, kept in thumb reach. */
function RegisterBar({ event }: { event: EventDetail }) {
  const { t } = useI18n()
  const router = useRouter()
  const { user } = Route.useRouteContext()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setFailed(false)
    try {
      await action()
      await router.invalidate()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const full = capacityState({ taken: event.taken, total: event.capacity }) === 'full'
  const mine = event.myStatus && event.myStatus !== 'cancelled' ? event.myStatus : null

  let content: React.ReactNode
  if (event.viewerIsHost) {
    content = (
      <div className="flex items-center justify-between gap-3">
        <p className="font-bold">{t('reg.youHost')}</p>
        <Link
          to="/e/$slug/manage"
          params={{ slug: event.slug }}
          className="btn btn-primary shrink-0"
        >
          {t('manage.open')}
        </Link>
      </div>
    )
  } else if (!user) {
    content = (
      <Link
        to="/signin"
        search={{ redirect: `/e/${event.slug}` }}
        className="btn btn-primary w-full"
      >
        {t('reg.signInToRegister')}
      </Link>
    )
  } else if (mine) {
    content = (
      <div className="flex items-center justify-between gap-3">
        <p className="font-bold">{t(STATUS_LABEL[mine])}</p>
        <button
          type="button"
          disabled={busy}
          className="btn btn-quiet shrink-0"
          onClick={() => run(() => cancelRegistration({ data: { eventId: event.id } }))}
        >
          {busy ? t('reg.working') : t('reg.cancel')}
        </button>
      </div>
    )
  } else {
    content = (
      <>
        <button
          type="button"
          disabled={busy}
          className="btn btn-primary w-full"
          onClick={() => run(() => registerForEvent({ data: { eventId: event.id } }))}
        >
          {busy
            ? t('reg.working')
            : event.requiresApproval
              ? t('reg.requestToJoin')
              : full
                ? t('reg.joinWaitlist')
                : t('reg.register')}
        </button>
        {event.requiresApproval && (
          <p className="mt-1.5 text-center text-sm text-ink-soft">{t('event.approvalNote')}</p>
        )}
      </>
    )
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto max-w-xl px-4 py-3">
        {content}
        <p role="alert" className="text-sm font-medium text-danger">
          {failed ? t('reg.error') : ''}
        </p>
      </div>
    </div>
  )
}
