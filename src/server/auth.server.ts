import { env } from 'cloudflare:workers'
import { getRequest } from '@tanstack/react-start/server'
import { getAuth } from '#/lib/auth'
import { hueFor } from '#/lib/catalog'
import { NEW_ACCOUNT_MS } from '#/lib/limits'
import { isAdminEmail } from '#/lib/moderation'
import type { OrgPlan, Plan } from '#/lib/plans'

export type SessionUser = {
  id: string
  name: string
  email: string
  image: string | null
  /** False until the sign-up details (AUTH-02) are filled in. */
  profileComplete: boolean
  /** Signed up less than a day ago: tighter abuse limits apply. */
  isNew: boolean
  /** May review reports and take content down (listed in ADMIN_EMAILS). */
  isAdmin: boolean
  /** A moderator suspended this account: it can read but not act. */
  suspended: boolean
  /** Reader plan and organiser plan; see isSupporter and isPro in src/lib/plans.ts. */
  plan: Plan
  orgPlan: OrgPlan
  /** Home city, or null before one is chosen. */
  city: string | null
  /** Avatar colour (0-359). */
  hue: number
}

/** The signed-in user for this request, or null. */
export async function currentUser(): Promise<SessionUser | null> {
  const session = await getAuth().api.getSession({ headers: getRequest().headers })
  if (!session) return null
  const { user } = session
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    profileComplete: Boolean(user.name && user.gender && user.dateOfBirth),
    isNew: Date.now() - new Date(user.createdAt).getTime() < NEW_ACCOUNT_MS,
    isAdmin: isAdminEmail(user.email, env.ADMIN_EMAILS),
    suspended: Boolean(user.suspendedAt),
    plan: user.plan === 'supporter' ? 'supporter' : 'free',
    orgPlan: user.orgPlan === 'pro' ? 'pro' : 'free',
    city: user.city ?? null,
    hue: user.avatarHue ?? hueFor(user.name || user.email),
  }
}

/** Re-reads the session from D1 and rewrites the session cookie cache after the user row changed. */
export async function refreshSession(): Promise<void> {
  await getAuth().api.getSession({
    headers: getRequest().headers,
    query: { disableCookieCache: true },
  })
}

/** Like currentUser, but throws for signed-out callers. */
export async function requireUser(): Promise<SessionUser> {
  const user = await currentUser()
  if (!user) throw new Error('UNAUTHENTICATED')
  // Every action goes through here, so this is where a suspension bites. The session
  // cookie is trusted for five minutes, so it can lag a new suspension by that long.
  if (user.suspended) throw new Error('SUSPENDED')
  return user
}

/** Like requireUser, for moderators only. */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser()
  if (!user.isAdmin) throw new Error('FORBIDDEN')
  return user
}
