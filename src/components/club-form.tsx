import { useState } from 'react'
import { useI18n } from '#/i18n'
import type { ClubInput } from '#/server/clubs'
import { ImageField } from './image-field'

/** Name, description, avatar and cover of a club; shared by create and edit. */
export function ClubForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial: ClubInput
  submitLabel: string
  onSubmit: (club: ClubInput) => Promise<void>
}) {
  const { t } = useI18n()
  const [form, setForm] = useState(initial)
  const [uploading, setUploading] = useState(0)
  const [busy, setBusy] = useState(false)
  const [nameMissing, setNameMissing] = useState(false)
  const [failed, setFailed] = useState(false)
  const track = (active: boolean) => setUploading((n) => n + (active ? 1 : -1))

  async function submit() {
    setFailed(false)
    if (!form.name.trim()) {
      setNameMissing(true)
      document.getElementById('club-name')?.focus()
      return
    }
    setBusy(true)
    try {
      await onSubmit(form)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <div>
        <label htmlFor="club-name" className="block text-sm font-bold">
          {t('club.name')}
        </label>
        <input
          id="club-name"
          required
          maxLength={80}
          value={form.name}
          onChange={(e) => {
            setForm({ ...form, name: e.target.value })
            setNameMissing(false)
          }}
          aria-invalid={nameMissing ? true : undefined}
          aria-describedby="club-name-error"
          className="field-input mt-1.5"
        />
        <p id="club-name-error" role="alert" className="mt-1 text-sm text-danger">
          {nameMissing ? t('club.errorName') : ''}
        </p>
      </div>

      <div>
        <label htmlFor="club-description" className="block text-sm font-bold">
          {t('club.description')}
        </label>
        <p id="club-description-hint" className="mt-0.5 text-sm text-ink-soft">
          {t('club.descriptionHint')}
        </p>
        <textarea
          id="club-description"
          maxLength={1000}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          aria-describedby="club-description-hint"
          className="field-input mt-1.5"
        />
      </div>

      <ImageField
        kind="avatars"
        shape="round"
        label={t('club.avatar')}
        value={form.avatarKey}
        onChange={(avatarKey) => setForm((f) => ({ ...f, avatarKey }))}
        onBusyChange={track}
      />
      <ImageField
        kind="covers"
        shape="wide"
        label={t('club.cover')}
        hint={t('club.coverHint')}
        value={form.coverKey}
        onChange={(coverKey) => setForm((f) => ({ ...f, coverKey }))}
        onBusyChange={track}
      />

      <div>
        <button type="submit" disabled={busy || uploading > 0} className="btn btn-primary w-full">
          {busy ? t('onboard.saving') : submitLabel}
        </button>
        <p role="alert" className="mt-1.5 text-sm text-danger">
          {failed ? t('onboard.errorSave') : ''}
        </p>
      </div>
    </form>
  )
}
