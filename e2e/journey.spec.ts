import { expect, test } from '@playwright/test'
import { BASE_URL, GUEST_EMAIL, HOST_EMAIL } from './config'
import { eveningIn, type Person, signIn, visit } from './helpers'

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

  await visit(page, '/privacy')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Chính sách quyền riêng tư')
  await visit(page, '/admin')
  await expect(page.getByText('Trang này chỉ dành cho người kiểm duyệt.')).toBeVisible()
})

test('a form cannot be used before the page script has loaded', async ({ browser }) => {
  // What the server sends, before hydration: typing here would be lost.
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/signin')
  await expect(page.locator('#email')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Gửi mã' })).toBeDisabled()
  await context.close()
})

test('a host signs up and publishes an event', async ({ browser }) => {
  host = await signIn(browser, HOST_EMAIL, 'Chủ Nhà')
  const { page } = host
  await visit(page, '/create/event')
  await page.getByLabel('Tên buổi đọc').fill(TITLE)
  const [date, time] = eveningIn(3).split('T')
  await page.getByLabel('Ngày', { exact: true }).fill(date ?? '')
  await page.getByLabel('Bắt đầu', { exact: true }).fill(time ?? '')
  await page.getByLabel('Địa điểm', { exact: true }).fill('Quán sách thử')
  // Two seats is the smallest session the form accepts.
  await page.getByLabel('Sức chứa').fill('2')
  // The host keeps the guest list to themselves; the visitor steps below rely on it.
  await page.getByRole('checkbox', { name: 'Hiện danh sách người tham gia' }).uncheck()
  await page.getByRole('button', { name: 'Đăng buổi đọc' }).click()
  // Publishing lands on the host's manage screen for the new event.
  await page.waitForURL(/\/e\/[^/]+\/manage$/)
  eventPath = new URL(page.url()).pathname.replace(/\/manage$/, '')
  await visit(page, eventPath)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(TITLE)
  await expect(page.getByText('Quán sách thử')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Quản lý sự kiện' })).toBeVisible()
})

test('the Create page lists its choices one under another on a phone', async () => {
  const { page } = host
  await visit(page, '/create')
  const cards = page.locator('main a[href^="/create/"]')
  await expect(cards).toHaveCount(4)
  const boxes = await cards.evaluateAll((links) =>
    links.map((link) => {
      const { left, top, bottom } = link.getBoundingClientRect()
      return { left, top, bottom }
    }),
  )
  for (const [i, box] of boxes.entries()) {
    const above = boxes[i - 1]
    if (!above) continue
    expect(box.left).toBe(above.left)
    expect(box.top).toBeGreaterThanOrEqual(above.bottom)
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBe(0)
})

test('a shared link carries its preview in the served page', async ({ request }) => {
  const html = await (await request.get(`${eventPath}?src=zalo`)).text()
  const content = (key: string) =>
    html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`))?.[1]
  expect(content('og:title')).toBe(TITLE)
  expect(content('og:description')).toMatch(/, \d{2}:\d{2} · Quán sách thử/)
  expect(content('og:locale')).toBe('vi_VN')
  expect(content('og:url')).toBe(`${BASE_URL}${eventPath}?src=zalo`)
  expect(content('twitter:card')).toBe('summary_large_image')
  const image = await request.get(content('og:image') ?? '')
  expect(image.status()).toBe(200)
  expect(image.headers()['content-type']).toBe('image/png')
})

test('a signed-out visitor sees the event before anyone has registered', async ({ page }) => {
  await visit(page, eventPath)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(TITLE)
  await expect(page.getByText('Chưa có ai đăng ký')).toBeVisible()
})

test('a guest registers and takes the only seats', async ({ browser }) => {
  guest = await signIn(browser, GUEST_EMAIL, 'Khách Mời')
  const { page } = guest
  await visit(page, eventPath)
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).click()
  // The registration sheet: one free ticket type, two seats, no payment step.
  await page.getByRole('button', { name: 'Thêm', exact: true }).click()
  await page.getByRole('button', { name: 'Xác nhận đăng ký' }).click()
  await expect(page.getByText('Bạn đã có chỗ!')).toBeVisible()
  await page.getByRole('button', { name: 'Xong', exact: true }).click()
  await expect(page.getByText('Đã xác nhận 2/2')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Xem vé' })).toBeVisible()
})

test('a signed-out visitor sees a full event but not who is going', async ({ page }) => {
  await visit(page, eventPath)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(TITLE)
  await expect(page.getByText('Đã xác nhận 2/2')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tham gia danh sách chờ' })).toBeVisible()
  // The host hid the guest list: no names, on screen or in the data sent with the page.
  await expect(page.getByText('Người tổ chức ẩn danh sách khách')).toBeVisible()
  await expect(page.getByText('Khách Mời')).toHaveCount(0)
  expect(await page.content()).not.toContain('Khách Mời')
})

test('host and guest chat in real time', async () => {
  // The guest opens the event's chat from their registration; the host finds it in their list.
  const guestLive = guest.page.waitForEvent('websocket')
  await guest.page.getByRole('button', { name: 'Nhóm chat sự kiện' }).click()
  await guest.page.waitForURL(/\/chat\/[^/]+$/)
  await guestLive
  const chatPath = new URL(guest.page.url()).pathname

  const hostLive = host.page.waitForEvent('websocket')
  await visit(host.page, '/chat')
  await host.page.getByRole('link', { name: new RegExp(TITLE) }).click()
  await host.page.waitForURL((url) => url.pathname === chatPath)
  await hostLive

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

test('a reader shelves a book, logs pages and sees the streak', async () => {
  const { page } = host
  await visit(page, '/b/nha-gia-kim')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nhà giả kim')
  await page
    .getByRole('group', { name: 'Tủ sách' })
    .getByRole('button', { name: 'Đang đọc' })
    .click()
  await expect(page.getByText('Trang 0/228')).toBeVisible()

  await page.getByRole('button', { name: 'Ghi nhận đọc' }).click()
  await page.getByLabel('Đọc tới trang').fill('40')
  await page.getByRole('button', { name: 'Lưu', exact: true }).click()
  await expect(page.getByText('Đã lưu: trang 40/228 · chuỗi 1 ngày')).toBeVisible()
  await expect(page.getByText('Trang 40/228', { exact: true })).toBeVisible()

  await visit(page, '/profile')
  await expect(page.locator('.kpi', { hasText: 'Chuỗi ngày' }).locator('b')).toHaveText('1')
  await expect(page.locator('.kpi', { hasText: 'Trang tháng này' }).locator('b')).toHaveText('40')
  await expect(page.getByRole('heading', { name: 'Đang đọc · 1' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Nhà giả kim' })).toBeVisible()
  await expect(page.getByText('Trang 40/228 · 18%')).toBeVisible()
})

test('a reader adds a book the catalogue lacks and picks it for a session', async () => {
  const { page } = host
  await visit(page, '/create/event')
  await page.getByLabel('Tên buổi đọc').fill('Buổi đọc giữ nguyên')
  await page.getByRole('button', { name: 'Không thấy sách? Thêm sách mới' }).click()
  const sheet = page.getByRole('dialog', { name: 'Thêm sách mới' })
  const fill = async (title: string, author: string) => {
    await sheet.getByLabel('Tên sách').fill(title)
    await sheet.getByLabel('Tác giả').fill(author)
    await sheet.getByLabel('Số trang').fill('312')
    await sheet.getByLabel('Thể loại').selectOption('vn')
    await sheet.getByRole('button', { name: 'Thêm sách', exact: true }).click()
  }

  // Close to one that is there: the reader is asked first.
  await fill('Sapiens', 'Yuval Noah Harari')
  await expect(sheet.getByText('Có phải cuốn này không?')).toBeVisible()
  await sheet.getByRole('button', { name: 'Quay lại sửa' }).click()

  await fill('Mắt biếc', 'Nguyễn Nhật Ánh')
  await expect(sheet).toHaveCount(0)
  // Chosen in the form underneath, which kept what was typed and was not submitted.
  const picker = page.locator('select', { has: page.locator('option', { hasText: 'Mắt biếc' }) })
  await expect(picker.locator('option:checked')).toHaveText('Mắt biếc')
  await expect(page.getByLabel('Tên buổi đọc')).toHaveValue('Buổi đọc giữ nguyên')
  await expect(page).toHaveURL(/\/create\/event/)

  // Everyone can find it, typed without marks too, and shelve it.
  await visit(guest.page, '/profile')
  await guest.page.getByRole('button', { name: 'Thêm sách vào tủ' }).click()
  await guest.page.getByLabel('Tên sách hoặc tác giả').fill('mat biec')
  await expect(guest.page.getByRole('dialog').locator('b', { hasText: 'Mắt biếc' })).toBeVisible()
  await visit(guest.page, '/b/mat-biec')
  await expect(guest.page.getByRole('heading', { level: 1 })).toHaveText('Mắt biếc')
  await expect(guest.page.getByRole('button', { name: 'Báo cáo cuốn sách này' })).toBeVisible()
})

test('the swap and challenge tabs of Discover open', async () => {
  const { page } = host
  const failed = 'Có lỗi xảy ra. Thử lại nhé.'

  await visit(page, '/discover?tab=swap')
  await expect(page.getByRole('tab', { selected: true })).toHaveText('Trao đổi')
  await expect(page.getByRole('link', { name: 'Đăng sách cho mượn, đổi hoặc tặng' })).toBeVisible()
  // The list has loaded (nothing is on offer in a new database) and did not fail.
  await expect(page.getByRole('heading', { name: 'Đang có' })).toBeVisible()
  await expect(page.getByText(failed)).toHaveCount(0)

  await visit(page, '/discover?tab=challenges')
  await expect(page.getByRole('tab', { selected: true })).toHaveText('Thử thách')
  await expect(page.getByRole('link', { name: 'Tạo thử thách' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Tất cả thử thách' })).toBeVisible()
  await expect(page.getByText(failed)).toHaveCount(0)
})

test('the guest reports the event and the moderator takes it down', async () => {
  await visit(guest.page, eventPath)
  await guest.page.getByRole('button', { name: 'Báo cáo sự kiện này' }).click()
  await guest.page.getByLabel('Lừa đảo').check()
  await guest.page.getByRole('button', { name: 'Gửi báo cáo' }).click()
  await expect(guest.page.getByText('Đã nhận báo cáo')).toBeVisible()

  await visit(host.page, '/admin')
  await expect(host.page.getByRole('heading', { name: new RegExp(TITLE) })).toBeVisible()
  await host.page.getByRole('button', { name: 'Gỡ nội dung' }).click()
  await host.page.getByRole('button', { name: /^Xác nhận/ }).click()
  await expect(host.page.getByText('Không có báo cáo nào đang chờ.')).toBeVisible()

  await visit(guest.page, eventPath)
  await expect(guest.page.getByText('Không tìm thấy sự kiện này.')).toBeVisible()
})

test('the guest downloads their data and deletes their account', async () => {
  await visit(guest.page, '/settings/account')
  const download = guest.page.waitForEvent('download')
  await guest.page.getByRole('link', { name: 'Tải tệp dữ liệu' }).click()
  expect((await download).suggestedFilename()).toMatch(/^ligma-data-.*\.json$/)

  await guest.page.getByRole('button', { name: 'Xoá tài khoản…' }).click()
  const confirm = guest.page.getByRole('button', { name: 'Xoá vĩnh viễn' })
  await expect(confirm).toBeDisabled()
  await guest.page.getByLabel('Nhập email của bạn để xác nhận').fill(GUEST_EMAIL)
  await confirm.click()
  await guest.page.waitForURL((url) => url.pathname === '/')
  await visit(guest.page, '/settings/account')
  await expect(guest.page).toHaveURL(/\/signin/)
})

test('no page raised a script error or broke the content security policy', () => {
  expect([...host.errors, ...guest.errors]).toEqual([])
})
