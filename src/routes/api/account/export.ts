import { createFileRoute } from '@tanstack/react-router'
import { getDb } from '#/db'
import { exportAccount } from '#/server/account.server'
import { currentUser } from '#/server/auth.server'
import { consume } from '#/server/rate-limit.server'

/** Downloads everything the app holds about the signed-in person, as one JSON file. */
export const Route = createFileRoute('/api/account/export')({
  server: {
    handlers: {
      GET: async () => {
        const me = await currentUser()
        if (!me) return new Response('Sign in first', { status: 401 })
        const db = getDb()
        const allowed = await consume(db, `export:${me.id}`, { window: 3600, max: 5 })
        if (!allowed.allowed) {
          return new Response('Too many downloads. Try again later.', {
            status: 429,
            headers: { 'retry-after': String(allowed.retryAfter) },
          })
        }
        const data = await exportAccount(db, me.id)
        if (!data) return new Response('Not found', { status: 404 })
        return new Response(JSON.stringify(data, null, 2), {
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'content-disposition': `attachment; filename="ligma-data-${data.exportedAt.toISOString().slice(0, 10)}.json"`,
            'cache-control': 'private, no-store',
          },
        })
      },
    },
  },
})
