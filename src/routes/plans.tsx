import { createFileRoute, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { Icon, Seg, Tag, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { clearAppContext } from '#/lib/app-context'
import { num } from '#/lib/format'
import { blastQuota, clubAdminLimit, isPro, isSupporter, PLAN_PRICES } from '#/lib/plans'
import { togglePlan } from '#/server/plans'

export const Route = createFileRoute('/plans')({ component: Plans })

const PERKS = ['plans.sup1', 'plans.sup2', 'plans.sup3', 'plans.sup4'] as const

/** Free and Pro side by side. `true` / `false` draw a tick or a dash. */
const ROWS: readonly { label: MessageKey; free: string | boolean; pro: string | boolean }[] = [
  { label: 'plans.rowSessions', free: 'plans.unlimited', pro: 'plans.unlimited' },
  { label: 'plans.rowFee', free: '5%', pro: '0%' },
  { label: 'plans.rowDirect', free: '0%', pro: '0%' },
  // The limits the server enforces, so the table cannot drift from them.
  {
    label: 'plans.rowSends',
    free: num(blastQuota({ orgPlan: 'free' })),
    pro: num(blastQuota({ orgPlan: 'pro' })),
  },
  {
    label: 'plans.rowAdmins',
    free: String(clubAdminLimit({ orgPlan: 'free' })),
    pro: String(clubAdminLimit({ orgPlan: 'pro' })),
  },
  { label: 'plans.rowApi', free: false, pro: true },
  { label: 'plans.rowUrl', free: false, pro: true },
]

function Plans() {
  const { t } = useI18n()
  const router = useRouter()
  const toast = useToast()
  const { user } = Route.useRouteContext()
  const [period, setPeriod] = useState<'monthly' | 'yearly'>('monthly')
  const [busy, setBusy] = useState<'supporter' | 'pro' | null>(null)
  const yearly = period === 'yearly'
  const supporter = isSupporter(user)
  const pro = isPro(user)

  async function change(kind: 'supporter' | 'pro') {
    if (!user) {
      void router.navigate({ to: '/signin', search: { redirect: '/plans' } })
      return
    }
    setBusy(kind)
    try {
      await togglePlan({ data: { kind } })
      // The plan is part of the root context (it hides the banner), so read it again.
      clearAppContext()
      await router.invalidate()
      toast(t('plans.updated'))
    } catch (error) {
      const limited = error instanceof Error && error.message.includes('RATE_LIMITED')
      toast(t(limited ? 'plans.slowDown' : 'plans.failed'))
    } finally {
      setBusy(null)
    }
  }

  const cell = (value: string | boolean) =>
    typeof value === 'boolean' ? (
      value ? (
        <Icon name="check" label={t('plans.included')} />
      ) : (
        <span role="img" aria-label={t('plans.notIncluded')}>
          —
        </span>
      )
    ) : value.startsWith('plans.') ? (
      t(value as MessageKey)
    ) : (
      value
    )

  return (
    <AppFrame title={t('plans.title')} back="/profile" tab="home" noAd>
      <p className="muted">{t('plans.lead')}</p>
      <Seg
        wide
        label={t('plans.billing')}
        value={period}
        onChange={setPeriod}
        items={[
          { id: 'monthly', label: t('plans.monthly') },
          { id: 'yearly', label: t('plans.yearly') },
        ]}
      />
      <section className="plan sup">
        <p>
          <Tag tone="gilt" icon="crown">
            {t('plans.forReaders')}
          </Tag>
        </p>
        <h2>Supporter</h2>
        <p className="price">
          {num(yearly ? PLAN_PRICES.supporter.yearly : PLAN_PRICES.supporter.monthly)}đ
          <small>/{t(yearly ? 'plans.perYear' : 'plans.perMonth')}</small>
        </p>
        <ul>
          {PERKS.map((key) => (
            <li key={key}>
              <Icon name="check" />
              {t(key)}
            </li>
          ))}
        </ul>
        <button
          type="button"
          className={`btn wide ${supporter ? 'line' : 'gilt'}`}
          disabled={busy !== null}
          onClick={() => void change('supporter')}
        >
          {supporter ? t('plans.active') : t('plans.trySupporter')}
        </button>
      </section>
      <section className="plan">
        <p>
          <Tag tone="pri" icon="rosette">
            {t('plans.forHosts')}
          </Tag>
        </p>
        <h2>Pro</h2>
        <p className="price">
          {num(yearly ? PLAN_PRICES.pro.yearly : PLAN_PRICES.pro.monthly)}đ
          <small>/{t('plans.perMonth')}</small>
        </p>
        <div className="scroll">
          <table className="tbl">
            <caption className="sr-only">{t('plans.compare')}</caption>
            <thead>
              <tr>
                <td />
                <th scope="col">{t('plans.colFree')}</th>
                <th scope="col">Pro</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row.label}>
                  <td>{t(row.label)}</td>
                  <td>{cell(row.free)}</td>
                  <td>
                    <b>{cell(row.pro)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          className={`btn wide ${pro ? 'line' : ''}`}
          disabled={busy !== null}
          onClick={() => void change('pro')}
        >
          {pro ? t('plans.active') : t('plans.upgradePro')}
        </button>
      </section>
      <p className="muted sm">{t('plans.footnote')}</p>
    </AppFrame>
  )
}
