import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { BackIcon } from '#/components/icons'
import { Turnstile, type TurnstileHandle } from '#/components/turnstile'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { authClient } from '#/lib/auth-client'
import { safeRedirect } from '#/lib/profile'
import { getSignInOptions } from '#/server/session'

export const Route = createFileRoute('/signin')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const target = safeRedirect(search.redirect, '')
    return target ? { redirect: target } : {}
  },
  beforeLoad: ({ context, search }) => {
    if (context.user) throw redirect({ href: safeRedirect(search.redirect) })
  },
  loader: () => getSignInOptions(),
  component: SignIn,
})

function SignIn() {
  const { t, locale } = useI18n()
  const router = useRouter()
  const { redirect: target } = Route.useSearch()
  const { turnstileSiteKey } = Route.useLoaderData()
  const check = useRef<TurnstileHandle>(null)
  const [checked, setChecked] = useState(false)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'email' | 'code'>('email')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)
  const [notice, setNotice] = useState<MessageKey | null>(null)

  async function sendCode(isResend = false) {
    const address = email.trim().toLowerCase()
    setNotice(null)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError('signin.errorEmail')
      return
    }
    // The bot check, when on, gives a token that works once.
    const token = turnstileSiteKey ? check.current?.take() : null
    if (turnstileSiteKey && !token) {
      setError('signin.errorCheck')
      return
    }
    setBusy(true)
    setError(null)
    const result = await authClient.emailOtp
      .sendVerificationOtp(
        { email: address, type: 'sign-in' },
        token ? { headers: { 'x-captcha-response': token } } : undefined,
      )
      .catch(() => ({ error: { status: 0 } }))
    setBusy(false)
    if (result.error) {
      setError(
        result.error.status === 429
          ? 'signin.errorTooMany'
          : result.error.status === 403 && turnstileSiteKey
            ? 'signin.errorCheck'
            : 'signin.errorSend',
      )
      return
    }
    setEmail(address)
    setStep('code')
    if (isResend) setNotice('signin.resent')
  }

  async function verify() {
    setBusy(true)
    setError(null)
    setNotice(null)
    const result = await authClient.signIn
      .emailOtp({ email, otp: code.trim() })
      .catch(() => ({ error: { status: 0 } }))
    if (result.error) {
      setBusy(false)
      // 403 here is the server refusing to start a session for a suspended account.
      setError(result.error.status === 403 ? 'signin.errorSuspended' : 'signin.errorCode')
      return
    }
    // The root route sends a new account on to finish its profile first.
    await router.invalidate()
    await router.navigate({ href: safeRedirect(target) })
  }

  return (
    <div className="mx-auto min-h-dvh max-w-xl px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-10">
      <Link
        to="/"
        aria-label={t('event.back')}
        className="-ml-2 grid size-11 place-items-center rounded-full hover:bg-sunken"
      >
        <BackIcon />
      </Link>

      <main className="mt-6">
        {step === 'email' ? (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              void sendCode()
            }}
          >
            <h1 className="font-serif text-3xl leading-[1.1] font-bold">{t('signin.title')}</h1>
            <p className="mt-3 max-w-[40ch] text-ink-soft">{t('signin.lead')}</p>
            <label htmlFor="email" className="mt-7 block text-sm font-bold">
              {t('signin.email')}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby="signin-error"
              className="field-input mt-1.5"
            />
            <p id="signin-error" role="alert" className="mt-1.5 min-h-5 text-sm text-danger">
              {error ? t(error) : ''}
            </p>
            <button
              type="submit"
              disabled={busy || (turnstileSiteKey !== null && !checked)}
              className="btn btn-primary mt-2 w-full"
            >
              {busy ? t('signin.sending') : t('signin.send')}
            </button>
            <p className="mt-3 max-w-[45ch] text-sm text-ink-soft">
              {t('signin.agree')}{' '}
              <Link to="/terms" className="underline">
                {t('legal.terms')}
              </Link>{' '}
              {t('signin.and')}{' '}
              <Link to="/privacy" className="underline">
                {t('legal.privacy')}
              </Link>
              .
            </p>
          </form>
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              void verify()
            }}
          >
            <h1 className="font-serif text-3xl leading-[1.1] font-bold">{t('signin.codeTitle')}</h1>
            <p className="mt-3 max-w-[40ch] text-ink-soft">{t('signin.codeLead', { email })}</p>
            <label htmlFor="code" className="mt-7 block text-sm font-bold">
              {t('signin.code')}
            </label>
            <input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              required
              // biome-ignore lint/a11y/noAutofocus: the reader just asked for this code; the field is the whole step.
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              aria-invalid={error ? true : undefined}
              aria-describedby="code-error"
              className="field-input mt-1.5 text-xl tracking-[0.3em] tabular-nums"
            />
            <p id="code-error" role="alert" className="mt-1.5 min-h-5 text-sm text-danger">
              {error ? t(error) : ''}
            </p>
            <button
              type="submit"
              disabled={busy || code.length < 6}
              className="btn btn-primary mt-2 w-full"
            >
              {busy ? t('signin.verifying') : t('signin.verify')}
            </button>
            <div className="mt-3 flex flex-wrap items-center gap-x-5">
              <button
                type="button"
                disabled={busy || (turnstileSiteKey !== null && !checked)}
                onClick={() => void sendCode(true)}
                className="min-h-11 font-bold text-accent underline"
              >
                {t('signin.resend')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('email')
                  setCode('')
                  setError(null)
                  setNotice(null)
                }}
                className="min-h-11 font-bold text-accent underline"
              >
                {t('signin.changeEmail')}
              </button>
            </div>
            <p role="status" className="text-sm text-ink-soft">
              {notice ? t(notice) : ''}
            </p>
          </form>
        )}
        {turnstileSiteKey && (
          <Turnstile ref={check} siteKey={turnstileSiteKey} locale={locale} onReady={setChecked} />
        )}
      </main>
    </div>
  )
}
