import { createServerFn } from '@tanstack/react-start'
import { and, asc, desc, eq, gt, inArray, lt, ne, or, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import type { ThemeId } from '#/lib/catalog'
import {
  directKey,
  MAX_GROUP_SIZE,
  MAX_MESSAGE_LENGTH,
  MAX_PIN_LENGTH,
  rankByRecentSharedEvent,
  sortChats,
} from '#/lib/chat'
import { currentUser, requireUser } from './auth.server'
import { canPin, conversationFor, inClub, inEvent, sharedConversation } from './chat.server'
import { publish } from './chat-socket.server'
import { upcoming } from './event-queries.server'
import { enforceLimit } from './limits.server'
import { blockedAmong, blockedWith } from './moderation.server'

const { conversation, conversationMember, message, user, event, registration, club, clubMember } =
  schema

/** Messages per page in an open chat. */
const PAGE = 50

const lastBody = sql<string | null>`(
  select body from message
  where message.conversation_id = conversation.id
  order by message.created_at desc, message.id desc limit 1
)`
const lastSender = sql<string | null>`(
  select "user"."name" from message
  inner join "user" on "user"."id" = message.sender_id
  where message.conversation_id = conversation.id
  order by message.created_at desc, message.id desc limit 1
)`
/** Messages from other people that arrived after the viewer last read the chat. */
const unreadFor = (userId: string) => sql<number>`(
  select count(*) from message
  where message.conversation_id = conversation.id
    and message.sender_id != ${userId}
    and message.created_at > coalesce(conversation_member.last_read_at, 0)
)`

/** What a chat wears in the list: a person, an event's cover or a club's tile. */
export type ChatHead =
  | { kind: 'person'; name: string; hue: number | null; image: string | null }
  | {
      kind: 'event'
      title: string
      slug: string
      theme: ThemeId | null
      coverImageKey: string | null
    }
  | { kind: 'club'; name: string; theme: ThemeId; avatarKey: string | null }

export type ChatListItem = {
  /** Null until someone opens the event or club chat for the first time. */
  id: string | null
  kind: 'direct' | 'group' | 'event' | 'club'
  title: string
  head: ChatHead
  /** Slug of the event or club, used to open a chat that does not exist yet. */
  slug: string | null
  lastBody: string | null
  /** Who wrote the last message (full name); shown in shared chats. */
  lastSender: string | null
  lastMessageAt: Date | null
  /** Messages from others the viewer has not read. */
  unread: number
}

/**
 * The Chat tab: the user's direct and group chats, the chats of events they host or
 * hold a confirmed place at, and the chats of their clubs; newest message first.
 */
export const listChats = createServerFn({ method: 'GET' }).handler(
  async (): Promise<ChatListItem[]> => {
    const me = await currentUser()
    if (!me) return []
    const db = getDb()
    const mine = and(
      eq(conversationMember.conversationId, conversation.id),
      eq(conversationMember.userId, me.id),
    )
    const unread = unreadFor(me.id)

    const [threads, eventRows, clubRows] = await Promise.all([
      db
        .select({
          id: conversation.id,
          kind: conversation.kind,
          lastMessageAt: conversation.lastMessageAt,
          lastBody,
          lastSender,
          unread,
        })
        .from(conversationMember)
        .innerJoin(conversation, eq(conversation.id, conversationMember.conversationId))
        .where(
          and(
            eq(conversationMember.userId, me.id),
            inArray(conversation.kind, ['direct', 'group']),
          ),
        )
        .orderBy(desc(sql`coalesce(${conversation.lastMessageAt}, ${conversation.createdAt})`))
        .limit(100),
      db
        .select({
          id: conversation.id,
          title: event.title,
          slug: event.slug,
          theme: event.theme,
          coverImageKey: event.coverImageKey,
          lastMessageAt: conversation.lastMessageAt,
          lastBody,
          lastSender,
          unread,
        })
        .from(event)
        .leftJoin(conversation, eq(conversation.eventId, event.id))
        .leftJoin(conversationMember, mine)
        .where(
          and(
            eq(event.status, 'published'),
            // Past sessions stay listed while their chat has messages.
            or(upcoming(), sql`${conversation.lastMessageAt} is not null`),
            or(
              eq(event.hostId, me.id),
              sql`exists (
                select 1 from registration
                where registration.event_id = event.id
                  and registration.user_id = ${me.id}
                  and registration.status = 'confirmed'
              )`,
            ),
          ),
        )
        .orderBy(desc(event.startsAt))
        .limit(50),
      db
        .select({
          id: conversation.id,
          title: club.name,
          slug: club.slug,
          theme: club.theme,
          avatarKey: club.avatarKey,
          lastMessageAt: conversation.lastMessageAt,
          lastBody,
          lastSender,
          unread,
        })
        .from(clubMember)
        .innerJoin(club, eq(club.id, clubMember.clubId))
        .leftJoin(conversation, eq(conversation.clubId, club.id))
        .leftJoin(conversationMember, mine)
        .where(
          and(
            eq(clubMember.userId, me.id),
            eq(clubMember.status, 'active'),
            sql`${club.removedAt} is null`,
          ),
        )
        .orderBy(asc(club.name))
        .limit(50),
    ])

    // Names and pictures of the other people in each direct or group chat.
    const others =
      threads.length === 0
        ? []
        : await db
            .select({
              conversationId: conversationMember.conversationId,
              name: user.name,
              image: user.image,
              hue: user.avatarHue,
            })
            .from(conversationMember)
            .innerJoin(user, eq(user.id, conversationMember.userId))
            .where(
              and(
                inArray(conversationMember.conversationId, threads.map((t) => t.id).slice(0, 90)),
                ne(conversationMember.userId, me.id),
              ),
            )
            .orderBy(asc(user.name))

    return sortChats<ChatListItem>([
      ...threads.map((thread) => {
        const people = others.filter((o) => o.conversationId === thread.id)
        const title = people.map((p) => p.name).join(', ')
        const [first] = people
        return {
          id: thread.id,
          kind: thread.kind,
          title,
          head: {
            kind: 'person' as const,
            name: title || '?',
            hue: thread.kind === 'direct' ? (first?.hue ?? null) : null,
            image: thread.kind === 'direct' ? (first?.image ?? null) : null,
          },
          slug: null,
          lastBody: thread.lastBody,
          lastSender: thread.lastSender,
          lastMessageAt: thread.lastMessageAt,
          unread: thread.unread,
        }
      }),
      ...eventRows.map((row) => ({
        id: row.id,
        kind: 'event' as const,
        title: row.title,
        head: {
          kind: 'event' as const,
          title: row.title,
          slug: row.slug,
          theme: row.theme,
          coverImageKey: row.coverImageKey,
        },
        slug: row.slug,
        lastBody: row.id ? row.lastBody : null,
        lastSender: row.id ? row.lastSender : null,
        lastMessageAt: row.lastMessageAt,
        unread: row.id ? row.unread : 0,
      })),
      ...clubRows.map((row) => ({
        id: row.id,
        kind: 'club' as const,
        title: row.title,
        head: {
          kind: 'club' as const,
          name: row.title,
          theme: row.theme,
          avatarKey: row.avatarKey,
        },
        slug: row.slug,
        lastBody: row.id ? row.lastBody : null,
        lastSender: row.id ? row.lastSender : null,
        lastMessageAt: row.lastMessageAt,
        unread: row.id ? row.unread : 0,
      })),
    ])
  },
)

type OpenInput =
  | { kind: 'event'; slug: string }
  | { kind: 'club'; slug: string }
  | { kind: 'people'; userIds: string[] }

/**
 * Finds or starts a chat and returns its id: the chat of an event or club the user
 * belongs to, a direct chat with one person, or a new group with several.
 */
export const openChat = createServerFn({ method: 'POST' })
  .validator((input: OpenInput): OpenInput => {
    if (input.kind === 'event' || input.kind === 'club') {
      return { kind: input.kind, slug: String(input.slug).slice(0, 120) }
    }
    const userIds = [...new Set((Array.isArray(input.userIds) ? input.userIds : []).map(String))]
    return { kind: 'people', userIds: userIds.slice(0, MAX_GROUP_SIZE) }
  })
  .handler(async ({ data }): Promise<{ id: string }> => {
    const me = await requireUser()
    const db = getDb()

    if (data.kind === 'event') {
      const [row] = await db.select({ id: event.id }).from(event).where(eq(event.slug, data.slug))
      if (!row || !(await inEvent(me.id, row.id))) throw new Error('NO_ACCESS')
      return { id: await sharedConversation({ eventId: row.id }) }
    }
    if (data.kind === 'club') {
      const [row] = await db.select({ id: club.id }).from(club).where(eq(club.slug, data.slug))
      if (!row || !(await inClub(me.id, row.id))) throw new Error('NO_ACCESS')
      return { id: await sharedConversation({ clubId: row.id }) }
    }

    const ids = data.userIds.filter((id) => id !== me.id)
    if (ids.length === 0) throw new Error('NO_PEOPLE')
    await enforceLimit(me, 'openChat')
    const people = await db.select({ id: user.id }).from(user).where(inArray(user.id, ids))
    if (people.length !== ids.length) throw new Error('UNKNOWN_PEOPLE')
    // A block in either direction: these two do not start chats with each other.
    if ((await blockedAmong(db, me.id, ids)).size > 0) throw new Error('BLOCKED')

    const [only] = ids
    if (ids.length === 1 && only) {
      const key = directKey(me.id, only)
      const byKey = eq(conversation.directKey, key)
      const [existing] = await db.select({ id: conversation.id }).from(conversation).where(byKey)
      if (existing) return { id: existing.id }
      await db.insert(conversation).values({ kind: 'direct', directKey: key }).onConflictDoNothing()
      const [created] = await db.select({ id: conversation.id }).from(conversation).where(byKey)
      if (!created) throw new Error('CHAT_CREATE_FAILED')
      await db
        .insert(conversationMember)
        .values([me.id, only].map((userId) => ({ conversationId: created.id, userId })))
        .onConflictDoNothing()
      return { id: created.id }
    }

    const [group] = await db
      .insert(conversation)
      .values({ kind: 'group' })
      .returning({ id: conversation.id })
    if (!group) throw new Error('CHAT_CREATE_FAILED')
    await db
      .insert(conversationMember)
      .values([me.id, ...ids].map((userId) => ({ conversationId: group.id, userId })))
    return { id: group.id }
  })

export type ChatMessage = {
  id: string
  body: string
  /** Milliseconds, so the client can ask for "everything after this". */
  at: number
  sender: { id: string; name: string; image: string | null; hue?: number | null }
}

export type ChatThread = {
  id: string
  kind: 'direct' | 'group' | 'event' | 'club'
  title: string
  /** Where the header links to: the event, the club or the other person. */
  link: { to: 'event' | 'club' | 'user'; value: string } | null
  /** The note pinned at the top, and whether the viewer (host or club admin) may edit it. */
  pinnedNote: string | null
  canPin: boolean
  /** A direct chat: minutes the other person usually takes to reply, when known. */
  replyMinutes: number | null
  meId: string
  /** The viewer is a moderator and may delete anyone's message. */
  canModerate: boolean
  /** The newest page of messages, oldest first. */
  messages: ChatMessage[]
  /** Older messages exist; the screen offers to load them. */
  hasMore: boolean
}

const messageColumns = {
  id: message.id,
  body: message.body,
  createdAt: message.createdAt,
  senderId: user.id,
  senderName: user.name,
  senderImage: user.image,
  senderHue: user.avatarHue,
}
type MessageRow = {
  id: string
  body: string
  createdAt: Date
  senderId: string
  senderName: string
  senderImage: string | null
  senderHue: number | null
}
const toMessage = (row: MessageRow): ChatMessage => ({
  id: row.id,
  body: row.body,
  at: row.createdAt.getTime(),
  sender: { id: row.senderId, name: row.senderName, image: row.senderImage, hue: row.senderHue },
})

async function markRead(conversationId: string, userId: string) {
  const now = new Date()
  await getDb()
    .insert(conversationMember)
    .values({ conversationId, userId, lastReadAt: now })
    .onConflictDoUpdate({
      target: [conversationMember.conversationId, conversationMember.userId],
      set: { lastReadAt: now },
    })
}

/** A chat with its latest messages. Null when it does not exist or the user is not in it. */
export const getChat = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => ({ id: String(input.id).slice(0, 64) }))
  .handler(async ({ data }): Promise<ChatThread | null> => {
    const me = await currentUser()
    if (!me) return null
    const row = await conversationFor(me.id, data.id)
    if (!row) return null
    const db = getDb()

    let title = ''
    let link: ChatThread['link'] = null
    let replyMinutes: number | null = null
    if (row.kind === 'event' && row.eventId) {
      const [e] = await db
        .select({ title: event.title, slug: event.slug })
        .from(event)
        .where(eq(event.id, row.eventId))
      title = e?.title ?? ''
      link = e ? { to: 'event', value: e.slug } : null
    } else if (row.kind === 'club' && row.clubId) {
      const [c] = await db
        .select({ name: club.name, slug: club.slug })
        .from(club)
        .where(eq(club.id, row.clubId))
      title = c?.name ?? ''
      link = c ? { to: 'club', value: c.slug } : null
    } else {
      const people = await db
        .select({ id: user.id, name: user.name, replyMinutes: user.hostResponseMinutes })
        .from(conversationMember)
        .innerJoin(user, eq(user.id, conversationMember.userId))
        .where(
          and(eq(conversationMember.conversationId, row.id), ne(conversationMember.userId, me.id)),
        )
        .orderBy(asc(user.name))
      title = people.map((p) => p.name).join(', ')
      const [only] = people
      link = row.kind === 'direct' && only ? { to: 'user', value: only.id } : null
      replyMinutes = row.kind === 'direct' ? (only?.replyMinutes ?? null) : null
    }

    const latest = await db
      .select(messageColumns)
      .from(message)
      .innerJoin(user, eq(user.id, message.senderId))
      .where(eq(message.conversationId, row.id))
      .orderBy(desc(message.createdAt), desc(message.id))
      .limit(PAGE + 1)
    await markRead(row.id, me.id)
    return {
      id: row.id,
      kind: row.kind,
      title,
      link,
      pinnedNote: row.pinnedNote,
      canPin: await canPin(me.id, row),
      replyMinutes,
      meId: me.id,
      canModerate: me.isAdmin,
      messages: latest.slice(0, PAGE).reverse().map(toMessage),
      hasMore: latest.length > PAGE,
    }
  })

/** The page of messages just before `before` (a message's time and id), oldest first. */
export const getOlderMessages = createServerFn({ method: 'GET' })
  .validator((input: { id: string; before: { at: number; id: string } }) => ({
    id: String(input.id).slice(0, 64),
    at: Number.isFinite(Number(input.before?.at)) ? Number(input.before.at) : 0,
    messageId: String(input.before?.id ?? '').slice(0, 64),
  }))
  .handler(async ({ data }): Promise<{ messages: ChatMessage[]; hasMore: boolean }> => {
    const me = await requireUser()
    const row = await conversationFor(me.id, data.id)
    if (!row) throw new Error('NO_ACCESS')
    const at = new Date(data.at)
    const rows = await getDb()
      .select(messageColumns)
      .from(message)
      .innerJoin(user, eq(user.id, message.senderId))
      .where(
        and(
          eq(message.conversationId, row.id),
          // Time first, id to break ties: the same order the list is shown in.
          or(
            lt(message.createdAt, at),
            and(eq(message.createdAt, at), lt(message.id, data.messageId)),
          ),
        ),
      )
      .orderBy(desc(message.createdAt), desc(message.id))
      .limit(PAGE + 1)
    return { messages: rows.slice(0, PAGE).reverse().map(toMessage), hasMore: rows.length > PAGE }
  })

/**
 * Messages newer than `after`. The chat screen calls this once each time its live
 * connection opens, to pick up anything sent while it was away.
 */
export const getNewMessages = createServerFn({ method: 'GET' })
  .validator((input: { id: string; after: number }) => ({
    id: String(input.id).slice(0, 64),
    after: Number.isFinite(Number(input.after)) ? Number(input.after) : 0,
  }))
  .handler(async ({ data }): Promise<ChatMessage[]> => {
    const me = await requireUser()
    const row = await conversationFor(me.id, data.id)
    if (!row) throw new Error('NO_ACCESS')
    const rows = await getDb()
      .select(messageColumns)
      .from(message)
      .innerJoin(user, eq(user.id, message.senderId))
      .where(and(eq(message.conversationId, row.id), gt(message.createdAt, new Date(data.after))))
      .orderBy(asc(message.createdAt), asc(message.id))
      .limit(200)
    if (rows.length > 0) await markRead(row.id, me.id)
    return rows.map(toMessage)
  })

export const sendMessage = createServerFn({ method: 'POST' })
  .validator((input: { id: string; body: string }) => {
    const body = String(input.body ?? '')
      .trim()
      .slice(0, MAX_MESSAGE_LENGTH)
    if (!body) throw new Error('EMPTY_MESSAGE')
    return { id: String(input.id).slice(0, 64), body }
  })
  .handler(async ({ data }): Promise<ChatMessage> => {
    const me = await requireUser()
    const row = await conversationFor(me.id, data.id)
    if (!row) throw new Error('NO_ACCESS')
    if (row.kind === 'direct' && row.directKey) {
      const other = row.directKey.split(':').find((id) => id !== me.id)
      if (other && (await blockedAmong(getDb(), me.id, [other])).size > 0) {
        throw new Error('BLOCKED')
      }
    }
    await enforceLimit(me, 'message')
    await enforceLimit(me, 'messageDaily')
    const db = getDb()
    const now = new Date()
    const [sent] = await db
      .insert(message)
      .values({ conversationId: row.id, senderId: me.id, body: data.body, createdAt: now })
      .returning({ id: message.id })
    if (!sent) throw new Error('SEND_FAILED')
    await db.update(conversation).set({ lastMessageAt: now }).where(eq(conversation.id, row.id))
    await markRead(row.id, me.id)
    const sentMessage: ChatMessage = {
      id: sent.id,
      body: data.body,
      at: now.getTime(),
      sender: { id: me.id, name: me.name, image: me.image, hue: me.hue },
    }
    await publish(row.id, { type: 'message', message: sentMessage })
    return sentMessage
  })

/** The host of an event chat, or an admin of a club chat, sets or clears its pinned note. */
export const setPinnedNote = createServerFn({ method: 'POST' })
  .validator((input: { id: string; note: string }) => ({
    id: String(input.id).slice(0, 64),
    note: String(input.note ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, MAX_PIN_LENGTH),
  }))
  .handler(async ({ data }): Promise<{ pinnedNote: string | null }> => {
    const me = await requireUser()
    const row = await conversationFor(me.id, data.id)
    if (!row) throw new Error('NO_ACCESS')
    if (!(await canPin(me.id, row))) throw new Error('FORBIDDEN')
    await enforceLimit(me, 'clubAction')
    const pinnedNote = data.note || null
    await getDb().update(conversation).set({ pinnedNote }).where(eq(conversation.id, row.id))
    return { pinnedNote }
  })

/** Deletes a message for everyone. Its sender may, and so may a moderator. */
export const deleteMessage = createServerFn({ method: 'POST' })
  .validator((input: { messageId: string }) => ({
    messageId: String(input.messageId).slice(0, 64),
  }))
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const me = await requireUser()
    const db = getDb()
    const [target] = await db
      .select({ conversationId: message.conversationId, senderId: message.senderId })
      .from(message)
      .where(eq(message.id, data.messageId))
      .limit(1)
    if (!target) return { ok: false }
    if (target.senderId !== me.id && !me.isAdmin) throw new Error('FORBIDDEN')
    if (!me.isAdmin && !(await conversationFor(me.id, target.conversationId))) {
      throw new Error('NO_ACCESS')
    }
    await db.delete(message).where(eq(message.id, data.messageId))
    await publish(target.conversationId, { type: 'deleted', id: data.messageId })
    return { ok: true }
  })

export type ChatPerson = { id: string; name: string; image: string | null; shared: boolean }

/**
 * People to start a chat with: those who shared an event with the user, most recent
 * event first (CHAT-04), then members of the user's clubs. The search only narrows this
 * list. It never looks through every account, so a stranger cannot page through the
 * names and photos of everyone who signed up.
 */
export const suggestPeople = createServerFn({ method: 'GET' })
  .validator((input: { q?: string } | undefined) => ({
    q: (input?.q ?? '').trim().slice(0, 60),
  }))
  .handler(async ({ data }): Promise<ChatPerson[]> => {
    const me = await requireUser()
    await enforceLimit(me, 'searchPeople')
    const db = getDb()

    // Events the user hosts or holds a confirmed place at. Asking to join, or waiting for
    // a seat, shows nobody; and a guest list the host keeps private stays private here.
    const myEvents = await db
      .select({ id: event.id, hostId: event.hostId, startsAt: event.startsAt })
      .from(event)
      .where(
        or(
          eq(event.hostId, me.id),
          and(
            eq(event.showGuests, true),
            sql`exists (
              select 1 from registration
              where registration.event_id = event.id
                and registration.user_id = ${me.id}
                and registration.status = 'confirmed'
            )`,
          ),
        ),
      )
      .orderBy(desc(event.startsAt))
      .limit(60)
    const startOf = new Map(myEvents.map((e) => [e.id, e.startsAt]))
    const guests =
      myEvents.length === 0
        ? []
        : await db
            .select({ userId: registration.userId, eventId: registration.eventId })
            .from(registration)
            .where(
              and(
                inArray(
                  registration.eventId,
                  myEvents.map((e) => e.id),
                ),
                eq(registration.status, 'confirmed'),
                ne(registration.userId, me.id),
              ),
            )
    const shared = [
      ...guests.flatMap((g) => {
        const startsAt = startOf.get(g.eventId)
        return startsAt && g.userId ? [{ userId: g.userId, startsAt }] : []
      }),
      ...myEvents
        .filter((e) => e.hostId !== me.id)
        .map((e) => ({ userId: e.hostId, startsAt: e.startsAt })),
    ]
    const ranked = rankByRecentSharedEvent(shared).slice(0, 40)

    const clubmates = await db
      .selectDistinct({ userId: clubMember.userId })
      .from(clubMember)
      .where(
        and(
          ne(clubMember.userId, me.id),
          sql`${clubMember.clubId} in (
            select club_id from club_member where user_id = ${me.id}
          )`,
        ),
      )
      .limit(200)
    const fromEvents = new Set(ranked)
    const blocked = await blockedWith(db, me.id)
    const ids = [
      ...ranked,
      ...clubmates.map((c) => c.userId).filter((id) => !fromEvents.has(id)),
    ].filter((id) => !blocked.has(id))
    if (ids.length === 0) return []

    // D1 allows 100 bound values per statement.
    const rows = (
      await Promise.all(
        Array.from({ length: Math.ceil(ids.length / 90) }, (_, i) =>
          db
            .select({ id: user.id, name: user.name, image: user.image })
            .from(user)
            .where(
              and(
                inArray(user.id, ids.slice(i * 90, (i + 1) * 90)),
                sql`${user.deletedAt} is null`,
              ),
            ),
        ),
      )
    ).flat()
    const byId = new Map(rows.map((p) => [p.id, p]))
    const needle = data.q.toLowerCase()
    return ids
      .flatMap((id) => {
        const person = byId.get(id)
        return person ? [{ ...person, shared: fromEvents.has(id) }] : []
      })
      .filter((p) => !needle || p.name.toLowerCase().includes(needle))
      .slice(0, 60)
  })
