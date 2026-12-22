/**
 * Gets a clean local app ready for the browser tests: a .dev.vars with test-only values
 * and an empty database with every migration applied, kept apart from the one `bun run
 * dev` uses. Run by `bun run e2e` before the build, because the build copies .dev.vars.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { ADMIN_EMAIL, STATE_DIR } from './config'

const MARK = '# Written by e2e/prepare.ts for the browser tests.'
const VARS = '.dev.vars'

if (existsSync(VARS) && !readFileSync(VARS, 'utf8').startsWith(MARK)) {
  console.error(
    `${VARS} holds your own settings. Move it aside to run the browser tests, then put it back.`,
  )
  process.exit(1)
}
writeFileSync(
  VARS,
  [
    MARK,
    'BETTER_AUTH_URL=http://localhost:3100',
    // Not a secret: it only signs cookies for a throwaway local database.
    'BETTER_AUTH_SECRET=browser-tests-only-0123456789abcdef0123456789',
    `ADMIN_EMAILS=${ADMIN_EMAIL}`,
    '',
  ].join('\n'),
)

rmSync(STATE_DIR, { recursive: true, force: true })
const migrate = spawnSync(
  'bunx',
  ['wrangler', 'd1', 'migrations', 'apply', 'tidepool', '--local', '--persist-to', STATE_DIR],
  { stdio: 'inherit', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } },
)
process.exit(migrate.status ?? 1)
