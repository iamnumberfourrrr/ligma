import { Link, useRouteContext, useRouter } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useI18n } from '#/i18n'
import type { MessageKey } from '#/i18n/messages'
import { authClient } from '#/lib/auth-client'
import { getUnreadCount } from '#/server/notifications'
import type { SessionUser } from '#/server/session'
import { Avatar } from './avatar'
import { BellIcon, ChatIcon, CompassIcon, HomeIcon, PlusIcon } from './icons'

const TABS = [
  { to: '/', label: 'nav.home', Icon: HomeIcon },
  { to: '/discover', label: 'nav.discover', Icon: CompassIcon },
  { to: '/create', label: 'nav.create', Icon: PlusIcon },
  { to: '/notifications', label: 'nav.notifications', Icon: BellIcon },
  { to: '/chat', label: 'nav.chat', Icon: ChatIcon },
] as const satisfies readonly { to: string; label: MessageKey; Icon: unknown }[]

/** Fixed bottom navigation shared by the five main screens (NAV-01). */
export function BottomNav() {
  const { t } = useI18n()
  const { user } = useRouteContext({ from: '__root__' })
  const userId = user?.id
  const [unread, setUnread] = useState(0)
  // Fetched after render so it never blocks navigation; each screen mounts its own nav.
  useEffect(() => {
    if (!userId) return
    let live = true
    getUnreadCount()
      .then((n) => {
        if (live) setUnread(n)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [userId])
  return (
    <nav
      aria-label={t('nav.label')}
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {TABS.map(({ to, label, Icon }) => (
          <li key={to}>
            <Link
              to={to}
              activeOptions={{ exact: to === '/' }}
              className="group flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 pt-1.5 pb-1 text-ink-soft transition-colors hover:text-ink aria-[current=page]:text-accent"
            >
              {({ isActive }) => (
                <>
                  <span className="relative">
                    <Icon filled={isActive} className="size-6" />
                    {to === '/notifications' && unread > 0 && !isActive && (
                      <span className="absolute -top-0.5 -right-1 size-2.5 rounded-full bg-accent ring-2 ring-surface">
                        <span className="sr-only">{t('notif.unread', { n: unread })}</span>
                      </span>
                    )}
                  </span>
                  <span className="text-[0.6875rem] leading-4 font-medium group-aria-[current=page]:font-bold">
                    {t(label)}
                  </span>
                </>
              )}
            </Link>
          </li>
        ))}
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
      aria-label={t('lang.switchLabel')}
      lang={next}
      onClick={() => {
        // biome-ignore lint/suspicious/noDocumentCookie: Cookie Store API is not in Safari yet.
        document.cookie = `lang=${next}; path=/; max-age=31536000; samesite=lax`
        void router.invalidate()
      }}
      className="min-h-11 rounded-full px-3 text-sm font-medium text-ink-soft transition-colors hover:bg-sunken hover:text-ink"
    >
      {t('lang.switch')}
    </button>
  )
}

function AccountControl({ user }: { user: SessionUser | null }) {
  const { t } = useI18n()
  const router = useRouter()
  if (!user) {
    return (
      <Link
        to="/signin"
        search={{ redirect: router.state.location.href }}
        className="flex min-h-11 items-center rounded-full border-[1.5px] border-line bg-surface px-4 text-sm font-bold transition-colors hover:border-ink-soft"
      >
        {t('account.signIn')}
      </Link>
    )
  }
  return (
    <>
      <button
        type="button"
        popoverTarget="account-menu"
        aria-label={t('account.menu')}
        className="rounded-full"
      >
        {user.image ? (
          <Avatar name={user.name} image={user.image} className="size-11" />
        ) : (
          <span className="grid size-11 place-items-center rounded-full bg-primary font-serif text-lg font-bold text-primary-ink">
            {(user.name || user.email).trim().charAt(0).toUpperCase()}
          </span>
        )}
      </button>
      <div
        id="account-menu"
        popover="auto"
        className="fixed inset-auto top-16 right-4 m-0 w-64 rounded-lg border border-line bg-surface p-4 text-ink shadow-[0_18px_30px_-18px_rgb(0_0_0/0.6)]"
      >
        <p className="font-bold">{user.name}</p>
        <p className="truncate text-sm text-ink-soft">{user.email}</p>
        <Link to="/u/$id" params={{ id: user.id }} className="btn btn-quiet mt-4 w-full">
          {t('account.profile')}
        </Link>
        <Link to="/settings/account" className="btn btn-quiet mt-2 w-full">
          {t('account.settings')}
        </Link>
        {user.isAdmin && (
          <Link to="/admin" className="btn btn-quiet mt-2 w-full">
            {t('admin.title')}
          </Link>
        )}
        <button
          type="button"
          className="btn btn-quiet mt-2 w-full"
          onClick={async () => {
            await authClient.signOut()
            await router.invalidate()
          }}
        >
          {t('account.signOut')}
        </button>
      </div>
    </>
  )
}

/** One banner slot at the top of a screen. It is part of the page, so it scrolls away (PLAT-04). */
export function AdSlot() {
  const { t } = useI18n()
  return (
    <aside
      aria-label={t('ad.label')}
      className="mx-4 flex h-16 items-center justify-center gap-2 rounded-md border border-dashed border-line bg-sunken text-sm text-ink-soft"
    >
      <span className="rounded-sm border border-ink-soft px-1 text-[0.6875rem] leading-4 font-bold uppercase">
        {t('ad.label')}
      </span>
      {t('ad.placeholder')}
    </aside>
  )
}

/** Page chrome for the main screens: top bar, optional banner slot, bottom nav. */
export function AppFrame({
  title,
  user,
  ad = false,
  children,
}: {
  title: string
  user: SessionUser | null
  ad?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-[calc(4.5rem+env(safe-area-inset-bottom))]">
      <header className="flex items-center gap-1 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <h1 className="mr-auto font-serif text-2xl leading-tight font-bold">{title}</h1>
        <LanguageSwitch />
        <AccountControl user={user} />
      </header>
      {ad && <AdSlot />}
      <main>{children}</main>
      <BottomNav />
    </div>
  )
}
