import { env } from 'cloudflare:workers'
import { createFileRoute } from '@tanstack/react-router'
import { isMediaKey } from '#/lib/media'

/** Serves an uploaded image from R2 by its key. Keys are random, so they never change content. */
export const Route = createFileRoute('/api/media/$')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const key = params._splat
        if (!isMediaKey(key)) return new Response('Not found', { status: 404 })
        const object = await env.MEDIA.get(key)
        if (!object) return new Response('Not found', { status: 404 })
        return new Response(object.body, {
          headers: {
            'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
            'cache-control': 'public, max-age=31536000, immutable',
            'x-content-type-options': 'nosniff',
            etag: object.httpEtag,
          },
        })
      },
    },
  },
})
