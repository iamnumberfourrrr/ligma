/**
 * Entry point of the Docker image: `bun docker/server.ts`.
 * Applies pending migrations, then serves the built client files and hands every
 * other request to the TanStack Start server bundle (built with DEPLOY_TARGET=docker).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { extname, join, relative, resolve } from 'node:path'
import { serve } from 'srvx'
import { openDatabase } from '../src/platform/runtime.docker'
import { migrate } from './migrate'

const root = resolve(import.meta.dirname, '..')
const clientDir = join(root, 'dist/client')

const db = openDatabase()
const applied = migrate(db, join(root, 'drizzle'))
console.log(applied.length ? `[db] applied ${applied.join(', ')}` : '[db] schema is up to date')

const TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
}

/** Same rules as public/_headers, which only Cloudflare reads. */
function cacheControl(path: string): string {
  if (path.startsWith('/assets/')) return 'public, max-age=31536000, immutable'
  if (path.startsWith('/fonts/')) return 'public, max-age=2592000'
  if (path.startsWith('/icon') || path === '/manifest.webmanifest') return 'public, max-age=86400'
  return 'public, max-age=0, must-revalidate'
}

// The client files never change while the container runs, so list them once.
// Looking a request up in this map also means a URL can never reach outside the folder.
const files = new Map<string, { file: string; headers: Record<string, string> }>()
for (const entry of readdirSync(clientDir, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || entry.name === '_headers') continue
  const file = join(entry.parentPath, entry.name)
  const path = `/${relative(clientDir, file).split('\\').join('/')}`
  files.set(path, {
    file,
    headers: {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': cacheControl(path),
      'x-content-type-options': 'nosniff',
    },
  })
}

// The path is built at run time because dist/ does not exist when types are checked.
const bundle = join(root, 'dist/server/server.js')
const app: { default: { fetch(request: Request): Response | Promise<Response> } } = await import(
  bundle
)

const server = serve({
  port: Number(process.env.PORT) || 3000,
  hostname: process.env.HOST || '0.0.0.0',
  fetch(request) {
    const { pathname } = new URL(request.url)
    if (pathname === '/healthz') return new Response('ok')
    const asset = files.get(pathname)
    if (asset && (request.method === 'GET' || request.method === 'HEAD')) {
      const body = request.method === 'HEAD' ? null : readFileSync(asset.file)
      return new Response(body, { headers: asset.headers })
    }
    return app.default.fetch(request)
  },
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close().finally(() => {
      db.close()
      process.exit(0)
    })
  })
}
