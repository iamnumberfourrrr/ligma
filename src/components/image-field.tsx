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

  const frame =
    shape === 'cover'
      ? 'aspect-[3/4] w-24 rounded-[2px_5px_5px_2px]'
      : shape === 'square'
        ? 'size-24 rounded-md'
        : shape === 'wide'
          ? 'aspect-[5/2] w-40 rounded-md'
          : 'size-24 rounded-full'

  return (
    <div>
      <p id={`${id}-label`} className="text-sm font-bold">
        {label}
      </p>
      {hint && (
        <p id={`${id}-hint`} className="mt-0.5 text-sm text-ink-soft">
          {hint}
        </p>
      )}
      <div className="mt-2 flex items-center gap-4">
        {value ? (
          <img
            src={mediaUrl(value)}
            alt={t('upload.previewAlt', { label })}
            className={`${frame} shrink-0 border border-line bg-surface ${shape === 'square' ? 'object-contain' : 'object-cover'}`}
          />
        ) : (
          <span
            aria-hidden="true"
            className={`${frame} grid shrink-0 place-items-center border-[1.5px] border-dashed border-line bg-sunken text-ink-soft`}
          >
            <ImageIcon />
          </span>
        )}
        <div className="flex flex-wrap gap-2">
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
          <label
            htmlFor={id}
            aria-disabled={busy || undefined}
            className="btn btn-quiet cursor-pointer has-focus-visible:outline-3 [input:focus-visible+&]:outline-3 [input:focus-visible+&]:outline-offset-2 [input:focus-visible+&]:outline-gilt"
          >
            {busy ? t('upload.working') : value ? t('upload.replace') : t('upload.choose')}
          </label>
          {value && !busy && (
            <button
              type="button"
              className="min-h-12 rounded-md px-3 font-bold text-accent underline"
              onClick={() => onChange(null)}
            >
              {t('upload.remove')}
            </button>
          )}
        </div>
      </div>
      <p id={`${id}-error`} role="alert" className="mt-1 text-sm text-danger">
        {error ? t(error) : ''}
      </p>
    </div>
  )
}
