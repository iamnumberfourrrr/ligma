/**
 * Deploys one environment to Cloudflare, creating whatever is missing first.
 *
 *   bun scripts/cf-deploy.ts staging
 *   bun scripts/cf-deploy.ts production
 *
 * The Cloudflare account is whichever one the credentials belong to, so the same commit
 * deploys to the developer's account or a client's. Safe to run again: existing
 * resources are reused, applied migrations are skipped, and secrets are only added.
 *
 * Reads from the environment (GitHub Actions sets these; see docs/DEPLOYMENT.md):
 *   CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID  credentials (or a `wrangler login` session)
 *   APP_URL        public address, e.g. https://ligma.vn; a custom domain is attached for it
 *   EMAIL_FROM     sender for emails, e.g. "Ligma <hello@ligma.vn>"
 *   BETTER_AUTH_SECRET, RESEND_API_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
 *   TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY, ADMIN_EMAILS  optional secrets
 *   D1_LOCATION    where a new database and image bucket are placed (default apac)
 */
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  applyDeploySettings,
  type BuiltConfig,
  findDatabaseId,
  migrationsConfig,
  normalizeAppUrl,
  parseTarget,
  resourceNames,
  secretNames,
  secretsToUpload,
} from './deploy-config'

const root = resolve(import.meta.dirname, '..')
const BUILT_CONFIG = join(root, 'dist/server/wrangler.json')

const log = (message: string) => console.log(`\n▸ ${message}`)

function run(command: string, args: string[], options: { env?: Record<string, string> } = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    env: { ...process.env, ...options.env },
    stdio: 'inherit',
  })
  if (result.status !== 0) {
    throw new Error(`\`${command} ${args.join(' ')}\` failed with exit code ${result.status}`)
  }
}

/** Runs wrangler and returns what it printed, or null when the command failed. */
function wranglerOutput(args: string[]): string | null {
  const result = spawnSync('bunx', ['wrangler', ...args], {
    cwd: root,
    env: process.env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return result.status === 0 ? result.stdout : null
}

const wrangler = (args: string[]) => run('bunx', ['wrangler', ...args])

/**
 * Region for new resources. Without it, R2 places a bucket near whoever runs the deploy,
 * which for a GitHub runner is the United States, far from the readers.
 */
const location = () => process.env.D1_LOCATION?.trim() || 'apac'

function ensureDatabase(name: string): string {
  const list = () => {
    const out = wranglerOutput(['d1', 'list', '--json'])
    if (out === null) {
      throw new Error(
        'Could not list D1 databases. Check CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID, and that the token has the D1 Edit permission.',
      )
    }
    return findDatabaseId(out, name)
  }
  const existing = list()
  if (existing) {
    console.log(`Database ${name} exists.`)
    return existing
  }
  wrangler(['d1', 'create', name, '--location', location()])
  const created = list()
  if (!created) throw new Error(`Database ${name} was created but is not listed yet. Run again.`)
  return created
}

function ensureBucket(name: string) {
  if (wranglerOutput(['r2', 'bucket', 'info', name]) !== null) {
    console.log(`Bucket ${name} exists.`)
    return
  }
  try {
    wrangler(['r2', 'bucket', 'create', name, '--location', location()])
  } catch (error) {
    throw new Error(
      `${(error as Error).message}\nIf R2 has never been used on this account, open R2 in the Cloudflare dashboard once to switch it on, then run again.`,
    )
  }
}

async function smokeTest(appUrl: string) {
  // A new custom domain can take a minute or two to get its certificate.
  for (let attempt = 1; attempt <= 12; attempt++) {
    try {
      const response = await fetch(appUrl, { redirect: 'follow' })
      if (response.ok && (await response.text()).includes('<html')) {
        console.log(`${appUrl} answered ${response.status}.`)
        return
      }
      console.log(`Attempt ${attempt}: ${appUrl} answered ${response.status}.`)
    } catch (error) {
      console.log(`Attempt ${attempt}: ${(error as Error).message}`)
    }
    await new Promise((done) => setTimeout(done, 10_000))
  }
  throw new Error(`${appUrl} did not serve the app within two minutes of the deploy.`)
}

async function main() {
  const target = parseTarget(process.argv[2])
  const appUrl = normalizeAppUrl(process.env.APP_URL)
  const emailFrom = process.env.EMAIL_FROM?.trim() ?? ''

  log(`Building for ${target}`)
  run('bun', ['run', 'build'], { env: { CLOUDFLARE_ENV: target } })
  const built = JSON.parse(readFileSync(BUILT_CONFIG, 'utf8')) as BuiltConfig
  const { database, bucket } = resourceNames(built)

  log('Checking the database and the image bucket')
  const databaseId = ensureDatabase(database)
  ensureBucket(bucket)

  const scratch = mkdtempSync(join(tmpdir(), 'cf-deploy-'))
  try {
    log('Applying database migrations')
    const migrations = join(scratch, 'wrangler.json')
    writeFileSync(
      migrations,
      JSON.stringify(migrationsConfig(built, databaseId, join(root, 'drizzle'))),
    )
    wrangler(['d1', 'migrations', 'apply', database, '--remote', '--config', migrations])

    log(`Deploying ${built.name}`)
    writeFileSync(
      BUILT_CONFIG,
      JSON.stringify(applyDeploySettings(built, { databaseId, appUrl, emailFrom })),
    )
    const existing = secretNames(
      wranglerOutput(['secret', 'list', '--name', built.name, '--format', 'json']) ?? '[]',
    )
    const secrets = secretsToUpload(process.env, existing, () => randomBytes(32).toString('base64'))
    const deployArgs = ['deploy']
    if (Object.keys(secrets).length > 0) {
      const secretsFile = join(scratch, 'secrets.json')
      writeFileSync(secretsFile, JSON.stringify(secrets), { mode: 0o600 })
      deployArgs.push('--secrets-file', secretsFile)
      console.log(`Sending secrets: ${Object.keys(secrets).join(', ')}`)
    }
    wrangler(deployArgs)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }

  if (!appUrl) {
    console.log(
      '\nDeployed, but APP_URL is not set, so sign-in will not work yet. Set APP_URL to the address printed above (or to your own domain) and deploy again.',
    )
    return
  }
  log('Checking the site answers')
  await smokeTest(appUrl)
  console.log(`\nDone. ${target} is live at ${appUrl}`)
}

main().catch((error: Error) => {
  console.error(`\n✗ ${error.message}`)
  process.exit(1)
})
