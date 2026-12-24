import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Bar, Icon, Kpi, Kpis, Section, useCopy } from '#/components/ui'
import { useI18n } from '#/i18n'
import { money, num } from '#/lib/format'
import { registrationsByDay, sourceCounts } from '#/lib/manage'
import { SOURCE_KEYS, seated, type TabProps } from './shared'

export function Overview({ data }: TabProps) {
  const { t, locale } = useI18n()
  const copy = useCopy()
  const { event, guests } = data
  const pending = guests.filter((guest) => guest.status === 'pending').length
  const going = seated(data)
  const checkedIn = going.filter((guest) => guest.checkedInAt).length
  const days = registrationsByDay(guests.map((guest) => guest.createdAt))
  const most = Math.max(1, ...days.map((day) => day.count))
  const sources = sourceCounts(guests.map((guest) => guest.source))
  const topSource = Math.max(1, ...sources.map((source) => source.count))
  const expected = going.reduce((sum, guest) => sum + guest.amountVnd, 0)
  const received = going
    .filter((guest) => guest.paymentState === 'ok')
    .reduce((sum, guest) => sum + guest.amountVnd, 0)
  const toCheck = going.filter((guest) => guest.paymentState === 'receipt').length
  const reached =
    event.pageTo != null ? going.filter((guest) => (guest.page ?? 0) >= (event.pageTo ?? 0)) : null
  // The site's address is only known in the browser; until then the path alone is shown.
  const [origin, setOrigin] = useState('')
  useEffect(() => setOrigin(window.location.origin), [])
  const link = `${origin}/e/${event.slug}`

  return (
    <>
      {pending > 0 && (
        <Link
          to="/e/$slug/manage"
          params={{ slug: event.slug }}
          search={{ tab: 'guests', filter: 'pending' }}
          className="card callout"
        >
          <Icon name="user-check" />
          <span className="grow">
            <b>{t('manage.ov.waiting', { n: pending })}</b>
          </span>
          <Icon name="chevron-right" />
        </Link>
      )}
      <Kpis>
        <Kpi label={t('manage.ov.views')} value={num(event.views)} />
        <Kpi label={t('manage.ov.regs')} value={guests.length} />
        <Kpi
          label={t('manage.ov.conversion')}
          value={`${event.views ? Math.round((guests.length / event.views) * 100) : 0}%`}
        />
        <Kpi label="Check-in" value={`${checkedIn}/${going.length}`} />
      </Kpis>
      {reached && event.pageTo != null && (
        <Section title={t('manage.ov.reachedTitle')}>
          <p className="sm">
            <b>
              {reached.length}/{going.length}
            </b>{' '}
            {t('manage.ov.reached', { page: event.pageTo })}
          </p>
          <Bar value={reached.length} max={going.length} />
          <p className="muted sm">{t('manage.ov.reachedHint')}</p>
        </Section>
      )}
      <Section title={t('manage.ov.days')}>
        <div
          className="cols"
          role="img"
          aria-label={t('manage.ov.daysAlt', {
            list: days.map((day) => `${day.day}: ${day.count}`).join(', '),
          })}
        >
          {days.map((day) => (
            <div className="col" key={day.key}>
              <span className="v">{day.count || ''}</span>
              <i style={{ height: `${(day.count / most) * 100}%` }} />
              <span className="d">{day.day}</span>
            </div>
          ))}
        </div>
      </Section>
      <Section title={t('manage.ov.sources')}>
        {sources.length === 0 ? (
          <p className="muted">{t('ui.none')}</p>
        ) : (
          sources.map(({ source, count }) => {
            const key = SOURCE_KEYS[source]
            return (
              <div className="hb" key={source}>
                <span>{key ? t(key) : source}</span>
                <Bar value={count} max={topSource} />
                <b>{count}</b>
              </div>
            )
          })
        )}
      </Section>
      {data.tickets.some((ticket) => ticket.priceVnd > 0) && (
        <Section title={t('manage.ov.revenue')}>
          <Kpis>
            <Kpi
              label={t('manage.ov.expected')}
              value={expected ? money(expected, locale) : '0đ'}
            />
            <Kpi
              label={t('manage.ov.received')}
              value={received ? money(received, locale) : '0đ'}
            />
            <Kpi label={t('manage.ov.toCheck')} value={toCheck} />
            <Kpi label={t('manage.ov.fee')} value="0đ" />
          </Kpis>
          <p className="muted sm">{t('manage.ov.feeNote')}</p>
        </Section>
      )}
      <Section title={t('manage.ov.share')}>
        <div className="copy">
          <code>{link.replace(/^https?:\/\//, '')}</code>
          <button type="button" className="btn s" onClick={() => copy(link, t('ui.linkCopied'))}>
            <Icon name="copy" />
            {t('ui.copy')}
          </button>
        </div>
      </Section>
    </>
  )
}
