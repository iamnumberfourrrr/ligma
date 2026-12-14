import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { folderMediaStore, s3MediaStore } from './media-stores'
import { d1FromSqlite } from './sqlite-d1'
import type { AppEnv, MediaStore, Runtime } from './types'

/**
 * Docker (or any Bun/Node server): settings from environment variables, a SQLite
 * file for the database, and a folder or an S3-compatible bucket for images.
 * See docs/DOCKER.md for every variable.
 */
const vars: Record<string, string | undefined> = process.env

function required(name: string): string {
  const value = vars[name]
  if (!value) throw new Error(`${name} is not set. See docs/DOCKER.md.`)
  return value
}

export function openDatabase(): DatabaseSync {
  const path = vars.DATABASE_PATH || './data/ligma.db'
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  // WAL lets reads continue during a write; foreign keys are on in D1, so match it.
  db.exec('pragma journal_mode = wal; pragma busy_timeout = 5000; pragma foreign_keys = on;')
  return db
}

function createMedia(): MediaStore {
  if (!vars.S3_BUCKET) return folderMediaStore(vars.MEDIA_DIR || './data/media')
  return s3MediaStore({
    endpoint: required('S3_ENDPOINT'),
    bucket: vars.S3_BUCKET,
    accessKeyId: required('S3_ACCESS_KEY_ID'),
    secretAccessKey: required('S3_SECRET_ACCESS_KEY'),
    region: vars.S3_REGION || 'us-east-1',
  })
}

let database: D1Database | undefined
let store: MediaStore | undefined
const lazyMedia = () => {
  store ??= createMedia()
  return store
}

const runtime: Runtime = {
  env: {
    get BETTER_AUTH_URL() {
      return required('BETTER_AUTH_URL')
    },
    get BETTER_AUTH_SECRET() {
      return required('BETTER_AUTH_SECRET')
    },
    get EMAIL_FROM() {
      return vars.EMAIL_FROM || 'Ligma <hello@example.com>'
    },
    get GOOGLE_CLIENT_ID() {
      return vars.GOOGLE_CLIENT_ID
    },
    get GOOGLE_CLIENT_SECRET() {
      return vars.GOOGLE_CLIENT_SECRET
    },
    get RESEND_API_KEY() {
      return vars.RESEND_API_KEY
    },
  } satisfies AppEnv,
  getDatabase() {
    database ??= d1FromSqlite(openDatabase())
    return database
  },
  media: {
    put: (key, bytes, meta) => lazyMedia().put(key, bytes, meta),
    get: (key) => lazyMedia().get(key),
  },
}

export const { env, getDatabase, media } = runtime
