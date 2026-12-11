import { getDb, schema } from '#/db'

export type NotificationType = (typeof schema.NOTIFICATION_TYPES)[number]

/**
 * Records a notification for one person. A notification never blocks the action that
 * caused it: if the write fails, the registration or approval still stands.
 */
export async function notify(input: {
  userId: string
  type: NotificationType
  eventId?: string | null
  actorId?: string | null
}): Promise<void> {
  // Nobody needs to be told about their own action.
  if (input.actorId && input.actorId === input.userId) return
  try {
    await getDb()
      .insert(schema.notification)
      .values({
        userId: input.userId,
        type: input.type,
        eventId: input.eventId ?? null,
        actorId: input.actorId ?? null,
      })
  } catch (error) {
    console.error('notify failed', input.type, error)
  }
}
