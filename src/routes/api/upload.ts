import { env } from 'cloudflare:workers'
import { createFileRoute } from '@tanstack/react-router'
import { isMediaKind, MAX_UPLOAD_BYTES, sniffImageType } from '#/lib/media'
import { currentUser } from '#/server/auth.server'
import { withinLimit } from '#/server/limits.server'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

/**
 * Stores one image in R2 and returns its key. The body is the raw image; `kind` says
 * what it is for (cover, bank QR, avatar). Only signed-in users can upload.
 */
export const Route = createFileRoute('/api/upload')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const user = await currentUser()
        if (!user) return json({ error: 'UNAUTHENTICATED' }, 401)

        const kind = new URL(request.url).searchParams.get('kind')
        if (!isMediaKind(kind)) return json({ error: 'INVALID_KIND' }, 400)

        if (Number(request.headers.get('content-length') ?? 0) > MAX_UPLOAD_BYTES) {
          return json({ error: 'TOO_LARGE' }, 413)
        }
        const bytes = new Uint8Array(await request.arrayBuffer())
        if (bytes.byteLength === 0) return json({ error: 'EMPTY' }, 400)
        if (bytes.byteLength > MAX_UPLOAD_BYTES) return json({ error: 'TOO_LARGE' }, 413)

        const contentType = sniffImageType(bytes)
        if (!contentType) return json({ error: 'NOT_AN_IMAGE' }, 415)
        if (!(await withinLimit(user, 'upload'))) return json({ error: 'RATE_LIMITED' }, 429)

        const key = `${kind}/${crypto.randomUUID()}`
        await env.MEDIA.put(key, bytes, {
          httpMetadata: { contentType },
          customMetadata: { uploadedBy: user.id },
        })
        return json({ key })
      },
    },
  },
})
