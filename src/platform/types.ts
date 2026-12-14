/**
 * What the app needs from the place it runs. There are two implementations:
 * `runtime.ts` (Cloudflare Workers: D1 and R2 bindings) and `runtime.docker.ts`
 * (a Bun container: a SQLite file, and a folder or an S3-compatible bucket).
 * The build picks one; see vite.config.ts.
 */

export type AppEnv = {
  BETTER_AUTH_URL: string
  BETTER_AUTH_SECRET: string
  EMAIL_FROM: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  RESEND_API_KEY?: string
}

export type MediaObject = {
  body: ReadableStream<Uint8Array> | ArrayBuffer
  contentType: string
  /** Quoted, ready for the ETag header. */
  etag: string
}

export type MediaStore = {
  put(
    key: string,
    bytes: Uint8Array<ArrayBuffer>,
    meta: { contentType: string; uploadedBy: string },
  ): Promise<void>
  get(key: string): Promise<MediaObject | null>
}

export type Runtime = {
  env: AppEnv
  /** A D1 database, or something that behaves like one. */
  getDatabase(): D1Database
  media: MediaStore
}
