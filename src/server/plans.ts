import { createServerFn } from '@tanstack/react-start'
import { eq } from 'drizzle-orm'
import { getDb, schema } from '#/db'
import type { OrgPlan, Plan } from '#/lib/plans'
import { refreshSession, requireUser } from './auth.server'
import { RATE_LIMITED } from './limits.server'
import { consume } from './rate-limit.server'

const { user } = schema

/** Plan changes one person may make in an hour. Nothing is charged, so this only stops a loop. */
const PLAN_CHANGES = { window: 3600, max: 30 }

/**
 * Switches the reader plan (Supporter) or the organiser plan (Pro) on or off for the
 * signed-in person. There is no billing yet: the plan is a flag and nothing is charged.
 */
export const togglePlan = createServerFn({ method: 'POST' })
  .validator((input: { kind: 'supporter' | 'pro' }) => {
    if (input?.kind !== 'supporter' && input?.kind !== 'pro') throw new Error('INVALID_PLAN')
    return { kind: input.kind }
  })
  .handler(async ({ data }): Promise<{ plan: Plan; orgPlan: OrgPlan }> => {
    const me = await requireUser()
    const db = getDb()
    const used = await consume(db, `changePlan:${me.id}`, PLAN_CHANGES)
    if (!used.allowed) throw new Error(RATE_LIMITED)
    // Read the row, not the session: the cookie cache can be minutes old.
    const [row] = await db
      .select({ plan: user.plan, orgPlan: user.orgPlan })
      .from(user)
      .where(eq(user.id, me.id))
      .limit(1)
    if (!row) throw new Error('UNAUTHENTICATED')
    const next: { plan: Plan; orgPlan: OrgPlan } =
      data.kind === 'supporter'
        ? { plan: row.plan === 'supporter' ? 'free' : 'supporter', orgPlan: row.orgPlan }
        : { plan: row.plan, orgPlan: row.orgPlan === 'pro' ? 'free' : 'pro' }
    await db.update(user).set(next).where(eq(user.id, me.id))
    await refreshSession()
    return next
  })
