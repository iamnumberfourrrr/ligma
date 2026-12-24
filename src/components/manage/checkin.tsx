import { useCallback, useEffect, useRef, useState } from 'react'
import { Avatar, Bar, Icon } from '#/components/ui'
import { useI18n } from '#/i18n'
import { hm } from '#/lib/format'
import { type ScanResult, scanTicket, setCheckIn } from '#/server/manage'
import { seated, type TabProps, useRun } from './shared'

/** The part of the Shape Detection API used here; it is not in TypeScript's DOM types yet. */
type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
type DetectorClass = new (options: { formats: string[] }) => Detector
const detectorClass = (): DetectorClass | undefined =>
  (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector

type Camera = 'off' | 'starting' | 'on' | 'noDetector' | 'noCamera'

export function CheckIn({ data }: TabProps) {
  const { t } = useI18n()
  const { busy, run } = useRun()
  const { event } = data
  const guests = seated(data)
  const arrived = guests.filter((guest) => guest.checkedInAt).length
  const open = !event.cancelled

  const [camera, setCamera] = useState<Camera>('off')
  const [last, setLast] = useState<ScanResult | null>(null)
  const [code, setCode] = useState('')
  const [query, setQuery] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  /** What was just read, so a ticket held in front of the lens is sent once. */
  const seen = useRef({ value: '', at: 0 })
  const sending = useRef(false)

  const submit = useCallback(
    async (value: string) => {
      if (sending.current) return
      sending.current = true
      try {
        const result = await run('scan', () =>
          scanTicket({ data: { eventId: event.id, code: value } }),
        )
        if (result) {
          setLast(result)
          if (result.result === 'ok') navigator.vibrate?.(60)
        }
      } finally {
        sending.current = false
      }
    },
    [run, event.id],
  )

  const stop = useCallback(() => {
    for (const track of stream.current?.getTracks() ?? []) track.stop()
    stream.current = null
    setCamera((state) => (state === 'on' || state === 'starting' ? 'off' : state))
  }, [])
  useEffect(() => stop, [stop])

  const start = async () => {
    const Detector = detectorClass()
    if (!Detector) return setCamera('noDetector')
    setCamera('starting')
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      setCamera('on')
    } catch {
      setCamera('noCamera')
    }
  }

  // While the camera is on: show it and look for a QR code a few times a second.
  useEffect(() => {
    const Detector = detectorClass()
    const element = video.current
    if (camera !== 'on' || !Detector || !element || !stream.current) return
    element.srcObject = stream.current
    void element.play().catch(() => {})
    const detector = new Detector({ formats: ['qr_code'] })
    let live = true
    const timer = setInterval(async () => {
      if (!live || sending.current || element.readyState < 2) return
      try {
        const value = (await detector.detect(element))[0]?.rawValue
        if (!value || !live) return
        const now = Date.now()
        if (value === seen.current.value && now - seen.current.at < 4000) return
        seen.current = { value, at: now }
        void submit(value)
      } catch {
        // A frame that cannot be read is skipped; the next one is tried.
      }
    }, 300)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [camera, submit])

  const shown = guests.filter((guest) => guest.name.toLowerCase().includes(query.toLowerCase()))
  const scanning = camera === 'on' || camera === 'starting'

  return (
    <>
      <div className="ckp">
        <b>
          {arrived}/{guests.length}
        </b>{' '}
        {t('manage.ck.arrived')}
        <Bar value={arrived} max={guests.length} />
      </div>
      <div className={camera === 'on' ? 'scan live' : 'scan'} aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
        {camera === 'on' ? <video ref={video} muted playsInline /> : <Icon name="qrcode" />}
      </div>
      {open && (
        <>
          <button
            type="button"
            className={scanning ? 'btn line wide' : 'btn wide'}
            disabled={camera === 'starting'}
            onClick={scanning ? stop : start}
          >
            <Icon name={scanning ? 'x' : 'scan'} />
            {camera === 'starting'
              ? t('manage.ck.starting')
              : scanning
                ? t('manage.ck.stop')
                : t('manage.ck.scan')}
          </button>
          <div id="scanres" role="status" aria-live="polite">
            {last ? (
              <ScanCard result={last} timezone={event.timezone} />
            ) : guests.length > 0 && arrived === guests.length ? (
              <div className="card scanmsg">
                <Icon name="confetti" /> {t('manage.ck.allIn')}
              </div>
            ) : null}
          </div>
          <p className="muted sm">
            {camera === 'noDetector'
              ? t('manage.ck.noDetector')
              : camera === 'noCamera'
                ? t('manage.ck.noCamera')
                : t('manage.ck.hint')}
          </p>
          <form
            className="tkrow ckcode"
            onSubmit={(e) => {
              e.preventDefault()
              if (!code.trim()) return
              void submit(code).then(() => setCode(''))
            }}
          >
            <input
              className="in"
              name="code"
              placeholder="LG-4F2A9C"
              aria-label={t('manage.ck.codeLabel')}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={400}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button type="submit" className="btn s" disabled={busy === 'scan' || !code.trim()}>
              {t('manage.ck.codeGo')}
            </button>
          </form>
        </>
      )}
      <label className="search">
        <Icon name="search" />
        <input
          type="search"
          placeholder={t('manage.ck.find')}
          aria-label={t('manage.ck.find')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div id="cklist">
        {shown.map((guest) => {
          const here = Boolean(guest.checkedInAt)
          return (
            <div className="li" key={guest.id}>
              <Avatar name={guest.name} hue={guest.hue} image={guest.image} />
              <div className="grow">
                <b>{guest.name}</b>
                <p className="muted sm">
                  {here ? t('status.checkedIn') : t('manage.ck.notHere')}
                  {guest.paymentState === 'receipt' ? ` · ${t('status.paymentCheck')}` : ''}
                </p>
              </div>
              <button
                type="button"
                className={here ? 'btn s sec2' : 'btn s'}
                disabled={!open || busy !== null}
                aria-pressed={here}
                onClick={() =>
                  run(`ck:${guest.id}`, () =>
                    setCheckIn({
                      data: { eventId: event.id, registrationId: guest.id, checkedIn: !here },
                    }),
                  )
                }
              >
                {here ? (
                  <>
                    <Icon name="check" />
                    {t('manage.ck.here')}
                  </>
                ) : (
                  'Check-in'
                )}
              </button>
            </div>
          )
        })}
      </div>
    </>
  )
}

/** What the last scan or typed code did. */
function ScanCard({ result, timezone }: { result: ScanResult; timezone: string }) {
  const { t } = useI18n()
  if (result.result === 'ok') {
    return (
      <div className="card scanok">
        <Icon name="circle-check" />
        <div>
          <b>{result.name}</b>
          <p className="muted sm">
            {[result.ticket, result.code, result.receiptPending ? t('status.paymentCheck') : null]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>
    )
  }
  return (
    <div className="card scanok scanno">
      <Icon name="alert-triangle" />
      <div>
        {'name' in result && <b>{result.name}</b>}
        <p className="sm">
          {result.result === 'already'
            ? t('manage.ck.already', { time: hm(result.at, timezone) })
            : result.result === 'notConfirmed'
              ? t(`manage.ck.notConfirmed.${result.status}`, { name: result.name })
              : t(`manage.ck.${result.result}`)}
        </p>
      </div>
    </div>
  )
}
