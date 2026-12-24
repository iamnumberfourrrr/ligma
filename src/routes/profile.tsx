import { createFileRoute, Link, useNavigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { AppFrame, NeedSignIn } from '#/components/app-frame'
import { useAddBookSheet, useLogSheet, useReadingRefresh } from '#/components/log-sheet'
import { useSwapSheet } from '#/components/swap-sheet'
import {
  Avatar,
  Bar,
  BookCover,
  Empty,
  Icon,
  Kpi,
  Kpis,
  ProgressCard,
  Section,
  Seg,
  Stars,
  SwapRow,
  Tabs,
  Tag,
  Toggle,
  Upsell,
  useToast,
} from '#/components/ui'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { clearAppContext } from '#/lib/app-context'
import { authClient } from '#/lib/auth-client'
import { BADGES, CITIES, genreName } from '#/lib/catalog'
import { num } from '#/lib/format'
import { isPro, isSupporter } from '#/lib/plans'
import { PROFILE_TABS, type ProfileTab, tabSearch } from '#/lib/tabs'
import {
  getReaderProfile,
  type ReaderProfile,
  type ReaderSettingsInput,
  type ShelfBook,
  updateReaderSettings,
} from '#/server/reader'
import { setShelf } from '#/server/shelf'

export const Route = createFileRoute('/profile')({
  validateSearch: (search: Record<string, unknown>): { tab?: ProfileTab } =>
    tabSearch(PROFILE_TABS, search.tab),
  loader: ({ context }) => (context.user ? getReaderProfile() : null),
  component: ProfilePage,
})

const TAB_LABEL: Record<ProfileTab, MessageKey> = {
  shelf: 'noun.shelf',
  stats: 'noun.stats',
  quotes: 'noun.quotes',
  badges: 'noun.badges',
  settings: 'noun.settings',
}

const MONTHS_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

function ProfilePage() {
  const { t } = useI18n()
  const { user } = Route.useRouteContext()
  const reader = Route.useLoaderData()
  const { tab = 'shelf' } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  if (!user || !reader) {
    return (
      <AppFrame title={t('nav.profile')} back tab="home" noAd>
        <NeedSignIn>{t('profile.signedOut')}</NeedSignIn>
      </AppFrame>
    )
  }
  const { kpis } = reader
  return (
    <AppFrame title={t('nav.profile')} back tab="home" noAd>
      <div className="prof">
        <Avatar name={user.name || user.email} hue={user.hue} image={user.image} size="xl" />
        <div>
          <h2>{user.name}</h2>
          <p className="muted sm">
            {user.email}
            {reader.settings.city ? ` · ${reader.settings.city}` : ''}
          </p>
          <p className="tags">
            {isSupporter(user) && (
              <Tag tone="gilt" icon="crown">
                Supporter
              </Tag>
            )}
            {isPro(user) && (
              <Tag tone="pri" icon="rosette">
                Pro
              </Tag>
            )}
          </p>
        </div>
      </div>
      <Kpis>
        <Kpi label={t('profile.booksThisYear')} value={`${kpis.booksYear}/${kpis.goal}`} />
        <Kpi label={t('profile.pagesThisMonth')} value={num(kpis.pagesMonth)} />
        <Kpi label={t('profile.streak')} value={kpis.streak} icon="flame" />
        <Kpi label={t('profile.readerPoints')} value={num(kpis.points)} />
      </Kpis>
      <Tabs
        items={PROFILE_TABS.map((id) => ({ id, label: t(TAB_LABEL[id]) }))}
        value={tab}
        onChange={(id) =>
          void navigate({ search: tabSearch(PROFILE_TABS, id), replace: true, resetScroll: false })
        }
      />
      {tab === 'shelf' && <Shelf reader={reader} />}
      {tab === 'stats' && <Stats reader={reader} />}
      {tab === 'quotes' && <Quotes reader={reader} />}
      {tab === 'badges' && <Badges reader={reader} />}
      {tab === 'settings' && <Settings reader={reader} />}
    </AppFrame>
  )
}

function Shelf({ reader }: { reader: ReaderProfile }) {
  const { t } = useI18n()
  const toast = useToast()
  const refresh = useReadingRefresh()
  const addBook = useAddBookSheet()
  const log = useLogSheet()
  const openSwap = useSwapSheet()
  const group = (status: ShelfBook['status']) => reader.shelf.filter((s) => s.status === status)
  const reading = group('reading')
  const want = group('want')
  const done = group('done')
  const none = <p className="muted">{t('ui.none')}</p>

  const row = (entry: ShelfBook) => (
    <div className="li" key={entry.book.id}>
      <BookCover book={entry.book} size="xs" />
      <Link to="/b/$slug" params={{ slug: entry.book.slug }} className="grow">
        <b>{entry.book.title}</b>
        <span className="muted sm"> · {entry.book.author}</span>
        {entry.status === 'done' && (
          <>
            <br />
            <Stars value={entry.rating ?? 0} />
          </>
        )}
      </Link>
      {entry.status === 'want' && (
        <button
          type="button"
          className="btn s line"
          onClick={() =>
            setShelf({ data: { bookId: entry.book.id, status: 'reading' } })
              .then(() => {
                toast(t('book.movedTo', { shelf: t('shelf.reading') }))
                refresh()
              })
              .catch(() => toast(t('ui.error')))
          }
        >
          {t('profile.start')}
        </button>
      )}
    </div>
  )

  return (
    <>
      <button type="button" className="btn line wide" onClick={() => addBook()}>
        <Icon name="plus" />
        {t('book.addTitle')}
      </button>
      <Section title={`${t('shelf.reading')} · ${reading.length}`}>
        {reading.length === 0
          ? none
          : reading.map((entry) => (
              <ProgressCard
                key={entry.book.id}
                progress={{ book: entry.book, page: entry.page }}
                onLog={log}
              />
            ))}
      </Section>
      <Section title={`${t('shelf.want')} · ${want.length}`}>
        {want.length === 0 ? none : want.map(row)}
      </Section>
      <Section title={`${t('shelf.done')} · ${done.length}`}>
        {done.length === 0 ? none : done.map(row)}
      </Section>
      <Section title={t('profile.lent')}>
        {reader.lent.length === 0
          ? none
          : reader.lent.map((swap) => <SwapRow key={swap.id} swap={swap} onOpen={openSwap} />)}
      </Section>
    </>
  )
}

function Stats({ reader }: { reader: ReaderProfile }) {
  const { t, locale } = useI18n()
  const { kpis, months, insights } = reader
  const max = Math.max(1, ...months.map((m) => m.pages))
  const left = kpis.goal - kpis.booksYear
  const genreTotal = insights?.genres.reduce((sum, g) => sum + g.count, 0) ?? 0
  return (
    <>
      <div className="card big1">
        <span className="muted sm">{t('profile.yearlyGoal')}</span>
        <b className="disp">
          {kpis.booksYear}
          <small>
            /{kpis.goal} {t('unit.books')}
          </small>
        </b>
        <Bar value={kpis.booksYear} max={kpis.goal} />
        <p className="muted sm">
          {left > 0 ? t('profile.goalLeft', { n: left }) : t('profile.goalReached')}
        </p>
      </div>
      <Section title={t('profile.pagesPerMonth')}>
        <div className="cols six">
          {months.map((m) => (
            <div className="col" key={m.key}>
              <span className="v">{num(m.pages)}</span>
              <i style={{ height: `${(m.pages / max) * 100}%` }} />
              <span className="d">{locale === 'vi' ? `T${m.month}` : MONTHS_EN[m.month - 1]}</span>
            </div>
          ))}
        </div>
      </Section>
      {insights ? (
        <Section title={t('profile.yourGenres')}>
          {insights.genres.length === 0 ? (
            <p className="muted">{t('ui.none')}</p>
          ) : (
            insights.genres.map((g) => (
              <div className="hb" key={g.genre}>
                <span>{genreName(g.genre, locale)}</span>
                <Bar value={g.count} max={genreTotal} />
                <b>{g.count}</b>
              </div>
            ))
          )}
          <Kpis>
            <Kpi
              label={t('profile.averagePace')}
              value={
                insights.pagesPerDay == null
                  ? t('ui.none')
                  : t('profile.pagesPerDay', { n: insights.pagesPerDay })
              }
            />
            <Kpi
              label={t('profile.usualTime')}
              value={
                insights.usualHour == null
                  ? t('ui.none')
                  : `${String(insights.usualHour).padStart(2, '0')}:00`
              }
            />
          </Kpis>
        </Section>
      ) : (
        <Upsell>{t('profile.statsUpsell')}</Upsell>
      )}
    </>
  )
}

function Quotes({ reader }: { reader: ReaderProfile }) {
  const { t } = useI18n()
  if (reader.quotes.length === 0) return <Empty icon="quote">{t('profile.quotesEmpty')}</Empty>
  return (
    <>
      {reader.quotes.map((quote) => (
        <figure className="quote" key={quote.id}>
          <blockquote>{quote.body}</blockquote>
          <figcaption>
            <span>
              <Link to="/b/$slug" params={{ slug: quote.book.slug }} search={{ tab: 'quotes' }}>
                {quote.book.title}
              </Link>{' '}
              · {t('book.pageShort', { page: quote.page })}
              {quote.mine ? ` · ${t('profile.quoteYours')}` : ''}
            </span>
          </figcaption>
        </figure>
      ))}
    </>
  )
}

function Badges({ reader }: { reader: ReaderProfile }) {
  const { t, locale } = useI18n()
  return (
    <div className="badges">
      {BADGES.map((badge) => {
        const earned = reader.badges.includes(badge.id)
        return (
          <div className={earned ? 'badge on' : 'badge'} key={badge.id}>
            <span className="bi">
              <Icon name={badge.icon} />
            </span>
            <b>{locale === 'vi' ? badge.vi : badge.en}</b>
            <span className="muted sm">{t(earned ? 'profile.earned' : 'profile.locked')}</span>
          </div>
        )
      })}
    </div>
  )
}

function Settings({ reader }: { reader: ReaderProfile }) {
  const { t, locale } = useI18n()
  const { user } = Route.useRouteContext()
  const router = useRouter()
  const toast = useToast()
  const [settings, setSettings] = useState(reader.settings)
  const [goal, setGoal] = useState(String(reader.settings.yearlyGoal))

  /** Saves one setting at once, and puts the old value back when the save fails. */
  async function save(change: ReaderSettingsInput, local: Partial<ReaderProfile['settings']>) {
    const before = settings
    setSettings({ ...settings, ...local })
    try {
      await updateReaderSettings({ data: change })
      toast(t('ui.saved'))
      if (change.city !== undefined) clearAppContext()
      await router.invalidate()
    } catch {
      setSettings(before)
      toast(t('ui.error'))
    }
  }
  const setLocale = (next: string) => {
    // biome-ignore lint/suspicious/noDocumentCookie: Cookie Store API is not in Safari yet.
    document.cookie = `lang=${next}; path=/; max-age=31536000; samesite=lax`
    clearAppContext()
    void router.invalidate()
  }
  function saveGoal() {
    const value = Math.round(Number(goal))
    if (!(value >= 1 && value <= 999)) {
      setGoal(String(settings.yearlyGoal))
      return
    }
    if (value !== settings.yearlyGoal) void save({ yearlyGoal: value }, { yearlyGoal: value })
  }
  const link = (icon: Parameters<typeof Icon>[0]['name'], label: string) => (
    <>
      <span className="ni">
        <Icon name={icon} />
      </span>
      <span className="grow">{label}</span>
      <Icon name="chevron-right" />
    </>
  )

  return (
    <>
      <Link to="/plans" className="li">
        <span className="ni gilt">
          <Icon name="crown" />
        </span>
        <span className="grow">
          <b>{t('nav.plans')}</b>
        </span>
        <Icon name="chevron-right" />
      </Link>
      <div className="sw">
        <b>{t('profile.language')}</b>
        <Seg
          label={t('profile.language')}
          items={[
            { id: 'vi', label: 'Tiếng Việt' },
            { id: 'en', label: 'English' },
          ]}
          value={locale}
          onChange={setLocale}
        />
      </div>
      <label className="f">
        {t('profile.homeCity')}
        <select
          className="in"
          value={settings.city ?? ''}
          onChange={(e) => {
            const city = e.target.value
            if (city) void save({ city }, { city })
          }}
        >
          {!settings.city && <option value="">{t('profile.cityUnset')}</option>}
          {CITIES.map((city) => (
            <option key={city}>{city}</option>
          ))}
        </select>
      </label>
      <label className="f">
        {t('profile.goalLabel')}
        <input
          className="in"
          type="number"
          inputMode="numeric"
          min={1}
          max={999}
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          onBlur={saveGoal}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
      </label>
      <p className="f">{t('profile.notifyBy')}</p>
      {(
        [
          ['email', 'Email'],
          ['push', t('profile.push')],
          ['sms', 'SMS'],
          ['zalo', 'Zalo'],
        ] as const
      ).map(([key, label]) => (
        <Toggle
          key={key}
          label={label}
          checked={settings[key]}
          onChange={(checked) => void save({ [key]: checked }, { [key]: checked })}
        />
      ))}
      <p className="muted sm">{t('profile.channelsNote')}</p>

      <Section title={t('profile.account')}>
        <Link to="/u/$id" params={{ id: user?.id ?? '' }} className="li">
          {link('user', t('profile.publicProfile'))}
        </Link>
        <Link to="/settings/profile" className="li">
          {link('pencil', t('profile.editProfile'))}
        </Link>
        <Link to="/settings/account" className="li">
          {link('settings', t('profile.accountSettings'))}
        </Link>
        <a href="/api/account/export" download className="li">
          {link('download', t('profile.exportData'))}
        </a>
        <Link to="/settings/account" hash="delete" className="li">
          {link('trash', t('profile.deleteAccount'))}
        </Link>
        {user?.isAdmin && (
          <Link to="/admin" className="li">
            {link('shield-check', t('profile.moderation'))}
          </Link>
        )}
      </Section>
      <div className="row top">
        <button
          type="button"
          className="btn line"
          onClick={async () => {
            await authClient.signOut()
            clearAppContext()
            await router.invalidate()
            await router.navigate({ to: '/' })
            toast(t('profile.signedOutToast'))
          }}
        >
          <Icon name="logout" />
          {t('nav.signOut')}
        </button>
      </div>
    </>
  )
}
