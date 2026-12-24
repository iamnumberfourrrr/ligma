import { expect, type Page, test } from '@playwright/test'
import { BASE_URL, DOOR_HOST_EMAIL } from './config'
import { writeCameraVideo } from './fake-camera'
import { eveningIn, type Person, signIn, visit } from './helpers'

/**
 * The host's evening at the door: a guest without an account pays by transfer and
 * uploads the receipt, the host opens it and confirms the money, then scans the guest's
 * ticket with the camera. The camera is a video file of the real ticket's QR code.
 */
test.describe.configure({ mode: 'serial' })

const TITLE = 'Buổi đọc có vé'
let host: Person
let eventPath = ''
let ticketToken = ''

test.afterAll(async () => {
  await host?.context.close()
})

test('a guest without an account pays and uploads a receipt', async ({ browser }) => {
  host = await signIn(browser, DOOR_HOST_EMAIL, 'Chủ Quán')
  const { page } = host
  await visit(page, '/create/event')
  await page.getByLabel('Tên buổi đọc').fill(TITLE)
  const [date, time] = eveningIn(3).split('T')
  await page.getByLabel('Ngày', { exact: true }).fill(date ?? '')
  await page.getByLabel('Bắt đầu', { exact: true }).fill(time ?? '')
  await page.getByLabel('Địa điểm', { exact: true }).fill('Quán sách thử')
  await page.getByLabel('Giá (đ)').first().fill('50000')
  await page.getByLabel('Số tài khoản').fill('0123456789')
  await page.getByLabel('Tên chủ tài khoản (không dấu)').fill('CHU QUAN')
  await page.getByRole('button', { name: 'Đăng buổi đọc' }).click()
  await page.waitForURL(/\/e\/[^/]+\/manage$/)
  eventPath = new URL(page.url()).pathname.replace(/\/manage$/, '')

  const visitor = await browser.newContext()
  const guest = await visitor.newPage()
  await visit(guest, eventPath)
  await guest
    .getByRole('button', { name: /^Đăng ký/ })
    .first()
    .click()
  await guest.getByLabel('Họ tên').fill('Lan Khách')
  await guest.getByLabel('Email').fill('lan@e2e.test')
  await guest.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
  await guest.getByRole('button', { name: 'Tiếp tục thanh toán' }).click()
  // Any picture will do as the receipt; this one is wider than it is tall.
  const receipt = await guest.screenshot({ clip: { x: 0, y: 0, width: 300, height: 150 } })
  await guest
    .locator('input[type=file]')
    .setInputFiles({ name: 'bien-lai.png', mimeType: 'image/png', buffer: receipt })
  await expect(guest.getByText('bien-lai.png')).toBeVisible()
  await guest.getByRole('button', { name: 'Hoàn tất đăng ký' }).click()
  await expect(guest.getByText('Đã gửi biên lai')).toBeVisible()
  const link = await guest
    .getByRole('link', { name: 'Mở liên kết vé của bạn' })
    .getAttribute('href')
  ticketToken = link?.split('/').at(-1) ?? ''
  expect(ticketToken).toMatch(/^[0-9a-z]{16,64}$/)
  await visitor.close()
})

test('the host sees the receipt, opens it full size and confirms it', async ({ request }) => {
  const { page } = host
  await visit(page, `${eventPath}/manage?tab=guests`)
  await page.getByRole('button', { name: 'Biên lai', exact: true }).click()
  const image = page.getByRole('img', { name: 'Ảnh biên lai chuyển khoản của Lan Khách' })
  await expect(image).toBeVisible()
  expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(300)

  const opened = page.waitForEvent('popup')
  await image.click()
  const full = await opened
  await full.waitForLoadState()
  await expect(full.locator('img')).toBeVisible()
  expect(await full.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(300)
  // The address alone is not enough: a receipt shows bank details.
  expect((await request.get(full.url())).status()).toBe(404)
  await full.close()

  await page.getByRole('button', { name: 'Xác nhận đã nhận tiền' }).click()
  await expect(page.getByText('Đã thanh toán')).toBeVisible()
})

test('the camera reads the ticket and checks the guest in once', async ({ playwright }, info) => {
  const video = info.outputPath('camera.y4m')
  writeCameraVideo(video, ticketToken)
  const browser = await playwright.chromium.launch({
    ...info.project.use.launchOptions,
    // The full browser: the smaller headless one has no camera support at all.
    channel: 'chromium',
    args: ['--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`],
  })
  const open = async (permissions: string[]): Promise<Page> => {
    const context = await browser.newContext({
      baseURL: BASE_URL,
      locale: 'vi-VN',
      viewport: { width: 390, height: 844 },
      storageState: await host.context.storageState(),
      permissions,
    })
    const page = await context.newPage()
    await visit(page, `${eventPath}/manage?tab=checkin`)
    await page.getByRole('button', { name: 'Quét vé' }).click()
    return page
  }
  try {
    // Camera refused: the host is told, and can still type the code under the QR.
    const refused = await open([])
    await expect(refused.getByText(/Camera đang bị chặn/)).toBeVisible()
    await expect(refused.getByLabel('Mã vé')).toBeEditable()

    const page = await open(['camera'])
    const card = page.locator('#scanres')
    await expect(card.getByText('Lan Khách')).toBeVisible({ timeout: 15_000 })
    await expect(page.locator('.ckp')).toContainText('1/1')
    // The ticket is still in front of the lens: it must not turn into "already checked in".
    await page.waitForTimeout(6000)
    await expect(card.getByText(/đã check-in lúc/)).toHaveCount(0)

    await page.getByRole('button', { name: 'Dừng quét' }).click()
    await expect(page.locator('.scan video')).toHaveCount(0)
    await page.getByLabel('Mã vé').fill(`LG-${ticketToken.slice(0, 6)}`)
    await page.getByRole('button', { name: 'Check-in', exact: true }).click()
    await expect(card.getByText(/đã check-in lúc/)).toBeVisible()
  } finally {
    await browser.close()
  }
})

test('no door page raised a script error or broke the content security policy', () => {
  expect(host.errors).toEqual([])
})
