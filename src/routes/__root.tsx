import { TanStackDevtools } from '@tanstack/react-devtools'
import {
  createRootRoute,
  HeadContent,
  Outlet,
  redirect,
  Scripts,
  useRouterState,
} from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { useEffect } from 'react'
import { UiProvider } from '#/components/ui/overlay'
import { I18nProvider } from '#/i18n'
import { DEFAULT_LOCALE, type Locale } from '#/i18n/messages'
import { loadAppContext } from '#/lib/app-context'
import { installClientErrorReporting } from '#/lib/client-errors'
import appCss from '../styles.css?url'

export const Route = createRootRoute({
  beforeLoad: async ({ location }) => {
    const app = await loadAppContext()
    // A new account finishes its sign-up details before doing anything else.
    // The legal pages and account settings stay reachable: someone may want to read the
    // terms, or delete the account, before finishing.
    const open = ['/onboarding', '/privacy', '/terms', '/settings/account']
    // A ticket link must open for anyone, signed in or not.
    const ticket = location.pathname.startsWith('/t/')
    if (app.user && !app.user.profileComplete && !ticket && !open.includes(location.pathname)) {
      throw redirect({ to: '/onboarding', search: { redirect: location.href } })
    }
    return app
  },
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { title: 'Ligma' },
      { name: 'description', content: 'Buổi đọc sách và câu lạc bộ sách quanh bạn.' },
      { name: 'theme-color', content: '#f6f3ec', media: '(prefers-color-scheme: light)' },
      { name: 'theme-color', content: '#15120f', media: '(prefers-color-scheme: dark)' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-title', content: 'Ligma' },
    ],
    links: [
      { rel: 'stylesheet', href: '/fonts/be-vietnam-pro.css' },
      { rel: 'stylesheet', href: '/fonts/noto-serif-display.css' },
      { rel: 'stylesheet', href: appCss },
      { rel: 'manifest', href: '/manifest.webmanifest' },
      { rel: 'icon', href: '/icon.svg', type: 'image/svg+xml' },
      { rel: 'apple-touch-icon', href: '/icon-180.png' },
    ],
  }),
  shellComponent: RootDocument,
  component: RootComponent,
})

function RootComponent() {
  const { locale } = Route.useRouteContext()
  useEffect(installClientErrorReporting, [])
  // Tells the browser tests that buttons work now; before this a click is lost.
  useEffect(() => {
    document.documentElement.dataset.ready = ''
  }, [])
  return (
    <I18nProvider locale={locale}>
      <UiProvider>
        <Outlet />
      </UiProvider>
    </I18nProvider>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  const locale = useRouterState({
    select: (state) =>
      (state.matches[0]?.context as { locale?: Locale } | undefined)?.locale ?? DEFAULT_LOCALE,
  })
  return (
    <html lang={locale}>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        {import.meta.env.DEV && (
          <TanStackDevtools
            config={{ position: 'middle-right' }}
            plugins={[{ name: 'TanStack Router', render: <TanStackRouterDevtoolsPanel /> }]}
          />
        )}
        <Scripts />
      </body>
    </html>
  )
}
