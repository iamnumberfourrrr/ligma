import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { AppFrame } from '#/components/app-frame'
import { ChallengesTab } from '#/components/discover/challenges-tab'
import { SwapTab } from '#/components/discover/swap-tab'
import { NewBookButton } from '#/components/new-book'
import { BookRow, Chip, Chips, ClubRow, DayGroups, Icon, Section, Tabs } from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { CITIES, FORMATS, type FormatId, GENRES, type GenreId, ONLINE } from '#/lib/catalog'
import {
  type DiscoverFilters,
  filterBooks,
  filterClubs,
  filterEvents,
  parseFilters,
  toggled,
} from '#/lib/discover'
import { DISCOVER_TABS, type DiscoverTab, tabSearch } from '#/lib/tabs'
import { listBooks } from '#/server/books'
import { listDiscoverClubs, listDiscoverEvents } from '#/server/discover'

/**
 * `tab` picks the tab; the rest are the filter chips. `city` and `g` are shared by the
 * Events, Clubs and Swap tabs, as in the reference. A missing key means "all".
 */
type Search = { tab?: DiscoverTab } & DiscoverFilters

export const Route = createFileRoute('/discover')({
  validateSearch: (search: Record<string, unknown>): Search => ({
    ...tabSearch(DISCOVER_TABS, search.tab),
    ...parseFilters(search),
  }),
  // The lists are filtered in the browser, so only the tab decides what is fetched.
  loaderDeps: ({ search }) => ({ tab: search.tab ?? 'events' }),
  loader: async ({ deps }) => ({
    events: deps.tab === 'events' ? await listDiscoverEvents() : [],
    clubs: deps.tab === 'clubs' ? await listDiscoverClubs() : [],
    books: deps.tab === 'books' ? await listBooks() : [],
  }),
  // A chip press changes the URL only; it should not refetch the list each time.
  staleTime: 15_000,
  component: Discover,
})

const TAB_LABEL: Record<DiscoverTab, MessageKey> = {
  events: 'noun.events',
  clubs: 'noun.clubs',
  books: 'noun.books',
  challenges: 'noun.challenges',
  swap: 'noun.swap',
}

const ALL = 'all'
type Opt<T extends string> = T | typeof ALL
/** Chip value to search-param value: "all" leaves the URL. */
const param = <T extends string>(value: Opt<T>): T | undefined =>
  value === ALL ? undefined : value

function Discover() {
  const { t, locale } = useI18n()
  const router = useRouter()
  const { user } = Route.useRouteContext()
  const { events, clubs, books } = Route.useLoaderData()
  const search = Route.useSearch()
  const { tab = 'events', q = '' } = search
  const navigate = useNavigate({ from: Route.fullPath })
  const [text, setText] = useState(q)

  const set = (patch: Partial<Search>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true, resetScroll: false })

  // The list answers each keystroke; the URL follows a beat after the reader pauses.
  useEffect(() => {
    const next = text.trim()
    if (next === q.trim()) return
    const timer = setTimeout(() => {
      void navigate({
        search: (prev) => ({ ...prev, q: next || undefined }),
        replace: true,
        resetScroll: false,
      })
    }, 300)
    return () => clearTimeout(timer)
  }, [text, q, navigate])

  const cityChips = (
    <Chips<Opt<string>>
      label={t('discover.city')}
      value={search.city ?? ALL}
      onChange={(id) => set({ city: param(id) })}
      items={[
        { id: ALL, label: t('ui.all'), icon: 'world' },
        ...CITIES.map((city) => ({ id: city as string, label: city, icon: 'map-pin' as const })),
        { id: ONLINE, label: t('discover.online'), icon: 'video' },
      ]}
    />
  )
  const genreChips = (
    <Chips<Opt<GenreId>>
      label={t('discover.genre')}
      value={search.g ?? ALL}
      onChange={(id) => set({ g: param(id) })}
      items={[
        { id: ALL, label: t('discover.allGenres'), icon: 'books' },
        ...GENRES.map((genre) => ({ id: genre.id, label: genre[locale] })),
      ]}
    />
  )

  const shownEvents = useMemo(
    () => filterEvents(events, { ...search, q: text }),
    [events, search, text],
  )
  const shownBooks = useMemo(() => filterBooks(books, text, search.g), [books, text, search.g])
  const myClubs = clubs.filter((club) => club.my === 'admin' || club.my === 'member')
  const shownClubs = filterClubs(clubs, search)

  function toggleNoSpoilers() {
    // The filter reads the reader's shelf, so it needs an account.
    if (!user) {
      void router.navigate({
        to: '/signin',
        search: { redirect: `${router.state.location.pathname}?nosp=1` },
      })
      return
    }
    set({ nosp: search.nosp ? undefined : true })
  }

  return (
    <AppFrame title={t('discover.title')} tab="discover">
      <Tabs
        label={t('discover.sections')}
        items={DISCOVER_TABS.map((id) => ({ id, label: t(TAB_LABEL[id]) }))}
        value={tab}
        onChange={(id) => {
          setText('')
          // City and genre carry over between tabs; a search box does not.
          void navigate({
            search: (prev) => ({ ...prev, q: undefined, tab: tabSearch(DISCOVER_TABS, id).tab }),
          })
        }}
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
              onChange={(e) => setText(e.target.value.slice(0, 80))}
              placeholder={t('discover.searchPlaceholder')}
              aria-label={t('discover.search')}
            />
          </label>
          {cityChips}
          <Chips<Opt<FormatId>>
            label={t('discover.format')}
            value={search.fmt ?? ALL}
            onChange={(id) => set({ fmt: param(id) })}
            items={[
              { id: ALL, label: t('discover.allFormats'), icon: 'layout-grid' },
              ...FORMATS.map((format) => ({
                id: format.id,
                label: format[locale],
                icon: format.icon,
              })),
            ]}
          />
          {genreChips}
          {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot scroll sideways as a flex row in Safari. */}
          <div className="chips" role="group" aria-label={t('discover.whenPrice')}>
            <Chip pressed={!search.when} onClick={() => set({ when: undefined })}>
              {t('ui.anyTime')}
            </Chip>
            <Chip
              pressed={search.when === 'today'}
              onClick={() => set({ when: toggled(search.when, 'today') })}
            >
              {t('ui.today')}
            </Chip>
            <Chip
              pressed={search.when === 'week'}
              onClick={() => set({ when: toggled(search.when, 'week') })}
            >
              {t('ui.next7')}
            </Chip>
            <Chip
              pressed={search.when === 'weekend'}
              onClick={() => set({ when: toggled(search.when, 'weekend') })}
            >
              {t('ui.weekend')}
            </Chip>
            <Chip
              pressed={search.price === 'free'}
              onClick={() => set({ price: toggled(search.price, 'free') })}
            >
              {t('ui.free')}
            </Chip>
            <Chip
              pressed={search.price === 'paid'}
              onClick={() => set({ price: toggled(search.price, 'paid') })}
            >
              {t('ui.paid')}
            </Chip>
            <Chip
              icon="shield-check"
              pressed={Boolean(user && search.nosp)}
              onClick={toggleNoSpoilers}
            >
              {t('spoiler.none')}
            </Chip>
          </div>
          <div aria-live="polite">
            <p className="muted sm count">
              {t('ui.results', { n: shownEvents.length })}
              {user && search.nosp ? ` · ${t('discover.hidingSpoilers')}` : ''}
            </p>
            <DayGroups events={shownEvents.map((event) => event.row)} />
          </div>
        </>
      )}
      {tab === 'clubs' && (
        <>
          <Link to="/create/club" className="btn line wide">
            <Icon name="circle-plus" />
            {t('label.createClub')}
          </Link>
          {cityChips}
          {genreChips}
          {myClubs.length > 0 && (
            <Section title={t('discover.yourClubs')}>
              {myClubs.map((club) => (
                <ClubRow key={club.id} club={club} />
              ))}
            </Section>
          )}
          <Section title={t('discover.allClubs')}>
            {shownClubs.length === 0 ? (
              <p className="muted">{t('ui.none')}</p>
            ) : (
              shownClubs.map((club) => <ClubRow key={club.id} club={club} />)
            )}
          </Section>
        </>
      )}
      {tab === 'books' && (
        <>
          <label className="search">
            <Icon name="search" />
            <input
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, 80))}
              placeholder={t('discover.booksPlaceholder')}
              aria-label={t('discover.searchBooks')}
            />
          </label>
          {genreChips}
          <NewBookButton
            className="btn line wide"
            initialTitle={text.trim()}
            onDone={(book) => void router.navigate({ to: '/b/$slug', params: { slug: book.slug } })}
          />
          <div aria-live="polite">
            <p className="muted sm count">
              {t('discover.booksCount', { n: shownBooks.length })} · {t('discover.booksNote')}
            </p>
            {shownBooks.map((book) => (
              <BookRow key={book.id} book={book} />
            ))}
          </div>
        </>
      )}
      {tab === 'challenges' && <ChallengesTab />}
      {tab === 'swap' && <SwapTab />}
    </AppFrame>
  )
}
