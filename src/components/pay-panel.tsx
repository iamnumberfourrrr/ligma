import { useEffect, useState } from 'react'
import { Icon, QR, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { bankText, money } from '#/lib/format'
import { shrink } from '#/lib/image-upload'
import { MAX_UPLOAD_BYTES } from '#/lib/media'
import { transferMemo, vietQrPayload } from '#/lib/vietqr'
import { getPaymentInfo, type PaymentInfo } from '#/server/event-page'

/** Shrinks a receipt photo and stores it; returns its key. Works without an account. */
export async function uploadReceipt(file: File): Promise<string> {
  let body: Blob
  try {
    body = await shrink(file, 1600)
  } catch {
    throw new Error('NOT_AN_IMAGE')
  }
  if (body.size > MAX_UPLOAD_BYTES) throw new Error('TOO_LARGE')
  const response = await fetch('/api/receipt', { method: 'POST', body })
  if (!response.ok) {
    throw new Error(
      response.status === 413 ? 'TOO_LARGE' : response.status === 415 ? 'NOT_AN_IMAGE' : 'FAILED',
    )
  }
  return ((await response.json()) as { key: string }).key
}

/** "A1B2C3D4": the short code of an event in a transfer memo, from the tail of its slug. */
export const eventMemoCode = (slug: string): string =>
  (slug.split('-').at(-1) ?? slug)
    .replace(/[^0-9a-z]/gi, '')
    .slice(0, 8)
    .toUpperCase()

/** Loads where guests pay the host. `undefined` while loading, null when there is none. */
export function usePaymentInfo(eventId: string, enabled: boolean): PaymentInfo | null | undefined {
  const [info, setInfo] = useState<PaymentInfo | null | undefined>(undefined)
  useEffect(() => {
    if (!enabled) return
    let live = true
    getPaymentInfo({ data: { eventId } })
      .then((value) => live && setInfo(value))
      .catch(() => live && setInfo(null))
    return () => {
      live = false
    }
  }, [eventId, enabled])
  return info
}

/**
 * The bank-transfer block: a VietQR code built from the host's bank details with the
 * amount and memo filled in, the same facts as text, and the receipt upload.
 */
export function VietQrPanel({
  info,
  amountVnd,
  eventSlug,
  payerName,
  receiptName,
  onReceipt,
}: {
  info: PaymentInfo | null | undefined
  amountVnd: number
  eventSlug: string
  payerName: string
  /** File name of the receipt already uploaded, if any. */
  receiptName: string | null
  onReceipt: (key: string, name: string) => void
}) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  if (info === undefined) return <p className="muted sm">{t('event.pay.loading')}</p>
  if (info === null) return <p className="note">{t('event.pay.noBank')}</p>
  const memo = transferMemo(eventMemoCode(eventSlug), bankText(payerName))
  const payload = vietQrPayload({
    bankBin: info.bankBin,
    accountNumber: info.accountNumber,
    amountVnd,
    memo,
  })
  return (
    <>
      <div className="vqr">
        <QR value={payload} size={168} label={t('event.pay.qrLabel')} />
        <dl>
          <dt>{t('event.pay.bank')}</dt>
          <dd>{info.bankName}</dd>
          <dt>{t('event.pay.account')}</dt>
          <dd>{info.accountNumber}</dd>
          <dt>{t('event.pay.holder')}</dt>
          <dd>{info.accountName}</dd>
          <dt>{t('event.pay.amount')}</dt>
          <dd>
            <b>{money(amountVnd, locale)}</b>
          </dd>
          <dt>{t('event.pay.memo')}</dt>
          <dd>
            <code>{memo}</code>
          </dd>
        </dl>
      </div>
      <label className={`btn line wide file ${busy ? 'busy' : ''}`}>
        <Icon name="upload" />
        {busy ? t('event.pay.uploading') : (receiptName ?? t('event.pay.upload'))}
        <input
          type="file"
          accept="image/*"
          hidden
          disabled={busy}
          onChange={async (event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            setBusy(true)
            try {
              onReceipt(await uploadReceipt(file), file.name)
            } catch (error) {
              const code = error instanceof Error ? error.message : ''
              toast(
                t(
                  code === 'TOO_LARGE'
                    ? 'upload.errorSize'
                    : code === 'NOT_AN_IMAGE'
                      ? 'upload.errorType'
                      : 'upload.errorFailed',
                ),
              )
            } finally {
              setBusy(false)
            }
          }}
        />
      </label>
    </>
  )
}
