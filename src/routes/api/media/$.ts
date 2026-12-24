import { env } from 'cloudflare:workers'
import { createFileRoute } from '@tanstack/react-router'
import { and, eq, ne, or, sql } from 'drizzle-orm'
import { getDb } from '#/db'
import { event, registration } from '#/db/schema'
import { isMediaKey } from '#/lib/media'
import { currentUser } from '#/server/auth.server'

const notFound = () => new Response('Not found', { status: 404 })

/**
 * A bank QR code shows the host's account number, so it is not public like the other
 * images: only the person who uploaded it, the host of an event that uses it, and that
 * event's guests may load it.
 */
async function maySeeBankQr(key: string, uploadedBy: string | undefined): Promise<boolean> {
  const me = await currentUser()
  if (!me) return false
  if (uploadedBy === me.id) return true
  const [row] = await getDb()
    .select({ id: event.id })
    .from(event)
    .where(
      and(
        eq(event.bankQrKey, key),
        or(
          eq(event.hostId, me.id),
          sql`exists (
            select 1 from ${registration}
            where ${registration.eventId} = ${event.id}
              and ${registration.userId} = ${me.id}
              and ${ne(registration.status, 'cancelled')}
          )`,
        ),
      ),
    )
    .limit(1)
  return Boolean(row)
}

/** Serves an uploaded image from R2 by its key. Keys are random, so they never change content. */
export const Route = createFileRoute('/api/media/$')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const key = params._splat
        if (!isMediaKey(key)) return notFound()
        const object = await env.MEDIA.get(key)
        if (!object) return notFound()
        // Receipts uploaded before they had their own prefix sit under photos/; they show
        // bank details and are read through getReceiptImage, never from here.
        if (object.customMetadata?.purpose === 'receipt') return notFound()
        const restricted = isMediaKey(key, 'qr')
        if (restricted && !(await maySeeBankQr(key, object.customMetadata?.uploadedBy))) {
          return notFound()
        }
        return new Response(object.body, {
          headers: {
            'content-type': object.httpMetadata?.contentType ?? 'application/octet-stream',
            // A restricted image must not sit in a shared cache where anyone could get it.
            'cache-control': restricted
              ? 'private, max-age=3600'
              : 'public, max-age=31536000, immutable',
            'x-content-type-options': 'nosniff',
            etag: object.httpEtag,
          },
        })
      },
    },
  },
})
