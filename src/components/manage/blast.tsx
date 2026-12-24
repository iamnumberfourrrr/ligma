import { useState } from 'react'
import { Bar, Chip, Form, Icon, type IconName, Section, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { ago, hm, num, shortDate } from '#/lib/format'
import {
  BLAST_AUDIENCES,
  BLAST_MAX_LENGTH,
  type BlastAudience,
  type BlastChannel,
} from '#/lib/manage'
import { sendBlast } from '#/server/manage'
import { type TabProps, useRun } from './shared'

const CHANNELS: { id: BlastChannel; icon: IconName }[] = [
  { id: 'email', icon: 'mail' },
  { id: 'push', icon: 'bell' },
  { id: 'sms', icon: 'device-mobile' },
  { id: 'zalo', icon: 'message' },
]

export function Blast({ data }: TabProps) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const { busy, run } = useRun()
  const { event, quota, blasts } = data
  const [channels, setChannels] = useState<BlastChannel[]>(['push', 'email'])
  const [audience, setAudience] = useState<BlastAudience>('confirmed')
  const [message, setMessage] = useState('')

  const templates: [string, string][] = [
    [
      t('manage.b.tpl.remind'),
      t('manage.b.tpl.remindText', {
        title: event.title,
        date: shortDate(event.startsAt, locale, event.timezone),
        time: hm(event.startsAt, event.timezone),
        venue: event.locationName ?? '',
      }),
    ],
    [
      t('manage.b.tpl.read'),
      event.pageTo != null
        ? t('manage.b.tpl.readRange', { page: event.pageTo })
        : t('manage.b.tpl.readAny'),
    ],
    [t('manage.b.tpl.thanks'), t('manage.b.tpl.thanksText', { title: event.title })],
  ]
  // Audiences that cannot have anyone in them for this event are left out.
  const audiences = BLAST_AUDIENCES.filter(
    (id) => (id !== 'followers' || event.club) && (id !== 'behind' || event.pageTo != null),
  )

  const submit = async () => {
    if (channels.length === 0) return toast(t('manage.b.pickChannel'))
    const done = await run('blast', () =>
      sendBlast({ data: { eventId: event.id, channels, audience, message } }),
    )
    if (!done) return
    if (!done.ok) {
      const reason = { quota: 'quotaOut', nobody: 'nobody', limit: 'limit' } as const
      return toast(t(`manage.b.${reason[done.reason]}`))
    }
    setMessage('')
    toast(
      done.emailed > 0
        ? t('manage.b.sentEmail', { n: done.count, emails: done.emailed })
        : t('manage.b.sent', { n: done.count }),
    )
  }

  return (
    <>
      <div className="card quota">
        <b>
          {quota.used}/{num(quota.cap)}
        </b>{' '}
        {t('manage.b.used')}
        <Bar value={quota.used} max={quota.cap} />
        <p className="muted sm">{t('manage.b.quotaNote')}</p>
      </div>
      <Form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <p className="f" id="b-ch">
          {t('manage.b.channels')}
        </p>
        {/* biome-ignore lint/a11y/useSemanticElements: styled as a scrolling chip row. */}
        <div className="chips" role="group" aria-labelledby="b-ch">
          {CHANNELS.map((channel) => (
            <Chip
              key={channel.id}
              icon={channel.icon}
              pressed={channels.includes(channel.id)}
              onClick={() =>
                setChannels((current) =>
                  current.includes(channel.id)
                    ? current.filter((id) => id !== channel.id)
                    : [...current, channel.id],
                )
              }
            >
              {t(`manage.b.ch.${channel.id}`)}
            </Chip>
          ))}
        </div>
        <p className="muted sm">{t('manage.b.channelNote')}</p>
        <label className="f">
          {t('manage.b.to')}
          <select
            className="in"
            value={audience}
            onChange={(e) => setAudience(e.target.value as BlastAudience)}
          >
            {audiences.map((id) => (
              <option key={id} value={id}>
                {t(`manage.b.aud.${id}`)}
              </option>
            ))}
          </select>
        </label>
        <p className="f" id="b-tpl">
          {t('manage.b.templates')}
        </p>
        {/* biome-ignore lint/a11y/useSemanticElements: styled as a scrolling chip row. */}
        <div className="chips" role="group" aria-labelledby="b-tpl">
          {templates.map(([name, body]) => (
            <button key={name} type="button" className="chip" onClick={() => setMessage(body)}>
              {name}
            </button>
          ))}
        </div>
        <label className="f">
          {t('manage.b.message')}
          <textarea
            className="in"
            required
            maxLength={BLAST_MAX_LENGTH}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>
        <button
          type="submit"
          className="btn wide"
          disabled={busy !== null || quota.used >= quota.cap}
        >
          <Icon name="send" />
          {busy === 'blast' ? t('manage.b.sending') : t('manage.b.send')}
        </button>
      </Form>
      {blasts.length > 0 && (
        <Section title={t('manage.b.history')}>
          {blasts.map((blast) => (
            <div className="li" key={blast.id}>
              <span className="ni">
                <Icon name="speakerphone" />
              </span>
              <div className="grow">
                <p className="sm">{blast.message}</p>
                <p className="muted sm">
                  {blast.channels.map((id) => t(`manage.b.ch.${id}`)).join(', ')} ·{' '}
                  {t(`manage.b.aud.${blast.audience}`)} ·{' '}
                  {t('manage.b.people', { n: blast.sentCount })} · {ago(blast.createdAt, locale)}
                </p>
              </div>
            </div>
          ))}
        </Section>
      )}
    </>
  )
}
