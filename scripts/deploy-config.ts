/** Pure helpers for scripts/cf-deploy.ts. No I/O here, so they can be unit tested. */

export const TARGETS = ['staging', 'production'] as const
export type Target = (typeof TARGETS)[number]

export function parseTarget(value: string | undefined): Target {
  const target = TARGETS.find((t) => t === value)
  if (!target) throw new Error(`Usage: bun scripts/cf-deploy.ts <${TARGETS.join('|')}>`)
  return target
}

/** The parts of the generated Worker config (dist/server/wrangler.json) this script reads or fills in. */
export type BuiltConfig = {
  name: string
  vars?: Record<string, string>
  d1_databases?: {
    binding: string
    database_name: string
    database_id: string
    migrations_dir?: string
  }[]
  r2_buckets?: { binding: string; bucket_name: string }[]
  routes?: unknown
  workers_dev?: boolean
  [key: string]: unknown
}

/** Settings that differ per Cloudflare account, read from the environment at deploy time. */
export type DeploySettings = {
  databaseId: string
  /** Public address of the app, e.g. https://ligma.vn. Empty on a very first deploy. */
  appUrl: string
  /** Sender for emails, e.g. "Ligma <hello@ligma.vn>". Empty keeps the placeholder. */
  emailFrom: string
}

export function resourceNames(config: BuiltConfig): { database: string; bucket: string } {
  const database = config.d1_databases?.find((d) => d.binding === 'DB')?.database_name
  const bucket = config.r2_buckets?.find((b) => b.binding === 'MEDIA')?.bucket_name
  if (!database || !bucket) throw new Error('The built config has no DB or MEDIA binding')
  return { database, bucket }
}

/** `wrangler d1 list --json` prints an array of databases; this finds one by name. */
export function findDatabaseId(listJson: string, name: string): string | null {
  const parsed: unknown = JSON.parse(listJson)
  if (!Array.isArray(parsed)) throw new Error('Unexpected output from `wrangler d1 list --json`')
  for (const row of parsed) {
    if (row && typeof row === 'object' && 'name' in row && row.name === name && 'uuid' in row) {
      return String(row.uuid)
    }
  }
  return null
}

/** Checks the app address and returns its origin without a trailing slash. */
export function normalizeAppUrl(value: string | undefined): string {
  const raw = (value ?? '').trim()
  if (!raw) return ''
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`APP_URL is not a valid address: ${raw}`)
  }
  if (url.protocol !== 'https:') throw new Error('APP_URL must start with https://')
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error('APP_URL must be the bare address, e.g. https://ligma.vn')
  }
  return url.origin
}

/**
 * Fills the account-specific values into the built config. A custom domain becomes a
 * route and switches the workers.dev address off; a workers.dev address needs no route.
 */
export function applyDeploySettings(config: BuiltConfig, settings: DeploySettings): BuiltConfig {
  const next: BuiltConfig = {
    ...config,
    d1_databases: config.d1_databases?.map((d) =>
      d.binding === 'DB' ? { ...d, database_id: settings.databaseId } : d,
    ),
    vars: { ...config.vars },
  }
  if (settings.emailFrom && next.vars) next.vars.EMAIL_FROM = settings.emailFrom
  if (settings.appUrl) {
    const host = new URL(settings.appUrl).hostname
    if (next.vars) next.vars.BETTER_AUTH_URL = settings.appUrl
    if (host.endsWith('.workers.dev')) {
      next.workers_dev = true
    } else {
      next.routes = [{ pattern: host, custom_domain: true }]
      next.workers_dev = false
    }
  } else {
    next.workers_dev = true
  }
  return next
}

/** A minimal config that lets `wrangler d1 migrations apply` reach the right database. */
export function migrationsConfig(
  config: BuiltConfig,
  databaseId: string,
  migrationsDir: string,
): BuiltConfig {
  const { database } = resourceNames(config)
  return {
    name: config.name,
    d1_databases: [
      {
        binding: 'DB',
        database_name: database,
        database_id: databaseId,
        migrations_dir: migrationsDir,
      },
    ],
  }
}

export const SECRET_NAMES = [
  'BETTER_AUTH_SECRET',
  'RESEND_API_KEY',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'TURNSTILE_SITE_KEY',
  'TURNSTILE_SECRET_KEY',
  'ADMIN_EMAILS',
] as const

/**
 * Secrets to send with this deploy: every one present in the environment. Secrets already
 * on the Worker and absent here are left alone. BETTER_AUTH_SECRET is generated once, on
 * the first deploy, when nobody supplied one; replacing it later would sign everyone out.
 */
export function secretsToUpload(
  env: Record<string, string | undefined>,
  existing: readonly string[],
  generate: () => string,
): Record<string, string> {
  const secrets: Record<string, string> = {}
  for (const name of SECRET_NAMES) {
    const value = env[name]?.trim()
    if (value) secrets[name] = value
  }
  if (!secrets.BETTER_AUTH_SECRET && !existing.includes('BETTER_AUTH_SECRET')) {
    secrets.BETTER_AUTH_SECRET = generate()
  }
  return secrets
}

/** Names from `wrangler secret list --format json`; an unknown shape counts as none. */
export function secretNames(listJson: string): string[] {
  try {
    const parsed: unknown = JSON.parse(listJson)
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((row) =>
      row && typeof row === 'object' && 'name' in row ? [String(row.name)] : [],
    )
  } catch {
    return []
  }
}
