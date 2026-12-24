import { env } from 'cloudflare:workers'
import { createServerFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'
import { DEFAULT_LOCALE, isLocale, type Locale } from '#/i18n/messages'
import { currentUser, type SessionUser } from './auth.server'
import { siteOrigin } from './ticket-cookie.server'

export type { SessionUser }

export const LOCALE_COOKIE = 'lang'

/** Root-route context shared by every screen. */
export type AppContext = {
  locale: Locale
  user: SessionUser | null
  /** The site's address, for the full URLs in link previews. */
  origin: string
}

/** Locale and user for the root route. No database query: the session is read from the cookie cache. */
export const getAppContext = createServerFn({ method: 'GET' }).handler(
  async (): Promise<AppContext> => {
    const cookie = getCookie(LOCALE_COOKIE)
    const user = await currentUser()
    return { locale: isLocale(cookie) ? cookie : DEFAULT_LOCALE, user, origin: siteOrigin() }
  },
)

/** What the sign-in screen needs: the public Turnstile key when the bot check is on. */
export const getSignInOptions = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ turnstileSiteKey: string | null }> => ({
    turnstileSiteKey:
      env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY ? env.TURNSTILE_SITE_KEY : null,
  }),
)
