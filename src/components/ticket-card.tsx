import { type ReactNode, useState } from 'react'
import { usePaymentInfo, VietQrPanel } from '#/components/pay-panel'
import { Icon, QR, StatusTag, Tag, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { calendarUrl, type GuestState, ticketCode } from '#/lib/events'
import { fullDate, hm } from '#/lib/format'
import type { PaymentState } from '#/lib/view-models'
import { submitReceipt } from '#/server/event-page'

export type TicketData = {
  token: string
  /** Null once cancelled. */
  state: GuestState | null
  paymentState: PaymentState
  paymentMethod: 'qr' | 'cash' | null
  amountVnd: number
  quantity: number
  ticketName: string | null
  name: string
  waitlistPosition: number
  event: {
    id: string
    slug: string
    title: string
    startsAt: Date
    endsAt: Date | null
    timezone: string
    locationName: string | null
    locationAddress: string | null
  }
}

/**
 * A ticket: the QR of its secret token to show at the door, the short code under it, the
 * session, who it is for and its status. A confirmed ticket that still owes the host
 * (approved or moved up after registering) can pay by transfer here.
 */
export function TicketCard({
  ticket,
  onChanged,
  children,
}: {
  ticket: TicketData
  /** Called after a receipt was sent, to reload. */
  onChanged?: () => void
  /** The actions under the ticket: close, cancel. */
  children?: ReactNode
}) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const { event } = ticket
  const owes =
    ticket.state === 'going' &&
    ticket.paymentState === 'none' &&
    ticket.amountVnd > 0 &&
    ticket.paymentMethod !== 'cash'
  const [paying, setPaying] = useState(false)
  const [sent, setSent] = useState(false)
  const payInfo = usePaymentInfo(event.id, paying)
  const paymentState = sent ? 'receipt' : ticket.paymentState
  return (
    <div className="tix">
      {ticket.state === 'going' || ticket.state === 'in' ? (
        <>
          <p className="muted sm">{t('ticket.show')}</p>
          <QR value={ticket.token} size={210} label={t('ticket.qrLabel')} />
        </>
      ) : (
        <p className="muted sm">
          {t(
            ticket.state === 'pending'
              ? 'ticket.pendingNote'
              : ticket.state === 'wait'
                ? 'ticket.waitNote'
                : 'ticket.cancelledNote',
          )}
        </p>
      )}
      <b className="code">{ticketCode(ticket.token)}</b>
      <h2>{event.title}</h2>
      <p>
        {fullDate(event.startsAt, locale, event.timezone)} · {hm(event.startsAt, event.timezone)}
        {event.endsAt ? `–${hm(event.endsAt, event.timezone)}` : ''}
      </p>
      <p className="muted">
        {[event.locationName, event.locationAddress].filter(Boolean).join(', ')}
      </p>
      <p className="tags c">
        <Tag>{ticket.name}</Tag>
        {ticket.ticketName && (
          <Tag>
            {ticket.ticketName}
            {ticket.quantity > 1 ? ` ×${ticket.quantity}` : ''}
          </Tag>
        )}
        {ticket.state ? (
          <StatusTag
            my={{
              state: ticket.state,
              paymentState,
              waitlistPosition: ticket.waitlistPosition || undefined,
            }}
          />
        ) : (
          <Tag tone="hot">{t('status.cancelled')}</Tag>
        )}
      </p>
      {owes &&
        !sent &&
        (paying ? (
          <div style={{ width: '100%', textAlign: 'left' }}>
            <VietQrPanel
              info={payInfo}
              amountVnd={ticket.amountVnd}
              eventSlug={event.slug}
              payerName={ticket.name}
              receiptName={null}
              onReceipt={async (key) => {
                try {
                  const { ok } = await submitReceipt({
                    data: { token: ticket.token, receiptKey: key },
                  })
                  if (!ok) throw new Error('NOT_SENT')
                  setSent(true)
                  toast(t('ticket.receiptSent'))
                  onChanged?.()
                } catch {
                  toast(t('ui.error'))
                }
              }}
            />
          </div>
        ) : (
          <button type="button" className="btn wide" onClick={() => setPaying(true)}>
            <Icon name="qrcode" />
            {t('ticket.payNow')}
          </button>
        ))}
      <a
        className="btn line wide"
        href={calendarUrl(event)}
        target="_blank"
        rel="noopener noreferrer"
      >
        <Icon name="calendar-plus" />
        {t('label.addToCalendar')}
      </a>
      {children}
    </div>
  )
}
