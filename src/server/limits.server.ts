import { getDb } from '#/db'
import { type LimitedAction, limitFor } from '#/lib/limits'
import type { SessionUser } from './auth.server'
import { consume } from './rate-limit.server'

/** Thrown message when a person has done something too often; screens show a "slow down" note. */
export const RATE_LIMITED = 'RATE_LIMITED'

/** True when the person is still within their allowance for this action, and counts this use. */
export async function withinLimit(user: SessionUser, action: LimitedAction): Promise<boolean> {
  const result = await consume(getDb(), `${action}:${user.id}`, limitFor(action, user.isNew))
  return result.allowed
}

/** Counts one use of `action` by this person and throws RATE_LIMITED once they are over. */
export async function enforceLimit(user: SessionUser, action: LimitedAction): Promise<void> {
  if (!(await withinLimit(user, action))) throw new Error(RATE_LIMITED)
}
