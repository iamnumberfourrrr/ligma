import { createFileRoute } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { Empty } from '#/components/ui'
import { useI18n } from '#/i18n'

export const Route = createFileRoute('/create/swap')({ component: NewSwap })

/**
 * TODO(create): the reference's listing form (createSwap, lines 1118-1130): preview, book, lend / swap / give, condition, city, hand-over session, note. Accepts ?book=<slug> to preselect.
 */
function NewSwap() {
  const { t } = useI18n()
  return (
    <AppFrame title={t('swap.create')} back="/create" tab="create" noAd>
      <Empty icon="arrows-exchange">{t('ui.comingSoon')}</Empty>
    </AppFrame>
  )
}
