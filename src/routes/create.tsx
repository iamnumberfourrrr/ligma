import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { ImageField } from '#/components/image-field'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import {
  type EventFormError,
  type EventFormErrors,
  type EventFormField,
  type EventFormInput,
  parseEventForm,
} from '#/lib/event-form'
import { listManagedClubs } from '#/server/clubs'
import { createEvent } from '#/server/events'

export const Route = createFileRoute('/create')({
  validateSearch: (search: Record<string, unknown>): { club?: string } =>
    typeof search.club === 'string' && search.club ? { club: search.club.slice(0, 64) } : {},
  loader: () => listManagedClubs(),
  component: CreatePage,
})

function CreatePage() {
  const { user } = Route.useRouteContext()
  const { t } = useI18n()
  return (
    <AppFrame title={t('create.title')} user={user}>
      {user ? (
        <CreateForm />
      ) : (
        <div className="px-4 pt-6">
          <p className="max-w-[45ch] text-lg leading-relaxed">{t('create.signedOut')}</p>
          <Link to="/signin" search={{ redirect: '/create' }} className="btn btn-primary mt-6">
            {t('create.signIn')}
          </Link>
        </div>
      )}
    </AppFrame>
  )
}

const ERROR_TEXT: Record<EventFormField, Partial<Record<EventFormError, MessageKey>>> = {
  title: { required: 'create.errorTitle', tooLong: 'create.errorTitleLong' },
  startsAt: {
    required: 'create.errorStart',
    invalidTime: 'create.errorStart',
    inPast: 'create.errorStartPast',
  },
  endsAt: { invalidTime: 'create.errorEnd', endBeforeStart: 'create.errorEnd' },
  price: { invalidNumber: 'create.errorPrice' },
  capacity: { invalidNumber: 'create.errorCapacity' },
}

const EMPTY: EventFormInput = {
  title: '',
  startsAt: '',
  endsAt: '',
  locationName: '',
  locationAddress: '',
  description: '',
  requiresApproval: false,
  price: '',
  capacity: '',
  visibility: 'public',
  coverImageKey: null,
  bankQrKey: null,
  clubId: null,
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string
  label: string
  hint?: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-bold">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="mt-0.5 text-sm text-ink-soft">
          {hint}
        </p>
      )}
      <div className="mt-1.5">{children}</div>
      <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-danger">
        {error ?? ''}
      </p>
    </div>
  )
}

function CreateForm() {
  const { t } = useI18n()
  const router = useRouter()
  const clubs = Route.useLoaderData()
  const { club: preselected } = Route.useSearch()
  const [form, setForm] = useState<EventFormInput>(() => ({
    ...EMPTY,
    clubId: clubs.find((club) => club.id === preselected)?.id ?? null,
  }))
  const [errors, setErrors] = useState<EventFormErrors>({})
  const [uploading, setUploading] = useState(0)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const set = <K extends keyof EventFormInput>(key: K, value: EventFormInput[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    // A message about a field goes away as soon as the field is edited.
    setErrors((current) => (key in current ? { ...current, [key]: undefined } : current))
  }
  const trackUpload = (active: boolean) => setUploading((n) => n + (active ? 1 : -1))
  const errorFor = (field: EventFormField) => {
    const code = errors[field]
    const key = code && ERROR_TEXT[field][code]
    return key ? t(key) : undefined
  }
  const describe = (id: string, hint = false) => `${hint ? `${id}-hint ` : ''}${id}-error`
  const paid = /[1-9]/.test(form.price)

  async function submit() {
    setFailed(false)
    const parsed = parseEventForm(form)
    if (!parsed.ok) {
      setErrors(parsed.errors)
      const first = (['title', 'startsAt', 'endsAt', 'capacity', 'price'] as const).find(
        (field) => parsed.errors[field],
      )
      if (first) document.getElementById(`event-${first}`)?.focus()
      return
    }
    setErrors({})
    setBusy(true)
    try {
      const { slug } = await createEvent({ data: form })
      await router.invalidate()
      await router.navigate({ to: '/e/$slug', params: { slug } })
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5 px-4 pt-2 pb-8"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <ImageField
        kind="covers"
        shape="cover"
        label={t('create.cover')}
        hint={t('create.coverHint')}
        value={form.coverImageKey}
        onChange={(key) => set('coverImageKey', key)}
        onBusyChange={trackUpload}
      />

      {clubs.length > 0 && (
        <Field id="event-club" label={t('create.hostAs')}>
          <select
            id="event-club"
            value={form.clubId ?? ''}
            onChange={(e) => set('clubId', e.target.value || null)}
            aria-describedby={describe('event-club')}
            className="field-input"
          >
            <option value="">{t('create.hostAsSelf')}</option>
            {clubs.map((club) => (
              <option key={club.id} value={club.id}>
                {club.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Field id="event-title" label={t('create.name')} error={errorFor('title')}>
        <input
          id="event-title"
          required
          maxLength={120}
          value={form.title}
          onChange={(e) => set('title', e.target.value)}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={describe('event-title')}
          className="field-input"
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="event-startsAt" label={t('create.start')} error={errorFor('startsAt')}>
          <input
            id="event-startsAt"
            type="datetime-local"
            required
            value={form.startsAt}
            onChange={(e) => set('startsAt', e.target.value)}
            aria-invalid={errors.startsAt ? true : undefined}
            aria-describedby={describe('event-startsAt')}
            className="field-input"
          />
        </Field>
        <Field id="event-endsAt" label={t('create.end')} error={errorFor('endsAt')}>
          <input
            id="event-endsAt"
            type="datetime-local"
            min={form.startsAt || undefined}
            value={form.endsAt}
            onChange={(e) => set('endsAt', e.target.value)}
            aria-invalid={errors.endsAt ? true : undefined}
            aria-describedby={describe('event-endsAt')}
            className="field-input"
          />
        </Field>
      </div>
      <p className="-mt-4 text-sm text-ink-soft">{t('create.timezoneNote')}</p>

      <Field id="event-locationName" label={t('create.place')} hint={t('create.placeHint')}>
        <input
          id="event-locationName"
          maxLength={120}
          value={form.locationName}
          onChange={(e) => set('locationName', e.target.value)}
          aria-describedby={describe('event-locationName', true)}
          className="field-input"
        />
      </Field>
      <Field id="event-locationAddress" label={t('create.address')}>
        <input
          id="event-locationAddress"
          autoComplete="street-address"
          maxLength={200}
          value={form.locationAddress}
          onChange={(e) => set('locationAddress', e.target.value)}
          aria-describedby={describe('event-locationAddress')}
          className="field-input"
        />
      </Field>

      <Field id="event-description" label={t('create.description')}>
        <textarea
          id="event-description"
          maxLength={4000}
          value={form.description}
          onChange={(e) => set('description', e.target.value)}
          aria-describedby={describe('event-description')}
          className="field-input"
        />
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          id="event-capacity"
          label={t('create.capacity')}
          hint={t('create.capacityHint')}
          error={errorFor('capacity')}
        >
          <input
            id="event-capacity"
            inputMode="numeric"
            maxLength={5}
            value={form.capacity}
            onChange={(e) => set('capacity', e.target.value)}
            aria-invalid={errors.capacity ? true : undefined}
            aria-describedby={describe('event-capacity', true)}
            className="field-input tabular-nums"
          />
        </Field>
        <Field
          id="event-price"
          label={t('create.price')}
          hint={t('create.priceHint')}
          error={errorFor('price')}
        >
          <input
            id="event-price"
            inputMode="numeric"
            maxLength={11}
            value={form.price}
            onChange={(e) => set('price', e.target.value)}
            aria-invalid={errors.price ? true : undefined}
            aria-describedby={describe('event-price', true)}
            className="field-input tabular-nums"
          />
        </Field>
      </div>

      {paid && (
        <ImageField
          kind="qr"
          shape="square"
          label={t('create.qr')}
          hint={t('create.qrHint')}
          value={form.bankQrKey}
          onChange={(key) => set('bankQrKey', key)}
          onBusyChange={trackUpload}
        />
      )}

      <label className="flex min-h-12 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={form.requiresApproval}
          onChange={(e) => set('requiresApproval', e.target.checked)}
          className="mt-1 size-5 shrink-0"
        />
        <span>
          <span className="block font-bold">{t('create.approval')}</span>
          <span className="block text-sm text-ink-soft">{t('create.approvalHint')}</span>
        </span>
      </label>

      <fieldset>
        <legend className="text-sm font-bold">{t('create.visibility')}</legend>
        <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
          {(
            [
              ['public', 'create.public', 'create.publicHint'],
              ['unlisted', 'create.unlisted', 'create.unlistedHint'],
            ] as const
          ).map(([value, label, hint]) => (
            <label
              key={value}
              className="flex cursor-pointer items-start gap-3 rounded-md border-[1.5px] border-line bg-surface p-3 transition-colors has-checked:border-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-gilt"
            >
              <input
                type="radio"
                name="visibility"
                value={value}
                checked={form.visibility === value}
                onChange={() => set('visibility', value)}
                className="mt-1 size-4 shrink-0"
              />
              <span>
                <span className="block font-bold">{t(label)}</span>
                <span className="block text-sm text-ink-soft">{t(hint)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <button type="submit" disabled={busy || uploading > 0} className="btn btn-primary w-full">
          {busy ? t('create.publishing') : t('create.publish')}
        </button>
        <p role="alert" className="mt-1.5 text-sm text-danger">
          {failed ? t('create.errorSave') : ''}
        </p>
      </div>
    </form>
  )
}
