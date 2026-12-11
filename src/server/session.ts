import { createServerFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'
import { DEFAULT_LOCALE, isLocale, type Locale } from '#/i18n/messages'
import { currentUser, type SessionUser } from './auth.server'

export type { SessionUser }

export const LOCALE_COOKIE = 'lang'

/** Locale and user for the root route; runs once per navigation. */
export const getAppContext = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ locale: Locale; user: SessionUser | null }> => {
    const cookie = getCookie(LOCALE_COOKIE)
    return { locale: isLocale(cookie) ? cookie : DEFAULT_LOCALE, user: await currentUser() }
  },
)
