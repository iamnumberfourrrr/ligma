import { MAX_UPLOAD_BYTES, type MediaKind } from './media'

/** Shrinks a photo in the browser so phone pictures fit the upload limit. */
export async function shrink(file: File, maxSide: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('NO_CANVAS')
  // JPEG has no transparency; a white ground keeps QR codes and logos readable.
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('ENCODE'))),
      'image/jpeg',
      0.86,
    ),
  )
}

const MAX_SIDE: Record<MediaKind, number> = {
  covers: 1600,
  qr: 1200,
  avatars: 512,
  photos: 1600,
}

export type UploadError = 'NOT_AN_IMAGE' | 'TOO_LARGE' | 'FAILED'

/** Uploads an image picked by the user and returns its storage key. */
export async function uploadImage(kind: MediaKind, file: File): Promise<string> {
  let body: Blob
  try {
    body = await shrink(file, MAX_SIDE[kind])
  } catch {
    throw new Error('NOT_AN_IMAGE' satisfies UploadError)
  }
  if (body.size > MAX_UPLOAD_BYTES) throw new Error('TOO_LARGE' satisfies UploadError)
  const response = await fetch(`/api/upload?kind=${kind}`, { method: 'POST', body })
  if (!response.ok) {
    const code =
      response.status === 413 ? 'TOO_LARGE' : response.status === 415 ? 'NOT_AN_IMAGE' : 'FAILED'
    throw new Error(code satisfies UploadError)
  }
  const { key } = (await response.json()) as { key: string }
  return key
}
