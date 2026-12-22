import { createServerFn } from '@tanstack/react-start'
import { eq } from 'drizzle-orm'
import { getDb } from '#/db'
import { message } from '#/db/schema'
import {
  isReportReason,
  isReportTarget,
  MAX_REPORT_DETAILS,
  type ReportReason,
  type ReportTarget,
} from '#/lib/moderation'
import { requireAdmin, requireUser } from './auth.server'
import { publish } from './chat-socket.server'
import {
  type AuditEntry,
  dismissReports,
  fileReport,
  listOpenReports,
  listSuspended,
  type ReportGroup,
  recentAudit,
  removeContent,
  setBlocked,
  suspendUser,
  unsuspendUser,
} from './moderation.server'
import { consume } from './rate-limit.server'

export type { AuditEntry, ReportGroup }

type TargetInput = { targetType: ReportTarget; targetId: string }

function parseTarget(input: { targetType?: unknown; targetId?: unknown }): TargetInput {
  if (!isReportTarget(input.targetType)) throw new Error('INVALID_TARGET')
  return { targetType: input.targetType, targetId: String(input.targetId ?? '').slice(0, 64) }
}

/** Reports a person, event, club or post to the moderators. */
export const reportContent = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      targetType: ReportTarget
      targetId: string
      reason: ReportReason
      details?: string
    }) => {
      if (!isReportReason(input.reason)) throw new Error('INVALID_REASON')
      const details = String(input.details ?? '')
        .trim()
        .slice(0, MAX_REPORT_DETAILS)
      return { ...parseTarget(input), reason: input.reason, details: details || null }
    },
  )
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const me = await requireUser()
    const db = getDb()
    // Enough for anyone acting in good faith; stops the form being used to flood moderators.
    const allowed = await consume(db, `report:${me.id}`, { window: 86_400, max: 20 })
    if (!allowed.allowed) throw new Error('RATE_LIMITED')
    const result = await fileReport(db, {
      reporterId: me.id,
      target: { type: data.targetType, id: data.targetId },
      reason: data.reason,
      details: data.details,
    })
    return { ok: result === 'ok' }
  })

/** Blocks or unblocks a person: neither can start a chat with or message the other. */
export const setUserBlocked = createServerFn({ method: 'POST' })
  .validator((input: { userId: string; blocked: boolean }) => ({
    userId: String(input.userId).slice(0, 64),
    blocked: input.blocked === true,
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const me = await requireUser()
    await setBlocked(getDb(), { blockerId: me.id, blockedId: data.userId, blocked: data.blocked })
    return { ok: true }
  })

export type ModerationQueue = {
  reports: ReportGroup[]
  suspended: { id: string; name: string; email: string; since: Date }[]
  audit: AuditEntry[]
}

/** The moderators' screen: open reports and the latest actions. Null for everyone else. */
export const getModerationQueue = createServerFn({ method: 'GET' }).handler(
  async (): Promise<ModerationQueue | null> => {
    try {
      await requireAdmin()
    } catch {
      return null
    }
    const db = getDb()
    const [reports, suspended, audit] = await Promise.all([
      listOpenReports(db),
      listSuspended(db),
      recentAudit(db, 30),
    ])
    return { reports, suspended, audit }
  },
)

export type ModerationAction = 'dismiss' | 'remove' | 'suspend' | 'unsuspend'
const ACTIONS: readonly ModerationAction[] = ['dismiss', 'remove', 'suspend', 'unsuspend']

/**
 * A moderator's decision. `remove` takes the reported content down; `suspend` and
 * `unsuspend` act on the account named by `userId`; `dismiss` closes the reports.
 */
export const moderate = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      action: ModerationAction
      targetType: ReportTarget
      targetId: string
      userId?: string
    }) => {
      if (!ACTIONS.includes(input.action)) throw new Error('INVALID_ACTION')
      return {
        action: input.action,
        ...parseTarget(input),
        userId: input.userId ? String(input.userId).slice(0, 64) : null,
      }
    },
  )
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const me = await requireAdmin()
    const db = getDb()
    const target = { type: data.targetType, id: data.targetId }
    if (data.action === 'dismiss') {
      await dismissReports(db, { actorId: me.id, target })
      return { ok: true }
    }
    if (data.action === 'remove') {
      // A deleted message must also vanish from chats that are open right now.
      const [chat] =
        target.type === 'message'
          ? await db
              .select({ id: message.conversationId })
              .from(message)
              .where(eq(message.id, target.id))
              .limit(1)
          : []
      const ok = await removeContent(db, { actorId: me.id, target })
      if (ok && chat) await publish(chat.id, { type: 'deleted', id: target.id })
      return { ok }
    }
    if (!data.userId) throw new Error('INVALID_TARGET')
    if (data.action === 'unsuspend') {
      return { ok: await unsuspendUser(db, { actorId: me.id, userId: data.userId }) }
    }
    return {
      ok: await suspendUser(db, {
        actorId: me.id,
        userId: data.userId,
        detail: `${data.targetType}:${data.targetId}`,
      }),
    }
  })
