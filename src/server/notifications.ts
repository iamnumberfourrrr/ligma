import { createServerFn } from '@tanstack/react-start'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { getDb, schema } from '#/db'
import { currentUser, requireUser } from './auth.server'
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

export type NotificationItem = {
  id: string
  type: NotificationType
  createdAt: Date
  read: boolean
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
      event:
        row.eventSlug && row.eventTitle ? { slug: row.eventSlug, title: row.eventTitle } : null,
      actor: row.actorId && row.actorName ? { id: row.actorId, name: row.actorName } : null,
    }))
  },
)

/** Marks everything as read; called when the Notifications tab is opened. */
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
