import { createFileRoute } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { Empty } from '#/components/ui'
import { useI18n } from '#/i18n'

export const Route = createFileRoute('/t/$token')({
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
 * TODO(event): a guest's ticket, opened from the link in their email, with no account.
 * Look the registration up by registration.ticket_token and show what the reference's
 * ticket sheet shows (ticketSheet, lines 1459-1466): QR of this page's URL, the short
 * code (ticketCode in src/lib/events.ts), event, time, place, ticket type, status, and
 * for a guest registration the cancel / upload-receipt actions.
 */
function TicketPage() {
  const { t } = useI18n()
  return (
    <AppFrame title={t('ticket.title')} back noAd>
      <Empty icon="ticket">{t('ui.comingSoon')}</Empty>
    </AppFrame>
  )
}
