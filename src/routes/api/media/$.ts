import { createFileRoute } from '@tanstack/react-router'
import { isMediaKey } from '#/lib/media'
import { media } from '#/platform/runtime'

/** Serves an uploaded image from the media store by its key. Keys are random, so they never change content. */
export const Route = createFileRoute('/api/media/$')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const key = params._splat
        if (!isMediaKey(key)) return new Response('Not found', { status: 404 })
        const object = await media.get(key)
        if (!object) return new Response('Not found', { status: 404 })
        return new Response(object.body, {
          headers: {
            'content-type': object.contentType,
            'cache-control': 'public, max-age=31536000, immutable',
            'x-content-type-options': 'nosniff',
            etag: object.etag,
          },
        })
      },
    },
  },
})
