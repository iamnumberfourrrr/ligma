import { createFileRoute } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { Empty } from '#/components/ui'
import { useI18n } from '#/i18n'

export const Route = createFileRoute('/features')({ component: Features })

/**
 * TODO(features): the reference's feature map (V.features, lines 1355-1405): groups of rows, each linking to the screen that shows the feature, with a source tag.
 */
function Features() {
  const { t } = useI18n()
  return (
    <AppFrame title={t('features.title')} back="/" tab="home" noAd>
      <Empty icon="list-details">{t('ui.comingSoon')}</Empty>
    </AppFrame>
  )
}
