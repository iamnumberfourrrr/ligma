import { and, eq } from 'drizzle-orm'
import { getDb, schema } from '#/db'

const { clubMember } = schema

/** True when the user manages the club; used when an event is created under a club. */
export async function managesClub(userId: string, clubId: string): Promise<boolean> {
  const rows = await getDb()
    .select({ id: clubMember.id })
    .from(clubMember)
    .where(
      and(
        eq(clubMember.userId, userId),
        eq(clubMember.clubId, clubId),
        eq(clubMember.role, 'manager'),
      ),
    )
    .limit(1)
  return rows.length > 0
}
