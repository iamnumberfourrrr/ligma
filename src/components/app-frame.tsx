import { Link, useRouteContext, useRouter } from '@tanstack/react-router'
import { type ReactNode, useEffect, useState } from 'react'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { clearAppContext } from '#/lib/app-context'
import { isSupporter } from '#/lib/plans'
import { getNavBadges } from '#/server/notifications'
import { Icon, type IconName } from './icons'
import { Avatar } from './ui/avatar'

export type FrameTab = 'home' | 'discover' | 'create' | 'notifications' | 'chat'

const TABS = [
  { id: 'home', to: '/', label: 'nav.home', icon: 'home' },
  { id: 'discover', to: '/discover', label: 'nav.discover', icon: 'compass' },
  { id: 'create', to: '/create', label: 'nav.create', icon: 'circle-plus' },
  { id: 'notifications', to: '/notifications', label: 'nav.notifications', icon: 'bell' },
  { id: 'chat', to: '/chat', label: 'nav.chat', icon: 'message-circle' },
] as const satisfies readonly { id: FrameTab; to: string; label: MessageKey; icon: IconName }[]

type Badges = { notifications: number; chat: number }

// The counts are fetched once and kept between screens, so the badges do not blink on
// every navigation. Screens that change them call refreshNavBadges().
let badgeCache: { userId: string; at: number; value: Badges } | undefined
const listeners = new Set<(value: Badges) => void>()
const BADGE_TTL_MS = 30_000

function loadBadges(userId: string, force = false): void {
  if (!force && badgeCache?.userId === userId && Date.now() - badgeCache.at < BADGE_TTL_MS) return
  getNavBadges()
    .then((value) => {
      badgeCache = { userId, at: Date.now(), value }
      for (const listener of listeners) listener(value)
    })
    .catch(() => {})
}

/** Re-reads the unread counts on the bottom nav: call after reading notifications or a chat. */
export function refreshNavBadges(): void {
  if (badgeCache) loadBadges(badgeCache.userId, true)
}

function useNavBadges(userId: string | undefined): Badges {
  const [badges, setBadges] = useState<Badges>(
    userId && badgeCache?.userId === userId ? badgeCache.value : { notifications: 0, chat: 0 },
  )
  useEffect(() => {
    if (!userId) {
      setBadges({ notifications: 0, chat: 0 })
      return
    }
    listeners.add(setBadges)
    loadBadges(userId)
    return () => {
      listeners.delete(setBadges)
    }
  }, [userId])
  return badges
}

/** The five-tab navigation: a bar at the bottom of a phone, a sidebar on a wide screen. */
function BottomNav({ active, hidden }: { active?: FrameTab; hidden?: boolean }) {
  const { t } = useI18n()
  const { user } = useRouteContext({ from: '__root__' })
  const badges = useNavBadges(user?.id)
  return (
    <nav className={hidden ? 'bn nonav' : 'bn'} aria-label={t('nav.label')}>
      <Link to="/" className="brand">
        {t('app.name')}
      </Link>
      <ul>
        {TABS.map((tab) => {
          const count =
            tab.id === 'notifications' ? badges.notifications : tab.id === 'chat' ? badges.chat : 0
          return (
            <li key={tab.id}>
              <Link to={tab.to} aria-current={tab.id === active ? 'page' : undefined}>
                <Icon name={tab.icon} />
                <span>{t(tab.label)}</span>
                {count > 0 && (
                  <b className="bdg">
                    {count > 99 ? '99+' : count}
                    <span className="sr-only">
                      {' '}
                      {t('nav.unread', { n: count }).replace(/^\d+\s*/, '')}
                    </span>
                  </b>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

function LanguageSwitch() {
  const { locale, t } = useI18n()
  const router = useRouter()
  const next = locale === 'vi' ? 'en' : 'vi'
  return (
    <button
      type="button"
      className="lang"
      aria-label={t('lang.switchLabel')}
      lang={next}
      onClick={() => {
        // biome-ignore lint/suspicious/noDocumentCookie: Cookie Store API is not in Safari yet.
        document.cookie = `lang=${next}; path=/; max-age=31536000; samesite=lax`
        clearAppContext()
        void router.invalidate()
      }}
    >
      {t('lang.switch')}
    </button>
  )
}

/** The banner slot under the top bar. Part of the page, so it scrolls away (PLAT-04). */
function AdSlot({ signedIn }: { signedIn: boolean }) {
  const { t } = useI18n()
  return (
    <aside className="ad" aria-label={t('ad.label')}>
      <b>{t('ad.label')}</b>
      <span>{t('ad.placeholder')}</span>
      {signedIn && <Link to="/plans">{t('ad.remove')}</Link>}
    </aside>
  )
}

/**
 * The shell every screen sits in: sticky top bar, banner slot, the page, bottom nav.
 * A page sets its chrome through props:
 *
 *   <AppFrame title={t('home.title')} tab="home">…</AppFrame>
 *   <AppFrame back tab="discover" noAd right={<ShareButton />}>…</AppFrame>
 *   <AppFrame title={chat.title} back="/chat" tab="chat" hideNav noAd>…</AppFrame>
 */
export function AppFrame({
  title = '',
  tab,
  back,
  right,
  noAd = false,
  hideNav = false,
  bare = false,
  children,
}: {
  /** Shown in the top bar. Detail pages leave it empty and put the title in the page. */
  title?: string
  /** Which bottom-nav tab is lit. */
  tab?: FrameTab
  /**
   * Shows the back arrow. It goes back in history; when the page was opened directly
   * (a shared link) it goes to this path instead, or home for `true`.
   */
  back?: boolean | string
  /** Extra control before the help link: a Share button, "Mark all read"… Use class `lang` or `ib`. */
  right?: ReactNode
  /** Hides the banner slot. Supporters never see it. */
  noAd?: boolean
  /** Hides the bottom nav on phones (chat threads, sign-in); adds room for a `.compose` bar. */
  hideNav?: boolean
  /** Top bar with only back and title: no help, language or account controls (sign-in). */
  bare?: boolean
  children: ReactNode
}) {
  const { t } = useI18n()
  const router = useRouter()
  const { user } = useRouteContext({ from: '__root__' })
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <>
      <div className={hideNav ? 'app nonav' : 'app'}>
        <header className={scrolled ? 'top sc' : 'top'}>
          {back && (
            <button
              type="button"
              className="ib"
              aria-label={t('nav.back')}
              onClick={() => {
                if (router.history.canGoBack()) router.history.back()
                else void router.navigate({ to: typeof back === 'string' ? back : '/' })
              }}
            >
              <Icon name="chevron-left" />
            </button>
          )}
          {/* A page without a frame title brings its own h1; the spacer keeps the layout. */}
          {title ? <h1>{title}</h1> : <span className="grow" />}
          {right}
          {!bare && (
            <>
              <Link
                to="/features"
                className="ib hlp"
                aria-label={t('nav.featureMap')}
                title={t('nav.featureMap')}
              >
                <Icon name="help-circle" />
              </Link>
              <LanguageSwitch />
              {user ? (
                <Link to="/profile" className="mebtn" aria-label={t('nav.profile')}>
                  <Avatar name={user.name || user.email} hue={user.hue} image={user.image} />
                </Link>
              ) : (
                <Link
                  to="/signin"
                  search={{ redirect: router.state.location.href }}
                  className="pill"
                >
                  {t('nav.signIn')}
                </Link>
              )}
            </>
          )}
        </header>
        {!noAd && !isSupporter(user) && <AdSlot signedIn={Boolean(user)} />}
        <main>{children}</main>
      </div>
      <BottomNav active={tab} hidden={hideNav} />
    </>
  )
}

/** The whole-page message for a signed-out visitor on a screen that needs an account. */
export function NeedSignIn({ children, action }: { children: ReactNode; action?: string }) {
  const { t } = useI18n()
  const router = useRouter()
  return (
    <div className="empty">
      <Icon name="lock" />
      <p>{children}</p>
      <Link to="/signin" search={{ redirect: router.state.location.href }} className="btn">
        {action ?? t('nav.signIn')}
      </Link>
    </div>
  )
}

/** The whole-page message for something that does not exist (or was taken down). */
export function Missing({ children }: { children?: ReactNode }) {
  const { t } = useI18n()
  return (
    <div className="empty">
      <Icon name="mood-empty" />
      <p>{children ?? t('ui.notFound')}</p>
      <Link to="/" className="btn">
        {t('ui.home')}
      </Link>
    </div>
  )
}
