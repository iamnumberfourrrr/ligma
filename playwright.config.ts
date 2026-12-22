import { defineConfig } from '@playwright/test'
import { BASE_URL, PORT, SERVER_LOG, STATE_DIR } from './e2e/config'

/**
 * Browser tests against the built app on a local Cloudflare runtime: the same Worker
 * code, D1, R2 and chat room as production, with an empty database. Run with
 * `bun run e2e`, which prepares that database first.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  // One story told in order by two people: the steps build on each other.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 45_000,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: BASE_URL,
    viewport: { width: 390, height: 844 },
    locale: 'vi-VN',
    trace: 'off',
    screenshot: 'only-on-failure',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : {},
  },
  webServer: {
    command: `bun run build && bunx vite preview --port ${PORT} --strictPort > ${SERVER_LOG} 2>&1`,
    url: `${BASE_URL}/manifest.webmanifest`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { E2E_STATE_DIR: STATE_DIR, WRANGLER_SEND_METRICS: 'false' },
  },
})
