import { createServerFn } from '@tanstack/react-start'
import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import { isMediaKey, mediaUrl } from '#/lib/media'
import { isValidBirthDate, MAX_NAME, normalizeSocial } from '#/lib/profile'
import { currentUser, refreshSession, requireUser } from './auth.server'
import { listColumns } from './event-queries.server'
import type { EventListItem } from './events'
import { hasBlocked } from './moderation.server'
import { notify } from './notify.server'

const GENDERS = ['female', 'male', 'other'] as const
type Gender = (typeof GENDERS)[number]

/** Saves the details asked at sign-up: full name, gender, date of birth (AUTH-02). */
export const saveSignupDetails = createServerFn({ method: 'POST' })
  .validator((input: { name: string; gender: string; dateOfBirth: string }) => {
    const name = String(input.name ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, MAX_NAME)
    const gender = GENDERS.find((g) => g === input.gender)
    const dateOfBirth = String(input.dateOfBirth ?? '')
    if (!name) throw new Error('INVALID_NAME')
    if (!gender) throw new Error('INVALID_GENDER')
    if (!isValidBirthDate(dateOfBirth)) throw new Error('INVALID_DATE_OF_BIRTH')
    return { name, gender: gender as Gender, dateOfBirth }
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    await getDb().update(schema.user).set(data).where(eq(schema.user.id, me.id))
    await refreshSession()
    // The first time the details are saved is the end of sign-up.
    if (!me.profileComplete) await notify({ userId: me.id, type: 'welcome' })
    return { ok: true }
  })

export type Profile = {
  id: string
  name: string
  image: string | null
  bio: string | null
  facebookUrl: string | null
  instagramUrl: string | null
  joinedAt: Date
  hostedCount: number
  /** Past events this person held a confirmed place at, newest first. */
  attended: EventListItem[]
  isMe: boolean
  /** The viewer has blocked this person. */
  blockedByMe: boolean
}

/** Public profile: avatar, bio, social links, events attended, date joined (USR-02). */
export const getProfile = createServerFn({ method: 'GET' })
  .validator((input: { id: string }) => ({ id: String(input.id).slice(0, 64) }))
  .handler(async ({ data }): Promise<Profile | null> => {
    const db = getDb()
    const { user, event, registration } = schema
    const [person] = await db
      .select({
        id: user.id,
        name: user.name,
        image: user.image,
        bio: user.bio,
        facebookUrl: user.facebookUrl,
        instagramUrl: user.instagramUrl,
        joinedAt: user.createdAt,
      })
      .from(user)
      .where(and(eq(user.id, data.id), isNull(user.deletedAt)))
      .limit(1)
    if (!person) return null

    const [me, [hosted], attended] = await Promise.all([
      currentUser(),
      db
        .select({ n: sql<number>`count(*)` })
        .from(event)
        .where(and(eq(event.hostId, person.id), eq(event.status, 'published'))),
      db
        .select(listColumns)
        .from(registration)
        .innerJoin(event, eq(event.id, registration.eventId))
        .innerJoin(user, eq(user.id, event.hostId))
        .where(
          and(
            eq(registration.userId, person.id),
            eq(registration.status, 'confirmed'),
            eq(registration.noShow, false),
            eq(event.status, 'published'),
            eq(event.visibility, 'public'),
            lt(sql`coalesce(${event.endsAt}, ${event.startsAt})`, Date.now()),
          ),
        )
        .orderBy(desc(event.startsAt))
        .limit(30),
    ])
    const blockedByMe = me && me.id !== person.id ? await hasBlocked(db, me.id, person.id) : false
    return {
      ...person,
      hostedCount: hosted?.n ?? 0,
      attended,
      isMe: me?.id === person.id,
      blockedByMe,
    }
  })

/** The signed-in user's own editable profile fields. */
export const getMyProfile = createServerFn({ method: 'GET' }).handler(async () => {
  const me = await requireUser()
  const { user } = schema
  const [row] = await getDb()
    .select({
      id: user.id,
      name: user.name,
      image: user.image,
      bio: user.bio,
      facebookUrl: user.facebookUrl,
      instagramUrl: user.instagramUrl,
    })
    .from(user)
    .where(eq(user.id, me.id))
    .limit(1)
  if (!row) throw new Error('UNAUTHENTICATED')
  return row
})

/** Saves avatar, one-line bio and social links (USR-01). */
export const updateProfile = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      bio: string
      facebook: string
      instagram: string
      /** A newly uploaded avatar, null to remove it, undefined to keep the current one. */
      avatarKey?: string | null
    }) => {
      const bio =
        String(input.bio ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 160) || null
      const facebookUrl = normalizeSocial('facebook', input.facebook)
      const instagramUrl = normalizeSocial('instagram', input.instagram)
      if (facebookUrl === undefined) throw new Error('INVALID_FACEBOOK')
      if (instagramUrl === undefined) throw new Error('INVALID_INSTAGRAM')
      if (input.avatarKey != null && !isMediaKey(input.avatarKey, 'avatars')) {
        throw new Error('INVALID_AVATAR')
      }
      return { bio, facebookUrl, instagramUrl, avatarKey: input.avatarKey }
    },
  )
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    const { avatarKey, ...fields } = data
    const image = avatarKey === undefined ? {} : { image: avatarKey ? mediaUrl(avatarKey) : null }
    await getDb()
      .update(schema.user)
      .set({ ...fields, ...image })
      .where(eq(schema.user.id, me.id))
    await refreshSession()
    return { ok: true }
  })
