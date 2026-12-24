import { expect, test } from '@playwright/test'
import { GUEST_EMAIL, HOST_EMAIL } from './config'
import { eveningIn, type Person, signIn } from './helpers'

/**
 * One evening's story, in order: a host signs up and publishes an event, a guest
 * registers and they chat live, the guest reports the event, and the moderator takes
 * it down. Each step relies on the one before it.
 */
test.describe.configure({ mode: 'serial' })

const TITLE = 'Đêm đọc sách thử nghiệm'
let host: Person
let guest: Person
let eventPath = ''

test.afterAll(async () => {
  await host?.context.close()
  await guest?.context.close()
})

test('a signed-out visitor gets the pages and the security headers', async ({ page, request }) => {
  const response = await request.get('/')
  expect(response.status()).toBe(200)
  const headers = response.headers()
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(headers['x-content-type-options']).toBe('nosniff')

  const report = await request.post('/api/client-error', {
    data: { message: 'browser test', path: '/' },
  })
  expect(report.status()).toBe(204)

  await page.goto('/privacy')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Chính sách quyền riêng tư')
  await page.goto('/admin')
  await expect(page.getByText('Trang này chỉ dành cho người kiểm duyệt.')).toBeVisible()
})

test('a host signs up and publishes an event', async ({ browser }) => {
  host = await signIn(browser, HOST_EMAIL, 'Chủ Nhà')
  await host.page.goto('/create/event')
  await host.page.locator('#event-title').fill(TITLE)
  await host.page.locator('#event-startsAt').fill(eveningIn(3))
  await host.page.locator('#event-locationName').fill('Quán sách thử')
  await host.page.locator('#event-capacity').fill('1')
  await host.page.getByRole('button', { name: 'Đăng sự kiện' }).click()
  await host.page.waitForURL(/\/e\/[^/]+$/)
  eventPath = new URL(host.page.url()).pathname
  await expect(host.page.getByRole('heading', { level: 1 })).toHaveText(TITLE)
})

test('a signed-out visitor sees the event but not who is going', async ({ page }) => {
  await page.goto(eventPath)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(TITLE)
  await expect(page.getByText('Chưa có ai đăng ký')).toBeVisible()
})

test('a guest registers and takes the only seat', async ({ browser }) => {
  guest = await signIn(browser, GUEST_EMAIL, 'Khách Mời')
  await guest.page.goto(eventPath)
  await guest.page.getByRole('button', { name: 'Đăng ký tham gia' }).click()
  await expect(guest.page.getByText('Bạn đã có chỗ')).toBeVisible()
  await expect(guest.page.getByText('Đã xác nhận 1/1')).toBeVisible()
})

test('host and guest chat in real time', async () => {
  await host.page.goto(eventPath)
  await host.page.getByRole('button', { name: 'Trò chuyện của sự kiện' }).click()
  await host.page.waitForURL(/\/chat\/[^/]+$/)
  const live = guest.page.waitForEvent('websocket')
  await guest.page.goto(new URL(host.page.url()).pathname)
  await live

  await host.page.locator('#message').fill('Chào mừng bạn đến buổi đọc')
  await host.page.keyboard.press('Enter')
  // No reload and no polling: the message has to arrive over the open connection.
  await expect(guest.page.getByText('Chào mừng bạn đến buổi đọc')).toBeVisible({ timeout: 5000 })

  await guest.page.locator('#message').fill('Cảm ơn, hẹn gặp!')
  await guest.page.keyboard.press('Enter')
  await expect(host.page.getByText('Cảm ơn, hẹn gặp!')).toBeVisible({ timeout: 5000 })

  await guest.page.getByRole('button', { name: /Cảm ơn, hẹn gặp!/ }).click()
  await guest.page.getByRole('button', { name: 'Xoá tin nhắn' }).click()
  await expect(host.page.getByText('Cảm ơn, hẹn gặp!')).toHaveCount(0)
})

test('the guest reports the event and the moderator takes it down', async () => {
  await guest.page.goto(eventPath)
  await guest.page.getByRole('button', { name: 'Báo cáo sự kiện này' }).click()
  await guest.page.getByLabel('Lừa đảo').check()
  await guest.page.getByRole('button', { name: 'Gửi báo cáo' }).click()
  await expect(guest.page.getByText('Đã nhận báo cáo')).toBeVisible()

  await host.page.goto('/admin')
  await expect(host.page.getByRole('heading', { name: new RegExp(TITLE) })).toBeVisible()
  await host.page.getByRole('button', { name: 'Gỡ nội dung' }).click()
  await host.page.getByRole('button', { name: /^Xác nhận/ }).click()
  await expect(host.page.getByText('Không có báo cáo nào đang chờ.')).toBeVisible()

  await guest.page.goto(eventPath)
  await expect(guest.page.getByText('Không tìm thấy sự kiện này.')).toBeVisible()
})

test('the guest downloads their data and deletes their account', async () => {
  await guest.page.goto('/settings/account')
  const download = guest.page.waitForEvent('download')
  await guest.page.getByRole('link', { name: 'Tải tệp dữ liệu' }).click()
  expect((await download).suggestedFilename()).toMatch(/^ligma-data-.*\.json$/)

  await guest.page.getByRole('button', { name: 'Xoá tài khoản…' }).click()
  const confirm = guest.page.getByRole('button', { name: 'Xoá vĩnh viễn' })
  await expect(confirm).toBeDisabled()
  await guest.page.locator('#confirm-email').fill(GUEST_EMAIL)
  await confirm.click()
  await guest.page.waitForURL((url) => url.pathname === '/')
  await guest.page.goto('/settings/account')
  await expect(guest.page).toHaveURL(/\/signin/)
})

test('no page raised a script error or broke the content security policy', () => {
  expect([...host.errors, ...guest.errors]).toEqual([])
})
