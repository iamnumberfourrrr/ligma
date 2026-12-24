import { useState } from 'react'
import { Avatar, Form, Icon, StatusTag, Tag, useCopy, useSheet, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { guestState, hasRoom } from '#/lib/events'
import { ago, hm, money, shortDate } from '#/lib/format'
import {
  GUEST_FILTERS,
  type GuestFilter,
  guestsCsv,
  MAX_INVITES_PER_EVENT,
  matchesFilter,
} from '#/lib/manage'
import {
  decideGuest,
  inviteGuest,
  type ManageData,
  type ManageGuest,
  reviewReceipt,
  setCheckIn,
} from '#/server/manage'
import { SOURCE_KEYS, type TabProps, useRun } from './shared'

const FILTER_LABEL = {
  all: 'ui.all',
  going: 'status.confirmed',
  pending: 'status.pending',
  wait: 'status.waitlist',
  receipt: 'status.paymentCheck',
  in: 'status.checkedIn',
} as const

const flags = (guest: ManageGuest) => ({ ...guest, checkedIn: Boolean(guest.checkedInAt) })

export function Guests({
  data,
  filter,
  onFilter,
}: TabProps & { filter: GuestFilter; onFilter: (filter: GuestFilter) => void }) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const copy = useCopy()
  const sheet = useSheet()
  const { busy, run } = useRun()
  const { event, guests, tickets } = data
  const open = !event.cancelled
  const list = guests.filter((guest) => matchesFilter(flags(guest), filter))
  const waiting = guests.filter((guest) => guest.status === 'waitlisted')
  const full = !hasRoom(event.capacity, event.taken)
  const ticketOf = (guest: ManageGuest) =>
    tickets.find((ticket) => ticket.id === guest.ticketTypeId) ?? tickets[0]
  const sourceName = (source: string | null) => {
    const key = SOURCE_KEYS[source || 'link']
    return key ? t(key) : (source ?? '')
  }

  const decide = async (guest: ManageGuest, action: 'approve' | 'decline' | 'moveUp') => {
    const done = await run(`${action}:${guest.id}`, () =>
      decideGuest({ data: { eventId: event.id, registrationId: guest.id, action } }),
    )
    if (!done) return
    if (done.result === 'declined') toast(t('manage.g.declined'))
    else if (done.result === 'waitlisted') toast(t('manage.g.toWaitlist'))
    else if (done.result === 'full') toast(t('manage.g.full'))
    else {
      toast(t(action === 'moveUp' ? 'manage.g.movedUp' : 'manage.g.approved', { name: done.name }))
    }
  }

  const copyCsv = () =>
    copy(
      guestsCsv(
        t('manage.g.csvHeader').split(','),
        guests.map((guest) => [
          guest.name,
          guestState(guest) ?? '',
          ticketOf(guest)?.name ?? '',
          guest.quantity,
          guest.paymentMethod === 'cash' && guest.paymentState === 'none'
            ? 'cash'
            : guest.paymentState,
          sourceName(guest.source),
        ]),
      ),
      t('manage.g.csvCopied'),
    )

  return (
    <>
      <div className="row">
        {open && !event.ended && (
          <button
            type="button"
            className="btn s"
            onClick={() =>
              sheet.open(
                (close) => <InviteSheet data={data} onDone={close} />,
                t('manage.iv.title'),
              )
            }
          >
            <Icon name="user-plus" />
            {t('manage.g.invite')}
          </button>
        )}
        <button type="button" className="btn s line" onClick={copyCsv}>
          <Icon name="copy" />
          {t('manage.g.copyCsv')}
        </button>
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot scroll sideways as a flex row in Safari. */}
      <div className="chips" role="group" aria-label={t('manage.g.filters')}>
        {GUEST_FILTERS.map((id) => (
          <button
            key={id}
            type="button"
            className="chip"
            aria-pressed={filter === id}
            onClick={() => onFilter(id)}
          >
            {t(FILTER_LABEL[id])}{' '}
            <b>{guests.filter((guest) => matchesFilter(flags(guest), id)).length}</b>
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="muted">{t('manage.g.nobody')}</p>
      ) : (
        list.map((guest) => {
          const ticket = ticketOf(guest)
          const state = guestState(guest) ?? 'going'
          const here = state === 'in'
          return (
            <div className="li gl" key={guest.id}>
              <Avatar name={guest.name} hue={guest.hue} image={guest.image} />
              <div className="grow">
                <b>{guest.name}</b>
                {event.book && guest.page != null && (
                  <span className="muted sm"> {t('manage.g.page', { n: guest.page })}</span>
                )}
                <p className="muted sm">
                  {ticket?.name ?? t('manage.g.ticketFallback')}
                  {guest.quantity > 1 ? ` ×${guest.quantity}` : ''} · {sourceName(guest.source)} ·{' '}
                  {ago(guest.createdAt, locale)}
                </p>
                <p className="tags">
                  <StatusTag
                    my={{
                      state,
                      paymentState: guest.paymentState,
                      waitlistPosition: waiting.indexOf(guest) + 1,
                    }}
                  />
                  {guest.paymentMethod === 'cash' && guest.paymentState === 'none' && (
                    <Tag>{t('manage.g.cash')}</Tag>
                  )}
                  {guest.paymentState === 'ok' && guest.amountVnd > 0 && (
                    <Tag tone="ok">{t('manage.g.paid')}</Tag>
                  )}
                </p>
              </div>
              <div className="acts">
                {open && state === 'pending' && (
                  <>
                    <button
                      type="button"
                      className="btn s"
                      disabled={busy !== null}
                      onClick={() => decide(guest, 'approve')}
                    >
                      {t('manage.g.approve')}
                    </button>
                    <button
                      type="button"
                      className="ib"
                      disabled={busy !== null}
                      aria-label={t('manage.g.declineOf', { name: guest.name })}
                      title={t('manage.g.decline')}
                      onClick={() => decide(guest, 'decline')}
                    >
                      <Icon name="x" />
                    </button>
                  </>
                )}
                {open && state === 'wait' && (
                  <button
                    type="button"
                    className="btn s line"
                    disabled={busy !== null || full}
                    onClick={() => decide(guest, 'moveUp')}
                  >
                    {t('manage.g.moveUp')}
                  </button>
                )}
                {guest.paymentState === 'receipt' && (
                  <button
                    type="button"
                    className="btn s line"
                    onClick={() =>
                      sheet.open(
                        (close) => <ReceiptSheet data={data} guest={guest} onDone={close} />,
                        t('manage.rc.title'),
                      )
                    }
                  >
                    <Icon name="receipt" />
                    {t('manage.g.receipt')}
                  </button>
                )}
                {open && (state === 'going' || here) && (
                  <button
                    type="button"
                    className={here ? 'ib on' : 'ib'}
                    disabled={busy !== null}
                    aria-pressed={here}
                    aria-label={t('manage.g.checkInOf', { name: guest.name })}
                    onClick={() =>
                      run(`ck:${guest.id}`, () =>
                        setCheckIn({
                          data: { eventId: event.id, registrationId: guest.id, checkedIn: !here },
                        }),
                      )
                    }
                  >
                    <Icon name={here ? 'circle-check' : 'circle'} />
                  </button>
                )}
              </div>
            </div>
          )
        })
      )}
      {full && waiting.length > 0 && event.waitlistEnabled && (
        <p className="muted sm">{t('manage.g.fullNote')}</p>
      )}
    </>
  )
}

/** The uploaded transfer receipt with what the guest owes, and the host's two answers. */
function ReceiptSheet({
  data,
  guest,
  onDone,
}: {
  data: ManageData
  guest: ManageGuest
  onDone: () => void
}) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const { busy, run } = useRun()
  const [image, setImage] = useState<'loading' | 'shown' | 'failed'>(
    guest.hasReceipt ? 'loading' : 'failed',
  )
  const eventId = data.event.id
  const ticket = data.tickets.find((item) => item.id === guest.ticketTypeId) ?? data.tickets[0]

  const src = `/api/receipt?${new URLSearchParams({ event: eventId, guest: guest.id })}`

  const answer = async (received: boolean) => {
    const done = await run(received ? 'ok' : 'bad', () =>
      reviewReceipt({ data: { eventId, registrationId: guest.id, received } }),
    )
    if (!done) return
    onDone()
    toast(received ? t('manage.rc.confirmed') : t('manage.rc.asked', { name: done.name }))
  }

  return (
    <>
      <h2 className="sht">{t('manage.rc.title')}</h2>
      <div className="rcpt">
        {image === 'loading' && (
          <p className="muted sm" role="status">
            {t('manage.rc.loading')}
          </p>
        )}
        {image === 'failed' ? (
          <p className="muted sm">{t('manage.rc.noImage')}</p>
        ) : (
          <a href={src} target="_blank" rel="noreferrer">
            <img
              className="rcimg"
              src={src}
              alt={t('manage.rc.alt', { name: guest.name })}
              onLoad={() => setImage('shown')}
              onError={() => setImage('failed')}
            />
          </a>
        )}
        <b className="big">{money(guest.amountVnd, locale)}</b>
        <dl>
          <dt>{t('manage.rc.from')}</dt>
          <dd>{guest.name}</dd>
          <dt>{t('manage.rc.ticket')}</dt>
          <dd>
            {ticket?.name ?? t('manage.g.ticketFallback')}
            {guest.quantity > 1 ? ` ×${guest.quantity}` : ''}
            {guest.code ? (
              <>
                {' · '}
                <code>{guest.code}</code>
              </>
            ) : null}
          </dd>
          <dt>{t('manage.rc.time')}</dt>
          <dd>
            {shortDate(guest.createdAt, locale)} {hm(guest.createdAt)}
          </dd>
        </dl>
      </div>
      <button
        type="button"
        className="btn wide"
        disabled={busy !== null}
        onClick={() => answer(true)}
      >
        <Icon name="check" />
        {t('manage.rc.received')}
      </button>
      <button
        type="button"
        className="btn line wide"
        disabled={busy !== null}
        onClick={() => answer(false)}
      >
        {t('manage.rc.recheck')}
      </button>
    </>
  )
}

function InviteSheet({ data, onDone }: { data: ManageData; onDone: () => void }) {
  const { t } = useI18n()
  const toast = useToast()
  const { busy, run } = useRun()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')

  const submit = async () => {
    setError('')
    const done = await run('invite', () =>
      inviteGuest({ data: { eventId: data.event.id, name, email } }),
    )
    if (!done) return
    if (done.ok) {
      onDone()
      toast(t('manage.iv.sent', { email: email.trim() }))
    } else setError(t(`manage.iv.${done.reason}`, { n: MAX_INVITES_PER_EVENT }))
  }

  return (
    <>
      <h2 className="sht">{t('manage.iv.title')}</h2>
      <Form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <label className="f">
          {t('manage.iv.name')}
          <input
            className="in"
            name="name"
            required
            maxLength={80}
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="f">
          Email
          <input
            className="in"
            name="email"
            type="email"
            required
            maxLength={254}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby="iv-note"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <p
          id="iv-note"
          className={error ? 'sm err' : 'muted sm'}
          role={error ? 'alert' : undefined}
        >
          {error || t('manage.iv.hint')}
        </p>
        <button type="submit" className="btn wide" disabled={busy !== null}>
          <Icon name="send" />
          {busy ? t('manage.iv.sending') : t('manage.iv.send')}
        </button>
      </Form>
    </>
  )
}
