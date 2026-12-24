import { useRouteContext } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { ReportButton } from '#/components/report-button'
import { Avatar, Icon, useSheet, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { ago } from '#/lib/format'
import { defaultThreadRange, MAX_REPLY, MAX_THREAD_TITLE } from '#/lib/reading'
import { createThread, getThread, replyToThread, type ThreadDetail } from '#/server/threads'
import { useReadingRefresh } from './log-sheet'

/** Opens a discussion thread: its replies and, when signed in, the reply box. */
export function useThreadSheet(): (id: string) => void {
  const sheet = useSheet()
  const { t } = useI18n()
  return useCallback(
    (id: string) => sheet.open((close) => <ThreadSheet id={id} close={close} />, t('book.thread')),
    [sheet, t],
  )
}

/** Opens the "new thread" form for a book. */
export function useNewThreadSheet(): (book: {
  id: string
  title: string
  pages: number
  myPage: number | null
}) => void {
  const sheet = useSheet()
  const { t } = useI18n()
  return useCallback(
    (book) =>
      sheet.open((close) => <NewThreadSheet book={book} close={close} />, t('book.newThread')),
    [sheet, t],
  )
}

function ThreadSheet({ id, close }: { id: string; close: () => void }) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const refresh = useReadingRefresh()
  const { user } = useRouteContext({ from: '__root__' })
  const [thread, setThread] = useState<ThreadDetail | null | undefined>(undefined)
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    () =>
      getThread({ data: { id } })
        .then(setThread)
        .catch(() => setThread(null)),
    [id],
  )
  useEffect(() => {
    void load()
  }, [load])

  if (thread === undefined) {
    return (
      <p className="muted" aria-busy="true">
        {t('book.loading')}
      </p>
    )
  }
  if (thread === null) {
    return (
      <>
        <h2 className="sht">{t('book.thread')}</h2>
        <p className="muted">{t('book.threadGone')}</p>
        <button type="button" className="btn wide" onClick={close}>
          {t('ui.close')}
        </button>
      </>
    )
  }

  async function send() {
    const text = body.trim()
    if (!text || busy) return
    setBusy(true)
    try {
      await replyToThread({ data: { threadId: id, body: text } })
      setBody('')
      await load()
      refresh()
    } catch {
      toast(t('ui.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="muted sm">
        {thread.book.title} · {t('book.pagesRange', { from: thread.pageFrom, to: thread.pageTo })}
      </p>
      <h2 className="sht">{thread.title}</h2>
      <div className="muted sm">
        {thread.author.name} · {ago(thread.at, locale)}
        {user && user.id !== thread.author.id && (
          <>
            {' · '}
            <ReportButton
              targetType="book_thread"
              targetId={thread.id}
              label={t('book.report')}
              className="rpt"
            />
          </>
        )}
      </div>
      <div className="reps">
        {thread.replies.length === 0 ? (
          <p className="muted">{t('book.noReplies')}</p>
        ) : (
          thread.replies.map((reply) => (
            <div className="li" key={reply.id}>
              <Avatar
                name={reply.author.name}
                hue={reply.author.hue}
                image={reply.author.image}
                size="sm"
              />
              <div className="grow">
                <b className="sm">{reply.author.name}</b>{' '}
                <span className="muted sm">{ago(reply.at, locale)}</span>
                {user && user.id !== reply.author.id && (
                  <>
                    {' '}
                    <ReportButton
                      targetType="thread_reply"
                      targetId={reply.id}
                      label={t('book.report')}
                      className="rpt"
                    />
                  </>
                )}
                <p>{reply.body}</p>
              </div>
            </div>
          ))
        )}
      </div>
      {user && (
        <form
          className="cbox"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          <input
            className="in"
            required
            maxLength={MAX_REPLY}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t('book.replyPlaceholder')}
            aria-label={t('book.reply')}
          />
          <button type="submit" className="btn" aria-label={t('ui.send')} disabled={busy}>
            <Icon name="send" />
          </button>
        </form>
      )}
    </>
  )
}

function NewThreadSheet({
  book,
  close,
}: {
  book: { id: string; title: string; pages: number; myPage: number | null }
  close: () => void
}) {
  const { t } = useI18n()
  const toast = useToast()
  const refresh = useReadingRefresh()
  const [from, to] = defaultThreadRange(book.myPage)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <h2 className="sht">
        {t('book.newThread')} · {book.title}
      </h2>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          const form = new FormData(e.currentTarget)
          setBusy(true)
          try {
            await createThread({
              data: {
                bookId: book.id,
                title: String(form.get('title') ?? ''),
                pageFrom: Number(form.get('from')),
                pageTo: Number(form.get('to')),
              },
            })
            toast(t('book.threadStarted'))
            refresh()
            close()
          } catch {
            toast(t('ui.error'))
            setBusy(false)
          }
        }}
      >
        <label className="f">
          {t('book.threadTopic')}
          <input className="in" name="title" required maxLength={MAX_THREAD_TITLE} />
        </label>
        <div className="g2">
          <label className="f">
            {t('book.fromPage')}
            <input
              className="in"
              type="number"
              inputMode="numeric"
              name="from"
              min={1}
              max={book.pages}
              defaultValue={from}
            />
          </label>
          <label className="f">
            {t('book.toPage')}
            <input
              className="in"
              type="number"
              inputMode="numeric"
              name="to"
              min={1}
              max={book.pages}
              defaultValue={Math.min(to, book.pages)}
            />
          </label>
        </div>
        <p className="muted sm">{t('book.threadHiddenNote')}</p>
        <button type="submit" className="btn wide" disabled={busy}>
          {t('ui.send')}
        </button>
      </form>
    </>
  )
}
