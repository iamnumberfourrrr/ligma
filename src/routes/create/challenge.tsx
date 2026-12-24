import { createFileRoute } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { Empty } from '#/components/ui'
import { useI18n } from '#/i18n'

export const Route = createFileRoute('/create/challenge')({ component: NewChallenge })

/**
 * TODO(create): the reference's challenge form (createCh, lines 1106-1117): cloth swatches, name, kind (books / streak / finish), target or book, end date, club, description. Redirect signed-out visitors to /signin like /create/club does.
 */
function NewChallenge() {
  const { t } = useI18n()
  return (
    <AppFrame title={t('challenge.create')} back="/create" tab="create" noAd>
      <Empty icon="trophy">{t('ui.comingSoon')}</Empty>
    </AppFrame>
  )
}
