import { createFileRoute } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { Empty } from '#/components/ui'
import { useI18n } from '#/i18n'

export const Route = createFileRoute('/ch/$id')({ component: ChallengePage })

/**
 * TODO(challenge): the reference's challenge page (V.ch, lines 993-1007): cloth band with
 * the kind's icon, title, club, joined count and days left; the viewer's progress card
 * or the Join call; how it works; the leaderboard (rows past FREE_LEADERBOARD_ROWS.challenge
 * blurred without Supporter, with <Upsell>).
 */
function ChallengePage() {
  const { t } = useI18n()
  return (
    <AppFrame back="/discover?tab=challenges" tab="discover" noAd>
      <Empty icon="trophy">{t('ui.comingSoon')}</Empty>
    </AppFrame>
  )
}
