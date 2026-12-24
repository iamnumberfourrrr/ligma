import { useState } from 'react'
import { NewBookButton, useBooksWithAdded } from '#/components/new-book'
import { Bar, BookCover, Empty, Icon, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { addPollOption, closeEventPoll, createEventPoll } from '#/server/manage'
import { type TabProps, useRun } from './shared'

export function Vote({ data }: TabProps) {
  const { t } = useI18n()
  const toast = useToast()
  const { busy, run } = useRun()
  const { event, poll } = data
  const [books, keepBook] = useBooksWithAdded(data.books, ({ id, title }) => ({ id, title }))
  const left = books.filter((book) => !poll?.options.some((option) => option.bookId === book.id))
  const [bookId, setBookId] = useState('')
  const chosen = left.some((book) => book.id === bookId) ? bookId : (left[0]?.id ?? '')

  if (!poll) {
    return (
      <Empty
        icon="checkbox"
        action={
          <button
            type="button"
            className="btn"
            disabled={busy !== null}
            onClick={() =>
              run('new', () =>
                createEventPoll({ data: { eventId: event.id, question: t('manage.v.question') } }),
              )
            }
          >
            {t('manage.v.start')}
          </button>
        }
      >
        {t('manage.v.none')}
      </Empty>
    )
  }

  const total = poll.options.reduce((sum, option) => sum + option.votes, 0)
  const close = async () => {
    const done = await run('close', () => closeEventPoll({ data: { eventId: event.id } }))
    if (!done) return
    toast(done.ok ? t('manage.v.winner', { title: done.winner }) : t('manage.v.noOptions'))
  }

  return (
    <>
      <p className="muted sm">
        {poll.ofClub && event.club
          ? t('manage.v.clubNote', { club: event.club.name })
          : t('manage.v.eventNote')}
      </p>
      <h3 className="fh">{poll.question}</h3>
      {poll.options.length === 0 ? (
        <p className="muted sm">{t('manage.v.noOptions')}</p>
      ) : (
        poll.options.map((option) => (
          <div
            className={option.bookId === poll.winnerBookId ? 'pollr mine' : 'pollr'}
            key={option.id}
          >
            <BookCover book={option} size="xs" />
            <span className="grow">
              <b>{option.title}</b>
              <Bar value={option.votes} max={total} />
            </span>
            <b>{option.votes}</b>
          </div>
        ))
      )}
      {!poll.open ? (
        <p className="tag ok">{t('manage.v.closed')}</p>
      ) : !poll.canEdit ? (
        <p className="muted sm">{t('manage.v.clubOnly')}</p>
      ) : (
        <>
          {left.length > 0 && (
            <form
              className="tkrow"
              onSubmit={(e) => {
                e.preventDefault()
                if (chosen) {
                  void run('add', () =>
                    addPollOption({ data: { eventId: event.id, bookId: chosen } }),
                  )
                }
              }}
            >
              <select
                className="in"
                aria-label={t('manage.v.book')}
                value={chosen}
                onChange={(e) => setBookId(e.target.value)}
              >
                {left.map((book) => (
                  <option key={book.id} value={book.id}>
                    {book.title}
                  </option>
                ))}
              </select>
              <span />
              <button
                type="submit"
                className="btn s"
                disabled={busy !== null}
                aria-label={t('manage.v.add')}
              >
                <Icon name="plus" />
              </button>
            </form>
          )}
          <NewBookButton
            onDone={(book) => {
              keepBook(book)
              setBookId(book.id)
            }}
          />
          <button type="button" className="btn line wide" disabled={busy !== null} onClick={close}>
            <Icon name="lock" />
            {t('manage.v.close')}
          </button>
        </>
      )}
    </>
  )
}
