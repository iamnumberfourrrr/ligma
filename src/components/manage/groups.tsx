import { useState } from 'react'
import { Avatar, Empty, Icon, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { GROUP_SIZES } from '#/lib/manage'
import { announceGroups, makeGroups } from '#/server/manage'
import { seated, type TabProps, useRun } from './shared'

export function Groups({ data }: TabProps) {
  const { t } = useI18n()
  const toast = useToast()
  const { busy, run } = useRun()
  const [size, setSize] = useState<number>(5)
  const { event, groups } = data
  const people = seated(data)
  const byId = new Map(data.guests.map((guest) => [guest.id, guest]))

  const split = async () => {
    const done = await run('split', () => makeGroups({ data: { eventId: event.id, size } }))
    if (done) toast(t('manage.gr.made', { n: done.groups }))
  }
  const announce = async () => {
    const done = await run('announce', () => announceGroups({ data: { eventId: event.id } }))
    if (done) toast(t('manage.gr.announced'))
  }

  return (
    <>
      <p className="muted sm">
        {t('manage.gr.confirmed', { n: people.length })}{' '}
        {t(event.book ? 'manage.gr.mixBook' : 'manage.gr.mixRandom')}
      </p>
      <div className="row">
        <label className="f inl">
          {t('manage.gr.per')}
          <select className="in" value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {GROUP_SIZES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn"
          disabled={busy !== null || people.length === 0}
          onClick={split}
        >
          <Icon name="arrows-shuffle" />
          {t(groups.length > 0 ? 'manage.gr.reshuffle' : 'manage.gr.make')}
        </button>
      </div>
      {groups.length > 0 ? (
        <>
          <div className="teams">
            {groups.map((group, index) => {
              const members = group.memberIds.flatMap((id) => {
                const guest = byId.get(id)
                return guest ? [guest] : []
              })
              return (
                <div className="card team" key={group.id}>
                  <b>{t('manage.gr.group', { n: index + 1 })}</b>{' '}
                  <span className="muted sm">· {t('manage.gr.count', { n: members.length })}</span>
                  <p className="gq">{group.prompt}</p>
                  <ul>
                    {members.map((guest) => (
                      <li key={guest.id}>
                        <Avatar name={guest.name} hue={guest.hue} image={guest.image} size="sm" />
                        {guest.name}
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
          <div className="row">
            <button type="button" className="btn line" disabled={busy !== null} onClick={announce}>
              <Icon name="speakerphone" />
              {t('manage.gr.announce')}
            </button>
          </div>
        </>
      ) : (
        <Empty icon="users-group">
          {people.length === 0 ? t('manage.gr.needGuests') : t('manage.gr.none')}
        </Empty>
      )}
    </>
  )
}
