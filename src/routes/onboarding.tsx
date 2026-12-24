import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { Form } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { isValidBirthDate, safeRedirect } from '#/lib/profile'
import { saveSignupDetails } from '#/server/profile'

export const Route = createFileRoute('/onboarding')({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const target = safeRedirect(search.redirect, '')
    return target ? { redirect: target } : {}
  },
  beforeLoad: ({ context, search }) => {
    if (!context.user) throw redirect({ to: '/signin' })
    if (context.user.profileComplete) throw redirect({ href: safeRedirect(search.redirect) })
  },
  component: Onboarding,
})

const GENDERS = [
  { value: 'female', label: 'onboard.female' },
  { value: 'male', label: 'onboard.male' },
  { value: 'other', label: 'onboard.other' },
] as const satisfies readonly { value: string; label: MessageKey }[]

type Errors = Partial<Record<'name' | 'gender' | 'dob' | 'save', MessageKey>>

function Onboarding() {
  const { t } = useI18n()
  const router = useRouter()
  const { user } = Route.useRouteContext()
  const { redirect: target } = Route.useSearch()
  const [name, setName] = useState(user?.name ?? '')
  const [gender, setGender] = useState('')
  const [dob, setDob] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)

  async function submit() {
    const next: Errors = {}
    if (!name.trim()) next.name = 'onboard.errorName'
    if (!gender) next.gender = 'onboard.errorGender'
    if (!isValidBirthDate(dob)) next.dob = 'onboard.errorDob'
    setErrors(next)
    if (Object.keys(next).length > 0) return
    setBusy(true)
    try {
      await saveSignupDetails({ data: { name, gender, dateOfBirth: dob } })
      await router.invalidate()
      await router.navigate({ href: safeRedirect(target) })
    } catch {
      setErrors({ save: 'onboard.errorSave' })
      setBusy(false)
    }
  }

  return (
    <AppFrame tab="home" hideNav noAd bare>
      <div className="signin">
        <h1 className="et">{t('onboard.title')}</h1>
        <p className="muted">{t('onboard.lead')}</p>

        <Form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <label className="f">
            {t('onboard.name')}
            <input
              id="name"
              name="name"
              autoComplete="name"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby="name-error"
              className="in"
            />
          </label>
          <p id="name-error" role="alert" className="err">
            {errors.name ? t(errors.name) : ''}
          </p>

          <fieldset className="f onb-set" aria-describedby="gender-error">
            <legend>{t('onboard.gender')}</legend>
            <div className="seg wide onb-seg">
              {GENDERS.map(({ value, label }) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="gender"
                    value={value}
                    checked={gender === value}
                    onChange={() => setGender(value)}
                    className="sr-only"
                  />
                  <span>{t(label)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <p id="gender-error" role="alert" className="err">
            {errors.gender ? t(errors.gender) : ''}
          </p>

          <label className="f">
            {t('onboard.dob')}
            <input
              id="dob"
              name="dob"
              type="date"
              autoComplete="bday"
              required
              max={new Date().toISOString().slice(0, 10)}
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              aria-invalid={errors.dob ? true : undefined}
              aria-describedby="dob-error"
              className="in"
            />
          </label>
          <p id="dob-error" role="alert" className="err">
            {errors.dob ? t(errors.dob) : ''}
          </p>

          <p className="f">{t('onboard.email')}</p>
          <p className="muted addr">{user?.email}</p>

          <button type="submit" disabled={busy} className="btn wide big">
            {busy ? t('onboard.saving') : t('onboard.save')}
          </button>
          <p role="alert" className="err">
            {errors.save ? t(errors.save) : ''}
          </p>
        </Form>
      </div>
    </AppFrame>
  )
}
