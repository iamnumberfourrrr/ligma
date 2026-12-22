import { createServerFn } from '@tanstack/react-start'
import { and, asc, eq, ne, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import type { RegistrationStatus } from '#/lib/events'
import { requireUser } from './auth.server'
import { confirmedCount } from './event-queries.server'
import { enforceLimit } from './limits.server'
import { notify } from './notify.server'
import { confirmWaitingGuest, reserveSeat } from './registration.server'

const { event, registration, user } = schema

export type ManagedGuest = {
  id: string
  name: string
  image: string | null
  status: Exclude<RegistrationStatus, 'cancelled'>
  noShow: boolean
}

export type ManagedEvent = {
  id: string
  slug: string
  title: string
  capacity: number | null
  taken: number
  ended: boolean
  cancelled: boolean
  guests: ManagedGuest[]
}

/** Loads an event for its host, or throws for anyone else. */
async function hostedEvent(where: { id: string } | { slug: string }) {
  const me = await requireUser()
  const [row] = await getDb()
    .select({
      id: event.id,
      slug: event.slug,
      title: event.title,
      hostId: event.hostId,
      status: event.status,
      capacity: event.capacity,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      taken: confirmedCount,
    })
    .from(event)
    .where('id' in where ? eq(event.id, where.id) : eq(event.slug, where.slug))
    .limit(1)
  if (!row || row.status === 'removed') throw new Error('EVENT_NOT_FOUND')
  if (row.hostId !== me.id) throw new Error('NOT_HOST')
  const ended = (row.endsAt ?? row.startsAt).getTime() < Date.now()
  return { me, target: { ...row, ended } }
}

/** The host's view of an event: every guest with their status. Null for non-hosts. */
export const getManagedEvent = createServerFn({ method: 'GET' })
  .validator((input: { slug: string }) => ({ slug: String(input.slug).slice(0, 120) }))
  .handler(async ({ data }): Promise<ManagedEvent | null> => {
    let target: Awaited<ReturnType<typeof hostedEvent>>['target']
    try {
      target = (await hostedEvent({ slug: data.slug })).target
    } catch {
      return null
    }
    const rows = await getDb()
      .select({
        id: user.id,
        name: user.name,
        image: user.image,
        status: registration.status,
        noShow: registration.noShow,
      })
      .from(registration)
      .innerJoin(user, eq(user.id, registration.userId))
      .where(and(eq(registration.eventId, target.id), ne(registration.status, 'cancelled')))
      .orderBy(asc(registration.createdAt))
    return {
      id: target.id,
      slug: target.slug,
      title: target.title,
      capacity: target.capacity,
      taken: target.taken,
      ended: target.ended,
      cancelled: target.status === 'cancelled',
      guests: rows.filter((row): row is ManagedGuest => row.status !== 'cancelled'),
    }
  })

/**
 * The host confirms a guest (from a request or the waitlist) or moves a confirmed guest
 * to the waitlist (HST-03). Confirming needs a free slot.
 */
export const setGuestStatus = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; userId: string; status: string }) => {
    if (input.status !== 'confirmed' && input.status !== 'waitlisted') {
      throw new Error('INVALID_STATUS')
    }
    return {
      eventId: String(input.eventId),
      userId: String(input.userId),
      status: input.status as 'confirmed' | 'waitlisted',
    }
  })
  .handler(async ({ data }): Promise<{ ok: true } | { ok: false; reason: 'full' }> => {
    const { me, target } = await hostedEvent({ id: data.eventId })
    if (target.status === 'cancelled') throw new Error('EVENT_CANCELLED')
    const db = getDb()
    const [current] = await db
      .select({ status: registration.status })
      .from(registration)
      .where(and(eq(registration.eventId, target.id), eq(registration.userId, data.userId)))
      .limit(1)
    if (!current || current.status === 'cancelled') throw new Error('GUEST_NOT_FOUND')
    if (current.status === data.status) return { ok: true }
    if (data.status === 'confirmed') {
      // The seat check and the update are one statement, so confirming two guests at
      // once cannot overfill the event.
      const confirmed = await confirmWaitingGuest(db, { eventId: target.id, userId: data.userId })
      if (!confirmed) return { ok: false, reason: 'full' }
    } else {
      await db
        .update(registration)
        .set({ status: 'waitlisted', noShow: false })
        .where(
          and(
            eq(registration.eventId, target.id),
            eq(registration.userId, data.userId),
            ne(registration.status, 'cancelled'),
          ),
        )
    }
    await notify({
      userId: data.userId,
      type: data.status === 'confirmed' ? 'registration_confirmed' : 'registration_waitlisted',
      eventId: target.id,
      actorId: me.id,
    })
    return { ok: true }
  })

/** The host gives a confirmed place to the account with this email (HST-01). */
export const reserveSlot = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; email: string }) => ({
    eventId: String(input.eventId),
    email: String(input.email ?? '')
      .trim()
      .toLowerCase()
      .slice(0, 254),
  }))
  .handler(
    async ({
      data,
    }): Promise<
      { ok: true; name: string } | { ok: false; reason: 'full' | 'noAccount' | 'self' | 'already' }
    > => {
      const { me, target } = await hostedEvent({ id: data.eventId })
      if (target.ended) throw new Error('EVENT_ENDED')
      if (target.status === 'cancelled') throw new Error('EVENT_CANCELLED')
      // Each try tells the host whether an email has an account, so it is capped.
      await enforceLimit(me, 'reserveSlot')
      const db = getDb()
      const [guest] = await db
        .select({ id: user.id, name: user.name })
        .from(user)
        .where(eq(sql`lower(${user.email})`, data.email))
        .limit(1)
      if (!guest) return { ok: false, reason: 'noAccount' }
      if (guest.id === me.id) return { ok: false, reason: 'self' }

      const [current] = await db
        .select({ status: registration.status })
        .from(registration)
        .where(and(eq(registration.eventId, target.id), eq(registration.userId, guest.id)))
        .limit(1)
      if (current?.status === 'confirmed') return { ok: false, reason: 'already' }
      const reserved = await reserveSeat(db, { eventId: target.id, userId: guest.id })
      if (!reserved) return { ok: false, reason: 'full' }
      await notify({ userId: guest.id, type: 'slot_reserved', eventId: target.id, actorId: me.id })
      return { ok: true, name: guest.name }
    },
  )

/** After the event ends, the host flags a confirmed guest who did not come (HST-02). */
export const setNoShow = createServerFn({ method: 'POST' })
  .validator((input: { eventId: string; userId: string; noShow: boolean }) => ({
    eventId: String(input.eventId),
    userId: String(input.userId),
    noShow: input.noShow === true,
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { target } = await hostedEvent({ id: data.eventId })
    if (!target.ended) throw new Error('EVENT_NOT_ENDED')
    await getDb()
      .update(registration)
      .set({ noShow: data.noShow })
      .where(
        and(
          eq(registration.eventId, target.id),
          eq(registration.userId, data.userId),
          eq(registration.status, 'confirmed'),
        ),
      )
    return { ok: true }
  })
