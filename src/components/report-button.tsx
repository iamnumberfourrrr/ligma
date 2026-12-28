import { useId, useState } from 'react'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import {
  MAX_REPORT_DETAILS,
  REPORT_REASONS,
  type ReportReason,
  type ReportTarget,
} from '#/lib/moderation'
import { reportContent } from '#/server/moderation'
import { Sheet } from './ui/overlay'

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
  const id = useId()
  const [shown, setShown] = useState(false)
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')
  const [state, setState] = useState<'form' | 'busy' | 'sent' | 'failed'>('form')
  const close = () => setShown(false)

  function open() {
    setReason(null)
    setDetails('')
    setState('form')
    setShown(true)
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
      <button type="button" onClick={open} className={`report ${className}`}>
        {label}
      </button>
      <Sheet open={shown} onClose={close} label={label}>
        {state === 'sent' ? (
          <>
            <h2 className="sht">{t('report.sentTitle')}</h2>
            <p className="muted">{t('report.sentBody')}</p>
            <button
              type="button"
              // biome-ignore lint/a11y/noAutofocus: the only control left in the sheet.
              autoFocus
              onClick={close}
              className="btn wide"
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
            <h2 className="sht">{label}</h2>
            <fieldset>
              <legend className="f">{t('report.why')}</legend>
              {REPORT_REASONS.map((value) => (
                <label key={value} className="choice">
                  <input
                    type="radio"
                    name="reason"
                    value={value}
                    checked={reason === value}
                    onChange={() => setReason(value)}
                  />
                  {t(REASON_LABEL[value])}
                </label>
              ))}
            </fieldset>
            <label htmlFor={`${id}-details`} className="f">
              {t('report.details')}
            </label>
            <textarea
              id={`${id}-details`}
              value={details}
              maxLength={MAX_REPORT_DETAILS}
              onChange={(e) => setDetails(e.target.value)}
              className="in"
            />
            <p role="alert" className="err">
              {state === 'failed' ? t('report.failed') : ''}
            </p>
            <div className="row">
              <button type="button" onClick={close} className="btn line grow">
                {t('report.cancel')}
              </button>
              <button type="submit" disabled={!reason || state === 'busy'} className="btn grow">
                {state === 'busy' ? t('report.sending') : t('report.send')}
              </button>
            </div>
          </form>
        )}
      </Sheet>
    </>
  )
}
