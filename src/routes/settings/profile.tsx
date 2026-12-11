import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { BackIcon } from '#/components/icons'
import { ImageField } from '#/components/image-field'
import { useI18n } from '#/i18n'
import { isMediaKey } from '#/lib/media'
import { normalizeSocial } from '#/lib/profile'
import { getMyProfile, updateProfile } from '#/server/profile'

export const Route = createFileRoute('/settings/profile')({
  beforeLoad: ({ context }) => {
    if (!context.user) throw redirect({ to: '/signin', search: { redirect: '/settings/profile' } })
  },
  loader: () => getMyProfile(),
  component: EditProfile,
})

/** The key behind a stored avatar link, when the avatar is one of our uploads. */
function avatarKeyOf(image: string | null): string | null {
  const key = image?.replace(/^\/api\/media\//, '') ?? null
  return isMediaKey(key, 'avatars') ? key : null
}

function EditProfile() {
  const me = Route.useLoaderData()
  const { t } = useI18n()
  const router = useRouter()
  const initialAvatar = avatarKeyOf(me.image)
  const [avatar, setAvatar] = useState(initialAvatar)
  const [bio, setBio] = useState(me.bio ?? '')
  const [facebook, setFacebook] = useState(me.facebookUrl ?? '')
  const [instagram, setInstagram] = useState(me.instagramUrl ?? '')
  const [errors, setErrors] = useState<{ facebook?: boolean; instagram?: boolean; save?: boolean }>(
    {},
  )
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit() {
    const next = {
      facebook: normalizeSocial('facebook', facebook) === undefined,
      instagram: normalizeSocial('instagram', instagram) === undefined,
    }
    setErrors(next)
    if (next.facebook || next.instagram) {
      document.getElementById(next.facebook ? 'facebook' : 'instagram')?.focus()
      return
    }
    setBusy(true)
    try {
      await updateProfile({
        data: {
          bio,
          facebook,
          instagram,
          avatarKey: avatar === initialAvatar ? undefined : avatar,
        },
      })
      await router.invalidate()
      await router.navigate({ to: '/u/$id', params: { id: me.id } })
    } catch {
      setErrors({ save: true })
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-10">
      <header className="flex items-center gap-1 px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <Link
          to="/u/$id"
          params={{ id: me.id }}
          aria-label={t('event.back')}
          className="grid size-11 place-items-center rounded-full hover:bg-sunken"
        >
          <BackIcon />
        </Link>
        <h1 className="font-serif text-2xl leading-tight font-bold">{t('profile.editTitle')}</h1>
      </header>

      <form
        noValidate
        className="mt-4 flex flex-col gap-5 px-4"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <ImageField
          kind="avatars"
          shape="round"
          label={t('profile.avatar')}
          value={avatar}
          onChange={setAvatar}
          onBusyChange={setUploading}
        />

        <div>
          <label htmlFor="bio" className="block text-sm font-bold">
            {t('profile.bio')}
          </label>
          <p id="bio-hint" className="mt-0.5 text-sm text-ink-soft">
            {t('profile.bioHint')}
          </p>
          <input
            id="bio"
            maxLength={160}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            aria-describedby="bio-hint"
            className="field-input mt-1.5"
          />
        </div>

        {(
          [
            ['facebook', 'Facebook', facebook, setFacebook, 'profile.errorFacebook'],
            ['instagram', 'Instagram', instagram, setInstagram, 'profile.errorInstagram'],
          ] as const
        ).map(([id, label, value, setValue, errorKey]) => (
          <div key={id}>
            <label htmlFor={id} className="block text-sm font-bold">
              {label}
            </label>
            <p id={`${id}-hint`} className="mt-0.5 text-sm text-ink-soft">
              {t('profile.socialHint')}
            </p>
            <input
              id={id}
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={300}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={errors[id] ? true : undefined}
              aria-describedby={`${id}-hint ${id}-error`}
              className="field-input mt-1.5"
            />
            <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-danger">
              {errors[id] ? t(errorKey) : ''}
            </p>
          </div>
        ))}

        <div>
          <button type="submit" disabled={busy || uploading} className="btn btn-primary w-full">
            {busy ? t('onboard.saving') : t('profile.save')}
          </button>
          <p role="alert" className="mt-1.5 text-sm text-danger">
            {errors.save ? t('onboard.errorSave') : ''}
          </p>
        </div>
      </form>
    </div>
  )
}
