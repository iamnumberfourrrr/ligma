import { createFileRoute } from '@tanstack/react-router'
import { getDb } from '#/db'
import { clientReport, logError } from '#/lib/error-report'
import { consume } from '#/server/rate-limit.server'

const MAX_BYTES = 8 * 1024

/** Takes an error report from the browser and writes it to the log. Always answers 204. */
export const Route = createFileRoute('/api/client-error')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const done = new Response(null, { status: 204 })
        try {
          const text = await request.text()
          if (text.length > MAX_BYTES) return done
          const report = clientReport(JSON.parse(text))
          if (!report) return done
          // Anyone can post here, so one address gets a small hourly allowance.
          const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
          const allowed = await consume(getDb(), `client-error:${ip}`, { window: 3600, max: 30 })
          if (allowed.allowed)
            logError({ ...report, ray: request.headers.get('cf-ray') ?? undefined })
        } catch {
          // A malformed report is not worth an error of its own.
        }
        return done
      },
    },
  },
})
