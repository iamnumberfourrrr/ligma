import { and, asc, eq, ne, type SQL, sql } from 'drizzle-orm'
import { type Db, schema } from '#/db'
import { type FormatId, formatName, type GenreId } from '#/lib/catalog'
import type { DiscoverEvent } from '#/lib/discover'
import { eventRowVM } from '#/lib/event-list'
import { guestState } from '#/lib/events'
import type { EventRowVM } from '#/lib/view-models'
import { listColumns, waitingCount } from './event-queries.server'

const { event, registration, shelfEntry, user } = schema

/** The list columns plus what Home and Discover filter and tag by. */
export const richColumns = {
  ...listColumns,
  hostId: event.hostId,
  clubId: event.clubId,
  bookId: event.bookId,
  pageTo: event.pageTo,
  waiting: waitingCount,
  bookTitle: sql<string | null>`(select book.title from book where book.id = event.book_id)`,
  bookAuthor: sql<string | null>`(select book.author from book where book.id = event.book_id)`,
  bookGenre: sql<GenreId | null>`(select book.genre from book where book.id = event.book_id)`,
  clubGenre: sql<GenreId | null>`(select club.genre from club where club.id = event.club_id)`,
}

export type RichEvent = Awaited<ReturnType<typeof selectEvents>>[number]

/** Events matching `where`, soonest first, with their host's name. */
export function selectEvents(db: Db, where: SQL | undefined, limit = 200) {
  return db
    .select(richColumns)
    .from(event)
    .innerJoin(user, eq(user.id, event.hostId))
    .where(where)
    .orderBy(asc(event.startsAt))
    .limit(limit)
}

/** What a reader brings to a list of sessions: their places and their pages. */
export type Viewer = {
  /** By event id. */
  registrations: Map<
    string,
    {
      state: NonNullable<ReturnType<typeof guestState>>
      paymentState: 'free' | 'none' | 'receipt' | 'ok'
      waitlistPosition: number
    }
  >
  /** Page reached, by book id. */
  pages: Map<string, number>
}

/** Null for a visitor: rows then carry no status and no spoiler tag. */
export async function loadViewer(db: Db, userId: string | null): Promise<Viewer | null> {
  if (!userId) return null
  const [regs, shelf] = await Promise.all([
    db
      .select({
        eventId: registration.eventId,
        status: registration.status,
        checkedInAt: registration.checkedInAt,
        paymentState: registration.paymentState,
        // Place in the queue, oldest first. Only read for waitlisted rows.
        waitlistPosition: sql<number>`(
          select count(*) from registration as ahead
          where ahead.event_id = registration.event_id and ahead.status = 'waitlisted'
            and ahead.created_at <= registration.created_at
        )`,
      })
      .from(registration)
      .where(and(eq(registration.userId, userId), ne(registration.status, 'cancelled'))),
    db
      .select({ bookId: shelfEntry.bookId, page: shelfEntry.page })
      .from(shelfEntry)
      .where(eq(shelfEntry.userId, userId)),
  ])
  const registrations: Viewer['registrations'] = new Map()
  for (const reg of regs) {
    const state = guestState(reg)
    if (state) {
      registrations.set(reg.eventId, {
        state,
        paymentState: reg.paymentState,
        waitlistPosition: state === 'wait' ? reg.waitlistPosition : 0,
      })
    }
  }
  return { registrations, pages: new Map(shelf.map((entry) => [entry.bookId, entry.page])) }
}

/** The row <EventRow> draws, with the viewer's status and spoiler tag filled in. */
export function toRow(item: RichEvent, viewer: Viewer | null): EventRowVM {
  const my = viewer?.registrations.get(item.id)
  return {
    ...eventRowVM(item),
    waiting: item.waiting,
    my: my
      ? {
          state: my.state,
          paymentState: my.paymentState,
          ...(my.waitlistPosition ? { waitlistPosition: my.waitlistPosition } : {}),
        }
      : null,
    spoiler:
      item.bookId && item.pageTo != null
        ? {
            pageTo: item.pageTo,
            myPage: viewer ? (viewer.pages.get(item.bookId) ?? null) : undefined,
          }
        : null,
  }
}

const words = (format: FormatId) => `${formatName(format, 'vi')} ${formatName(format, 'en')}`

/** A row plus the fields Discover's chips and search box filter on. */
export function toDiscoverEvent(item: RichEvent, viewer: Viewer | null): DiscoverEvent {
  const row = toRow(item, viewer)
  const genres = [item.bookGenre, item.clubGenre].filter((genre): genre is GenreId =>
    Boolean(genre),
  )
  return {
    row,
    city: item.city,
    genres,
    text: [row.title, row.hostLabel, row.venue, item.bookTitle, item.bookAuthor, words(row.format)]
      .filter(Boolean)
      .join(' ')
      .toLowerCase(),
  }
}
