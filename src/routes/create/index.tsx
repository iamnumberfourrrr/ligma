import { createFileRoute, Link } from '@tanstack/react-router'
import { AppFrame, NeedSignIn } from '#/components/app-frame'
import { Icon, type IconName, Section } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'

export const Route = createFileRoute('/create/')({ component: CreateChooser })

const OPTIONS = [
  {
    to: '/create/event',
    icon: 'calendar-event',
    title: 'create.optEvent',
    hint: 'create.optEventHint',
  },
  { to: '/create/club', icon: 'users-group', title: 'create.optClub', hint: 'create.optClubHint' },
  {
    to: '/create/challenge',
    icon: 'trophy',
    title: 'create.optChallenge',
    hint: 'create.optChallengeHint',
  },
  {
    to: '/create/swap',
    icon: 'arrows-exchange',
    title: 'create.optSwap',
    hint: 'create.optSwapHint',
  },
] as const satisfies readonly { to: string; icon: IconName; title: MessageKey; hint: MessageKey }[]

const TIPS = ['create.tip1', 'create.tip2', 'create.tip3', 'create.tip4'] as const

/** The Create tab: choose what to make. */
function CreateChooser() {
  const { t } = useI18n()
  const { user } = Route.useRouteContext()
  if (!user) {
    return (
      <AppFrame title={t('label.createEvent')} tab="create">
        <NeedSignIn action={t('create.signIn')}>{t('create.signedOut')}</NeedSignIn>
      </AppFrame>
    )
  }
  return (
    <AppFrame title={t('nav.create')} tab="create">
      <h2 className="lead">{t('create.chooserTitle')}</h2>
      <div className="pick">
        {OPTIONS.map((option) => (
          <Link key={option.to} to={option.to} className="card opt">
            <span className="oi">
              <Icon name={option.icon} />
            </span>
            <div>
              <b>{t(option.title)}</b>
              <p className="muted sm">{t(option.hint)}</p>
            </div>
            <Icon name="chevron-right" />
          </Link>
        ))}
      </div>
      <Section title={t('create.tipsTitle')}>
        <ul className="tips">
          {TIPS.map((tip) => (
            <li key={tip}>
              <Icon name="check" />
              {t(tip)}
            </li>
          ))}
        </ul>
      </Section>
    </AppFrame>
  )
}
