import { type Db, getDb, schema } from '#/db'

export type NotificationType = (typeof schema.NOTIFICATION_TYPES)[number]

/** Types that carry their own text and link, rather than an event and an actor. */
export type TextNotificationType = Extract<
  NotificationType,
  | 'swap'
  | 'reg'
  | 'approve'
  | 'reply'
  | 'poll'
  | 'remind'
  | 'review'
  | 'badge'
  | 'club'
  | 'pay'
  | 'wait'
  | 'ok'
  | 'ch'
>

/**
 * Records a notification for one person. A notification never blocks the action that
 * caused it: if the write fails, the registration or approval still stands.
 */
export async function notify(
  input: {
    userId: string
    type: NotificationType
    eventId?: string | null
    actorId?: string | null
    /** Ready-to-show text, in the reader's likely language (Vietnamese). */
    body?: string | null
    /** In-app path, e.g. "/e/slug" or "/c/slug?tab=book". */
    link?: string | null
  },
  db: Db = getDb(),
): Promise<void> {
  // Nobody needs to be told about their own action.
  if (input.actorId && input.actorId === input.userId) return
  try {
    await db.insert(schema.notification).values({
      userId: input.userId,
      type: input.type,
      eventId: input.eventId ?? null,
      actorId: input.actorId ?? null,
      body: input.body ?? null,
      link: input.link ?? null,
      // Text notifications stay in the app: the email job only knows the event types.
      emailedAt: input.body ? new Date() : null,
    })
  } catch (error) {
    console.error('notify failed', input.type, error)
  }
}

/**
 * The short form for the redesign's notifications: a type (which picks the icon), the
 * text to show and the in-app path it opens. Never throws.
 */
export function notifyText(
  userId: string,
  type: TextNotificationType,
  text: string,
  link: string | null = null,
  options: { actorId?: string | null; eventId?: string | null; db?: Db } = {},
): Promise<void> {
  return notify(
    { userId, type, body: text, link, actorId: options.actorId, eventId: options.eventId },
    options.db,
  )
}

/** The same notification to several people, in one statement. Never throws. */
export async function notifyMany(
  userIds: string[],
  type: TextNotificationType,
  text: string,
  link: string | null = null,
  db: Db = getDb(),
): Promise<void> {
  const unique = [...new Set(userIds)]
  if (unique.length === 0) return
  try {
    const now = new Date()
    // D1 allows 100 bound values per statement; each row binds a handful.
    for (let i = 0; i < unique.length; i += 10) {
      await db
        .insert(schema.notification)
        .values(
          unique
            .slice(i, i + 10)
            .map((userId) => ({ userId, type, body: text, link, emailedAt: now })),
        )
    }
  } catch (error) {
    console.error('notifyMany failed', type, error)
  }
}
