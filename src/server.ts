import { env } from 'cloudflare:workers'
import {
  createServerEntry,
  createStartHandler,
  defaultStreamHandler,
} from '@tanstack/react-start/server'
import { getDb } from '#/db'
import { sendEmail } from '#/lib/email'
import { describeError, isClientDisconnect, logError } from '#/lib/error-report'
import { withSecurityHeaders } from '#/lib/security-headers'
import { handleChatSocket } from '#/server/chat-socket.server'
import {
  pruneExpired,
  queueReminders,
  sendGuestReminders,
  sendPendingEmails,
} from '#/server/jobs.server'

const handle = createStartHandler(defaultStreamHandler)

/**
 * The Worker's entry. Every page, server function and API route passes through here, so
 * this is where the security headers are added. Files in public/ are served by
 * Cloudflare before the Worker runs; public/_headers covers those.
 */
const entry = createServerEntry({
  fetch: async (request, ...rest) => {
    // A chat's live connection goes straight to its room; everything else is a page,
    // a server function or an API route.
    const socket = await handleChatSocket(request)
    if (socket) return socket
    const where = {
      method: request.method,
      path: new URL(request.url).pathname,
      ray: request.headers.get('cf-ray') ?? undefined,
    }
    let response: Response
    try {
      response = await handle(request, ...rest)
    } catch (error) {
      if (!isClientDisconnect(error)) {
        logError({ level: 'error', kind: 'request', ...describeError(error), ...where })
      }
      throw error
    }
    if (response.status >= 500) {
      logError({
        level: 'error',
        kind: 'response',
        message: `Responded ${response.status}`,
        status: response.status,
        ...where,
      })
    }
    return withSecurityHeaders(response, {
      https: new URL(request.url).protocol === 'https:',
      host: new URL(request.url).host,
      // The dev server injects its own scripts and a live-reload socket; the policy is
      // for built code.
      csp: !import.meta.env.DEV,
    })
  },
})

/**
 * Runs on the cron schedule in wrangler.jsonc. Each job stands alone: one failing does
 * not stop the others, and the next run picks up whatever was left.
 */
async function scheduled(): Promise<void> {
  const db = getDb()
  const mail = { send: sendEmail, appUrl: env.BETTER_AUTH_URL.replace(/\/$/, '') }
  const jobs: Record<string, () => Promise<unknown>> = {
    reminders: () => queueReminders(db),
    emails: () => sendPendingEmails(db, mail),
    guestReminders: () => sendGuestReminders(db, mail),
    prune: () => pruneExpired(db),
  }
  for (const [name, job] of Object.entries(jobs)) {
    try {
      await job()
    } catch (error) {
      logError({ level: 'error', kind: 'job', ...describeError(error), path: name })
    }
  }
}

// Durable Object classes must be exported from the Worker's entry.
export { ChatRoom } from '#/server/chat-room'

export default {
  fetch: entry.fetch,
  scheduled: (_controller: ScheduledController, _env: unknown, ctx: ExecutionContext) => {
    ctx.waitUntil(scheduled())
  },
}
