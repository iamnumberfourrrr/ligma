import { createServerFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import { DEFAULT_LOCALE, isLocale, type Locale } from '#/i18n/messages'
import { currentUser, type SessionUser } from './auth.server'

export type { SessionUser }

export const LOCALE_COOKIE = 'lang'

/** Locale and user for the root route; runs once per navigation. */
export const getAppContext = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ locale: Locale; user: SessionUser | null; unread: number }> => {
    const cookie = getCookie(LOCALE_COOKIE)
    const user = await currentUser()
    let unread = 0
    if (user) {
      const { notification } = schema
      const [row] = await getDb()
        .select({ n: sql<number>`count(*)` })
        .from(notification)
        .where(and(eq(notification.userId, user.id), isNull(notification.readAt)))
      unread = row?.n ?? 0
    }
    return { locale: isLocale(cookie) ? cookie : DEFAULT_LOCALE, user, unread }
  },
)
