import { createFileRoute } from '@tanstack/react-router'
import { AppFrame, Missing } from '#/components/app-frame'
import { BookCover, Empty, Tag } from '#/components/ui'
import { useI18n } from '#/i18n'
import { genreName } from '#/lib/catalog'
import { BOOK_TABS, type BookTab, tabSearch } from '#/lib/tabs'
import { getBook } from '#/server/books'

export const Route = createFileRoute('/b/$slug')({
  validateSearch: (search: Record<string, unknown>): { tab?: BookTab } =>
    tabSearch(BOOK_TABS, search.tab),
  loader: ({ params }) => getBook({ data: { slug: params.slug } }),
  head: ({ loaderData }) => ({
    meta: loaderData ? [{ title: `${loaderData.title} · Ligma` }] : [],
  }),
  component: BookPage,
})

/**
 * TODO(book): the reference's book page (V.book, lines 910-944): shelf control (want /
 * reading / done), progress and "Log reading", rating, who is reading, upcoming
 * sessions, then the tabs Discussion (threads by page range, spoilers hidden), Quotes,
 * Swap and Reviews. Sheets: log reading, thread, new thread (lines 1467-1487, 1673-1676).
 */
function BookPage() {
  const book = Route.useLoaderData()
  const { t, locale } = useI18n()
  if (!book) {
    return (
      <AppFrame back="/discover" tab="discover" noAd>
        <Missing>{t('book.notFound')}</Missing>
      </AppFrame>
    )
  }
  return (
    <AppFrame back="/discover" tab="discover" noAd>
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
      <Empty icon="messages">{t('ui.comingSoon')}</Empty>
    </AppFrame>
  )
}
