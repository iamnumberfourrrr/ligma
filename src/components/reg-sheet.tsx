import { Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { usePaymentInfo, VietQrPanel } from '#/components/pay-panel'
import { EventCover, Icon, type IconName, QR, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { calendarUrl, fits } from '#/lib/events'
import { hm, money, shortDate } from '#/lib/format'
import { clampQuantity, orderTotal } from '#/lib/registration'
import { openChat } from '#/server/chat'
import { checkDiscountCode, setClubFollowed } from '#/server/event-page'
import { type EventDetail, type RegisterResult, registerForEvent } from '#/server/events'
import { setShelf } from '#/server/shelf'

type Step = 'info' | 'ticket' | 'pay' | 'done'

/**
 * The registration flow in a sheet: who you are (signed out only), which ticket and how
 * many, how you pay, and what happened. Render it inside <Sheet> so its state lives as
 * long as the sheet is open.
 */
export function RegSheet({
  event,
  signedIn,
  userName,
  source,
  onClose,
}: {
  event: EventDetail
  signedIn: boolean
  userName: string
  source: string | undefined
  onClose: () => void
}) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const router = useRouter()
  const [step, setStep] = useState<Step>(signedIn ? 'ticket' : 'info')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [ticketId, setTicketId] = useState(event.tickets[0]?.id ?? null)
  const [quantity, setQuantity] = useState(1)
  const [code, setCode] = useState('')
  const [codeOk, setCodeOk] = useState<{ code: string; percent: number } | null>(null)
  const [method, setMethod] = useState<'qr' | 'cash'>('qr')
  const [receipt, setReceipt] = useState<{ key: string; name: string } | null>(null)
  const [result, setResult] = useState<RegisterResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [following, setFollowing] = useState(event.club?.following ?? false)

  const ticket = event.tickets.find((item) => item.id === ticketId) ??
    event.tickets[0] ?? { id: null, name: '', priceVnd: event.priceVnd, groupSize: 1 }
  const order = orderTotal({
    priceVnd: ticket.priceVnd,
    groupSize: ticket.groupSize,
    quantity,
    discountPercent: codeOk?.percent,
  })
  const full = event.capacity !== null && event.taken + order.seats > event.capacity
  const payInfo = usePaymentInfo(event.id, step === 'pay')
  const spoiler = fits(event.pageTo, event.myPage) === false

  async function finish(withPayment: boolean) {
    setBusy(true)
    try {
      const done = await registerForEvent({
        data: {
          eventId: event.id,
          ticketTypeId: ticket.id,
          quantity: order.quantity,
          code: codeOk?.code ?? null,
          method: withPayment ? method : null,
          receiptKey: withPayment && method === 'qr' ? (receipt?.key ?? null) : null,
          guest: signedIn ? null : { name, email },
          source,
        },
      })
      setResult(done)
      setStep('done')
      void router.invalidate()
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      toast(
        t(
          reason.includes('ALREADY_REGISTERED')
            ? 'event.reg.errorAlready'
            : reason.includes('EVENT_FULL')
              ? 'event.reg.errorFull'
              : reason.includes('RATE_LIMITED')
                ? 'event.reg.errorLimit'
                : reason.includes('EVENT_ENDED') || reason.includes('EVENT_NOT_OPEN')
                  ? 'event.reg.errorClosed'
                  : 'reg.error',
        ),
      )
      void router.invalidate()
    } finally {
      setBusy(false)
    }
  }

  function next() {
    if (full || event.requiresApproval || order.total <= 0) return finish(false)
    setStep('pay')
  }

  async function applyCode() {
    const value = code.trim().toUpperCase()
    setCode(value)
    if (!value) return setCodeOk(null)
    try {
      const found = await checkDiscountCode({ data: { eventId: event.id, code: value } })
      setCodeOk(found)
      toast(found ? t('event.reg.codeApplied', { n: found.percent }) : t('event.reg.codeInvalid'))
    } catch {
      toast(t('ui.error'))
    }
  }

  const head = (
    <div className="shead">
      <EventCover event={event} size="xs" />
      <div>
        <b>{event.title}</b>
        <p className="muted sm">
          {shortDate(event.startsAt, locale, event.timezone)} · {hm(event.startsAt, event.timezone)}
          {event.locationName ? ` · ${event.locationName}` : ''}
        </p>
      </div>
    </div>
  )

  if (step === 'info') {
    return (
      <>
        {head}
        <h2 className="sht">{t('event.reg.yourDetails')}</h2>
        <p className="muted sm">{t('event.reg.detailsHint')}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setName(name.trim())
            setEmail(email.trim())
            setStep('ticket')
          }}
        >
          <label className="f">
            {t('event.reg.name')}
            <input
              className="in"
              name="name"
              required
              minLength={2}
              maxLength={80}
              autoComplete="name"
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
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <button type="submit" className="btn wide">
            {t('ui.continue')}
          </button>
        </form>
        <p className="sm center">
          {t('event.reg.haveAccount')}{' '}
          <Link to="/signin" search={{ redirect: `/e/${event.slug}` }} onClick={onClose}>
            {t('nav.signIn')}
          </Link>
        </p>
      </>
    )
  }

  if (step === 'ticket') {
    const label = full
      ? t('label.joinWaitlist')
      : event.requiresApproval
        ? t('event.reg.sendRequest')
        : order.total > 0
          ? t('event.reg.toPayment')
          : t('event.reg.confirm')
    return (
      <>
        {head}
        {full && (
          <p className="note">
            <Icon name="list" /> {t('event.reg.fullNote', { n: event.waitlisted + 1 })}
          </p>
        )}
        {event.requiresApproval && (
          <p className="note">
            <Icon name="user-check" /> {t('event.reg.approvalNote')}
          </p>
        )}
        {spoiler && (
          <p className="warnline">
            <Icon name="eye-off" />
            {t('event.reg.spoiler', { to: event.pageTo ?? 0, page: event.myPage ?? 0 })}
          </p>
        )}
        <p className="f">{t('event.reg.ticket')}</p>
        {event.tickets.map((item) => (
          <button
            key={item.id}
            type="button"
            className="opt2"
            aria-pressed={item.id === ticket.id}
            onClick={() => {
              setTicketId(item.id)
              setQuantity(1)
            }}
          >
            <span className="grow">
              <b>{item.name}</b>
              {item.groupSize > 1 && (
                <span className="muted sm"> · {t('event.reg.people', { n: item.groupSize })}</span>
              )}
            </span>
            <b>{money(item.priceVnd, locale)}</b>
          </button>
        ))}
        {ticket.groupSize <= 1 && (
          <div className="sw">
            <b>{t('event.reg.quantity')}</b>
            <div className="step">
              <button
                type="button"
                className="ib"
                aria-label={t('event.reg.less')}
                disabled={quantity <= 1}
                onClick={() => setQuantity(clampQuantity(quantity - 1))}
              >
                <Icon name="minus" />
              </button>
              <b aria-live="polite">{quantity}</b>
              <button
                type="button"
                className="ib"
                aria-label={t('event.reg.more')}
                disabled={quantity >= 4}
                onClick={() => setQuantity(clampQuantity(quantity + 1))}
              >
                <Icon name="plus" />
              </button>
            </div>
          </div>
        )}
        {ticket.priceVnd > 0 && (
          <>
            <div className="codebox">
              <input
                className="in"
                placeholder={t('event.reg.code')}
                aria-label={t('event.reg.code')}
                value={code}
                maxLength={24}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void applyCode()
                }}
              />
              <button type="button" className="btn s line" onClick={applyCode}>
                {t('event.reg.apply')}
              </button>
            </div>
            <dl className="sum">
              <dt>{t('event.reg.subtotal')}</dt>
              <dd>{money(order.subtotal, locale)}</dd>
              {codeOk && order.discount > 0 && (
                <>
                  <dt>
                    {codeOk.code} (−{codeOk.percent}%)
                  </dt>
                  <dd>−{money(order.discount, locale)}</dd>
                </>
              )}
              <dt>
                <b>{t('event.reg.total')}</b>
              </dt>
              <dd>
                <b>{money(order.total, locale)}</b>
              </dd>
            </dl>
          </>
        )}
        <button type="button" className="btn wide" disabled={busy} onClick={next}>
          {busy ? t('reg.working') : label}
        </button>
      </>
    )
  }

  if (step === 'pay') {
    return (
      <>
        {head}
        <h2 className="sht">
          {t('event.pay.title')} · {money(order.total, locale)}
        </h2>
        <button
          type="button"
          className="opt2"
          aria-pressed={method === 'qr'}
          onClick={() => setMethod('qr')}
        >
          <Icon name="qrcode" />
          <span className="grow">
            <b>{t('event.pay.vietqr')}</b>
            <span className="muted sm"> · {t('event.pay.thenReceipt')}</span>
          </span>
        </button>
        <button
          type="button"
          className="opt2"
          aria-pressed={method === 'cash'}
          onClick={() => setMethod('cash')}
        >
          <Icon name="cash" />
          <span className="grow">
            <b>{t('event.pay.cash')}</b>
          </span>
        </button>
        <button type="button" className="opt2" disabled>
          <Icon name="credit-card" />
          <span className="grow">
            <b>{t('event.pay.card')}</b>
            <span className="muted sm"> · {t('event.pay.soon')}</span>
          </span>
        </button>
        {method === 'qr' && (
          <VietQrPanel
            info={payInfo}
            amountVnd={order.total}
            eventSlug={event.slug}
            payerName={signedIn ? userName : name}
            receiptName={receipt?.name ?? null}
            onReceipt={(key, fileName) => setReceipt({ key, name: fileName })}
          />
        )}
        <p className="muted sm">{t('event.pay.direct')}</p>
        <button
          type="button"
          className="btn wide"
          disabled={busy}
          onClick={() => {
            if (method === 'qr' && !receipt) return toast(t('event.pay.needReceipt'))
            void finish(true)
          }}
        >
          {busy ? t('reg.working') : t('event.pay.finish')}
        </button>
      </>
    )
  }

  const status = result?.status ?? 'confirmed'
  const minutes = event.host.responseMinutes ?? 60
  // A guest whose email already holds a registration: the link went to that address.
  const emailed = !signedIn && Boolean(result) && !result?.ticketToken
  const message: [IconName, string, string] = emailed
    ? ['mail', t('event.done.checkEmail'), t('event.done.checkEmailHint')]
    : status === 'pending'
      ? ['hourglass', t('event.done.requestSent'), t('event.done.requestHint', { n: minutes })]
      : status === 'waitlisted'
        ? [
            'list',
            t('event.done.waitlist', { n: result?.waitlistPosition || 1 }),
            t('event.done.waitlistHint'),
          ]
        : result?.paymentState === 'receipt'
          ? ['receipt', t('event.done.receiptSent'), t('event.done.receiptHint')]
          : [
              'circle-check',
              t('event.done.in'),
              signedIn ? t('event.done.inHint') : t('event.done.inHintGuest'),
            ]
  return (
    <div className="done">
      <span className="big">
        <Icon name={message[0]} />
      </span>
      <h2>{message[1]}</h2>
      <p className="muted">{message[2]}</p>
      {status === 'confirmed' && result && !emailed && (
        <QR value={result.ticketToken} size={150} label={t('ticket.qrLabel')} />
      )}
      {!signedIn && result && !emailed && (
        <a className="btn line s" href={`/t/${result.ticketToken}`}>
          <Icon name="ticket" />
          {t('event.done.ticketLink')}
        </a>
      )}
      {event.book && signedIn && !event.bookOnShelf && (
        <button
          type="button"
          className="btn line s"
          onClick={() => {
            const bookId = event.book?.id
            if (!bookId) return
            void setShelf({ data: { bookId, status: 'reading' } })
              .then(() => toast(t('event.done.bookAdded')))
              .catch(() => toast(t('ui.error')))
            onClose()
          }}
        >
          <Icon name="books" />
          {t('event.done.addBook', { title: event.book.title })}
        </button>
      )}
      <div className="row c">
        <a
          className="btn line s"
          href={calendarUrl(event)}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="calendar-plus" />
          {t('label.addToCalendar')}
        </a>
        {status === 'confirmed' && signedIn && (
          <button
            type="button"
            className="btn line s"
            onClick={async () => {
              try {
                const { id } = await openChat({ data: { kind: 'event', slug: event.slug } })
                onClose()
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
        {event.club && signedIn && !following && (
          <button
            type="button"
            className="btn line s"
            onClick={async () => {
              if (!event.club) return
              try {
                await setClubFollowed({ data: { clubId: event.club.id, following: true } })
                setFollowing(true)
                void router.invalidate()
              } catch {
                toast(t('ui.error'))
              }
            }}
          >
            <Icon name="calendar-plus" />
            {t('event.done.follow', { name: event.club.name })}
          </button>
        )}
      </div>
      {!signedIn && (
        <p className="note">
          {t('event.done.accountNote')}{' '}
          <Link to="/signin" search={{ redirect: `/e/${event.slug}` }} onClick={onClose}>
            {t('nav.signIn')}
          </Link>
        </p>
      )}
      <button type="button" className="btn wide" onClick={onClose}>
        {t('ui.done')}
      </button>
    </div>
  )
}
