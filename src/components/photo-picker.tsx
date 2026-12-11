import { useId, useRef, useState } from 'react'
import { useI18n } from '#/i18n'
import { uploadImage } from '#/lib/image-upload'
import { mediaUrl } from '#/lib/media'
import { CloseIcon, ImageIcon } from './icons'

/** Picks several photos, uploads them as they are chosen and lists their storage keys. */
export function PhotoPicker({
  value,
  onChange,
  onBusyChange,
  max,
  label,
}: {
  value: string[]
  onChange: (keys: string[]) => void
  onBusyChange?: (busy: boolean) => void
  max: number
  label: string
}) {
  const { t } = useI18n()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(0)

  async function pick(files: FileList | null) {
    const chosen = Array.from(files ?? []).slice(0, max - value.length)
    if (chosen.length === 0) return
    setBusy(true)
    onBusyChange?.(true)
    setFailed(0)
    const results = await Promise.allSettled(chosen.map((file) => uploadImage('photos', file)))
    const keys = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
    onChange([...value, ...keys])
    setFailed(results.length - keys.length)
    setBusy(false)
    onBusyChange?.(false)
    if (input.current) input.current.value = ''
  }

  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-2 grid grid-cols-4 gap-2">
          {value.map((key, index) => (
            <li key={key} className="relative">
              <img
                src={mediaUrl(key)}
                alt={t('photos.chosenAlt', { n: index + 1 })}
                className="aspect-square w-full rounded-md border border-line object-cover"
              />
              <button
                type="button"
                aria-label={t('photos.removeOne', { n: index + 1 })}
                onClick={() => onChange(value.filter((k) => k !== key))}
                className="absolute -top-2 -right-2 grid size-8 place-items-center rounded-full border border-line bg-surface text-ink shadow-sm"
              >
                <CloseIcon className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={input}
        id={id}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        disabled={busy || value.length >= max}
        aria-describedby={`${id}-status`}
        onChange={(e) => void pick(e.target.files)}
      />
      <label
        htmlFor={id}
        aria-disabled={busy || value.length >= max || undefined}
        className="btn btn-quiet cursor-pointer [input:focus-visible+&]:outline-3 [input:focus-visible+&]:outline-offset-2 [input:focus-visible+&]:outline-gilt"
      >
        <ImageIcon className="size-5" />
        {busy ? t('upload.working') : label}
      </label>
      <p id={`${id}-status`} role="alert" className="mt-1 text-sm text-danger">
        {failed > 0 ? t('photos.someFailed', { n: failed }) : ''}
      </p>
    </div>
  )
}
