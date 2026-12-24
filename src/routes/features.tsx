import { createFileRoute } from '@tanstack/react-router'
import { AppFrame } from '#/components/app-frame'
import { HrefLink } from '#/components/href-link'
import { Icon, Section, Tag, type Tone } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { FEATURE_GROUPS, type FeatureSource, featureHref } from '#/lib/feature-map'
import { getExamples } from '#/server/home'

export const Route = createFileRoute('/features')({
  loader: () => getExamples(),
  component: Features,
})

/** Where each idea came from, as a tag colour. */
const SOURCE_TONE: Record<FeatureSource, Tone> = {
  Luma: 'pri',
  VN: 'warn',
  Ligma: 'gilt',
  Reclub: 'ok',
}

function Features() {
  const { t } = useI18n()
  const { user } = Route.useRouteContext()
  const examples = Route.useLoaderData()
  return (
    <AppFrame title={t('features.title')} back="/" tab="home" noAd>
      <p className="lead2">{t('features.lead')}</p>
      {FEATURE_GROUPS.map((group) => (
        <Section key={group.key} title={t(`features.group.${group.key}` as MessageKey)}>
          {group.rows.map((row) => (
            // WIRE(manage): the "Approve guests" row adds `filter=pending` next to `tab=guests`;
            // the manage screen should preselect its pending filter from that search param.
            <HrefLink
              key={row.key}
              href={featureHref(row.target, examples, Boolean(user))}
              className="li feat2"
            >
              <span className="ni">
                <Icon name={row.icon} />
              </span>
              <span className="grow">{t(`features.row.${row.key}` as MessageKey)}</span>
              <Tag tone={SOURCE_TONE[row.source]}>{row.source}</Tag>
              <Icon name="chevron-right" />
            </HrefLink>
          ))}
        </Section>
      ))}
      <p className="muted sm">{t('features.tip')}</p>
    </AppFrame>
  )
}
