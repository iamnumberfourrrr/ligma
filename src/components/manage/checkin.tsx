import { useCallback, useEffect, useRef, useState } from 'react'
import { Avatar, Bar, Form, Icon } from '#/components/ui'
import { useI18n } from '#/i18n'
import { hm } from '#/lib/format'
import { createQrReader, type QrReader } from '#/lib/qr-reader'
import { type ScanResult, scanTicket, setCheckIn } from '#/server/manage'
import { seated, type TabProps, useRun } from './shared'

type Camera = 'off' | 'starting' | 'on' | 'blocked' | 'unsupported' | 'noCamera'

/** How long the same ticket has to be out of sight before it counts as shown again. */
const SAME_TICKET_MS = 4000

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
  const reader = useRef<QrReader | null>(null)
  /** Counts starts and stops, so a camera that opens after the host left is closed again. */
  const attempt = useRef(0)

  /** Sends a code; false when it could not be sent. */
  const submit = useCallback(
    async (value: string): Promise<boolean> => {
      if (sending.current) return false
      sending.current = true
      try {
        const result = await run('scan', () =>
          scanTicket({ data: { eventId: event.id, code: value } }),
        )
        if (!result) return false
        setLast(result)
        if (result.result === 'ok') navigator.vibrate?.(60)
        return true
      } finally {
        sending.current = false
      }
    },
    [run, event.id],
  )

  const stop = useCallback(() => {
    attempt.current += 1
    for (const track of stream.current?.getTracks() ?? []) track.stop()
    stream.current = null
    setCamera((state) => (state === 'on' || state === 'starting' ? 'off' : state))
  }, [])
  useEffect(() => stop, [stop])

  const start = async () => {
    // Missing without HTTPS, and in the browsers some chat apps open links in.
    if (!navigator.mediaDevices?.getUserMedia) return setCamera('unsupported')
    attempt.current += 1
    const mine = attempt.current
    setCamera('starting')
    let opened: MediaStream | null = null
    try {
      opened = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      })
      reader.current ??= await createQrReader()
      if (mine === attempt.current) {
        stream.current = opened
        // The phone can take the camera away, for a call or another app.
        for (const track of opened.getTracks()) track.addEventListener('ended', stop)
        return setCamera('on')
      }
    } catch (error) {
      if (mine === attempt.current) {
        const refused = error instanceof DOMException && error.name === 'NotAllowedError'
        setCamera(refused ? 'blocked' : 'noCamera')
      }
    }
    // Failed, or the host left while the browser was still asking: let the camera go.
    for (const track of opened?.getTracks() ?? []) track.stop()
  }

  // While the camera is on: show it and look for a QR code a few times a second.
  useEffect(() => {
    const element = video.current
    const read = reader.current
    if (camera !== 'on' || !read || !element || !stream.current) return
    element.srcObject = stream.current
    const play = () => void element.play().catch(() => {})
    play()
    // Phones pause the picture while the page is in the background.
    const resume = () => document.visibilityState === 'visible' && play()
    document.addEventListener('visibilitychange', resume)

    let live = true
    let timer: ReturnType<typeof setTimeout>
    const look = async () => {
      try {
        const value = element.readyState < 2 || sending.current ? null : await read(element)
        if (value && live) {
          const { current } = seen
          const held = value === current.value && Date.now() - current.at < SAME_TICKET_MS
          const done = held || (await submit(value))
          // Counted from the last sight of it, so a ticket held still is sent once. One
          // that could not be sent is forgotten, to be tried again.
          seen.current = done ? { value, at: Date.now() } : { value: '', at: 0 }
        }
      } catch {
        // A frame that cannot be read is skipped; the next one is tried.
      }
      if (live) timer = setTimeout(look, 250)
    }
    void look()
    return () => {
      live = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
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
          {/* Right under the picture: on a phone, anything lower is out of sight while scanning. */}
          <div id="scanres" role="status" aria-live="polite">
            {last ? (
              <ScanCard result={last} timezone={event.timezone} />
            ) : guests.length > 0 && arrived === guests.length ? (
              <div className="card scanmsg">
                <Icon name="confetti" /> {t('manage.ck.allIn')}
              </div>
            ) : null}
          </div>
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
          <p className="muted sm" role="status">
            {camera === 'blocked' || camera === 'unsupported' || camera === 'noCamera'
              ? t(`manage.ck.${camera}`)
              : t('manage.ck.hint')}
          </p>
          <Form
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
          </Form>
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
