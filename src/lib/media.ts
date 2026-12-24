/** Rules for uploaded images, shared by the upload route, the server functions and the UI. */

export const MEDIA_KINDS = ['covers', 'qr', 'avatars', 'photos'] as const
export type MediaKind = (typeof MEDIA_KINDS)[number]

export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024

const KEY = /^(covers|qr|avatars|photos)\/[0-9a-f-]{36}$/

export function isMediaKind(value: unknown): value is MediaKind {
  return MEDIA_KINDS.some((kind) => kind === value)
}

/** True for a key this app issued for the given kind of image. */
export function isMediaKey(value: unknown, kind?: MediaKind): value is string {
  return typeof value === 'string' && KEY.test(value) && (!kind || value.startsWith(`${kind}/`))
}

/**
 * A bank-transfer receipt's key (see /api/receipt). Receipts show bank details, so they
 * live under their own prefix, which /api/media never serves: only the people who run the
 * event read one, through GET /api/receipt.
 */
const RECEIPT_KEY = /^receipts\/[0-9a-f-]{36}$/
export const newReceiptKey = (): string => `receipts/${crypto.randomUUID()}`
export function isReceiptKey(value: unknown): value is string {
  return typeof value === 'string' && RECEIPT_KEY.test(value)
}

export function mediaUrl(key: string): string {
  return `/api/media/${key}`
}

/** Image type from the file's first bytes, so a renamed file cannot pass as an image. */
export function sniffImageType(
  bytes: Uint8Array,
): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  const starts = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b)
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp'
  return null
}
