import { Link, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { Form, Icon, Tag, Toggle, Upsell, useSheet, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { type IntegrationKey, PRO_INTEGRATIONS } from '#/lib/manage'
import { parseDiscountCode } from '#/lib/registration'
import {
  addDiscountCode,
  cancelManagedEvent,
  type ManageData,
  removeDiscountCode,
  setIntegration,
  updateEventSettings,
} from '#/server/manage'
import { type TabProps, useRun } from './shared'

const INTEGRATIONS: { key: IntegrationKey; name: string; hint: MessageKey }[] = [
  { key: 'zoom', name: 'Zoom', hint: 'manage.s.zoomHint' },
  { key: 'meet', name: 'Google Meet', hint: 'manage.s.meetHint' },
  { key: 'zapier', name: 'Zapier', hint: 'manage.s.zapierHint' },
  { key: 'api', name: 'API', hint: 'manage.s.apiHint' },
]

export function Settings({ data }: TabProps) {
  const { t } = useI18n()
  const toast = useToast()
  const sheet = useSheet()
  const router = useRouter()
  const { busy, run } = useRun()
  const { event, codes, viewer } = data

  const [capacity, setCapacity] = useState(String(event.capacity ?? ''))
  const [slug, setSlug] = useState(event.slug)
  const [code, setCode] = useState('')
  const [percent, setPercent] = useState('10')
  useEffect(() => setCapacity(String(event.capacity ?? '')), [event.capacity])

  type Change = Omit<Parameters<typeof updateEventSettings>[0]['data'], 'eventId'>
  const save = async (change: Change) => {
    const done = await run('save', () =>
      updateEventSettings({ data: { eventId: event.id, ...change } }),
    )
    if (!done) return null
    if (done.ok) return done
    toast(
      done.reason === 'belowConfirmed'
        ? t('manage.s.belowConfirmed', { n: event.taken })
        : t(`manage.s.${done.reason}`),
    )
    return null
  }
  const flip = async (change: Change) => {
    if (await save(change)) toast(t('ui.saved'))
  }
  const saveCapacity = async () => {
    const value = Math.floor(Number(capacity))
    if (!(value >= 1) || value === event.capacity) return setCapacity(String(event.capacity ?? ''))
    if (await save({ capacity: value })) toast(t('ui.saved'))
    else setCapacity(String(event.capacity ?? ''))
  }
  const saveSlug = async () => {
    if (slug.trim() === event.slug) return
    const done = await save({ slug })
    if (!done) return
    toast(t('manage.s.slugSaved'))
    // The screen's own address has changed with it.
    await router.navigate({
      to: '/e/$slug/manage',
      params: { slug: done.slug },
      search: { tab: 'settings' },
      replace: true,
    })
  }
  const addCode = async () => {
    if (!parseDiscountCode(code)) return toast(t('manage.s.codeBad'))
    const done = await run('code', () =>
      addDiscountCode({ data: { eventId: event.id, code, percent: Number(percent) } }),
    )
    if (!done) return
    if (done.ok) setCode('')
    else toast(t(done.reason === 'exists' ? 'manage.s.codeExists' : 'manage.s.codeMany'))
  }
  const toggleIntegration = async (key: IntegrationKey, on: boolean) => {
    const done = await run(`int:${key}`, () =>
      setIntegration({ data: { eventId: event.id, key, on } }),
    )
    if (done && !done.ok) toast(t('manage.s.needsPro'))
  }

  return (
    <>
      <Toggle
        label={t('manage.s.approval')}
        hint={t('manage.s.approvalHint')}
        checked={event.requiresApproval}
        onChange={(on) => flip({ requiresApproval: on })}
      />
      <Toggle
        label={t('manage.s.waitlist')}
        hint={t('manage.s.waitlistHint')}
        checked={event.waitlistEnabled}
        onChange={(on) => flip({ waitlistEnabled: on })}
      />
      <Toggle
        label={t('manage.s.showGuests')}
        hint={t('manage.s.showGuestsHint')}
        checked={event.showGuests}
        onChange={(on) => flip({ showGuests: on })}
      />
      <label className="f">
        {t('manage.s.capacity')}
        <input
          className="in"
          type="number"
          inputMode="numeric"
          min={1}
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          onBlur={saveCapacity}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
      </label>

      <h3 className="fh">{t('manage.s.codes')}</h3>
      {codes.length === 0 ? (
        <p className="muted sm">{t('ui.none')}</p>
      ) : (
        codes.map((item) => (
          <div className="li" key={item.id}>
            <code>{item.code}</code>
            <span className="grow">−{item.percent}%</span>
            <button
              type="button"
              className="ib"
              disabled={busy !== null}
              aria-label={t('manage.s.removeCode', { code: item.code })}
              onClick={() =>
                run(`del:${item.id}`, () =>
                  removeDiscountCode({ data: { eventId: event.id, codeId: item.id } }),
                )
              }
            >
              <Icon name="trash" />
            </button>
          </div>
        ))
      )}
      <Form
        className="tkrow"
        onSubmit={(e) => {
          e.preventDefault()
          void addCode()
        }}
      >
        <input
          className="in"
          name="code"
          placeholder="BANMOI"
          required
          maxLength={20}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-label={t('manage.s.code')}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
        <input
          className="in"
          name="pct"
          type="number"
          inputMode="numeric"
          min={1}
          max={100}
          required
          aria-label={t('manage.s.percent')}
          value={percent}
          onChange={(e) => setPercent(e.target.value)}
        />
        <button
          type="submit"
          className="btn s"
          disabled={busy !== null}
          aria-label={t('manage.s.addCode')}
        >
          <Icon name="plus" />
        </button>
      </Form>

      <h3 className="fh">{t('manage.s.integrations')}</h3>
      {INTEGRATIONS.map(({ key, name, hint }) => {
        const needsPro = PRO_INTEGRATIONS.includes(key)
        const on = Boolean(event.integrations[key])
        const link = on && event.onlineKind === key ? event.onlineUrl : null
        return (
          <Toggle
            key={key}
            label={name}
            badge={needsPro ? <Tag tone="gilt">Pro</Tag> : undefined}
            hint={link ? link.replace(/^https?:\/\//, '') : on ? t('manage.s.intOn') : t(hint)}
            checked={on}
            disabled={(needsPro && !viewer.pro && !on) || busy !== null}
            onChange={(next) => toggleIntegration(key, next)}
          />
        )
      })}
      <label className="f">
        {t('manage.s.customUrl')} <Tag tone="gilt">Pro</Tag>
        <div className="copy">
          <code>/e/</code>
          <input
            className="in"
            value={slug}
            placeholder="tram-nam-co-don"
            maxLength={60}
            disabled={!viewer.pro}
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
            onBlur={saveSlug}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
          />
        </div>
      </label>
      {!viewer.pro && (
        <Upsell icon="rosette" showPrice={false}>
          {t('manage.s.unlock')}
        </Upsell>
      )}
      {!event.cancelled && !event.ended && (
        <Link to="/e/$slug/edit" params={{ slug: event.slug }} className="btn line wide">
          <Icon name="pencil" />
          {t('manage.s.editEvent')}
        </Link>
      )}

      <h3 className="fh">{t('manage.s.danger')}</h3>
      <button
        type="button"
        className="btn danger wide"
        disabled={event.cancelled || event.ended}
        onClick={() =>
          sheet.open(
            (close) => <CancelSheet data={data} onDone={close} />,
            t('manage.s.cancelTitle', { event: event.title }),
          )
        }
      >
        <Icon name="calendar-off" />
        {event.cancelled
          ? t('manage.s.cancelled')
          : event.ended
            ? t('manage.s.ended')
            : t('manage.s.cancelEvent')}
      </button>
    </>
  )
}

/** Cancelling tells every guest and cannot be undone, so it asks first. */
function CancelSheet({ data, onDone }: { data: ManageData; onDone: () => void }) {
  const { t } = useI18n()
  const toast = useToast()
  const { busy, run } = useRun()
  const cancel = async () => {
    const done = await run('cancel', () => cancelManagedEvent({ data: { eventId: data.event.id } }))
    if (!done) return
    onDone()
    toast(t('manage.s.cancelDone', { n: done.notified }))
  }
  return (
    <>
      <h2 className="sht">{t('manage.s.cancelTitle', { event: data.event.title })}</h2>
      <p className="muted">{t('manage.s.cancelBody')}</p>
      <button type="button" className="btn wide" disabled={busy !== null} onClick={onDone}>
        {t('manage.s.cancelNo')}
      </button>
      <button type="button" className="btn danger wide" disabled={busy !== null} onClick={cancel}>
        <Icon name="calendar-off" />
        {t('manage.s.cancelYes')}
      </button>
    </>
  )
}
