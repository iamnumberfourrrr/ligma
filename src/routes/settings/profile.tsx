import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { ImageField } from '#/components/image-field'
import { Form } from '#/components/ui'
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
    <AppFrame title={t('profile.editTitle')} back={`/u/${me.id}`} tab="home" noAd>
      <Form
        noValidate
        className="setf"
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

        <label className="f" htmlFor="bio">
          {t('profile.bio')}
        </label>
        <input
          id="bio"
          className="in"
          maxLength={160}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          aria-describedby="bio-hint"
        />
        <p id="bio-hint" className="muted sm">
          {t('profile.bioHint')}
        </p>

        {(
          [
            ['facebook', 'Facebook', facebook, setFacebook, 'profile.errorFacebook'],
            ['instagram', 'Instagram', instagram, setInstagram, 'profile.errorInstagram'],
          ] as const
        ).map(([id, label, value, setValue, errorKey]) => (
          <div key={id}>
            <label className="f" htmlFor={id}>
              {label}
            </label>
            <input
              id={id}
              className="in"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={300}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={errors[id] ? true : undefined}
              aria-describedby={`${id}-hint ${id}-error`}
            />
            <p id={`${id}-hint`} className="muted sm">
              {t('profile.socialHint')}
            </p>
            <p id={`${id}-error`} role="alert" className="err">
              {errors[id] ? t(errorKey) : ''}
            </p>
          </div>
        ))}

        <button type="submit" disabled={busy || uploading} className="btn wide big">
          {busy ? t('onboard.saving') : t('profile.save')}
        </button>
        <p role="alert" className="err">
          {errors.save ? t('onboard.errorSave') : ''}
        </p>
      </Form>
    </AppFrame>
  )
}
