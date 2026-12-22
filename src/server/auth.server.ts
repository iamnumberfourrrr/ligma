import { getRequest } from '@tanstack/react-start/server'
import { getAuth } from '#/lib/auth'
import { NEW_ACCOUNT_MS } from '#/lib/limits'

export type SessionUser = {
  id: string
  name: string
  email: string
  image: string | null
  /** False until the sign-up details (AUTH-02) are filled in. */
  profileComplete: boolean
  /** Signed up less than a day ago: tighter abuse limits apply. */
  isNew: boolean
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
  return user
}
