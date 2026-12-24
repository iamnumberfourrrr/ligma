import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { Turnstile, type TurnstileHandle } from '#/components/turnstile'
import { Form } from '#/components/ui'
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
    <AppFrame back="/" tab="home" hideNav noAd bare>
      <div className="signin">
        {step === 'email' ? (
          <Form
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              void sendCode()
            }}
          >
            <h1 className="et">{t('signin.title')}</h1>
            <p className="muted">{t('signin.lead')}</p>
            <label className="f">
              {t('signin.email')}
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
                className="in"
              />
            </label>
            <p id="signin-error" role="alert" className="err">
              {error ? t(error) : ''}
            </p>
            <button
              type="submit"
              disabled={busy || (turnstileSiteKey !== null && !checked)}
              className="btn wide"
            >
              {busy ? t('signin.sending') : t('signin.send')}
            </button>
            <p className="muted sm legal">
              {t('signin.agree')} <Link to="/terms">{t('legal.terms')}</Link> {t('signin.and')}{' '}
              <Link to="/privacy">{t('legal.privacy')}</Link>.
            </p>
          </Form>
        ) : (
          <>
            <Form
              noValidate
              onSubmit={(e) => {
                e.preventDefault()
                void verify()
              }}
            >
              <h1 className="et">{t('signin.codeTitle')}</h1>
              <p className="muted">
                {t('signin.codeSent')} <b className="addr">{email}</b>. {t('signin.codeExpiry')}
              </p>
              <input
                id="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                // biome-ignore lint/a11y/noAutofocus: the reader just asked for this code; the field is the whole step.
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                aria-label={t('signin.code')}
                aria-invalid={error ? true : undefined}
                aria-describedby="code-error"
                className="in otp"
              />
              <p id="code-error" role="alert" className="err">
                {error ? t(error) : ''}
              </p>
              <button type="submit" disabled={busy || code.length < 6} className="btn wide">
                {busy ? t('signin.verifying') : t('signin.verify')}
              </button>
            </Form>
            <div className="row0">
              <button
                type="button"
                className="lang"
                onClick={() => {
                  setStep('email')
                  setCode('')
                  setError(null)
                  setNotice(null)
                }}
              >
                {t('signin.changeEmail')}
              </button>
              <button
                type="button"
                className="lang"
                disabled={busy || (turnstileSiteKey !== null && !checked)}
                onClick={() => void sendCode(true)}
              >
                {t('signin.resend')}
              </button>
            </div>
            <p role="status" className="muted sm">
              {notice ? t(notice) : ''}
            </p>
          </>
        )}
        {turnstileSiteKey && (
          <Turnstile ref={check} siteKey={turnstileSiteKey} locale={locale} onReady={setChecked} />
        )}
      </div>
    </AppFrame>
  )
}
