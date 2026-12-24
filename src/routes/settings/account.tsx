import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { Form, Icon, Section, Toggle } from '#/components/ui'
import { useI18n } from '#/i18n'
import { deleteMyAccount, getAccountSettings, setEmailNotifications } from '#/server/account'

export const Route = createFileRoute('/settings/account')({
  beforeLoad: ({ context }) => {
    if (!context.user) throw redirect({ to: '/signin', search: { redirect: '/settings/account' } })
    return { user: context.user }
  },
  loader: () => getAccountSettings(),
  component: AccountSettings,
})

function AccountSettings() {
  const { user } = Route.useRouteContext()
  const settings = Route.useLoaderData()
  const [emails, setEmails] = useState(settings.emailNotifications)
  const [emailsFailed, setEmailsFailed] = useState(false)
  const { t } = useI18n()
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const matches = typed.trim().toLowerCase() === user.email.toLowerCase()

  async function remove() {
    setBusy(true)
    setFailed(false)
    try {
      const { ok } = await deleteMyAccount({ data: { confirmEmail: typed } })
      if (!ok) throw new Error('NOT_DELETED')
      await router.invalidate()
      await router.navigate({ to: '/', replace: true })
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <AppFrame title={t('account.settings')} back="/profile?tab=settings" tab="home" noAd>
      <p className="muted sm">{user.email}</p>

      <Section title={t('account.emailsTitle')}>
        <Toggle
          label={t('account.emailsLabel')}
          hint={t('account.emailsHint')}
          checked={emails}
          onChange={async (enabled) => {
            setEmails(enabled)
            setEmailsFailed(false)
            try {
              await setEmailNotifications({ data: { enabled } })
            } catch {
              setEmails(!enabled)
              setEmailsFailed(true)
            }
          }}
        />
        <p role="alert" className="err">
          {emailsFailed ? t('account.emailsFailed') : ''}
        </p>
      </Section>

      <Section title={t('account.exportTitle')}>
        <p className="muted">{t('account.exportBody')}</p>
        <a href="/api/account/export" download className="btn line">
          <Icon name="download" />
          {t('account.exportButton')}
        </a>
      </Section>

      <Section title={t('account.deleteTitle')} className="danger">
        <div id="delete">
          <p className="muted">{t('account.deleteBody')}</p>
          <ul className="muted bul">
            <li>{t('account.deleteEvents')}</li>
            <li>{t('account.deleteClubs')}</li>
            <li>{t('account.deleteMessages')}</li>
          </ul>
          {confirming ? (
            <Form
              onSubmit={(e) => {
                e.preventDefault()
                if (matches) void remove()
              }}
            >
              <label className="f">
                {t('account.deleteConfirmLabel')}
                <input
                  className="in"
                  type="email"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  // biome-ignore lint/a11y/noAutofocus: the field appears because the person asked to delete.
                  autoFocus
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                />
              </label>
              <p role="alert" className="err">
                {failed ? t('account.deleteFailed') : ''}
              </p>
              <div className="row">
                <button type="submit" disabled={!matches || busy} className="btn danger">
                  {busy ? t('account.deleting') : t('account.deleteYes')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="btn line"
                  onClick={() => {
                    setConfirming(false)
                    setTyped('')
                    setFailed(false)
                  }}
                >
                  {t('account.deleteNo')}
                </button>
              </div>
            </Form>
          ) : (
            <button type="button" className="btn danger" onClick={() => setConfirming(true)}>
              <Icon name="trash" />
              {t('account.deleteButton')}
            </button>
          )}
        </div>
      </Section>

      <p className="sm legal">
        <Link to="/privacy">{t('legal.privacy')}</Link>
        <Link to="/terms">{t('legal.terms')}</Link>
      </p>
    </AppFrame>
  )
}
