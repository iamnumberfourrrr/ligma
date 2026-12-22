import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { BackIcon } from '#/components/icons'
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
    <div className="mx-auto min-h-dvh max-w-xl px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-12">
      <Link
        to="/u/$id"
        params={{ id: user.id }}
        aria-label={t('event.back')}
        className="-ml-2 grid size-11 place-items-center rounded-full hover:bg-sunken"
      >
        <BackIcon />
      </Link>
      <main className="mt-4">
        <h1 className="font-serif text-3xl leading-[1.1] font-bold">{t('account.settings')}</h1>
        <p className="mt-2 text-ink-soft [overflow-wrap:anywhere]">{user.email}</p>

        <section className="mt-8">
          <h2 className="font-serif text-xl font-bold">{t('account.emailsTitle')}</h2>
          <label className="mt-2 flex min-h-11 cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={emails}
              onChange={async (e) => {
                const enabled = e.target.checked
                setEmails(enabled)
                setEmailsFailed(false)
                try {
                  await setEmailNotifications({ data: { enabled } })
                } catch {
                  setEmails(!enabled)
                  setEmailsFailed(true)
                }
              }}
              className="mt-1 size-5 shrink-0"
            />
            <span>
              <span className="block font-bold">{t('account.emailsLabel')}</span>
              <span className="block max-w-[50ch] text-sm text-ink-soft">
                {t('account.emailsHint')}
              </span>
            </span>
          </label>
          <p role="alert" className="min-h-5 text-sm text-danger">
            {emailsFailed ? t('account.emailsFailed') : ''}
          </p>
        </section>

        <section className="mt-6">
          <h2 className="font-serif text-xl font-bold">{t('account.exportTitle')}</h2>
          <p className="mt-2 max-w-[55ch] text-ink-soft">{t('account.exportBody')}</p>
          <a href="/api/account/export" download className="btn btn-quiet mt-3">
            {t('account.exportButton')}
          </a>
        </section>

        <section className="mt-8">
          <h2 className="font-serif text-xl font-bold">{t('account.deleteTitle')}</h2>
          <p className="mt-2 max-w-[55ch] text-ink-soft">{t('account.deleteBody')}</p>
          <ul className="mt-2 max-w-[55ch] list-disc space-y-1 pl-5 text-ink-soft">
            <li>{t('account.deleteEvents')}</li>
            <li>{t('account.deleteClubs')}</li>
            <li>{t('account.deleteMessages')}</li>
          </ul>
          {confirming ? (
            <form
              className="mt-4"
              onSubmit={(e) => {
                e.preventDefault()
                if (matches) void remove()
              }}
            >
              <label htmlFor="confirm-email" className="block text-sm font-bold">
                {t('account.deleteConfirmLabel')}
              </label>
              <input
                id="confirm-email"
                type="email"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                // biome-ignore lint/a11y/noAutofocus: the field appears because the person asked to delete.
                autoFocus
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                className="field-input mt-1.5"
              />
              <p role="alert" className="mt-1.5 min-h-5 text-sm text-danger">
                {failed ? t('account.deleteFailed') : ''}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="submit" disabled={!matches || busy} className="btn btn-danger">
                  {busy ? t('account.deleting') : t('account.deleteYes')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className="btn btn-quiet"
                  onClick={() => {
                    setConfirming(false)
                    setTyped('')
                    setFailed(false)
                  }}
                >
                  {t('account.deleteNo')}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="btn btn-danger mt-4"
              onClick={() => setConfirming(true)}
            >
              {t('account.deleteButton')}
            </button>
          )}
        </section>

        <p className="mt-10 flex flex-wrap gap-x-5 border-t border-line pt-4 text-sm">
          <Link to="/privacy" className="font-bold text-accent underline">
            {t('legal.privacy')}
          </Link>
          <Link to="/terms" className="font-bold text-accent underline">
            {t('legal.terms')}
          </Link>
        </p>
      </main>
    </div>
  )
}
