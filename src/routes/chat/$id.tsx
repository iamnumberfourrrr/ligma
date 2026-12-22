import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { Avatar } from '#/components/avatar'
import { BackIcon } from '#/components/icons'
import { ReportButton } from '#/components/report-button'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { MAX_MESSAGE_LENGTH } from '#/lib/chat'
import { useChatSocket } from '#/lib/chat-socket'
import { formatTime } from '#/lib/format'
import {
  type ChatMessage,
  type ChatThread,
  deleteMessage,
  getChat,
  getNewMessages,
  getOlderMessages,
  sendMessage,
} from '#/server/chat'

export const Route = createFileRoute('/chat/$id')({
  loader: ({ params }) => getChat({ data: { id: params.id } }),
  // Always load fresh: a cached thread would hide messages sent while away.
  staleTime: 0,
  component: ChatThreadPage,
})

const KIND_LABEL: Record<ChatThread['kind'], MessageKey> = {
  direct: 'chat.kindDirect',
  group: 'chat.kindGroup',
  event: 'chat.kindEvent',
  club: 'chat.kindClub',
}

function ChatThreadPage() {
  const thread = Route.useLoaderData()
  const { t } = useI18n()
  if (!thread) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6">
        <h1 className="font-serif text-2xl font-bold">{t('chat.notFound')}</h1>
        <p className="mt-2 text-ink-soft">{t('chat.notFoundHint')}</p>
        <Link to="/chat" className="btn btn-primary mt-6 self-start">
          {t('chat.backToChats')}
        </Link>
      </main>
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
  const [messages, setMessages] = useState(thread.messages)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(false)
  const [hasMore, setHasMore] = useState(thread.hasMore)
  const [loadingOlder, setLoadingOlder] = useState(false)
  /** The message whose actions (delete, report) are showing. */
  const [selected, setSelected] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const latest = useRef(0)
  latest.current = messages.at(-1)?.at ?? 0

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
    setSelected(null)
    try {
      await deleteMessage({ data: { messageId: id } })
      setMessages((current) => current.filter((m) => m.id !== id))
    } catch {
      setFailed(true)
    }
  }

  const newest = messages.at(-1)?.id
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when a new last message arrives, not when older ones load.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [newest])

  async function send() {
    const body = draft.trim()
    if (!body || sending) return
    setSending(true)
    setFailed(false)
    try {
      const sent = await sendMessage({ data: { id: thread.id, body } })
      setMessages((current) => merge(current, [sent]))
      setDraft('')
    } catch {
      setFailed(true)
    } finally {
      setSending(false)
    }
  }

  const title = thread.title || t('chat.untitled')
  const heading = (
    <span className="min-w-0">
      <span className="block truncate font-bold">{title}</span>
      <span className="block text-xs text-ink-soft">{t(KIND_LABEL[thread.kind])}</span>
    </span>
  )
  const linkClass = 'flex min-h-11 min-w-0 flex-1 items-center rounded-lg px-1 hover:bg-sunken'

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <header className="sticky top-0 z-10 flex items-center gap-1 border-b border-line bg-ground px-2 pt-[max(0.25rem,env(safe-area-inset-top))] pb-1">
        <Link
          to="/chat"
          aria-label={t('chat.backToChats')}
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-sunken"
        >
          <BackIcon />
        </Link>
        <h1 className="flex min-w-0 flex-1 text-base">
          {thread.link?.to === 'event' ? (
            <Link to="/e/$slug" params={{ slug: thread.link.value }} className={linkClass}>
              {heading}
            </Link>
          ) : thread.link?.to === 'club' ? (
            <Link to="/c/$slug" params={{ slug: thread.link.value }} className={linkClass}>
              {heading}
            </Link>
          ) : thread.link?.to === 'user' ? (
            <Link to="/u/$id" params={{ id: thread.link.value }} className={linkClass}>
              {heading}
            </Link>
          ) : (
            <span className="flex min-h-11 items-center px-1">{heading}</span>
          )}
        </h1>
      </header>

      <main className="flex flex-1 flex-col justify-end px-4 py-4">
        {messages.length === 0 ? (
          <p className="mx-auto max-w-[40ch] py-10 text-center text-ink-soft">
            {t('chat.threadEmpty')}
          </p>
        ) : (
          <>
            {hasMore && (
              <button
                type="button"
                disabled={loadingOlder}
                onClick={loadOlder}
                className="btn btn-quiet mb-2 self-center"
              >
                {loadingOlder ? t('reg.working') : t('chat.loadOlder')}
              </button>
            )}
            <ol aria-label={t('chat.messagesLabel')} aria-live="polite" className="flex flex-col">
              {messages.map((message, index) => {
                const mine = message.sender.id === thread.meId
                const previous = messages[index - 1]
                const startsRun =
                  !previous ||
                  previous.sender.id !== message.sender.id ||
                  message.at - previous.at > 5 * 60_000
                const showName = startsRun && !mine && thread.kind !== 'direct'
                return (
                  <li
                    key={message.id}
                    className={`flex max-w-[85%] gap-2 ${mine ? 'self-end' : 'self-start'} ${startsRun ? 'mt-3' : 'mt-1'}`}
                  >
                    {!mine && thread.kind !== 'direct' && (
                      <span className="w-8 shrink-0">
                        {startsRun && (
                          <Avatar
                            name={message.sender.name}
                            image={message.sender.image}
                            className="size-8 text-sm"
                          />
                        )}
                      </span>
                    )}
                    <div className={`min-w-0 ${mine ? 'text-right' : ''}`}>
                      {showName && (
                        <p className="mb-0.5 text-xs font-bold text-ink-soft">
                          {message.sender.name}
                        </p>
                      )}
                      <button
                        type="button"
                        aria-expanded={selected === message.id}
                        onClick={() => setSelected(selected === message.id ? null : message.id)}
                        className={`inline-block rounded-2xl px-3.5 py-2 text-left leading-snug whitespace-pre-line [overflow-wrap:anywhere] ${
                          mine ? 'bg-primary text-primary-ink' : 'border border-line bg-surface'
                        }`}
                      >
                        {mine && <span className="sr-only">{t('chat.you')}: </span>}
                        {message.body}
                      </button>
                      {selected === message.id && (
                        <div className={`flex gap-4 ${mine ? 'justify-end' : ''}`}>
                          {(mine || thread.canModerate) && (
                            <button
                              type="button"
                              onClick={() => remove(message.id)}
                              className="min-h-11 text-sm font-bold text-danger underline"
                            >
                              {t('chat.delete')}
                            </button>
                          )}
                          {!mine && (
                            <ReportButton
                              targetType="message"
                              targetId={message.id}
                              label={t('report.message')}
                            />
                          )}
                        </div>
                      )}
                      {startsRun && (
                        <time
                          dateTime={new Date(message.at).toISOString()}
                          className="mt-0.5 block text-xs text-ink-soft tabular-nums"
                        >
                          {formatTime(new Date(message.at), 'Asia/Ho_Chi_Minh', locale)}
                        </time>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          </>
        )}
        <div ref={end} />
      </main>

      <form
        className="sticky bottom-0 border-t border-line bg-surface px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <div className="flex items-end gap-2">
          <label htmlFor="message" className="sr-only">
            {t('chat.messageLabel')}
          </label>
          <textarea
            id="message"
            rows={1}
            maxLength={MAX_MESSAGE_LENGTH}
            value={draft}
            placeholder={t('chat.messagePlaceholder')}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends; Shift+Enter makes a new line. Composing Vietnamese with an IME must not send.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void send()
              }
            }}
            aria-describedby="message-error"
            className="field-input max-h-32 min-h-12 flex-1 resize-none [field-sizing:content]"
          />
          <button type="submit" disabled={sending || !draft.trim()} className="btn btn-primary">
            {t('chat.send')}
          </button>
        </div>
        <p id="message-error" role="alert" className="text-sm font-medium text-danger">
          {failed ? t('chat.errorSend') : ''}
        </p>
        <p role="status" className="text-sm text-ink-soft">
          {connection === 'offline' ? t('chat.reconnecting') : ''}
        </p>
      </form>
    </div>
  )
}
