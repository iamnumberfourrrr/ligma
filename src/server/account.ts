import { env } from 'cloudflare:workers'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { eq } from 'drizzle-orm'
import { getDb } from '#/db'
import { user } from '#/db/schema'
import { getAuth } from '#/lib/auth'
import { contactEmail } from '#/lib/legal'
import { isMediaKey } from '#/lib/media'
import { deleteAccount } from './account.server'
import { requireUser } from './auth.server'

/** The address people write to about their data or a moderation decision. */
export const getContactEmail = createServerFn({ method: 'GET' }).handler(
  async (): Promise<string> => contactEmail(env.EMAIL_FROM),
)

/**
 * Deletes the signed-in account for good. The caller must send the account's own email
 * as confirmation, so a stray request cannot do it.
 */
export const deleteMyAccount = createServerFn({ method: 'POST' })
  .validator((input: { confirmEmail: string }) => ({
    confirmEmail: String(input.confirmEmail ?? '')
      .trim()
      .toLowerCase(),
  }))
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const me = await requireUser()
    if (data.confirmEmail !== me.email.toLowerCase()) return { ok: false }
    // Clear the session cookies first: after the deletion there is no session to end.
    await getAuth().api.signOut({ headers: getRequest().headers })
    const result = await deleteAccount(getDb(), me.id)
    if (!result) return { ok: false }
    // Best effort: an image left behind is unreachable through the profile anyway.
    await Promise.allSettled(
      result.mediaKeys.filter((key) => isMediaKey(key)).map((key) => env.MEDIA.delete(key)),
    )
    return { ok: true }
  })

/** What the Account settings screen shows. */
export const getAccountSettings = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ emailNotifications: boolean }> => {
    const me = await requireUser()
    const [row] = await getDb()
      .select({ emailNotifications: user.emailNotifications })
      .from(user)
      .where(eq(user.id, me.id))
      .limit(1)
    return { emailNotifications: row?.emailNotifications ?? true }
  },
)

/** Turns emails about events on or off. Sign-in codes are always sent. */
export const setEmailNotifications = createServerFn({ method: 'POST' })
  .validator((input: { enabled: boolean }) => ({ enabled: input.enabled === true }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    await getDb().update(user).set({ emailNotifications: data.enabled }).where(eq(user.id, me.id))
    return { ok: true }
  })
