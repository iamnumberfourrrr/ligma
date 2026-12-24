import { createFileRoute } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { Empty } from '#/components/ui'
import { useI18n } from '#/i18n'

export const Route = createFileRoute('/plans')({ component: Plans })

/**
 * TODO(plans): the reference's plans (V.plans, lines 1331-1344): monthly / yearly switch, the Supporter card, the Pro comparison table. Changing a plan writes user.plan / user.org_plan and calls refreshSession().
 */
function Plans() {
  const { t } = useI18n()
  return (
    <AppFrame title={t('plans.title')} back="/profile" tab="home" noAd>
      <Empty icon="crown">{t('ui.comingSoon')}</Empty>
    </AppFrame>
  )
}
