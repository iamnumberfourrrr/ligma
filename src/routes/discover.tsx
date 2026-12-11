import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { DiscoverTabs } from '#/components/club-list'
import { EventDayList } from '#/components/event-list'
import { CloseIcon, SearchIcon } from '#/components/icons'
import { useI18n } from '#/i18n'
import { listEvents } from '#/server/events'

export const Route = createFileRoute('/discover')({
  validateSearch: (search: Record<string, unknown>): { q?: string } => {
    const q = typeof search.q === 'string' ? search.q.slice(0, 80) : ''
    return q ? { q } : {}
  },
  loaderDeps: ({ search }) => ({ q: search.q ?? '' }),
  loader: ({ deps }) => listEvents({ data: { q: deps.q } }),
  component: Discover,
})

function Discover() {
  const { t } = useI18n()
  const { user } = Route.useRouteContext()
  const events = Route.useLoaderData()
  const { q = '' } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [text, setText] = useState(q)

  // Search as the reader types, a beat after they pause.
  useEffect(() => {
    const next = text.trim()
    if (next === q) return
    const timer = setTimeout(() => {
      void navigate({ search: next ? { q: next } : {}, replace: true })
    }, 250)
    return () => clearTimeout(timer)
  }, [text, q, navigate])

  return (
    <AppFrame title={t('discover.title')} user={user} ad>
      <div className="pt-3">
        <DiscoverTabs active="events" />
      </div>
      <search className="block px-4 pt-4">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const next = text.trim()
            void navigate({ search: next ? { q: next } : {}, replace: true })
          }}
          className="relative"
        >
          <label htmlFor="q" className="sr-only">
            {t('discover.search')}
          </label>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-ink-soft" />
          <input
            id="q"
            name="q"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('discover.searchPlaceholder')}
            className="field-input px-11 [&::-webkit-search-cancel-button]:hidden"
          />
          {text && (
            <button
              type="button"
              aria-label={t('discover.clear')}
              onClick={() => setText('')}
              className="absolute top-1/2 right-0.5 grid size-11 -translate-y-1/2 place-items-center rounded-full text-ink-soft hover:text-ink"
            >
              <CloseIcon className="size-5" />
            </button>
          )}
        </form>
      </search>

      <div className="mt-5" aria-live="polite">
        {events.length > 0 ? (
          <>
            {q && (
              <p className="px-4 pb-3 text-sm text-ink-soft tabular-nums">
                {t('discover.resultCount', { n: events.length })}
              </p>
            )}
            <EventDayList events={events} />
          </>
        ) : q ? (
          <div className="px-4 py-8">
            <p className="font-bold">{t('discover.noResults', { q })}</p>
            <p className="mt-1 text-ink-soft">{t('discover.noResultsHint')}</p>
            <button type="button" className="btn btn-quiet mt-4" onClick={() => setText('')}>
              {t('discover.clear')}
            </button>
          </div>
        ) : (
          <p className="px-4 py-8 text-ink-soft">{t('discover.empty')}</p>
        )}
      </div>
    </AppFrame>
  )
}
