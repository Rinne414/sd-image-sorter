import { expect, test, type Page } from '../fixtures/click-ledger'

/**
 * The large view of videos the browser cannot play: the answers about one video never land on the next.
 * No real video: the two answers of the program are given by hand, late or early, as the test needs them.
 */

const FIRST = 900001
const SECOND = 900002
const note = (page: Page) => page.locator('#modal-video-note')
const show = (page: Page, id: number) => page.evaluate((imageId) => {
  document.getElementById('image-modal')!.classList.add('visible')
  ;(window as any).VideoViewer.show({ media_type: 'video', video_codec: 'prores', filename: `${imageId}.mov` }, imageId)
}, id)

test.beforeEach(async ({ page }) => {
  await page.route('**/api/video-support', (route) => route.fulfill({ json: { available: true, videos: 0, pending: 0 } }))
  await page.goto('/')
  await page.waitForSelector('html[data-app-ready="1"]')
})
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }) })

test('what is learned late about one video is not said about the next', async ({ page }) => {
  let answerFirst: (status: number) => void = () => {}
  const isAnswered = new Promise<number>((resolve) => { answerFirst = resolve })
  await page.route('**/api/videos/*/playback', (route) => route.fulfill({
    json: { plays_in_browser: false, tools_available: true, fps: route.request().url().includes(String(FIRST)) ? 12 : 30, converted: { status: 'running', progress: 0.4 } },
  }))
  await page.route('**/api/videos/*/converted', async (route) => {
    if (!route.request().url().includes(String(FIRST))) return route.fulfill({ json: { status: 'running', progress: 0.4 } })
    return route.fulfill({ status: await isAnswered, json: { detail: 'the first one failed' } })
  })
  const asked = page.waitForRequest(`**/api/videos/${FIRST}/converted`)
  await show(page, FIRST)
  await asked
  await show(page, SECOND)
  await expect(note(page)).toContainText('40%')
  const failed = page.waitForResponse(`**/api/videos/${FIRST}/converted`)
  answerFirst(500)
  await failed
  await page.waitForTimeout(150)
  await expect(note(page)).toContainText('40%')
  expect(await page.evaluate(() => (window as any).VideoViewer.info.fps)).toBe(30)
})

test('one video asks for its preview once, whatever says first that it cannot be played', async ({ page }) => {
  let asked = 0
  await page.route('**/api/videos/*/playback', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400))
    await route.fulfill({ json: { plays_in_browser: false, tools_available: true, converted: { status: 'running', progress: 0.1 } } })
  })
  await page.route('**/api/videos/*/converted', (route) => { asked += 1; return route.fulfill({ json: { status: 'running', progress: 0.1 } }) })
  const learned = page.waitForResponse(`**/api/videos/${FIRST}/playback`)
  await show(page, FIRST)
  await page.evaluate(() => (window as any).VideoViewer._onPlaybackFailed())
  await learned
  await expect(note(page)).toContainText('10%')
  await page.waitForTimeout(200)
  expect(asked).toBe(1)
})
