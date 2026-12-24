import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { TicketCard } from '#/components/ticket-card'
import { Empty, Icon, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { getTicket } from '#/server/event-page'
import { cancelRegistration } from '#/server/events'

export const Route = createFileRoute('/t/$token')({
  loader: ({ params }) => getTicket({ data: { token: params.token } }),
  // Always fresh: the status changes when the host approves or someone cancels.
  staleTime: 0,
  // A ticket link is a secret: keep it out of search engines and referrers.
  head: () => ({
    meta: [
      { name: 'robots', content: 'noindex' },
      { name: 'referrer', content: 'no-referrer' },
    ],
  }),
  component: TicketPage,
})

/**
 * A ticket opened from its secret link (the one emailed to a guest without an account):
 * the QR to show at the door, the session, the status, and the ways out of it.
 */
function TicketPage() {
  const ticket = Route.useLoaderData()
  const { t } = useI18n()
  const router = useRouter()
  const toast = useToast()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!ticket) {
    return (
      <AppFrame title={t('ticket.title')} back noAd>
        <Empty
          icon="ticket"
          action={
            <Link to="/discover" className="btn">
              {t('event.browse')}
            </Link>
          }
        >
          {t('ticket.notFound')}
        </Empty>
      </AppFrame>
    )
  }

  const open = ticket.state !== null && !ticket.event.ended && ticket.event.status === 'published'
  async function cancel() {
    if (!ticket) return
    setBusy(true)
    try {
      await cancelRegistration({ data: { token: ticket.token } })
      toast(t('event.cancelled2'))
      setConfirming(false)
      await router.invalidate()
    } catch {
      toast(t('ui.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppFrame title={t('ticket.title')} back noAd>
      {ticket.event.status === 'cancelled' && (
        <p className="warnline">
          <Icon name="alert-triangle" />
          {t('event.cancelledLine')}
        </p>
      )}
      <TicketCard ticket={ticket} onChanged={() => void router.invalidate()}>
        {ticket.event.onlineUrl && (
          <a
            className="btn wide"
            href={ticket.event.onlineUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="video" />
            {t('ticket.join')}
          </a>
        )}
        <Link to="/e/$slug" params={{ slug: ticket.event.slug }} className="btn line wide">
          <Icon name="calendar-event" />
          {t('ticket.eventPage')}
        </Link>
        {open &&
          (confirming ? (
            <div className="row c">
              <button type="button" className="btn danger" disabled={busy} onClick={cancel}>
                {ticket.state === 'wait'
                  ? t('event.leaveWaitlist')
                  : ticket.state === 'pending'
                    ? t('event.withdraw')
                    : t('ticket.cancelYes')}
              </button>
              <button type="button" className="btn line" onClick={() => setConfirming(false)}>
                {t('ticket.keep')}
              </button>
            </div>
          ) : (
            <button type="button" className="btn line wide" onClick={() => setConfirming(true)}>
              {ticket.state === 'wait'
                ? t('event.leaveWaitlist')
                : ticket.state === 'pending'
                  ? t('event.withdraw')
                  : t('label.cancelRegistration')}
            </button>
          ))}
        {ticket.guest && <p className="muted sm">{t('ticket.private')}</p>}
      </TicketCard>
    </AppFrame>
  )
}
