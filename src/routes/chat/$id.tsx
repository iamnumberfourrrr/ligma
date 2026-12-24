import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { AppFrame, Missing, NeedSignIn, refreshNavBadges } from '#/components/app-frame'
import { Avatar, Chips, Form, Icon, useSheet, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { groupByDay, MAX_MESSAGE_LENGTH, MAX_PIN_LENGTH, QUICK_REPLIES } from '#/lib/chat'
import { useChatSocket } from '#/lib/chat-socket'
import { dayLabel, hm, zoned } from '#/lib/format'
import { REPORT_REASONS, type ReportReason } from '#/lib/moderation'
import {
  type ChatMessage,
  type ChatThread,
  deleteMessage,
  getChat,
  getNewMessages,
  getOlderMessages,
  sendMessage,
  setPinnedNote,
} from '#/server/chat'
import { reportContent } from '#/server/moderation'

export const Route = createFileRoute('/chat/$id')({
  loader: ({ params }) => getChat({ data: { id: params.id } }),
  // Always load fresh: a cached thread would hide messages sent while away.
  staleTime: 0,
  component: ChatThreadPage,
})

function ChatThreadPage() {
  const thread = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const { t } = useI18n()
  if (!user) {
    return (
      <AppFrame title={t('chat.title')} back="/chat" tab="chat">
        <NeedSignIn>{t('chat.signedOutThread')}</NeedSignIn>
      </AppFrame>
    )
  }
  if (!thread) {
    return (
      <AppFrame title={t('chat.title')} back="/chat" tab="chat">
        <Missing>{t('chat.notFoundHint')}</Missing>
      </AppFrame>
    )
  }
  return <ThreadView key={thread.id} thread={thread} />
}

/** Adds messages that are not listed yet, keeping them in time order. */
function merge(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const known = new Set(current.map((m) => m.id))
  const fresh = incoming.filter((m) => !known.has(m.id))
  return fresh.length === 0 ? current : [...current, ...fresh].sort((a, b) => a.at - b.at)
}

function ThreadView({ thread }: { thread: ChatThread }) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const sheet = useSheet()
  const [messages, setMessages] = useState(thread.messages)
  const [pin, setPin] = useState(thread.pinnedNote)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [hasMore, setHasMore] = useState(thread.hasMore)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const latest = useRef(0)
  latest.current = messages.at(-1)?.at ?? 0

  // Opening the thread read it on the server: let the nav badge catch up.
  useEffect(() => {
    refreshNavBadges()
  }, [])

  // New messages and deletions arrive over a WebSocket. Each time it opens (first
  // connect, or after the network dropped) one fetch picks up what was missed.
  const connection = useChatSocket(thread.id, {
    onEvent: (event) => {
      if (event.type === 'message') setMessages((current) => merge(current, [event.message]))
      else setMessages((current) => current.filter((m) => m.id !== event.id))
    },
    onOpen: () => {
      getNewMessages({ data: { id: thread.id, after: latest.current } })
        .then((fresh) => setMessages((current) => merge(current, fresh)))
        .catch(() => {})
    },
  })

  async function loadOlder() {
    const first = messages[0]
    if (!first || loadingOlder) return
    setLoadingOlder(true)
    try {
      const older = await getOlderMessages({
        data: { id: thread.id, before: { at: first.at, id: first.id } },
      })
      setMessages((current) => merge(current, older.messages))
      setHasMore(older.hasMore)
    } catch {
      // Leave the button in place to try again.
    } finally {
      setLoadingOlder(false)
    }
  }

  async function remove(id: string) {
    try {
      await deleteMessage({ data: { messageId: id } })
      setMessages((current) => current.filter((m) => m.id !== id))
    } catch {
      toast(t('chat.errorDelete'))
    }
  }

  const newest = messages.at(-1)?.id
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when a new last message arrives, not when older ones load.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [newest])

  async function send(text: string) {
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    try {
      const sent = await sendMessage({ data: { id: thread.id, body } })
      setMessages((current) => merge(current, [sent]))
      if (text === draft) setDraft('')
    } catch (error) {
      const code = error instanceof Error ? error.message : ''
      toast(
        t(
          code === 'BLOCKED'
            ? 'chat.errorBlocked'
            : code === 'RATE_LIMITED'
              ? 'chat.errorSlowDown'
              : 'chat.errorSend',
        ),
      )
    } finally {
      setSending(false)
    }
  }

  const openActions = (message: ChatMessage) =>
    sheet.open(
      (close) => (
        <MessageActions
          message={message}
          mine={message.sender.id === thread.meId}
          canModerate={thread.canModerate}
          onDelete={() => {
            close()
            void remove(message.id)
          }}
          onClose={close}
        />
      ),
      t('chat.messageActions'),
    )

  const openPin = () =>
    sheet.open(
      (close) => (
        <PinForm
          chatId={thread.id}
          note={pin ?? ''}
          onSaved={(note) => {
            setPin(note)
            close()
          }}
        />
      ),
      t('chat.pinTitle'),
    )

  const title = thread.title || t('chat.untitled')
  const direct = thread.kind === 'direct'
  const quick = QUICK_REPLIES[direct ? 'direct' : 'shared'][locale]
  const days = groupByDay(messages, (at) => zoned(at).key)
  const info = t('chat.open')

  return (
    <AppFrame
      title={title}
      back="/chat"
      tab="chat"
      hideNav
      noAd
      right={
        thread.link?.to === 'event' ? (
          <Link to="/e/$slug" params={{ slug: thread.link.value }} className="ib" aria-label={info}>
            <Icon name="info-circle" />
          </Link>
        ) : thread.link?.to === 'club' ? (
          <Link to="/c/$slug" params={{ slug: thread.link.value }} className="ib" aria-label={info}>
            <Icon name="info-circle" />
          </Link>
        ) : thread.link?.to === 'user' ? (
          <Link to="/u/$id" params={{ id: thread.link.value }} className="ib" aria-label={info}>
            <Icon name="info-circle" />
          </Link>
        ) : undefined
      }
    >
      {pin ? (
        <p className="pin">
          <Icon name="pin" />
          <span className="grow">{pin}</span>
          {thread.canPin && (
            <button type="button" className="ib" aria-label={t('chat.pinEdit')} onClick={openPin}>
              <Icon name="pencil" />
            </button>
          )}
        </p>
      ) : (
        thread.canPin && (
          <button type="button" className="btn s line" onClick={openPin}>
            <Icon name="pin" />
            {t('chat.pinAdd')}
          </button>
        )
      )}
      {direct && thread.replyMinutes !== null && thread.replyMinutes <= 60 && (
        <p className="muted sm center">{t('chat.repliesFast')}</p>
      )}

      {hasMore && (
        <p className="center">
          <button type="button" className="btn s line" disabled={loadingOlder} onClick={loadOlder}>
            {t('chat.loadOlder')}
          </button>
        </p>
      )}
      <div className="msgs" id="msgs" role="log" aria-label={t('chat.messagesLabel')}>
        {messages.length === 0 ? (
          <p className="muted center">{t('chat.hello')}</p>
        ) : (
          days.map((day) => (
            <DayRun key={day.key} at={day.at}>
              {day.messages.map((message) => {
                const mine = message.sender.id === thread.meId
                return (
                  <div key={message.id} className={mine ? 'msg mine' : 'msg'}>
                    {!mine && (
                      <Avatar
                        name={message.sender.name}
                        hue={message.sender.hue}
                        image={message.sender.image}
                        size="sm"
                      />
                    )}
                    <button
                      type="button"
                      className="bb"
                      aria-haspopup="dialog"
                      onClick={() => openActions(message)}
                    >
                      {!direct && !mine && <b className="sm">{message.sender.name}</b>}
                      {mine && <span className="sr-only">{t('chat.you')}: </span>}
                      <span className="tx">{message.body}</span>
                      <span className="tm">{hm(message.at)}</span>
                    </button>
                  </div>
                )
              })}
            </DayRun>
          ))
        )}
        <div ref={end} />
      </div>

      <Form
        className="compose"
        onSubmit={(e) => {
          e.preventDefault()
          void send(draft)
        }}
      >
        {connection === 'offline' && (
          <p role="status" className="muted sm center">
            {t('chat.reconnecting')}
          </p>
        )}
        <div className="qr2">
          {quick.map((text) => (
            <button
              key={text}
              type="button"
              className="chip"
              disabled={sending}
              onClick={() => void send(text)}
            >
              {text}
            </button>
          ))}
        </div>
        <div className="cbox">
          <input
            className="in"
            id="message"
            name="tx"
            autoComplete="off"
            maxLength={MAX_MESSAGE_LENGTH}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t('chat.placeholder')}
            aria-label={t('chat.placeholder')}
          />
          <button
            type="submit"
            className="btn"
            aria-label={t('chat.send')}
            disabled={sending || !draft.trim()}
          >
            <Icon name="send" />
          </button>
        </div>
      </Form>
    </AppFrame>
  )
}

/** One day's messages under its date line. */
function DayRun({ at, children }: { at: number; children: React.ReactNode }) {
  const { locale } = useI18n()
  const [label, weekday] = dayLabel(at, locale)
  return (
    <>
      <p className="dsep">
        <time dateTime={new Date(at).toISOString()}>
          {label} · {weekday}
        </time>
      </p>
      {children}
    </>
  )
}

const REASON_LABEL: Record<ReportReason, MessageKey> = {
  spam: 'report.reasonSpam',
  harassment: 'report.reasonHarassment',
  inappropriate: 'report.reasonInappropriate',
  scam: 'report.reasonScam',
  other: 'report.reasonOther',
}

/** The sheet behind a bubble: delete your own message, or report someone else's. */
function MessageActions({
  message,
  mine,
  canModerate,
  onDelete,
  onClose,
}: {
  message: ChatMessage
  mine: boolean
  canModerate: boolean
  onDelete: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const toast = useToast()
  const [reason, setReason] = useState<ReportReason>('spam')
  const [reporting, setReporting] = useState(false)
  const [busy, setBusy] = useState(false)

  async function report() {
    setBusy(true)
    try {
      await reportContent({
        data: { targetType: 'message', targetId: message.id, reason, details: '' },
      })
      toast(t('report.sentTitle'))
      onClose()
    } catch {
      toast(t('report.failed'))
      setBusy(false)
    }
  }

  return (
    <>
      <h2 className="sht">{mine ? t('chat.yourMessage') : message.sender.name}</h2>
      <p className="quoted">{message.body}</p>
      {reporting ? (
        <>
          <p className="muted sm">{t('report.why')}</p>
          <Chips
            mini
            label={t('report.why')}
            items={REPORT_REASONS.map((id) => ({ id, label: t(REASON_LABEL[id]) }))}
            value={reason}
            onChange={setReason}
          />
          <button type="button" className="btn wide" disabled={busy} onClick={report}>
            <Icon name="flag" />
            {t('report.send')}
          </button>
        </>
      ) : (
        <>
          {(mine || canModerate) && (
            <button type="button" className="btn danger wide" onClick={onDelete}>
              <Icon name="trash" />
              {t('chat.delete')}
            </button>
          )}
          {!mine && (
            <button type="button" className="btn line wide" onClick={() => setReporting(true)}>
              <Icon name="flag" />
              {t('report.message')}
            </button>
          )}
        </>
      )}
      <button type="button" className="btn line wide" onClick={onClose}>
        {t('ui.close')}
      </button>
    </>
  )
}

/** The host's or admin's form for the note pinned at the top of the chat. */
function PinForm({
  chatId,
  note,
  onSaved,
}: {
  chatId: string
  note: string
  onSaved: (note: string | null) => void
}) {
  const { t } = useI18n()
  const toast = useToast()
  const [value, setValue] = useState(note)
  const [busy, setBusy] = useState(false)

  async function save(next: string) {
    setBusy(true)
    try {
      const saved = await setPinnedNote({ data: { id: chatId, note: next } })
      onSaved(saved.pinnedNote)
    } catch {
      toast(t('ui.error'))
      setBusy(false)
    }
  }

  return (
    <Form
      onSubmit={(e) => {
        e.preventDefault()
        void save(value)
      }}
    >
      <h2 className="sht">{t('chat.pinTitle')}</h2>
      <label className="f">
        {t('chat.pinLabel')}
        <input
          className="in"
          value={value}
          maxLength={MAX_PIN_LENGTH}
          onChange={(e) => setValue(e.target.value)}
          placeholder={t('chat.pinPlaceholder')}
        />
      </label>
      <button type="submit" className="btn wide" disabled={busy}>
        <Icon name="pin" />
        {t('ui.save')}
      </button>
      {note && (
        <button type="button" className="btn line wide" disabled={busy} onClick={() => save('')}>
          {t('chat.pinRemove')}
        </button>
      )}
    </Form>
  )
}
