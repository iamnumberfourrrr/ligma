import { useId, useRef, useState } from 'react'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { type UploadError, uploadImage } from '#/lib/image-upload'
import { type MediaKind, mediaUrl } from '#/lib/media'
import { ImageIcon } from './icons'

const ERROR: Record<UploadError, MessageKey> = {
  NOT_AN_IMAGE: 'upload.errorType',
  TOO_LARGE: 'upload.errorSize',
  FAILED: 'upload.errorFailed',
}

/**
 * Picks one image, uploads it straight away and reports its storage key.
 * `shape` sets how the preview is framed: a book cover, a square QR, a round avatar or a wide banner.
 */
export function ImageField({
  kind,
  label,
  hint,
  value,
  onChange,
  onBusyChange,
  shape,
}: {
  kind: MediaKind
  label: string
  hint?: string
  value: string | null
  onChange: (key: string | null) => void
  onBusyChange?: (busy: boolean) => void
  shape: 'cover' | 'square' | 'round' | 'wide'
}) {
  const { t } = useI18n()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)

  async function pick(file: File | undefined) {
    if (!file) return
    setBusy(true)
    onBusyChange?.(true)
    setError(null)
    try {
      onChange(await uploadImage(kind, file))
    } catch (cause) {
      const code = cause instanceof Error ? (cause.message as UploadError) : 'FAILED'
      setError(ERROR[code] ?? ERROR.FAILED)
    } finally {
      setBusy(false)
      onBusyChange?.(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div>
      <p id={`${id}-label`} className="f">
        {label}
      </p>
      {hint && (
        <p id={`${id}-hint`} className="muted sm">
          {hint}
        </p>
      )}
      <div className="up">
        {value ? (
          <img
            src={mediaUrl(value)}
            alt={t('upload.previewAlt', { label })}
            className={`ph ${shape}`}
          />
        ) : (
          <span aria-hidden="true" className={`ph none ${shape}`}>
            <ImageIcon />
          </span>
        )}
        <div className="row">
          <input
            ref={input}
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-labelledby={`${id}-label`}
            aria-describedby={`${hint ? `${id}-hint ` : ''}${id}-error`}
            disabled={busy}
            onChange={(e) => void pick(e.target.files?.[0])}
          />
          <label htmlFor={id} aria-disabled={busy || undefined} className="btn line file">
            {busy ? t('upload.working') : value ? t('upload.replace') : t('upload.choose')}
          </label>
          {value && !busy && (
            <button type="button" className="lnk" onClick={() => onChange(null)}>
              {t('upload.remove')}
            </button>
          )}
        </div>
      </div>
      <p id={`${id}-error`} role="alert" className="err">
        {error ? t(error) : ''}
      </p>
    </div>
  )
}
