import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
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
    <main className="mx-auto min-h-dvh max-w-xl px-4 pt-[max(2.5rem,env(safe-area-inset-top))] pb-10">
      <h1 className="font-serif text-3xl leading-[1.1] font-bold">{t('onboard.title')}</h1>
      <p className="mt-3 text-ink-soft">{t('onboard.lead')}</p>

      <form
        noValidate
        className="mt-7 flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div>
          <label htmlFor="name" className="block text-sm font-bold">
            {t('onboard.name')}
          </label>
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
            className="field-input mt-1.5"
          />
          <p id="name-error" role="alert" className="mt-1 text-sm text-danger">
            {errors.name ? t(errors.name) : ''}
          </p>
        </div>

        <fieldset aria-describedby="gender-error">
          <legend className="text-sm font-bold">{t('onboard.gender')}</legend>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {GENDERS.map(({ value, label }) => (
              <label
                key={value}
                className="flex min-h-12 cursor-pointer items-center justify-center rounded-md border-[1.5px] border-line bg-surface px-2 text-center font-medium transition-colors has-checked:border-primary has-checked:bg-primary has-checked:text-primary-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-gilt"
              >
                <input
                  type="radio"
                  name="gender"
                  value={value}
                  checked={gender === value}
                  onChange={() => setGender(value)}
                  className="sr-only"
                />
                {t(label)}
              </label>
            ))}
          </div>
          <p id="gender-error" role="alert" className="mt-1 text-sm text-danger">
            {errors.gender ? t(errors.gender) : ''}
          </p>
        </fieldset>

        <div>
          <label htmlFor="dob" className="block text-sm font-bold">
            {t('onboard.dob')}
          </label>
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
            className="field-input mt-1.5"
          />
          <p id="dob-error" role="alert" className="mt-1 text-sm text-danger">
            {errors.dob ? t(errors.dob) : ''}
          </p>
        </div>

        <div>
          <p className="text-sm font-bold">{t('onboard.email')}</p>
          <p className="mt-1 break-all text-ink-soft">{user?.email}</p>
        </div>

        <div>
          <button type="submit" disabled={busy} className="btn btn-primary w-full">
            {busy ? t('onboard.saving') : t('onboard.save')}
          </button>
          <p role="alert" className="mt-1.5 text-sm text-danger">
            {errors.save ? t(errors.save) : ''}
          </p>
        </div>
      </form>
    </main>
  )
}
