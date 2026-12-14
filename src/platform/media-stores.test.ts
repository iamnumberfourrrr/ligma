import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { folderMediaStore, s3MediaStore } from './media-stores'

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
const key = 'covers/00000000-0000-4000-8000-000000000000'

describe('folderMediaStore', () => {
  it('stores an image and reads it back with its type', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ligma-media-'))
    try {
      const store = folderMediaStore(root)
      expect(await store.get(key)).toBeNull()

      await store.put(key, png, { contentType: 'image/png', uploadedBy: 'u1' })
      const found = await store.get(key)
      expect(found?.contentType).toBe('image/png')
      expect(found?.etag).toMatch(/^".+"$/)
      expect(new Uint8Array(found?.body as ArrayBuffer)).toEqual(png)
    } finally {
      await rm(root, { recursive: true })
    }
  })
})

describe('s3MediaStore', () => {
  afterEach(() => vi.unstubAllGlobals())

  const store = s3MediaStore({
    endpoint: 'http://s3:8333/',
    bucket: 'ligma-media',
    accessKeyId: 'id',
    secretAccessKey: 'secret',
    region: 'us-east-1',
  })

  it('sends a signed PUT to the bucket path', async () => {
    const fetch = vi.fn(async (_request: Request) => new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', fetch)

    await store.put(key, png, { contentType: 'image/png', uploadedBy: 'u1' })
    const request = fetch.mock.calls[0]?.[0]
    expect(request?.method).toBe('PUT')
    expect(request?.url).toBe(`http://s3:8333/ligma-media/${key}`)
    expect(request?.headers.get('content-type')).toBe('image/png')
    expect(request?.headers.get('authorization')).toContain('AWS4-HMAC-SHA256')
  })

  it('returns null for a missing image and throws on other errors', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
    expect(await store.get(key)).toBeNull()

    vi.stubGlobal('fetch', async () => new Response('denied', { status: 403 }))
    await expect(store.get(key)).rejects.toThrow('403')
  })

  it('passes the stored type through', async () => {
    vi.stubGlobal(
      'fetch',
      async () => new Response(png, { headers: { 'content-type': 'image/png', etag: '"abc"' } }),
    )
    const found = await store.get(key)
    expect(found?.contentType).toBe('image/png')
    expect(found?.etag).toBe('"abc"')
  })
})
