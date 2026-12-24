import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { type FormEvent, useEffect, useState } from 'react'
import { AppFrame, Missing } from '#/components/app-frame'
import { OpenChatButton } from '#/components/open-chat-button'
import { RegSheet } from '#/components/reg-sheet'
import { ReportButton } from '#/components/report-button'
import { TicketCard } from '#/components/ticket-card'
import {
  Avatar,
  AvatarStack,
  Bar,
  EventCover,
  EventRow,
  Form,
  Icon,
  InfoRow,
  Section,
  Sheet,
  SpoilerTag,
  StarPicker,
  Stars,
  StatusTag,
  useCopy,
  useSheet,
  useToast,
} from '#/components/ui'
import { useI18n } from '#/i18n'
import { formatIcon, formatName } from '#/lib/catalog'
import { eventRowVM } from '#/lib/event-list'
import { calendarUrl, fits, mapsUrl } from '#/lib/events'
import { fullDate, hm, money, priceText } from '#/lib/format'
import { type Source, sourceOf } from '#/lib/registration'
import { openChat } from '#/server/chat'
import { recordEventView, setClubFollowed, submitFeedback } from '#/server/event-page'
import { cancelRegistration, type EventDetail, getEvent } from '#/server/events'

export const Route = createFileRoute('/e/$slug')({
  // `?src=zalo` says where a visitor came from; views and registrations are counted by it.
  validateSearch: (search: Record<string, unknown>): { src?: Source } =>
    typeof search.src === 'string' && sourceOf(search.src) === search.src
      ? { src: sourceOf(search.src) }
      : {},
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
      <AppFrame back tab="discover" noAd>
        <Missing>{t('event.notFound')}</Missing>
      </AppFrame>
    )
  }
  return <EventView event={event} />
}

function EventView({ event }: { event: EventDetail }) {
  const { t, locale } = useI18n()
  const { user } = Route.useRouteContext()
  const { src } = Route.useSearch()
  const router = useRouter()
  const copy = useCopy()
  const toast = useToast()
  const sheet = useSheet()
  const [registering, setRegistering] = useState(false)

  // One view per visit to the page, counted by where the visitor came from.
  useEffect(() => {
    void recordEventView({ data: { eventId: event.id, source: src } }).catch(() => {})
  }, [event.id, src])

  const online = Boolean(event.onlineKind)
  const confirmed = event.my?.status === 'confirmed'
  const map = mapsUrl(event.locationName, event.locationAddress)
  const price = priceText(event.priceVnd, event.priceMaxVnd, locale)
  const costTotal = event.costBreakdown.reduce((sum, line) => sum + line.amountVnd, 0)
  const signIn = () => router.navigate({ to: '/signin', search: { redirect: `/e/${event.slug}` } })

  async function message(userId: string) {
    if (!user) return signIn()
    try {
      const { id } = await openChat({ data: { kind: 'people', userIds: [userId] } })
      sheet.close()
      await router.navigate({ to: '/chat/$id', params: { id } })
    } catch {
      toast(t('chat.errorStart'))
    }
  }

  async function follow() {
    if (!event.club) return
    if (!user) return signIn()
    try {
      await setClubFollowed({
        data: { clubId: event.club.id, following: !event.club.following },
      })
      await router.invalidate()
    } catch {
      toast(t('ui.error'))
    }
  }

  function showGuests() {
    sheet.open(
      (close) => (
        <>
          <h2 className="sht">
            {t('label.whosGoing')} · {event.guests.length}
          </h2>
          {event.guests.map((person) => (
            <div className="li" key={person.id}>
              <Avatar name={person.name} hue={person.hue} image={person.image} />
              <div className="grow">
                <b>{person.name}</b>
                <p className="muted sm">
                  {[
                    person.city,
                    person.booksThisYear
                      ? t('event.guests.books', { n: person.booksThisYear })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              {person.userId && person.userId !== user?.id && user && (
                <button
                  type="button"
                  className="ib"
                  aria-label={`${t('ui.message')}: ${person.name}`}
                  onClick={() => message(person.userId as string)}
                >
                  <Icon name="message-circle" />
                </button>
              )}
            </div>
          ))}
          {event.waitlisted > 0 && (
            <p className="muted sm">+ {t('ui.waiting', { n: event.waitlisted })}</p>
          )}
          <button type="button" className="btn wide" onClick={close}>
            {t('ui.close')}
          </button>
        </>
      ),
      t('label.whosGoing'),
    )
  }

  const who =
    event.guestCount === 0 ? (
      <p className="muted">{t('attendees.empty')}</p>
    ) : event.guestsHidden ? (
      <p className="muted">
        <Icon name="eye-off" /> {t('event.guests.private')}
      </p>
    ) : (
      <button type="button" className="who" onClick={showGuests}>
        <AvatarStack people={event.guests} max={7} />
        <span>
          {event.guests
            .slice(0, 2)
            .map((person) => person.name)
            .join(', ')}
          {event.guests.length > 2 ? t('event.guests.others', { n: event.guests.length - 2 }) : ''}
        </span>
        <Icon name="chevron-right" />
      </button>
    )

  return (
    <AppFrame
      back
      tab="discover"
      noAd
      right={
        <button
          type="button"
          className="lang"
          onClick={() => copy(`${window.location.origin}/e/${event.slug}`, t('event.linkCopied'))}
        >
          <Icon name="share" /> {t('ui.share')}
        </button>
      }
    >
      <div className="stage">
        <EventCover event={event} size="hero" />
      </div>
      <h1 className="et">{event.title}</h1>
      <p className="by">
        {t('event.hostedBy')}{' '}
        {event.club ? (
          <Link to="/c/$slug" params={{ slug: event.club.slug }}>
            {event.club.name}
          </Link>
        ) : (
          <b>{event.host.name}</b>
        )}
      </p>
      {event.visibility === 'unlisted' && <p className="muted sm">{t('event.unlistedNote')}</p>}

      <div className="info">
        <InfoRow icon="calendar" label={t('label.when')}>
          <b>{fullDate(event.startsAt, locale, event.timezone)}</b>
          <span>
            {hm(event.startsAt, event.timezone)}
            {event.endsAt ? ` – ${hm(event.endsAt, event.timezone)}` : ''} ·{' '}
            <a href={calendarUrl(event)} target="_blank" rel="noopener noreferrer">
              {t('label.addToCalendar')}
            </a>
          </span>
        </InfoRow>
        <InfoRow icon={online ? 'video' : 'map-pin'} label={t('label.where')}>
          <b>{event.locationName ?? t('event.venueTba')}</b>
          {online ? (
            <span>
              {confirmed || event.viewerIsHost ? (
                event.onlineUrl ? (
                  <a href={event.onlineUrl} target="_blank" rel="noopener noreferrer">
                    {event.onlineUrl.replace(/^https:\/\//, '')}
                  </a>
                ) : (
                  t('event.linkLater')
                )
              ) : (
                t('event.linkAfter')
              )}
            </span>
          ) : (
            <span>
              {event.locationAddress ?? '—'}
              {map && (
                <>
                  {' '}
                  ·{' '}
                  <a href={map} target="_blank" rel="noopener noreferrer">
                    {t('label.openMaps')}
                  </a>
                </>
              )}
            </span>
          )}
        </InfoRow>
        <InfoRow icon="users" label={t('label.spots')}>
          {event.capacity === null ? (
            <b>{t('ui.spotsUnlimited', { taken: event.taken })}</b>
          ) : (
            <>
              <b>{t('ui.spots', { taken: event.taken, total: event.capacity })}</b>
              <Bar value={event.taken} max={event.capacity} />
            </>
          )}
          {event.waitlisted > 0 && <span>{t('event.waitlistCount', { n: event.waitlisted })}</span>}
        </InfoRow>
        <InfoRow icon="ticket" label={t('label.price')}>
          <b>{price}</b>
        </InfoRow>
      </div>

      <Cta
        event={event}
        price={price}
        signedIn={Boolean(user)}
        onRegister={() => setRegistering(true)}
      />

      {event.description && (
        <Section title={t('event.about')}>
          <p className="desc">{event.description}</p>
        </Section>
      )}

      <Section title={t('event.details')}>
        <dl className="det">
          <dt>{t('label.format')}</dt>
          <dd>
            <Icon name={formatIcon(event.format)} /> {formatName(event.format, locale)}
          </dd>
          {event.book && (
            <>
              <dt>{t('event.book')}</dt>
              <dd>
                <Link to="/b/$slug" params={{ slug: event.book.slug }}>
                  {event.book.title}
                </Link>{' '}
                · {event.book.author}
                {event.pageTo !== null && (
                  <>
                    <br />
                    {t('event.covers', { from: event.pageFrom ?? 1, to: event.pageTo })}{' '}
                    <SpoilerTag spoiler={{ pageTo: event.pageTo, myPage: event.myPage }} />
                  </>
                )}
              </dd>
            </>
          )}
          {event.costBreakdown.length > 0 && (
            <>
              <dt>{t('label.costCovers')}</dt>
              <dd>
                <ul className="cost">
                  {event.costBreakdown.map((line) => (
                    <li key={line.label}>
                      <span>{line.label}</span>
                      <b>{money(line.amountVnd, locale)}</b>
                    </li>
                  ))}
                  <li className="tot">
                    <span>{t('event.costTotal')}</span>
                    <b>{money(costTotal, locale)}</b>
                  </li>
                </ul>
              </dd>
            </>
          )}
          {event.bring && (
            <>
              <dt>{t('label.bring')}</dt>
              <dd>{event.bring}</dd>
            </>
          )}
          {event.cancellationPolicy && (
            <>
              <dt>{t('label.cancellation')}</dt>
              <dd>{event.cancellationPolicy}</dd>
            </>
          )}
          {event.priceMaxVnd > 0 && (
            <>
              <dt>{t('event.payment')}</dt>
              <dd>{t('event.paymentNote')}</dd>
            </>
          )}
        </dl>
      </Section>

      <Section title={t('label.host')}>
        <div className="card hostc">
          <div className="hrow">
            <Avatar
              name={event.host.name}
              hue={event.host.hue}
              image={event.host.image}
              size="lg"
            />
            <div className="grow">
              <b>{event.host.name}</b>
              <p className="muted sm">{t('event.hostedCount', { n: event.host.hostedCount })}</p>
            </div>
          </div>
          <div className="rep">
            <span>
              <Icon name="star-filled" />
              {event.host.rating === null ? (
                t('event.rep.none')
              ) : (
                <>
                  <b>{event.host.rating.toFixed(1)}</b>{' '}
                  {t('event.rep.reviews', { n: event.host.reviews })}
                </>
              )}
            </span>
            {event.host.responseMinutes !== null && (
              <span>
                <Icon name="message" />
                {t('event.rep.replies', { n: event.host.responseMinutes })}
              </span>
            )}
            {event.host.onTimePercent !== null && (
              <span>
                <Icon name="clock-check" />
                {t('event.rep.onTime', { n: event.host.onTimePercent })}
              </span>
            )}
          </div>
          <div className="row">
            {!event.viewerIsHost && (
              <button type="button" className="btn s line" onClick={() => message(event.host.id)}>
                <Icon name="message-circle" />
                {t('ui.message')}
              </button>
            )}
            {event.club && (
              <button
                type="button"
                className={`btn s ${event.club.following ? 'sec2' : 'line'}`}
                aria-pressed={event.club.following}
                onClick={follow}
              >
                <Icon name={event.club.following ? 'check' : 'calendar-plus'} />
                {event.club.following ? t('label.following') : t('event.followClub')}
              </button>
            )}
          </div>
        </div>
      </Section>

      <Section title={t('label.whosGoing')}>
        <p className="muted sm">
          {event.capacity === null
            ? t('attendees.confirmedCount', { n: event.taken })
            : t('attendees.confirmedOf', { n: event.taken, total: event.capacity })}
        </p>
        {who}
      </Section>

      {event.groups && (
        <Section title={t('event.groups')}>
          <div className="teams">
            {event.groups.map((group) => (
              <div className="card team" key={group.number}>
                <b>{t('event.group', { n: group.number })}</b>{' '}
                <span className="muted sm">
                  · {t('event.reg.people', { n: group.members.length })}
                </span>
                <p className="gq">{group.prompt}</p>
                <ul>
                  {group.members.map((member) => (
                    <li key={member.id}>
                      <Avatar name={member.name} hue={member.hue} image={member.image} size="sm" />
                      {member.name}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Section>
      )}

      {(event.canReview || event.myFeedback) && (
        <Section title={t('event.review.yours')}>
          {event.myFeedback ? (
            <div className="card">
              <p>
                <Stars value={event.myFeedback.stars} />
              </p>
              <p>{event.myFeedback.body ?? t('event.review.default')}</p>
              <p className="muted sm">{t('event.review.thanks')}</p>
            </div>
          ) : (
            <FeedbackForm eventId={event.id} />
          )}
        </Section>
      )}

      {event.feedback.length > 0 && (
        <Section title={t('event.review.others')}>
          {event.feedback.map((item) => (
            <div className="li" key={item.id}>
              <Avatar name={item.name} hue={item.hue} image={item.image} />
              <div className="grow">
                <b>{item.name}</b> <Stars value={item.stars} />
                <p className="sm">{item.body ?? t('event.review.default')}</p>
              </div>
            </div>
          ))}
        </Section>
      )}

      {event.club && event.others.length > 0 && (
        <Section title={t('event.moreFrom', { name: event.club.name })}>
          {event.others.map((other) => (
            <EventRow key={other.id} event={eventRowVM(other)} />
          ))}
        </Section>
      )}

      {user && !event.viewerIsHost && (
        <ReportButton targetType="event" targetId={event.id} label={t('report.event')} />
      )}

      <Sheet open={registering} onClose={() => setRegistering(false)} label={t('label.register')}>
        {registering && (
          <RegSheet
            event={event}
            signedIn={Boolean(user)}
            userName={user?.name ?? ''}
            source={src}
            onClose={() => setRegistering(false)}
          />
        )}
      </Sheet>
    </AppFrame>
  )
}

/** The action card under the facts: one state per kind of viewer. */
function Cta({
  event,
  price,
  signedIn,
  onRegister,
}: {
  event: EventDetail
  price: string
  signedIn: boolean
  onRegister: () => void
}) {
  const { t } = useI18n()
  const router = useRouter()
  const toast = useToast()
  const sheet = useSheet()
  const [busy, setBusy] = useState(false)
  const { my } = event

  if (event.status === 'cancelled') {
    return (
      <div className="cta">
        <p>
          <b>{t('event.cancelledLine')}</b>
        </p>
      </div>
    )
  }
  if (event.ended) {
    return (
      <div className="cta">
        <p>
          <b>{t('ui.ended')}</b> · {t('event.attended', { n: event.taken })}
        </p>
      </div>
    )
  }
  if (event.viewerIsHost) {
    return (
      <div className="cta">
        <p>
          <Icon name="crown" />
          <b>{t('event.youHost')}</b>
        </p>
        <div className="row">
          <Link to="/e/$slug/manage" params={{ slug: event.slug }} className="btn">
            <Icon name="adjustments" />
            {t('label.manageEvent')}
          </Link>
          <Link
            to="/e/$slug/manage"
            params={{ slug: event.slug }}
            search={{ tab: 'checkin' }}
            className="btn line"
          >
            <Icon name="qrcode" />
            Check-in
          </Link>
          <OpenChatButton
            target={{ kind: 'event', slug: event.slug }}
            label={t('label.eventChat')}
          />
        </div>
      </div>
    )
  }

  if (my) {
    const cancel = async () => {
      setBusy(true)
      try {
        const { promoted } = await cancelRegistration({
          data: { eventId: event.id, token: signedIn ? undefined : my.ticketToken },
        })
        sheet.close()
        await router.invalidate()
        toast(promoted ? t('event.cancelledPromoted', { name: promoted }) : t('event.cancelled2'))
      } catch {
        toast(t('ui.error'))
      } finally {
        setBusy(false)
      }
    }
    const note =
      my.state === 'pending'
        ? t('event.my.pending', { n: event.host.responseMinutes ?? 60 })
        : my.state === 'wait'
          ? t('event.my.wait', { n: my.waitlistPosition || 1 })
          : my.paymentState === 'receipt'
            ? t('event.my.receipt')
            : my.paymentState === 'none' && my.amountVnd > 0 && my.paymentMethod !== 'cash'
              ? t('event.my.owes')
              : t('event.my.going')
    const showTicket = () =>
      sheet.open(
        (close) => (
          <TicketCard
            ticket={{ ...my, token: my.ticketToken, event }}
            onChanged={() => void router.invalidate()}
          >
            <button type="button" className="btn wide" onClick={close}>
              {t('ui.close')}
            </button>
          </TicketCard>
        ),
        t('label.viewTicket'),
      )
    return (
      <div className="cta">
        <p>
          <StatusTag
            my={{
              state: my.state,
              paymentState: my.paymentState,
              waitlistPosition: my.waitlistPosition || undefined,
            }}
          />{' '}
          <span className="muted sm">{note}</span>
        </p>
        <div className="row">
          {my.state === 'going' && (
            <button type="button" className="btn" onClick={showTicket}>
              <Icon name="ticket" />
              {t('label.viewTicket')}
            </button>
          )}
          {my.state === 'going' && signedIn && (
            <button
              type="button"
              className="btn line"
              onClick={async () => {
                try {
                  const { id } = await openChat({ data: { kind: 'event', slug: event.slug } })
                  await router.navigate({ to: '/chat/$id', params: { id } })
                } catch {
                  toast(t('chat.errorStart'))
                }
              }}
            >
              <Icon name="messages" />
              {t('label.eventChat')}
            </button>
          )}
          <button type="button" className="btn line" disabled={busy} onClick={cancel}>
            {my.state === 'wait'
              ? t('event.leaveWaitlist')
              : my.state === 'pending'
                ? t('event.withdraw')
                : t('label.cancelRegistration')}
          </button>
        </div>
      </div>
    )
  }

  const full = event.capacity !== null && event.taken >= event.capacity
  const label = full
    ? event.waitlistEnabled
      ? t('label.joinWaitlist')
      : t('status.full')
    : event.requiresApproval
      ? t('reg.requestToJoin')
      : signedIn
        ? t('label.register')
        : t('event.registerNoAccount')
  return (
    <div className="cta">
      <p>
        <b>{price}</b> <span className="muted sm">· {t('event.noApp')}</span>
      </p>
      {fits(event.pageTo, event.myPage) === false && (
        <p className="warnline">
          <Icon name="eye-off" />
          {t('event.spoilerWarn', { to: event.pageTo ?? 0, page: event.myPage ?? 0 })}
        </p>
      )}
      <button
        type="button"
        className={`btn wide ${full ? 'line' : ''}`}
        disabled={full && !event.waitlistEnabled}
        onClick={onRegister}
      >
        <Icon name={full ? 'list' : 'ticket'} />
        {label}
      </button>
    </div>
  )
}

/** Stars, quick phrases and a few words, from someone who checked in to a past session. */
function FeedbackForm({ eventId }: { eventId: string }) {
  const { t } = useI18n()
  const router = useRouter()
  const toast = useToast()
  const [stars, setStars] = useState(5)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const chips = [
    t('event.review.chip1'),
    t('event.review.chip2'),
    t('event.review.chip3'),
    t('event.review.chip4'),
  ]
  async function send(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const { points } = await submitFeedback({
        data: { eventId, stars, body: text.trim() || t('event.review.default') },
      })
      toast(points ? t('event.review.sent', { n: points }) : t('event.review.sentPlain'))
      await router.invalidate()
    } catch {
      toast(t('ui.error'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Form className="card" onSubmit={send}>
      <StarPicker name="stars" value={stars} onChange={setStars} />
      <textarea
        className="in"
        value={text}
        maxLength={1000}
        aria-label={t('event.review.placeholder')}
        placeholder={t('event.review.placeholder')}
        onChange={(e) => setText(e.target.value)}
      />
      <p className="chips mini">
        {chips.map((chip) => (
          <button
            key={chip}
            type="button"
            className="chip"
            onClick={() => setText((value) => (value.trim() ? `${value.trim()}. ${chip}` : chip))}
          >
            {chip}
          </button>
        ))}
      </p>
      <button type="submit" className="btn wide" disabled={busy}>
        {t('event.review.send')}
      </button>
    </Form>
  )
}
