import { Link, useRouteContext, useRouter } from '@tanstack/react-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { NewBookForm } from '#/components/new-book'
import { Bar, BookCover, Chip, Icon, StarPicker, useSheet, useToast } from '#/components/ui'
import { useI18n } from '#/i18n'
import { announceReadingChanged, clampPage } from '#/lib/reading'
import type { BookVM, ProgressVM } from '#/lib/view-models'
import { getLogSheet, logPages, searchCatalogue, setRating, setShelf } from '#/server/shelf'

/** After any change to the shelf: reload the page's loader and the self-fetching lists. */
export function useReadingRefresh(): () => void {
  const router = useRouter()
  return useCallback(() => {
    announceReadingChanged()
    void router.invalidate()
  }, [router])
}

/**
 * Opens the "Log reading" sheet, on `bookId` when given. Signed-out visitors are sent to
 * sign in instead.
 *
 *   const log = useLogSheet()
 *   <ProgressCard progress={p} onLog={log} />
 */
export function useLogSheet(): (bookId?: string) => void {
  const sheet = useSheet()
  const router = useRouter()
  const { t } = useI18n()
  const { user } = useRouteContext({ from: '__root__' })
  return useCallback(
    (bookId?: string) => {
      if (!user) {
        void router.navigate({ to: '/signin', search: { redirect: router.state.location.href } })
        return
      }
      sheet.open((close) => <LogSheet bookId={bookId} close={close} />, t('ui.logReading'))
    },
    [sheet, router, user, t],
  )
}

/**
 * Opens the "Add a book" sheet: search the catalogue, add as Want to read or Reading.
 * `onReading` runs after a book is added as Reading.
 */
export function useAddBookSheet(): (onReading?: (bookId: string) => void) => void {
  const sheet = useSheet()
  const router = useRouter()
  const { t } = useI18n()
  const { user } = useRouteContext({ from: '__root__' })
  return useCallback(
    (onReading?: (bookId: string) => void) => {
      if (!user) {
        void router.navigate({ to: '/signin', search: { redirect: router.state.location.href } })
        return
      }
      sheet.open(() => <AddBookSheet onReading={onReading} />, t('book.addTitle'))
    },
    [sheet, router, user, t],
  )
}

function LogSheet({ bookId, close }: { bookId?: string; close: () => void }) {
  const { t } = useI18n()
  const toast = useToast()
  const refresh = useReadingRefresh()
  const openAddBook = useAddBookSheet()
  const openLog = useLogSheet()
  // Picking up a new book from here comes straight back to log its first pages.
  const addBook = () => openAddBook(openLog)
  const [data, setData] = useState<{ reading: ProgressVM[]; streak: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState(bookId)
  const [page, setPage] = useState('')
  const [minutes, setMinutes] = useState('30')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ book: ProgressVM['book']; booksYear: number } | null>(null)
  const [rating, setRatingValue] = useState(0)

  useEffect(() => {
    let live = true
    getLogSheet()
      .then((value) => {
        if (!live) return
        setData(value)
        const first = value.reading.find((p) => p.book.id === bookId) ?? value.reading[0]
        setSelected(first?.book.id)
        setPage(first ? String(first.page) : '')
      })
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [bookId])

  if (done) {
    return (
      <div className="done">
        <span className="big">
          <Icon name="confetti" />
        </span>
        <h2>{t('book.finishedTitle', { title: done.book.title })}</h2>
        <p className="muted">{t('book.finishedBody', { n: done.booksYear })}</p>
        <p>
          <StarPicker
            value={rating}
            onChange={(stars) => {
              setRatingValue(stars)
              setRating({ data: { bookId: done.book.id, rating: stars } })
                .then(refresh)
                .catch(() => toast(t('ui.error')))
            }}
          />
        </p>
        <Link
          to="/create/swap"
          search={{ book: done.book.id }}
          className="btn line wide"
          onClick={close}
        >
          <Icon name="arrows-exchange" />
          {t('book.lendOrGive')}
        </Link>
        <button type="button" className="btn wide" onClick={close}>
          {t('ui.done')}
        </button>
      </div>
    )
  }
  if (failed) {
    return (
      <>
        <h2 className="sht">{t('ui.logReading')}</h2>
        <p className="muted">{t('ui.error')}</p>
      </>
    )
  }
  if (!data) {
    return (
      <>
        <h2 className="sht">{t('ui.logReading')}</h2>
        <p className="muted" aria-busy="true">
          {t('book.loading')}
        </p>
      </>
    )
  }
  const current = data.reading.find((p) => p.book.id === selected) ?? data.reading[0]
  if (!current) {
    return (
      <>
        <h2 className="sht">{t('ui.logReading')}</h2>
        <p className="muted">{t('book.nothingInProgress')}</p>
        <button type="button" className="btn wide" onClick={addBook}>
          <Icon name="plus" />
          {t('book.addShort')}
        </button>
      </>
    )
  }
  const { book } = current

  async function submit() {
    if (!current || busy) return
    setBusy(true)
    try {
      const result = await logPages({
        data: {
          bookId: book.id,
          page: clampPage(Number(page) || 0, book.pages),
          minutes: Number(minutes) || 0,
        },
      })
      refresh()
      if (result.finished) {
        setDone({ book, booksYear: result.booksYear })
      } else {
        toast(t('book.logSaved', { page: result.page, pages: result.pages, n: result.streak }))
        close()
      }
    } catch {
      toast(t('ui.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2 className="sht">{t('ui.logReading')}</h2>
      <div className="chips mini">
        {data.reading.map((p) => (
          <Chip
            key={p.book.id}
            pressed={p.book.id === book.id}
            onClick={() => {
              setSelected(p.book.id)
              setPage(String(p.page))
            }}
          >
            {p.book.title}
          </Chip>
        ))}
        <Chip icon="plus" onClick={addBook}>
          {t('book.addShort')}
        </Chip>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="shead">
          <BookCover book={book} size="xs" />
          <div className="grow">
            <b>{book.title}</b>
            <p className="muted sm">
              {t('book.onPage', { page: current.page, pages: book.pages })}
            </p>
            <Bar value={current.page} max={book.pages} />
          </div>
        </div>
        <label className="f">
          {t('book.nowOnPage')}
          <input
            className="in big"
            type="number"
            inputMode="numeric"
            min={0}
            max={book.pages}
            required
            value={page}
            onChange={(e) => setPage(e.target.value)}
          />
        </label>
        <div className="chips mini">
          {[10, 20, 50].map((n) => (
            <Chip
              key={n}
              onClick={() => setPage(String(clampPage((Number(page) || 0) + n, book.pages)))}
            >
              {t('book.plusPages', { n })}
            </Chip>
          ))}
          <Chip onClick={() => setPage(String(book.pages))}>{t('book.finished')}</Chip>
        </div>
        <label className="f">
          {t('book.minutesRead')}
          <input
            className="in"
            type="number"
            inputMode="numeric"
            min={1}
            max={1440}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </label>
        <p className="muted sm">
          <Icon name="flame" /> {t('book.streakNote', { n: data.streak })}
        </p>
        <button type="submit" className="btn wide" disabled={busy}>
          {t('ui.save')}
        </button>
      </form>
    </>
  )
}

function AddBookSheet({ onReading }: { onReading?: (bookId: string) => void }) {
  const { t } = useI18n()
  const toast = useToast()
  const refresh = useReadingRefresh()
  const [query, setQuery] = useState('')
  const [books, setBooks] = useState<BookVM[] | null>(null)
  const [failed, setFailed] = useState(false)
  const latest = useRef(0)
  // The form for a book the catalogue lacks takes the sheet over until it is done.
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    const call = ++latest.current
    const timer = setTimeout(
      () => {
        searchCatalogue({ data: { q: query } })
          .then((rows) => {
            if (call === latest.current) {
              setBooks(rows)
              setFailed(false)
            }
          })
          .catch(() => call === latest.current && setFailed(true))
      },
      query ? 200 : 0,
    )
    return () => clearTimeout(timer)
  }, [query])

  async function add(book: BookVM, status: 'want' | 'reading') {
    try {
      await setShelf({ data: { bookId: book.id, status } })
      setBooks((list) => list?.filter((b) => b.id !== book.id) ?? null)
      toast(t('book.movedTo', { shelf: t(`shelf.${status}`) }))
      refresh()
      if (status === 'reading') onReading?.(book.id)
    } catch {
      toast(t('ui.error'))
    }
  }

  if (creating) {
    return (
      <NewBookForm
        initialTitle={query.trim()}
        onCancel={() => setCreating(false)}
        onDone={(book) => {
          // Back to the list with just that book, to choose a shelf for it.
          latest.current++
          setBooks([book])
          setFailed(false)
          setCreating(false)
        }}
      />
    )
  }

  return (
    <>
      <h2 className="sht">{t('book.addTitle')}</h2>
      <label className="search">
        <Icon name="search" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('book.addSearch')}
          aria-label={t('book.addSearch')}
          autoComplete="off"
        />
      </label>
      <div aria-live="polite">
        {failed ? (
          <p className="muted">{t('ui.error')}</p>
        ) : !books ? (
          <p className="muted" aria-busy="true">
            {t('book.loading')}
          </p>
        ) : books.length === 0 ? (
          <p className="muted">{query ? t('book.addNoMatch') : t('book.addAllOnShelf')}</p>
        ) : (
          books.map((book) => (
            <div className="li" key={book.id}>
              <BookCover book={book} size="xs" />
              <div className="grow">
                <b>{book.title}</b>
                <p className="muted sm">{book.author}</p>
              </div>
              <button type="button" className="btn s line" onClick={() => add(book, 'want')}>
                {t('shelf.want')}
              </button>
              <button type="button" className="btn s" onClick={() => add(book, 'reading')}>
                {t('shelf.reading')}
              </button>
            </div>
          ))
        )}
      </div>
      <button type="button" className="lnk newbook" onClick={() => setCreating(true)}>
        <Icon name="circle-plus" />
        {t('book.new.open')}
      </button>
    </>
  )
}
