import { createServerFn } from '@tanstack/react-start'
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import { PAID_REPLIES_PER_DAY, POINTS } from '#/lib/plans'
import { MAX_QUOTE, MAX_REPLY, MAX_THREAD_TITLE, threadRange } from '#/lib/reading'
import type { PersonVM } from '#/lib/view-models'
import { requireUser } from './auth.server'
import { notifyMany } from './notify.server'
import { awardPoints, awardPointsCapped } from './points.server'
import { limitReading, quoteBadge } from './shelf.server'

const { book, bookThread, threadReply, quote, quoteLike, quoteSave, user } = schema

const idOf = (value: unknown) => String(value ?? '').slice(0, 64)
const person = { id: user.id, name: user.name, hue: user.avatarHue, image: user.image }

export type ThreadDetail = {
  id: string
  title: string
  pageFrom: number
  pageTo: number
  at: Date
  author: PersonVM
  book: { slug: string; title: string }
  replies: { id: string; body: string; at: Date; author: PersonVM }[]
}

/** One discussion thread with its replies, oldest first. Null when it is gone. */
export const getThread = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => ({ id: idOf(input.id) }))
  .handler(async ({ data }): Promise<ThreadDetail | null> => {
    const db = getDb()
    const [[row], replies] = await Promise.all([
      db
        .select({
          threadId: bookThread.id,
          title: bookThread.title,
          pageFrom: bookThread.pageFrom,
          pageTo: bookThread.pageTo,
          at: bookThread.createdAt,
          bookSlug: book.slug,
          bookTitle: book.title,
          ...person,
        })
        .from(bookThread)
        .innerJoin(book, eq(book.id, bookThread.bookId))
        .innerJoin(user, eq(user.id, bookThread.authorId))
        .where(and(eq(bookThread.id, data.id), isNull(bookThread.removedAt)))
        .limit(1),
      db
        .select({
          replyId: threadReply.id,
          body: threadReply.body,
          at: threadReply.createdAt,
          ...person,
        })
        .from(threadReply)
        .innerJoin(user, eq(user.id, threadReply.authorId))
        .where(and(eq(threadReply.threadId, data.id), isNull(threadReply.removedAt)))
        .orderBy(asc(threadReply.createdAt))
        .limit(300),
    ])
    if (!row) return null
    return {
      id: row.threadId,
      title: row.title,
      pageFrom: row.pageFrom,
      pageTo: row.pageTo,
      at: row.at,
      author: { id: row.id, name: row.name, hue: row.hue, image: row.image },
      book: { slug: row.bookSlug, title: row.bookTitle },
      replies: replies.map((reply) => ({
        id: reply.replyId,
        body: reply.body,
        at: reply.at,
        author: { id: reply.id, name: reply.name, hue: reply.hue, image: reply.image },
      })),
    }
  })

/** Starts a thread about a stretch of a book. */
export const createThread = createServerFn({ method: 'POST' })
  .validator((input: { bookId: string; title: string; pageFrom: number; pageTo: number }) => {
    const title = String(input.title ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_THREAD_TITLE)
    if (!title) throw new Error('INVALID_TITLE')
    return {
      bookId: idOf(input.bookId),
      title,
      pageFrom: Number(input.pageFrom) || 1,
      pageTo: Number(input.pageTo) || 0,
    }
  })
  .handler(async ({ data }): Promise<{ id: string }> => {
    const me = await requireUser()
    const db = getDb()
    const [target] = await db
      .select({ pages: book.pages })
      .from(book)
      .where(eq(book.id, data.bookId))
      .limit(1)
    if (!target) throw new Error('NOT_FOUND')
    await limitReading(me, 'thread')
    const [pageFrom, pageTo] = threadRange(data.pageFrom, data.pageTo, target.pages)
    const [created] = await db
      .insert(bookThread)
      .values({ bookId: data.bookId, authorId: me.id, title: data.title, pageFrom, pageTo })
      .returning({ id: bookThread.id })
    if (!created) throw new Error('CREATE_FAILED')
    return { id: created.id }
  })

/** Replies in a thread. Its author and the people who answered before are told. */
export const replyToThread = createServerFn({ method: 'POST' })
  .validator((input: { threadId: string; body: string }) => {
    const body = String(input.body ?? '')
      .trim()
      .slice(0, MAX_REPLY)
    if (!body) throw new Error('EMPTY_REPLY')
    return { threadId: idOf(input.threadId), body }
  })
  .handler(async ({ data }): Promise<{ id: string }> => {
    const me = await requireUser()
    const db = getDb()
    const [thread] = await db
      .select({
        id: bookThread.id,
        title: bookThread.title,
        authorId: bookThread.authorId,
        bookSlug: book.slug,
      })
      .from(bookThread)
      .innerJoin(book, eq(book.id, bookThread.bookId))
      .where(and(eq(bookThread.id, data.threadId), isNull(bookThread.removedAt)))
      .limit(1)
    if (!thread) throw new Error('NOT_FOUND')
    await limitReading(me, 'reply')
    const [created] = await db
      .insert(threadReply)
      .values({ threadId: thread.id, authorId: me.id, body: data.body })
      .returning({ id: threadReply.id })
    if (!created) throw new Error('CREATE_FAILED')
    // Replies can be posted far faster than they are worth: ten a day earn points.
    await awardPointsCapped(me.id, POINTS.reply, [
      { key: `reply:${me.id}`, window: 86_400, max: PAID_REPLIES_PER_DAY },
    ])
    const earlier = await db
      .selectDistinct({ userId: threadReply.authorId })
      .from(threadReply)
      .where(and(eq(threadReply.threadId, thread.id), isNull(threadReply.removedAt)))
      .limit(60)
    const others = [thread.authorId, ...earlier.map((row) => row.userId)].filter(
      (userId) => userId !== me.id,
    )
    const short = thread.title.length > 40 ? `${thread.title.slice(0, 40)}…` : thread.title
    await notifyMany(
      others,
      'reply',
      `${me.name} trả lời trong chủ đề "${short}".`,
      `/b/${thread.bookSlug}`,
    )
    return { id: created.id }
  })

/** Saves a short quotation with its page. */
export const addQuote = createServerFn({ method: 'POST' })
  .validator((input: { bookId: string; body: string; page: number }) => {
    const body = String(input.body ?? '')
      .replace(/\r\n/g, '\n')
      .trim()
      .slice(0, MAX_QUOTE)
    if (!body) throw new Error('EMPTY_QUOTE')
    const page = Math.round(Number(input.page))
    if (!(page >= 1)) throw new Error('INVALID_PAGE')
    return { bookId: idOf(input.bookId), body, page }
  })
  .handler(async ({ data }): Promise<{ id: string }> => {
    const me = await requireUser()
    const db = getDb()
    const [target] = await db
      .select({ pages: book.pages })
      .from(book)
      .where(eq(book.id, data.bookId))
      .limit(1)
    if (!target) throw new Error('NOT_FOUND')
    if (data.page > target.pages) throw new Error('INVALID_PAGE')
    await limitReading(me, 'quote')
    const [created] = await db
      .insert(quote)
      .values({ bookId: data.bookId, userId: me.id, body: data.body, page: data.page })
      .returning({ id: quote.id })
    if (!created) throw new Error('CREATE_FAILED')
    await awardPoints(me.id, POINTS.quote)
    await quoteBadge(me.id)
    return { id: created.id }
  })

async function liveQuote(id: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: quote.id })
    .from(quote)
    .where(and(eq(quote.id, id), isNull(quote.removedAt)))
    .limit(1)
  return Boolean(row)
}

/** Likes a quote, or takes the like back. Returns the new state and count. */
export const toggleQuoteLike = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: idOf(input.id) }))
  .handler(async ({ data }): Promise<{ liked: boolean; likes: number }> => {
    const me = await requireUser()
    const db = getDb()
    if (!(await liveQuote(data.id))) throw new Error('NOT_FOUND')
    await limitReading(me, 'react')
    const mine = and(eq(quoteLike.quoteId, data.id), eq(quoteLike.userId, me.id))
    const removed = await db.delete(quoteLike).where(mine).returning({ id: quoteLike.id })
    if (removed.length === 0) {
      await db.insert(quoteLike).values({ quoteId: data.id, userId: me.id }).onConflictDoNothing()
    }
    const [count] = await db
      .select({ n: sql<number>`count(*)` })
      .from(quoteLike)
      .where(eq(quoteLike.quoteId, data.id))
    return { liked: removed.length === 0, likes: count?.n ?? 0 }
  })

/** Keeps a quote under Profile > Quotes, or drops it from there. */
export const toggleQuoteSave = createServerFn({ method: 'POST' })
  .validator((input: { id: string }) => ({ id: idOf(input.id) }))
  .handler(async ({ data }): Promise<{ saved: boolean }> => {
    const me = await requireUser()
    const db = getDb()
    if (!(await liveQuote(data.id))) throw new Error('NOT_FOUND')
    await limitReading(me, 'react')
    const mine = and(eq(quoteSave.quoteId, data.id), eq(quoteSave.userId, me.id))
    const removed = await db.delete(quoteSave).where(mine).returning({ id: quoteSave.id })
    if (removed.length === 0) {
      await db.insert(quoteSave).values({ quoteId: data.id, userId: me.id }).onConflictDoNothing()
    }
    return { saved: removed.length === 0 }
  })
