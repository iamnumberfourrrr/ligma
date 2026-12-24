import { and, desc, eq, isNull, type SQL, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/sqlite-core'
import { type Db, getDb, schema } from '#/db'
import type { SwapRowVM } from '#/lib/view-models'

const { swapListing, book, user } = schema
const borrower = alias(user, 'borrower')

/** How long a lent book stays out before it is due back. */
export const LEND_DAYS = 21

/**
 * Listings matching `where` as rows for <SwapRow>, newest first. Listings a moderator
 * took down are never returned. The borrower's name and the request count are only
 * given to the people they concern.
 */
export async function swapRows(
  where: SQL | undefined,
  viewerId: string | null,
  db: Db = getDb(),
  limit = 100,
): Promise<(SwapRowVM & { ownerId: string })[]> {
  const viewer = viewerId ?? ''
  const rows = await db
    .select({
      id: swapListing.id,
      kind: swapListing.kind,
      status: swapListing.status,
      ownerId: swapListing.ownerId,
      borrowerId: swapListing.borrowerId,
      city: swapListing.city,
      condition: swapListing.condition,
      dueAt: swapListing.dueAt,
      slug: book.slug,
      title: book.title,
      author: book.author,
      theme: book.theme,
      coverKey: book.coverKey,
      ownerName: user.name,
      borrowerName: borrower.name,
      pending: sql<number>`(
        select count(*) from swap_request
        where swap_request.listing_id = swap_listing.id and swap_request.status = 'pending'
      )`,
      myRequest: sql<'pending' | 'ok' | 'no' | null>`(
        select swap_request.status from swap_request
        where swap_request.listing_id = swap_listing.id and swap_request.user_id = ${viewer}
      )`,
    })
    .from(swapListing)
    .innerJoin(book, eq(book.id, swapListing.bookId))
    .innerJoin(user, eq(user.id, swapListing.ownerId))
    .leftJoin(borrower, eq(borrower.id, swapListing.borrowerId))
    .where(and(isNull(swapListing.removedAt), where))
    .orderBy(desc(swapListing.createdAt))
    .limit(limit)
  return rows.map((row) => {
    const mine = row.ownerId === viewerId
    const involved = mine || row.borrowerId === viewerId
    return {
      id: row.id,
      kind: row.kind,
      status: row.status,
      ownerId: row.ownerId,
      book: {
        slug: row.slug,
        title: row.title,
        author: row.author,
        theme: row.theme,
        coverKey: row.coverKey,
      },
      ownerName: row.ownerName,
      city: row.city,
      condition: row.condition,
      borrowerName: involved ? row.borrowerName : null,
      dueAt: row.dueAt,
      pendingRequests: mine ? row.pending : 0,
      myRequest: viewerId ? row.myRequest : null,
    }
  })
}

/** Listings the person has asked for (whatever the answer was). */
export const requestedBy = (userId: string): SQL =>
  sql`exists (
    select 1 from swap_request
    where swap_request.listing_id = swap_listing.id and swap_request.user_id = ${userId}
  )`
