import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame, Missing } from '#/components/app-frame'
import { useLogSheet, useReadingRefresh } from '#/components/log-sheet'
import { ReportButton } from '#/components/report-button'
import { Avatar, Bar, Icon, Section, Upsell, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { CHALLENGE_ICON } from '#/lib/catalog'
import { dmy, num } from '#/lib/format'
import { daysLeft } from '#/lib/reading'
import {
  type ChallengeDetail,
  getChallenge,
  joinChallenge,
  leaveChallenge,
} from '#/server/challenges'

export const Route = createFileRoute('/ch/$id')({
  loader: ({ params }) => getChallenge({ data: { id: params.id } }),
  head: ({ loaderData }) => ({
    meta: loaderData ? [{ title: `${loaderData.title} · Ligma` }] : [],
  }),
  component: ChallengePage,
})

function ChallengePage() {
  const challenge = Route.useLoaderData()
  const { t } = useI18n()
  if (!challenge) {
    return (
      <AppFrame back="/discover?tab=challenges" tab="discover" noAd>
        <Missing>{t('challenge.notFound')}</Missing>
      </AppFrame>
    )
  }
  return <ChallengeView challenge={challenge} />
}

function ChallengeView({ challenge }: { challenge: ChallengeDetail }) {
  const { t, locale } = useI18n()
  const { user } = Route.useRouteContext()
  const router = useRouter()
  const toast = useToast()
  const refresh = useReadingRefresh()
  const log = useLogSheet()
  const [busy, setBusy] = useState(false)
  const unit = t(`challenge.unit.${challenge.kind}`)
  const ended = challenge.endsAt.getTime() < Date.now()

  async function join() {
    if (!user) {
      await router.navigate({ to: '/signin', search: { redirect: `/ch/${challenge.id}` } })
      return
    }
    if (busy) return
    setBusy(true)
    try {
      await joinChallenge({ data: { id: challenge.id } })
      toast(t('challenge.joinedToast'))
      refresh()
    } catch {
      toast(t('ui.error'))
    } finally {
      setBusy(false)
    }
  }
  async function leave() {
    if (busy) return
    setBusy(true)
    try {
      const left = await leaveChallenge({ data: { id: challenge.id } })
      if (!left.ok) toast(t('challenge.leaveDone'))
      refresh()
    } catch {
      toast(t('ui.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppFrame back="/discover?tab=challenges" tab="discover" noAd>
      <div className={`cband c-${challenge.theme}`}>
        <Icon name={CHALLENGE_ICON[challenge.kind]} />
      </div>
      <h1 className="et">{challenge.title}</h1>
      <p className="by">
        {challenge.club && (
          <>
            <Link to="/c/$slug" params={{ slug: challenge.club.slug }}>
              {challenge.club.name}
            </Link>{' '}
            ·{' '}
          </>
        )}
        {t('chcard.joined', { n: num(challenge.participants) })} ·{' '}
        {ended ? t('ui.ended') : t('challenge.daysLeft', { n: daysLeft(challenge.endsAt) })}
      </p>

      {challenge.joined && challenge.myProgress != null ? (
        <div className="card big1">
          <span className="muted sm">{t('challenge.yourProgress')}</span>
          <b className="disp">
            {num(challenge.myProgress)}
            <small>
              /{num(challenge.target)} {unit}
            </small>
          </b>
          <Bar value={challenge.myProgress} max={challenge.target} />
          <div className="row">
            <button type="button" className="btn" onClick={() => log(challenge.book?.id)}>
              <Icon name="plus" />
              {t('ui.logReading')}
            </button>
            <button type="button" className="btn line" disabled={busy} onClick={leave}>
              {t('challenge.leave')}
            </button>
          </div>
        </div>
      ) : ended ? null : (
        <div className="cta">
          <p className="muted sm">{t('challenge.joinNote')}</p>
          <button type="button" className="btn wide" disabled={busy} onClick={join}>
            <Icon name="flag" />
            {t('ui.join')}
          </button>
        </div>
      )}

      <Section title={t('challenge.howItWorks')}>
        {challenge.description && <p className="desc">{challenge.description}</p>}
        <p className="muted sm">{t(`challenge.rule.${challenge.kind}`)}</p>
        <p className="sm">
          {t('challenge.dates')}: {dmy(challenge.startsAt, locale)} –{' '}
          {dmy(challenge.endsAt, locale)}
          {challenge.book && (
            <>
              {' '}
              · {t('challenge.book')}:{' '}
              <Link to="/b/$slug" params={{ slug: challenge.book.slug }}>
                {challenge.book.title}
              </Link>
            </>
          )}
        </p>
        <p className="sm">
          <Icon name="award" /> {t('challenge.reward')}
        </p>
      </Section>

      <Section title={t('noun.leaderboard')}>
        {challenge.leaderboard.length === 0 ? (
          <p className="muted">{t('challenge.noOne')}</p>
        ) : (
          <ol className="lb">
            {challenge.leaderboard.map((row) => (
              <li
                key={row.rank}
                className={`${row.person ? '' : 'blur'} ${row.me ? 'me' : ''}`}
                aria-hidden={row.person ? undefined : true}
              >
                <b className="rk">{row.rank}</b>
                <Avatar
                  name={row.person?.name ?? '· ·'}
                  hue={row.person?.hue ?? 210}
                  image={row.person?.image}
                />
                <span className="grow">{row.person?.name ?? t('challenge.hiddenReader')}</span>
                <b>{num(row.progress)}</b>
              </li>
            ))}
          </ol>
        )}
        {challenge.locked && <Upsell>{t('challenge.upsell')}</Upsell>}
      </Section>
      {user && !challenge.isCreator && (
        <div className="center">
          <ReportButton
            targetType="challenge"
            targetId={challenge.id}
            label={t('challenge.report')}
          />
        </div>
      )}
    </AppFrame>
  )
}
