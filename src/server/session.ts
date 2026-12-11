import { createServerFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'
import { DEFAULT_LOCALE, isLocale, type Locale } from '#/i18n/messages'
import { currentUser, type SessionUser } from './auth.server'

export type { SessionUser }

export const LOCALE_COOKIE = 'lang'

/** Root-route context shared by every screen. */
export type AppContext = { locale: Locale; user: SessionUser | null }

/** Locale and user for the root route. No database query: the session is read from the cookie cache. */
export const getAppContext = createServerFn({ method: 'GET' }).handler(
  async (): Promise<AppContext> => {
    const cookie = getCookie(LOCALE_COOKIE)
    const user = await currentUser()
    return { locale: isLocale(cookie) ? cookie : DEFAULT_LOCALE, user }
  },
)
