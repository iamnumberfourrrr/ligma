import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { BookRow, ClubRow, DayGroups, Empty, Icon, Section, Tabs } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { eventRowVM } from '#/lib/event-list'
import { DISCOVER_TABS, type DiscoverTab, tabSearch } from '#/lib/tabs'
import type { ClubRowVM } from '#/lib/view-models'
import { listBooks } from '#/server/books'
import { type ClubListItem, listClubs } from '#/server/clubs'
import { listEvents } from '#/server/events'

type Search = { tab?: DiscoverTab; q?: string }

export const Route = createFileRoute('/discover')({
  validateSearch: (search: Record<string, unknown>): Search => {
    const q = typeof search.q === 'string' ? search.q.slice(0, 80) : ''
    return { ...tabSearch(DISCOVER_TABS, search.tab), ...(q ? { q } : {}) }
  },
  loaderDeps: ({ search }) => ({ tab: search.tab ?? 'events', q: search.q ?? '' }),
  loader: async ({ deps }) => ({
    events: deps.tab === 'events' ? await listEvents({ data: { q: deps.q } }) : [],
    clubs: deps.tab === 'clubs' ? await listClubs() : null,
    books: deps.tab === 'books' ? await listBooks() : [],
  }),
  component: Discover,
})

const TAB_LABEL: Record<DiscoverTab, MessageKey> = {
  events: 'noun.events',
  clubs: 'noun.clubs',
  books: 'noun.books',
  challenges: 'noun.challenges',
  swap: 'noun.swap',
}

const clubVM = (club: ClubListItem, my: ClubRowVM['my'] = null): ClubRowVM => ({ ...club, my })

/**
 * TODO(discover): the reference's Discover (V.discover, lines 758-838). Events: city,
 * format, genre, time, price and "No spoilers" chips. Clubs: city and genre chips.
 * Books: search and genre chips. Challenges and Swap: lists with their create buttons.
 * Filters belong in search params next to `tab` and `q`.
 */
function Discover() {
  const { t } = useI18n()
  const { events, clubs, books } = Route.useLoaderData()
  const { tab = 'events', q = '' } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [text, setText] = useState(q)

  // Search as the reader types, a beat after they pause.
  useEffect(() => {
    const next = text.trim()
    if (next === q || tab !== 'events') return
    const timer = setTimeout(() => {
      void navigate({ search: (prev) => ({ ...prev, q: next || undefined }), replace: true })
    }, 250)
    return () => clearTimeout(timer)
  }, [text, q, tab, navigate])

  const mineIds = new Set(clubs?.mine.map((club) => club.id))
  return (
    <AppFrame title={t('discover.title')} tab="discover">
      <Tabs
        items={DISCOVER_TABS.map((id) => ({ id, label: t(TAB_LABEL[id]) }))}
        value={tab}
        onChange={(id) => void navigate({ search: tabSearch(DISCOVER_TABS, id) })}
      />
      {tab === 'events' && (
        <>
          <label className="search">
            <Icon name="search" />
            <input
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('discover.searchPlaceholder')}
              aria-label={t('discover.search')}
            />
          </label>
          <div aria-live="polite">
            <p className="muted sm count">{t('ui.results', { n: events.length })}</p>
            <DayGroups
              events={events.map(eventRowVM)}
              empty={q ? t('discover.noResults', { q }) : t('discover.empty')}
            />
          </div>
        </>
      )}
      {tab === 'clubs' && clubs && (
        <>
          <Link to="/create/club" className="btn line wide">
            <Icon name="circle-plus" />
            {t('label.createClub')}
          </Link>
          {clubs.mine.length > 0 && (
            <Section title={t('club.mine')}>
              {clubs.mine.map((club) => (
                <ClubRow key={club.id} club={clubVM(club, 'member')} />
              ))}
            </Section>
          )}
          <Section title={t('club.all')}>
            {clubs.all.length === 0 ? (
              <p className="muted">{t('club.noneYet')}</p>
            ) : (
              clubs.all.map((club) => (
                <ClubRow
                  key={club.id}
                  club={clubVM(club, mineIds.has(club.id) ? 'member' : null)}
                />
              ))
            )}
          </Section>
        </>
      )}
      {tab === 'books' && books.map((book) => <BookRow key={book.id} book={book} />)}
      {(tab === 'challenges' || tab === 'swap') && (
        <Empty icon={tab === 'swap' ? 'arrows-exchange' : 'trophy'}>{t('ui.comingSoon')}</Empty>
      )}
    </AppFrame>
  )
}
