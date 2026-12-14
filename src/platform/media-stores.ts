import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { AwsClient } from 'aws4fetch'
import type { MediaStore } from './types'

/**
 * Images as files in a folder (a Docker volume). Each image has a small JSON file
 * beside it with its type and who uploaded it. Keys are checked by isMediaKey
 * before they get here, so they cannot point outside the folder.
 */
export function folderMediaStore(root: string): MediaStore {
  return {
    async put(key, bytes, meta) {
      const path = join(root, key)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, bytes)
      await writeFile(`${path}.json`, JSON.stringify(meta))
    },
    async get(key) {
      const path = join(root, key)
      try {
        const [file, meta] = await Promise.all([readFile(path), readFile(`${path}.json`, 'utf8')])
        const body = new ArrayBuffer(file.byteLength)
        new Uint8Array(body).set(file)
        return {
          body,
          contentType: (JSON.parse(meta) as { contentType: string }).contentType,
          // A key is random and written once, so the key itself identifies the content.
          etag: `"${key.replace('/', '-')}"`,
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
        throw error
      }
    },
  }
}

export type S3Options = {
  /** For example http://s3:8333, or https://s3.ap-southeast-1.amazonaws.com */
  endpoint: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  region: string
}

/** Images in any S3-compatible bucket (SeaweedFS, AWS S3, R2's S3 API), path-style URLs. */
export function s3MediaStore(options: S3Options): MediaStore {
  const client = new AwsClient({
    accessKeyId: options.accessKeyId,
    secretAccessKey: options.secretAccessKey,
    region: options.region,
    service: 's3',
  })
  const url = (key: string) => `${options.endpoint.replace(/\/+$/, '')}/${options.bucket}/${key}`

  return {
    async put(key, bytes, meta) {
      const res = await client.fetch(url(key), {
        method: 'PUT',
        body: bytes,
        headers: { 'content-type': meta.contentType, 'x-amz-meta-uploaded-by': meta.uploadedBy },
      })
      if (!res.ok) throw new Error(`S3 put failed: ${res.status} ${await res.text()}`)
    },
    async get(key) {
      const res = await client.fetch(url(key))
      if (res.status === 404) {
        await res.body?.cancel()
        return null
      }
      if (!res.ok || !res.body) throw new Error(`S3 get failed: ${res.status} ${await res.text()}`)
      return {
        body: res.body,
        contentType: res.headers.get('content-type') ?? 'application/octet-stream',
        etag: res.headers.get('etag') ?? `"${key.replace('/', '-')}"`,
      }
    },
  }
}
