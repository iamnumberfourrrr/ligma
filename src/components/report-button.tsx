import { useId, useRef, useState } from 'react'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import {
  MAX_REPORT_DETAILS,
  REPORT_REASONS,
  type ReportReason,
  type ReportTarget,
} from '#/lib/moderation'
import { reportContent } from '#/server/moderation'

const REASON_LABEL: Record<ReportReason, MessageKey> = {
  spam: 'report.reasonSpam',
  harassment: 'report.reasonHarassment',
  inappropriate: 'report.reasonInappropriate',
  scam: 'report.reasonScam',
  other: 'report.reasonOther',
}

/**
 * A quiet "Report" link that opens a short form: pick a reason, add a note if you want.
 * It sits at the end of a page, out of the way of the page's own action.
 */
export function ReportButton({
  targetType,
  targetId,
  label,
  className = '',
}: {
  targetType: ReportTarget
  targetId: string
  /** What the link says, e.g. "Report this event". */
  label: string
  className?: string
}) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')
  const [state, setState] = useState<'form' | 'busy' | 'sent' | 'failed'>('form')

  function open() {
    setReason(null)
    setDetails('')
    setState('form')
    dialog.current?.showModal()
  }

  async function send() {
    if (!reason) return
    setState('busy')
    try {
      await reportContent({ data: { targetType, targetId, reason, details } })
      setState('sent')
    } catch {
      setState('failed')
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        className={`min-h-11 text-sm font-bold text-ink-soft underline hover:text-ink ${className}`}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-5 text-ink shadow-[0_18px_30px_-18px_rgb(0_0_0/0.6)] backdrop:bg-ink/40"
      >
        {state === 'sent' ? (
          <>
            <h2 id={titleId} className="font-serif text-xl font-bold">
              {t('report.sentTitle')}
            </h2>
            <p className="mt-2 text-ink-soft">{t('report.sentBody')}</p>
            <button
              type="button"
              // biome-ignore lint/a11y/noAutofocus: the only control left in the dialog.
              autoFocus
              onClick={() => dialog.current?.close()}
              className="btn btn-primary mt-5 w-full"
            >
              {t('report.close')}
            </button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void send()
            }}
          >
            <h2 id={titleId} className="font-serif text-xl font-bold">
              {label}
            </h2>
            <fieldset className="mt-3">
              <legend className="text-sm font-bold">{t('report.why')}</legend>
              <div className="mt-1">
                {REPORT_REASONS.map((value) => (
                  <label
                    key={value}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-1 hover:bg-sunken"
                  >
                    <input
                      type="radio"
                      name="reason"
                      value={value}
                      checked={reason === value}
                      onChange={() => setReason(value)}
                      className="size-5 shrink-0"
                    />
                    {t(REASON_LABEL[value])}
                  </label>
                ))}
              </div>
            </fieldset>
            <label htmlFor={`${titleId}-details`} className="mt-3 block text-sm font-bold">
              {t('report.details')}
            </label>
            <textarea
              id={`${titleId}-details`}
              value={details}
              maxLength={MAX_REPORT_DETAILS}
              onChange={(e) => setDetails(e.target.value)}
              className="field-input mt-1.5 !min-h-24"
            />
            <p role="alert" className="mt-1.5 min-h-5 text-sm text-danger">
              {state === 'failed' ? t('report.failed') : ''}
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => dialog.current?.close()}
                className="btn btn-quiet flex-1"
              >
                {t('report.cancel')}
              </button>
              <button
                type="submit"
                disabled={!reason || state === 'busy'}
                className="btn btn-primary flex-1"
              >
                {state === 'busy' ? t('report.sending') : t('report.send')}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  )
}
