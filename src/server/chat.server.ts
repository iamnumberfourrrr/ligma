import { and, eq, isNull, ne } from 'drizzle-orm'
import { getDb, schema } from '#/db'

const { conversation, conversationMember, event, registration, club, clubMember } = schema

export type ConversationRow = typeof conversation.$inferSelect

/** True when the user is the event's host or holds a registration that is not cancelled. */
export async function inEvent(userId: string, eventId: string): Promise<boolean> {
  const db = getDb()
  const [target] = await db
    .select({ hostId: event.hostId, status: event.status })
    .from(event)
    .where(eq(event.id, eventId))
    .limit(1)
  // A moderator's takedown closes the event's chat with it.
  if (!target || target.status === 'removed') return false
  if (target.hostId === userId) return true
  const [guest] = await db
    .select({ id: registration.id })
    .from(registration)
    .where(
      and(
        eq(registration.eventId, eventId),
        eq(registration.userId, userId),
        ne(registration.status, 'cancelled'),
      ),
    )
    .limit(1)
  return Boolean(guest)
}

export async function inClub(userId: string, clubId: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: clubMember.id })
    .from(clubMember)
    .innerJoin(club, eq(club.id, clubMember.clubId))
    .where(
      and(eq(clubMember.clubId, clubId), eq(clubMember.userId, userId), isNull(club.removedAt)),
    )
    .limit(1)
  return Boolean(row)
}

/**
 * The conversation, if this user may read and post in it. Event and club chats follow
 * the current guest list and membership, so leaving one closes its chat.
 */
export async function conversationFor(
  userId: string,
  conversationId: string,
): Promise<ConversationRow | null> {
  const db = getDb()
  const [row] = await db
    .select()
    .from(conversation)
    .where(eq(conversation.id, conversationId))
    .limit(1)
  if (!row) return null
  if (row.kind === 'event') return row.eventId && (await inEvent(userId, row.eventId)) ? row : null
  if (row.kind === 'club') return row.clubId && (await inClub(userId, row.clubId)) ? row : null
  const [member] = await db
    .select({ id: conversationMember.id })
    .from(conversationMember)
    .where(
      and(eq(conversationMember.conversationId, row.id), eq(conversationMember.userId, userId)),
    )
    .limit(1)
  return member ? row : null
}

/** Finds or creates the single chat of an event or a club. */
export async function sharedConversation(
  target: { eventId: string } | { clubId: string },
): Promise<string> {
  const db = getDb()
  const where =
    'eventId' in target
      ? eq(conversation.eventId, target.eventId)
      : eq(conversation.clubId, target.clubId)
  const [existing] = await db.select({ id: conversation.id }).from(conversation).where(where)
  if (existing) return existing.id
  await db
    .insert(conversation)
    .values('eventId' in target ? { kind: 'event', ...target } : { kind: 'club', ...target })
    .onConflictDoNothing()
  const [created] = await db.select({ id: conversation.id }).from(conversation).where(where)
  if (!created) throw new Error('CHAT_CREATE_FAILED')
  return created.id
}

/** The chat of an event or club, if one was ever opened. */
export async function existingSharedConversation(
  target: { eventId: string } | { clubId: string },
): Promise<string | null> {
  const [row] = await getDb()
    .select({ id: conversation.id })
    .from(conversation)
    .where(
      'eventId' in target
        ? eq(conversation.eventId, target.eventId)
        : eq(conversation.clubId, target.clubId),
    )
    .limit(1)
  return row?.id ?? null
}
