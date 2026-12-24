import { sql } from 'drizzle-orm'
import type { Db } from '#/db'
import { EMAILED_TYPES, type EmailedType, notificationEmail } from '#/lib/notification-email'
import { mayEmailAddress, pruneRateLimits } from './rate-limit.server'

/**
 * Work the scheduled trigger does every few minutes (see `scheduled` in src/server.ts).
 * Each function takes the database, and the email sender where it needs one, as
 * arguments, so tests run them against a real local D1 without sending anything.
 */

const HOUR = 3_600_000
const DAY = 24 * HOUR
const emailedTypes = sql.join(
  EMAILED_TYPES.map((type) => sql`${type}`),
  sql`, `,
)

/**
 * Who is due a reminder, for a query over registration r joined to event e. Nobody is
 * reminded of an event in its last hour, or one they joined within the last hour: they
 * already know.
 */
const dueReminder = (now: number) => sql`(
  e.status = 'published'
  and e.starts_at > ${now + HOUR}
  and e.starts_at <= ${now + DAY}
  and r.status = 'confirmed'
  and r.updated_at < ${now - HOUR}
)`

/**
 * Writes a reminder for every confirmed account at an event that starts within a day.
 * One per guest per event, however often this runs. Guests without an account have no
 * notifications; sendGuestReminders emails them. The join on user keeps them out: this is
 * one statement, so a single row that cannot be written would lose everyone's reminder.
 */
export async function queueReminders(db: Db, now: number = Date.now()): Promise<number> {
  const rows = await db.all<{ id: string }>(sql`
    insert into notification (id, user_id, type, event_id, email_attempts, created_at)
    select lower(hex(randomblob(16))), r.user_id, 'event_reminder', e.id, 0, ${now}
    from registration r
    join event e on e.id = r.event_id
    join user u on u.id = r.user_id
    where ${dueReminder(now)}
      and not exists (
        select 1 from notification n
        where n.user_id = r.user_id and n.event_id = e.id and n.type = 'event_reminder'
      )
    limit 500
    returning id
  `)
  return rows.length
}

type Pending = {
  id: string
  type: EmailedType
  email: string
  event_title: string
  event_slug: string
  starts_at: number
  ends_at: number | null
  timezone: string
  location_name: string | null
  location_address: string | null
  actor_name: string | null
}

export type SendEmail = (message: { to: string; subject: string; text: string }) => Promise<void>

/**
 * Sends the emails for notifications that are waiting. A batch is claimed in one
 * statement before anything is sent, so two overlapping runs never send the same one.
 * A failed send is released to be tried again, three times at most. Notifications
 * older than a day are not emailed: by then the news is stale.
 */
export async function sendPendingEmails(
  db: Db,
  options: { send: SendEmail; appUrl: string; now?: number; limit?: number },
): Promise<{ sent: number; failed: number }> {
  const now = options.now ?? Date.now()
  // People who turned emails off, or whose account is gone or suspended, get none.
  await db.run(sql`
    update notification set emailed_at = ${now}
    where emailed_at is null
      and type in (${emailedTypes})
      and user_id in (
        select id from user
        where email_notifications = 0 or deleted_at is not null or suspended_at is not null
      )
  `)
  const claimed = await db.all<{ id: string }>(sql`
    update notification set emailed_at = ${now}, email_attempts = email_attempts + 1
    where id in (
      select id from notification
      where emailed_at is null
        and type in (${emailedTypes})
        and event_id is not null
        and email_attempts < 3
        and created_at > ${now - DAY}
      order by created_at
      limit ${options.limit ?? 20}
    )
    returning id
  `)
  if (claimed.length === 0) return { sent: 0, failed: 0 }
  const ids = sql.join(
    claimed.map((row) => sql`${row.id}`),
    sql`, `,
  )
  const rows = await db.all<Pending>(sql`
    select n.id, n.type, u.email,
      e.title as event_title, e.slug as event_slug, e.starts_at, e.ends_at, e.timezone,
      e.location_name, e.location_address, a.name as actor_name
    from notification n
    join user u on u.id = n.user_id
    join event e on e.id = n.event_id
    left join user a on a.id = n.actor_id
    where n.id in (${ids})
  `)
  let sent = 0
  let failed = 0
  for (const row of rows) {
    try {
      const message = notificationEmail({
        type: row.type,
        eventTitle: row.event_title,
        eventSlug: row.event_slug,
        startsAt: new Date(row.starts_at),
        endsAt: row.ends_at === null ? null : new Date(row.ends_at),
        timezone: row.timezone,
        locationName: row.location_name,
        locationAddress: row.location_address,
        actorName: row.actor_name,
        appUrl: options.appUrl,
      })
      await options.send({ to: row.email, ...message })
      sent += 1
    } catch (error) {
      failed += 1
      console.error('notification email failed', row.id, error)
      await db.run(sql`update notification set emailed_at = null where id = ${row.id}`)
    }
  }
  return { sent, failed }
}

type DueGuest = Omit<Pending, 'type' | 'actor_name'> & { ticket_token: string | null }

/**
 * Emails the reminder to confirmed guests who registered with only an email. Claimed and
 * retried like sendPendingEmails, with the state kept on the registration. Guests not
 * tried yet go first, so addresses that keep failing never hold up the rest.
 */
export async function sendGuestReminders(
  db: Db,
  options: { send: SendEmail; appUrl: string; now?: number; limit?: number },
): Promise<{ sent: number; failed: number }> {
  const now = options.now ?? Date.now()
  const claimed = await db.all<{ id: string }>(sql`
    update registration
    set reminder_emailed_at = ${now}, reminder_attempts = reminder_attempts + 1
    where id in (
      select r.id from registration r
      join event e on e.id = r.event_id
      where ${dueReminder(now)}
        and r.user_id is null
        and r.guest_email is not null
        and r.reminder_emailed_at is null
        and r.reminder_attempts < 3
      order by r.reminder_attempts, e.starts_at
      limit ${options.limit ?? 20}
    )
    returning id
  `)
  if (claimed.length === 0) return { sent: 0, failed: 0 }
  const ids = sql.join(
    claimed.map((row) => sql`${row.id}`),
    sql`, `,
  )
  const rows = await db.all<DueGuest>(sql`
    select r.id, r.guest_email as email, r.ticket_token,
      e.title as event_title, e.slug as event_slug, e.starts_at, e.ends_at, e.timezone,
      e.location_name, e.location_address
    from registration r
    join event e on e.id = r.event_id
    where r.id in (${ids})
  `)
  let sent = 0
  let failed = 0
  for (const row of rows) {
    try {
      const message = notificationEmail({
        type: 'event_reminder',
        eventTitle: row.event_title,
        eventSlug: row.event_slug,
        startsAt: new Date(row.starts_at),
        endsAt: row.ends_at === null ? null : new Date(row.ends_at),
        timezone: row.timezone,
        locationName: row.location_name,
        locationAddress: row.location_address,
        actorName: null,
        appUrl: options.appUrl,
        guest: { ticketToken: row.ticket_token },
      })
      // The address was typed by whoever registered, so it is guarded against flooding.
      if (!(await mayEmailAddress(db, row.email, now))) continue
      await options.send({ to: row.email, ...message })
      sent += 1
    } catch (error) {
      failed += 1
      console.error('guest reminder failed', row.id, error)
      await db.run(sql`update registration set reminder_emailed_at = null where id = ${row.id}`)
    }
  }
  return { sent, failed }
}

/** Deletes rows nothing reads any more: finished rate-limit windows, expired codes and sessions. */
export async function pruneExpired(db: Db, now: number = Date.now()): Promise<void> {
  await pruneRateLimits(db, now - DAY)
  await db.run(sql`delete from verification where expires_at < ${now - HOUR}`)
  await db.run(sql`delete from session where expires_at < ${now}`)
}
