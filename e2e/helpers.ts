import { readFileSync } from 'node:fs'
import { type Browser, type BrowserContext, expect, type Page } from '@playwright/test'
import { SERVER_LOG } from './config'

/** The newest sign-in code the server printed for this address. */
function latestCode(email: string): string | undefined {
  const log = readFileSync(SERVER_LOG, 'utf8')
  const from = log.lastIndexOf(`[email] to=${email}`)
  return from < 0 ? undefined : /\b(\d{6})\b/.exec(log.slice(from))?.[1]
}

export type Person = { context: BrowserContext; page: Page; errors: string[] }

/**
 * Opens a page with a form and waits until React runs it. Before that, typed text is
 * lost and the button submits the form as a plain page load, which a slow machine hits.
 */
export async function openForm(page: Page, path: string): Promise<void> {
  await page.goto(path)
  await page.waitForFunction(() => {
    const form = document.querySelector('form')
    return form !== null && Object.keys(form).some((key) => key.startsWith('__reactProps'))
  })
}

/** Signs in with an emailed code. A new address also fills in the sign-up details. */
export async function signIn(browser: Browser, email: string, name: string): Promise<Person> {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    // Policy violations are reported on the console; a blocked script must fail the run.
    if (message.type() === 'error' && message.text().includes('Content Security Policy')) {
      errors.push(message.text())
    }
  })

  await openForm(page, '/signin')
  await page.locator('#email').fill(email)
  await page.getByRole('button', { name: 'Gửi mã' }).click()
  await expect(page.locator('#code')).toBeVisible()
  await expect.poll(() => latestCode(email)).toBeTruthy()
  await page.locator('#code').fill(latestCode(email) ?? '')
  await page.getByRole('button', { name: 'Xác nhận' }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/signin'))

  if (new URL(page.url()).pathname === '/onboarding') {
    await page.locator('#name').fill(name)
    await page.locator('input[name=gender]').first().check({ force: true })
    await page.locator('#dob').fill('1995-05-20')
    await page.locator('button[type=submit]').click()
    await page.waitForURL((url) => url.pathname !== '/onboarding')
  }
  return { context, page, errors }
}

/** A datetime-local value `days` from now at 19:00, as the create form expects. */
export function eveningIn(days: number): string {
  const date = new Date(Date.now() + days * 86_400_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T19:00`
}
