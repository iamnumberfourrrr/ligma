import { createServerFn } from '@tanstack/react-start'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { getDb, schema } from '#/db'
import { currentUser, requireUser } from './auth.server'
import { listChats } from './chat'
import type { NotificationType } from './notify.server'

/** Unread notification count for the bottom-nav dot; 0 when signed out. */
export const getUnreadCount = createServerFn({ method: 'GET' }).handler(
  async (): Promise<number> => {
    const me = await currentUser()
    if (!me) return 0
    const { notification } = schema
    const [row] = await getDb()
      .select({ n: sql<number>`count(*)` })
      .from(notification)
      .where(and(eq(notification.userId, me.id), isNull(notification.readAt)))
    return row?.n ?? 0
  },
)

/**
 * Unread counts for the bottom nav: notifications, and chat messages not read yet.
 * Zeros when signed out.
 */
export const getNavBadges = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ notifications: number; chat: number }> => {
    const me = await currentUser()
    if (!me) return { notifications: 0, chat: 0 }
    const { notification } = schema
    const [[row], chats] = await Promise.all([
      getDb()
        .select({ n: sql<number>`count(*)` })
        .from(notification)
        .where(and(eq(notification.userId, me.id), isNull(notification.readAt))),
      listChats().catch(() => null),
    ])
    const unread = chats ? chats.reduce((sum, chat) => sum + chat.unread, 0) : 0
    return { notifications: row?.n ?? 0, chat: unread }
  },
)

export type NotificationItem = {
  id: string
  type: NotificationType
  createdAt: Date
  read: boolean
  /** Ready-to-show text and in-app path, for the types that carry their own. */
  body: string | null
  link: string | null
  event: { slug: string; title: string } | null
  actor: { id: string; name: string } | null
}

/** Everything sent to the signed-in user, newest first (NOT-01). */
export const listNotifications = createServerFn({ method: 'GET' }).handler(
  async (): Promise<NotificationItem[]> => {
    const me = await currentUser()
    if (!me) return []
    const { notification, event, user } = schema
    const actor = alias(user, 'actor')
    const rows = await getDb()
      .select({
        id: notification.id,
        type: notification.type,
        createdAt: notification.createdAt,
        readAt: notification.readAt,
        body: notification.body,
        link: notification.link,
        eventSlug: event.slug,
        eventTitle: event.title,
        actorId: actor.id,
        actorName: actor.name,
      })
      .from(notification)
      .leftJoin(event, eq(event.id, notification.eventId))
      .leftJoin(actor, eq(actor.id, notification.actorId))
      .where(eq(notification.userId, me.id))
      .orderBy(desc(notification.createdAt), desc(notification.id))
      .limit(100)
    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      createdAt: row.createdAt,
      read: row.readAt !== null,
      body: row.body,
      link: row.link,
      event:
        row.eventSlug && row.eventTitle ? { slug: row.eventSlug, title: row.eventTitle } : null,
      actor: row.actorId && row.actorName ? { id: row.actorId, name: row.actorName } : null,
    }))
  },
)

/** Marks one notification as read; called when it is opened. */
export const markNotificationRead = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: String(input.id).slice(0, 64) }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    const { notification } = schema
    await getDb()
      .update(notification)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notification.id, data.id),
          eq(notification.userId, me.id),
          isNull(notification.readAt),
        ),
      )
    return { ok: true }
  })

/** Marks everything as read: the "Mark all read" action. */
export const markNotificationsRead = createServerFn({ method: 'POST' }).handler(
  async (): Promise<{ ok: true }> => {
    const me = await requireUser()
    const { notification } = schema
    await getDb()
      .update(notification)
      .set({ readAt: new Date() })
      .where(and(eq(notification.userId, me.id), isNull(notification.readAt)))
    return { ok: true }
  },
)
