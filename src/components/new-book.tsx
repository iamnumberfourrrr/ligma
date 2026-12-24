import { Link, useRouteContext, useRouterState } from '@tanstack/react-router'
import { useId, useState } from 'react'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { BOOK_AUTHOR_MAX, BOOK_PAGES_MAX, BOOK_TITLE_MAX, parseBookEntry } from '#/lib/book-entry'
import { GENRES } from '#/lib/catalog'
import type { BookVM } from '#/lib/view-models'
import { addBook } from '#/server/books'
import { Icon } from './icons'
import { ImageField } from './image-field'
import { BookCover } from './ui/cover'
import { Sheet, useToast } from './ui/overlay'

const ERROR: Record<string, MessageKey> = {
  INVALID_TITLE: 'book.new.errorTitle',
  INVALID_AUTHOR: 'book.new.errorAuthor',
  INVALID_PAGES: 'book.new.errorPages',
  INVALID_GENRE: 'book.new.errorGenre',
  RATE_LIMITED: 'book.new.errorLimit',
}

/**
 * Adds a book to the shared catalogue: title, author, pages, genre and a cover if there
 * is one. When the catalogue holds something close, the person picks it or adds theirs
 * anyway. `onDone` gets the new book, or the one that was already there.
 */
export function NewBookForm({
  initialTitle = '',
  onDone,
  onCancel,
}: {
  initialTitle?: string
  onDone: (book: BookVM) => void
  onCancel: () => void
}) {
  const { t, locale } = useI18n()
  const toast = useToast()
  const id = useId()
  const [title, setTitle] = useState(initialTitle)
  const [author, setAuthor] = useState('')
  const [pages, setPages] = useState('')
  const [genre, setGenre] = useState('')
  const [coverKey, setCoverKey] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)
  const [similar, setSimilar] = useState<BookVM[] | null>(null)

  async function submit(confirmed: boolean) {
    if (busy || uploading) return
    setBusy(true)
    setError(null)
    try {
      const entry = parseBookEntry({ title, author, pages: Number(pages), genre, coverKey })
      const result = await addBook({ data: { ...entry, confirmed } })
      if (result.status === 'similar') {
        setSimilar(result.books)
      } else {
        toast(
          t(result.status === 'added' ? 'book.new.added' : 'book.new.exists', {
            title: result.book.title,
          }),
        )
        onDone(result.book)
      }
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : ''
      setError(ERROR[code] ?? 'ui.error')
      // The fields are what needs changing, so go back to them.
      setSimilar(null)
    } finally {
      setBusy(false)
    }
  }

  if (similar) {
    return (
      <>
        <h2 className="sht">{t('book.new.similarTitle')}</h2>
        <p className="muted">{t('book.new.similarBody')}</p>
        {similar.map((book) => (
          <div className="li" key={book.id}>
            <BookCover book={book} size="xs" />
            <div className="grow">
              <b>{book.title}</b>
              <p className="muted sm">
                {book.author} · {book.pages} {t('unit.pages')}
              </p>
            </div>
            <button type="button" className="btn s" onClick={() => onDone(book)}>
              {t('book.new.useThis')}
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn line wide"
          disabled={busy}
          onClick={() => void submit(true)}
        >
          {t('book.new.addAnyway')}
        </button>
        <button type="button" className="lnk newbook" onClick={() => setSimilar(null)}>
          {t('book.new.back')}
        </button>
      </>
    )
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        // The sheet is a portal: without this the page's own form would submit as well.
        e.stopPropagation()
        void submit(false)
      }}
    >
      <h2 className="sht">{t('book.new.title')}</h2>
      <p className="muted sm">{t('book.new.intro')}</p>
      <label className="f">
        {t('book.new.name')}
        <input
          className="in"
          required
          maxLength={BOOK_TITLE_MAX}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          autoComplete="off"
        />
      </label>
      <label className="f">
        {t('book.new.author')}
        <input
          className="in"
          required
          maxLength={BOOK_AUTHOR_MAX}
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
          autoComplete="off"
        />
      </label>
      <div className="g2">
        <label className="f">
          {t('book.new.pages')}
          <input
            className="in"
            type="number"
            inputMode="numeric"
            required
            min={1}
            max={BOOK_PAGES_MAX}
            value={pages}
            onChange={(e) => setPages(e.target.value)}
          />
        </label>
        <label className="f">
          {t('discover.genre')}
          <select className="in" required value={genre} onChange={(e) => setGenre(e.target.value)}>
            <option value="">{t('book.new.pickGenre')}</option>
            {GENRES.map((item) => (
              <option key={item.id} value={item.id}>
                {item[locale]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ImageField
        kind="covers"
        shape="cover"
        label={t('book.new.cover')}
        hint={t('book.new.coverHint')}
        value={coverKey}
        onChange={setCoverKey}
        onBusyChange={setUploading}
      />
      <p id={`${id}-error`} role="alert" className="err">
        {error ? t(error, { max: BOOK_PAGES_MAX }) : ''}
      </p>
      <div className="row">
        <button type="button" className="btn line grow" onClick={onCancel}>
          {t('report.cancel')}
        </button>
        <button type="submit" className="btn grow" disabled={busy || uploading}>
          {t('book.new.submit')}
        </button>
      </div>
    </form>
  )
}

/**
 * "Can't find the book? Add it" beside any book picker. Opens the form in its own sheet,
 * so the form underneath keeps what was typed. Put it outside the picker's <label>.
 */
export function NewBookButton({
  onDone,
  initialTitle,
  className = 'lnk newbook',
}: {
  onDone: (book: BookVM) => void
  initialTitle?: string
  className?: string
}) {
  const { t } = useI18n()
  const { user } = useRouteContext({ from: '__root__' })
  const here = useRouterState({ select: (state) => state.location.href })
  const [open, setOpen] = useState(false)
  const label = (
    <>
      <Icon name="circle-plus" />
      {t('book.new.open')}
    </>
  )
  if (!user) {
    return (
      <Link to="/signin" search={{ redirect: here }} className={className}>
        {label}
      </Link>
    )
  }
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={t('book.new.title')}>
        <NewBookForm
          initialTitle={initialTitle}
          onCancel={() => setOpen(false)}
          onDone={(book) => {
            setOpen(false)
            onDone(book)
          }}
        />
      </Sheet>
    </>
  )
}

/**
 * A picker's options plus the books added from it, which the page's loader does not know
 * yet. Added ones come first.
 */
export function useBooksWithAdded<T extends { id: string }>(
  books: readonly T[],
  toOption: (book: BookVM) => T,
): [T[], (book: BookVM) => void] {
  const [added, setAdded] = useState<T[]>([])
  const known = new Set(books.map((book) => book.id))
  return [
    [...added.filter((book) => !known.has(book.id)), ...books],
    (book) =>
      setAdded((list) =>
        list.some((item) => item.id === book.id) ? list : [toOption(book), ...list],
      ),
  ]
}
