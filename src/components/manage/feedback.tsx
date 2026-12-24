import { Avatar, Bar, Empty, Stars } from '#/components/ui'
import { useI18n } from '#/i18n'
import { feedbackSummary } from '#/lib/manage'
import type { TabProps } from './shared'

export function Feedback({ data }: TabProps) {
  const { t } = useI18n()
  const { feedback } = data
  if (feedback.length === 0) return <Empty icon="star">{t('manage.fb.none')}</Empty>
  const { average, distribution } = feedbackSummary(feedback.map((item) => item.stars))
  return (
    <>
      <div className="card fbsum">
        <b className="big">{average.toFixed(1)}</b>
        <Stars value={average} />
        <span className="muted">{t('manage.fb.count', { n: feedback.length })}</span>
      </div>
      <div className="fbdist">
        {distribution.map((row) => (
          <div className="hb" key={row.stars}>
            <span>{t('ui.stars', { n: row.stars })}</span>
            <Bar value={row.count} max={feedback.length} />
            <b>{row.count}</b>
          </div>
        ))}
      </div>
      {feedback.map((item) => (
        <div className="li" key={item.id}>
          <Avatar name={item.name} hue={item.hue} image={item.image} />
          <div className="grow">
            <b>{item.name}</b> <Stars value={item.stars} />
            {item.body && <p className="sm">{item.body}</p>}
          </div>
        </div>
      ))}
    </>
  )
}
