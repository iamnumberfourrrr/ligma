import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame, Missing } from '#/components/app-frame'
import { useLogSheet, useReadingRefresh } from '#/components/log-sheet'
import { ReportButton } from '#/components/report-button'
import { useSwapSheet } from '#/components/swap-sheet'
import { useNewThreadSheet, useThreadSheet } from '#/components/thread-sheet'
import {
  AvatarStack,
  Bar,
  BookCover,
  EventRow,
  Form,
  Icon,
  Section,
  Seg,
  StarPicker,
  Stars,
  SwapRow,
  Tabs,
  Tag,
  useCopy,
  useToast,
} from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { genreName } from '#/lib/catalog'
import { hidesThread } from '#/lib/events'
import { ago, pct } from '#/lib/format'
import { averageText, MAX_QUOTE } from '#/lib/reading'
import { bookMeta, missingMeta } from '#/lib/share-meta'
import { BOOK_TABS, type BookTab, tabSearch } from '#/lib/tabs'
import { type BookPage as BookData, getBookPage } from '#/server/books'
import { setRating, setShelf } from '#/server/shelf'
import { addQuote, toggleQuoteLike, toggleQuoteSave } from '#/server/threads'

export const Route = createFileRoute('/b/$slug')({
  validateSearch: (search: Record<string, unknown>): { tab?: BookTab } =>
    tabSearch(BOOK_TABS, search.tab),
  loader: ({ params }) => getBookPage({ data: { slug: params.slug } }),
  head: ({ loaderData, match }) => ({
    meta: loaderData ? bookMeta(loaderData, match.context) : missingMeta(),
  }),
  component: BookPage,
})

const TAB_LABEL: Record<BookTab, MessageKey> = {
  discussion: 'noun.discussion',
  quotes: 'noun.quotes',
  swap: 'noun.swap',
  reviews: 'noun.reviews',
}

function BookPage() {
  const book = Route.useLoaderData()
  const { t } = useI18n()
  if (!book) {
    return (
      <AppFrame back="/discover" tab="discover" noAd>
        <Missing>{t('book.notFound')}</Missing>
      </AppFrame>
    )
  }
  return <BookView book={book} />
}

function BookView({ book }: { book: BookData }) {
  const { t, locale } = useI18n()
  const { user } = Route.useRouteContext()
  const { tab = 'discussion' } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const copy = useCopy()
  const openSwap = useSwapSheet()
  const counts: Record<BookTab, number> = {
    discussion: book.threads.length,
    quotes: book.quotes.length,
    swap: book.swaps.length,
    reviews: 0,
  }
  return (
    <AppFrame
      back="/discover?tab=books"
      tab="discover"
      noAd
      right={
        <button
          type="button"
          className="lang"
          onClick={() => copy(`${window.location.origin}/b/${book.slug}`, t('book.linkCopied'))}
        >
          <Icon name="share" /> {t('ui.share')}
        </button>
      }
    >
      <div className="stage">
        <BookCover book={book} size="hero" />
      </div>
      <h1 className="et">{book.title}</h1>
      <p className="by">
        {book.author}
        {book.year ? ` · ${book.year}` : ''} · ~{book.pages} {t('unit.pages')}
      </p>
      <p className="tags">
        <Tag>{genreName(book.genre, locale)}</Tag>
      </p>
      {book.description && <p className="desc lead2">{book.description}</p>}

      {user ? (
        <ShelfControl book={book} />
      ) : (
        <p className="note">
          {t('book.signInNote')}{' '}
          <Link to="/signin" search={{ redirect: `/b/${book.slug}` }}>
            {t('nav.signIn')}
          </Link>
        </p>
      )}

      <Section title={t('book.whoIsReading')}>
        <div className="who">
          <AvatarStack people={book.readers.people} max={8} />
          <span>{t('book.readingNow', { n: book.readers.count })}</span>
        </div>
      </Section>
      {book.events.length > 0 && (
        <Section title={t('book.upcomingSessions')}>
          {book.events.map((event) => (
            <EventRow key={event.slug} event={event} />
          ))}
        </Section>
      )}

      <Tabs
        items={BOOK_TABS.map((id) => ({ id, label: t(TAB_LABEL[id]), count: counts[id] }))}
        value={tab}
        onChange={(id) =>
          void navigate({ search: tabSearch(BOOK_TABS, id), replace: true, resetScroll: false })
        }
      />
      {tab === 'discussion' && <Discussion book={book} signedIn={Boolean(user)} />}
      {tab === 'quotes' && <Quotes book={book} userId={user?.id ?? null} />}
      {tab === 'swap' && (
        <>
          {book.swaps.length === 0 ? (
            <p className="muted">{t('book.noListings')}</p>
          ) : (
            book.swaps.map((swap) => <SwapRow key={swap.id} swap={swap} onOpen={openSwap} />)
          )}
          {user && (
            <Link to="/create/swap" search={{ book: book.id }} className="btn line wide">
              <Icon name="circle-plus" />
              {t('book.listYourCopy')}
            </Link>
          )}
        </>
      )}
      {tab === 'reviews' && <Reviews book={book} />}
      {book.reportable && (
        <ReportButton targetType="book" targetId={book.id} label={t('book.reportBook')} />
      )}
    </AppFrame>
  )
}

/** Want / reading / done, then the progress card or the reader's own rating. */
function ShelfControl({ book }: { book: BookData }) {
  const { t } = useI18n()
  const toast = useToast()
  const refresh = useReadingRefresh()
  const log = useLogSheet()
  const shelf = book.shelf
  const [busy, setBusy] = useState(false)

  async function move(status: 'want' | 'reading' | 'done') {
    if (busy || shelf?.status === status) return
    setBusy(true)
    try {
      await setShelf({ data: { bookId: book.id, status } })
      toast(t('book.movedTo', { shelf: t(`shelf.${status}`) }))
      refresh()
    } catch {
      toast(t('ui.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Seg
        wide
        label={t('noun.shelf')}
        value={shelf?.status ?? null}
        onChange={move}
        items={[
          { id: 'want', label: t('shelf.want') },
          { id: 'reading', label: t('shelf.reading') },
          { id: 'done', label: t('shelf.done') },
        ]}
      />
      {shelf?.status === 'reading' && (
        <div className="card prog">
          <p>
            <b>{t('ui.pageOf', { page: shelf.page, pages: book.pages })}</b>{' '}
            <span className="muted sm">· {Math.round(pct(shelf.page, book.pages))}%</span>
          </p>
          <Bar value={shelf.page} max={book.pages} />
          <button type="button" className="btn wide" onClick={() => log(book.id)}>
            <Icon name="plus" />
            {t('ui.logReading')}
          </button>
        </div>
      )}
      {shelf?.status === 'done' && (
        <p className="card">
          {t('book.yourRating')}:{' '}
          <StarPicker
            value={shelf.rating ?? 0}
            onChange={(rating) =>
              setRating({ data: { bookId: book.id, rating } })
                .then(refresh)
                .catch(() => toast(t('ui.error')))
            }
          />
        </p>
      )}
    </>
  )
}

/** Threads in book order; the ones past the reader's page are covered until asked for. */
function Discussion({ book, signedIn }: { book: BookData; signedIn: boolean }) {
  const { t, locale } = useI18n()
  const openThread = useThreadSheet()
  const newThread = useNewThreadSheet()
  const [revealed, setRevealed] = useState<Record<string, boolean>>({})
  const page = book.shelf ? book.shelf.page : null
  return (
    <>
      <p className="muted sm">
        {page != null ? t('book.spoilerIntro', { page }) : t('book.threadsOrdered')}
      </p>
      {book.threads.length === 0 ? (
        <p className="muted">{t('book.noThreads')}</p>
      ) : (
        book.threads.map((thread) => {
          const hidden = signedIn && hidesThread(thread.pageTo, page) && !revealed[thread.id]
          return (
            <div className={hidden ? 'thr hid' : 'thr'} key={thread.id}>
              <Tag>{t('book.pagesTag', { from: thread.pageFrom, to: thread.pageTo })}</Tag>
              {hidden ? (
                <>
                  <p className="sm">
                    <b>
                      <Icon name="eye-off" /> {t('book.spoilers')}
                    </b>{' '}
                    · {t('book.coversTo', { page: thread.pageTo })}
                  </p>
                  <p className="blurtx" aria-hidden="true">
                    {thread.title}
                  </p>
                  <button
                    type="button"
                    className="btn s line"
                    onClick={() => setRevealed((all) => ({ ...all, [thread.id]: true }))}
                  >
                    {t('book.showAnyway')}
                  </button>
                </>
              ) : (
                <button type="button" className="thb" onClick={() => openThread(thread.id)}>
                  <b>{thread.title}</b>
                  <span className="muted sm">
                    {thread.authorName} · {t('book.replies', { n: thread.replies })} ·{' '}
                    {ago(thread.at, locale)}
                  </span>
                </button>
              )}
            </div>
          )
        })
      )}
      {signedIn && (
        <button
          type="button"
          className="btn line wide"
          onClick={() =>
            newThread({ id: book.id, title: book.title, pages: book.pages, myPage: page })
          }
        >
          <Icon name="message-plus" />
          {t('book.startThread')}
        </button>
      )}
    </>
  )
}

function Quotes({ book, userId }: { book: BookData; userId: string | null }) {
  const { t } = useI18n()
  const toast = useToast()
  const router = useRouter()
  const refresh = useReadingRefresh()
  const [busy, setBusy] = useState(false)

  function needSignIn(): boolean {
    if (userId) return false
    void router.navigate({ to: '/signin', search: { redirect: `/b/${book.slug}?tab=quotes` } })
    return true
  }

  return (
    <>
      {book.quotes.length === 0 ? (
        <p className="muted">{t('book.noQuotes')}</p>
      ) : (
        book.quotes.map((quote) => (
          <figure className="quote" key={quote.id}>
            <blockquote>{quote.body}</blockquote>
            <figcaption>
              <span>
                {quote.userName} · {t('book.pageShort', { page: quote.page })}
                {quote.note ? ` · ${quote.note}` : ''}
              </span>
              <span className="row0">
                <button
                  type="button"
                  className={quote.liked ? 'like on' : 'like'}
                  aria-pressed={quote.liked}
                  aria-label={t('book.likeQuote', { n: quote.likes })}
                  onClick={() => {
                    if (needSignIn()) return
                    toggleQuoteLike({ data: { id: quote.id } })
                      .then(refresh)
                      .catch(() => toast(t('ui.error')))
                  }}
                >
                  <Icon name={quote.liked ? 'heart-filled' : 'heart'} />
                  {quote.likes}
                </button>
                {userId && (
                  <button
                    type="button"
                    className={quote.saved ? 'ib on' : 'ib'}
                    aria-pressed={quote.saved}
                    aria-label={t('ui.save')}
                    onClick={() =>
                      toggleQuoteSave({ data: { id: quote.id } })
                        .then((result) => {
                          toast(t(result.saved ? 'book.quoteKept' : 'book.quoteDropped'))
                          refresh()
                        })
                        .catch(() => toast(t('ui.error')))
                    }
                  >
                    <Icon name={quote.saved ? 'bookmark-filled' : 'bookmark'} />
                  </button>
                )}
                {userId && userId !== quote.userId && (
                  <ReportButton
                    targetType="quote"
                    targetId={quote.id}
                    label={t('book.report')}
                    className="rpt"
                  />
                )}
              </span>
            </figcaption>
          </figure>
        ))
      )}
      {userId && (
        <Form
          className="card"
          onSubmit={async (e) => {
            e.preventDefault()
            if (busy) return
            const form = e.currentTarget
            const data = new FormData(form)
            setBusy(true)
            try {
              await addQuote({
                data: {
                  bookId: book.id,
                  body: String(data.get('body') ?? ''),
                  page: Number(data.get('page')),
                },
              })
              form.reset()
              toast(t('book.quoteSaved'))
              refresh()
            } catch {
              toast(t('ui.error'))
            } finally {
              setBusy(false)
            }
          }}
        >
          <label className="f">
            {t('book.shortQuote')}
            <textarea
              className="in"
              name="body"
              maxLength={MAX_QUOTE}
              required
              placeholder={t('book.quotePlaceholder')}
            />
          </label>
          <div className="g2">
            <label className="f">
              {t('ui.page')}
              <input
                className="in"
                type="number"
                inputMode="numeric"
                name="page"
                min={1}
                max={book.pages}
                required
              />
            </label>
            <div className="f">
              <button type="submit" className="btn wide" disabled={busy}>
                <Icon name="quote" />
                {t('book.saveQuote')}
              </button>
            </div>
          </div>
          <p className="muted sm">{t('book.quoteNote')}</p>
        </Form>
      )}
    </>
  )
}

/** The average and the spread of the ratings readers gave this book on their shelves. */
function Reviews({ book }: { book: BookData }) {
  const { t, locale } = useI18n()
  const { average, count, distribution } = book.reviews
  if (count === 0) return <p className="muted">{t('book.noRatings')}</p>
  return (
    <>
      <div className="card fbsum">
        <b className="big">{averageText(average, locale)}</b>
        <Stars value={average} />
        <span className="muted">{t('book.ratings', { n: count })}</span>
      </div>
      {distribution.map(([stars, n]) => (
        <div className="hb" key={stars}>
          <span>
            {stars} <Icon name="star-filled" />
          </span>
          <Bar value={n} max={count} />
          <b>{n}</b>
        </div>
      ))}
    </>
  )
}
