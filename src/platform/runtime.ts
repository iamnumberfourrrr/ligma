import { env as bindings } from 'cloudflare:workers'
import type { Runtime } from './types'

/** Cloudflare Workers: D1 for the database, R2 for uploaded images. */
const runtime: Runtime = {
  env: bindings,
  getDatabase: () => bindings.DB,
  media: {
    async put(key, bytes, meta) {
      await bindings.MEDIA.put(key, bytes, {
        httpMetadata: { contentType: meta.contentType },
        customMetadata: { uploadedBy: meta.uploadedBy },
      })
    },
    async get(key) {
      const object = await bindings.MEDIA.get(key)
      if (!object) return null
      return {
        body: object.body,
        contentType: object.httpMetadata?.contentType ?? 'application/octet-stream',
        etag: object.httpEtag,
      }
    },
  },
}

export const { env, getDatabase, media } = runtime
