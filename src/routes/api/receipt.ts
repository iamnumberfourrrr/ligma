import { env } from 'cloudflare:workers'
import { createFileRoute } from '@tanstack/react-router'
import { getDb } from '#/db'
import { MAX_UPLOAD_BYTES, newReceiptKey, sniffImageType } from '#/lib/media'
import { currentUser } from '#/server/auth.server'
import { withinLimit } from '#/server/limits.server'
import { receiptKeyFor } from '#/server/manage.server'
import { consume } from '#/server/rate-limit.server'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const notFound = () => new Response('Not found', { status: 404 })

/**
 * Stores a bank-transfer receipt in R2 and returns its key. Unlike /api/upload this needs
 * no account, because guests register with a name and an email only; callers without one
 * are capped per address instead. The key goes into registerForEvent or submitReceipt,
 * and only the people who run the event can read the image back.
 */
export const Route = createFileRoute('/api/receipt')({
  server: {
    handlers: {
      // The image itself, for the host's review sheet: ?event=<id>&guest=<registration id>.
      GET: async ({ request }) => {
        const query = new URL(request.url).searchParams
        const me = await currentUser()
        if (!me || me.suspended) return notFound()
        const db = getDb()
        const used = await consume(db, `manage:${me.id}`, { window: 60, max: 120 })
        if (!used.allowed) return json({ error: 'RATE_LIMITED' }, 429)
        const key = await receiptKeyFor(db, {
          userId: me.id,
          eventId: query.get('event') ?? '',
          registrationId: query.get('guest') ?? '',
        })
        const object = key ? await env.MEDIA.get(key) : null
        const type = object?.httpMetadata?.contentType ?? ''
        if (!object || !type.startsWith('image/')) return notFound()
        return new Response(object.body, {
          // It shows bank details, and a guest can replace it: keep no copy.
          headers: { 'content-type': type, 'cache-control': 'private, no-store' },
        })
      },
      POST: async ({ request }) => {
        if (Number(request.headers.get('content-length') ?? 0) > MAX_UPLOAD_BYTES) {
          return json({ error: 'TOO_LARGE' }, 413)
        }
        const bytes = new Uint8Array(await request.arrayBuffer())
        if (bytes.byteLength === 0) return json({ error: 'EMPTY' }, 400)
        if (bytes.byteLength > MAX_UPLOAD_BYTES) return json({ error: 'TOO_LARGE' }, 413)
        const contentType = sniffImageType(bytes)
        if (!contentType) return json({ error: 'NOT_AN_IMAGE' }, 415)

        const user = await currentUser()
        if (user?.suspended) return json({ error: 'SUSPENDED' }, 403)
        const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
        const allowed = user
          ? await withinLimit(user, 'upload')
          : (await consume(getDb(), `receipt:${ip}`, { window: 3600, max: 6 })).allowed
        if (!allowed) return json({ error: 'RATE_LIMITED' }, 429)

        // Not a key /api/media serves: only the event's host reads a receipt.
        const key = newReceiptKey()
        await env.MEDIA.put(key, bytes, {
          httpMetadata: { contentType },
          customMetadata: { uploadedBy: user?.id ?? 'guest', purpose: 'receipt' },
        })
        return json({ key })
      },
    },
  },
})
