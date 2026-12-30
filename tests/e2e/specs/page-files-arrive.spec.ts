import { expect, test, type Page } from '@playwright/test'

/**
 * A VPN that switches on, a virtual network card that wakes up: the browser then
 * drops every request that still waits for a connection, also those to this
 * computer. Seen for real while the page was opened again and again: 39 of its
 * scripts did not arrive, and nothing said so. The dropped requests are refused
 * here in the browser, so no real server is touched.
 */

test.use({ viewport: { width: 1366, height: 768 } })
// The page is opened twice in most of these.
test.describe.configure({ timeout: 90_000 })
const OPENED = { timeout: 30_000 }

const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#789"/></svg>'
const strip = (page: Page) => page.locator('#app-error-strip')

/** Refuses the first `times` requests for each of the addresses; the counts are what the browser asked for. */
async function refuse(page: Page, addresses: RegExp, times: number): Promise<Map<string, number>> {
  const asked = new Map<string, number>()
  await page.route(addresses, async (route) => {
    const name = new URL(route.request().url()).pathname
    asked.set(name, (asked.get(name) ?? 0) + 1)
    if (asked.get(name)! <= times) await route.abort('connectionreset')
    else await route.fallback()
  })
  return asked
}

async function countOpenings(page: Page): Promise<() => number> {
  let openings = 0
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) openings += 1 })
  return () => openings
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
})

test('a page that lost some of its scripts opens itself again and is whole', async ({ page }) => {
  const openings = await countOpenings(page)
  await refuse(page, /\/static\/js\/(nav-history|modules\/gallery-toolbar|modules\/catalog-search|dataset\/vocab)\.js/, 1)
  await page.goto('/')
  await expect.poll(openings, OPENED).toBe(2)
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', '1', OPENED)
  await expect(strip(page)).toHaveCount(0)
  await page.waitForTimeout(1500)
  expect(openings(), 'once is enough').toBe(2)
})

/** The stylesheets that work, in the order they count. */
const sheets = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
  .filter((link) => link.sheet !== null).map((link) => new URL(link.href).pathname))

test('a lost stylesheet is put back in its place, and what was begun meanwhile stays', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', '1', OPENED)
  const whole = await sheets(page)
  expect(whole.length).toBeGreaterThan(20)

  const openings = await countOpenings(page)
  await refuse(page, /\/static\/css\/(tokens|image-obfuscate)\.css/, 1)
  await page.goto('/')
  await page.evaluate(() => { (window as any).begun = true })
  await expect.poll(() => sheets(page), OPENED).toEqual(whole)
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', '1', OPENED)
  await page.waitForTimeout(1500)
  expect(openings()).toBe(1)
  expect(await page.evaluate(() => (window as any).begun)).toBe(true)
  await expect(strip(page)).toHaveCount(0)
})

test('a stylesheet that cannot be put back is named after one more try of the whole page', async ({ page }) => {
  const openings = await countOpenings(page)
  await page.route(/\/static\/css\/tokens\.css/, async (route) => {
    if (route.request().resourceType() === 'stylesheet') await route.abort('connectionreset')
    else await route.fallback()
  })
  await page.goto('/')
  await expect(strip(page)).toBeVisible(OPENED)
  await expect(strip(page)).toContainText('tokens.css')
  await page.waitForTimeout(1500)
  expect(openings()).toBe(2)
})

test('a file that never comes is named, and the page does not open itself for ever', async ({ page }) => {
  const openings = await countOpenings(page)
  await refuse(page, /\/static\/js\/modules\/gallery-toolbar\.js/, 99)
  await page.goto('/')
  await expect(strip(page)).toBeVisible(OPENED)
  await expect(strip(page)).toContainText('gallery-toolbar.js')
  await expect(strip(page).getByRole('button', { name: 'Reload' })).toBeVisible()
  await page.waitForTimeout(2500)
  expect(openings()).toBe(1)
})

test('a file that is lost again after the page opened itself is named, not chased', async ({ page }) => {
  const openings = await countOpenings(page)
  // Lost by the page, there for the check, and lost by the page again.
  let asked = 0
  await page.route(/\/static\/js\/modules\/gallery-toolbar\.js/, async (route) => {
    asked += 1
    if (route.request().resourceType() === 'script') await route.abort('connectionreset')
    else await route.fallback()
  })
  await page.goto('/')
  await expect(strip(page)).toBeVisible(OPENED)
  await expect(strip(page)).toContainText('gallery-toolbar.js')
  await page.waitForTimeout(1500)
  expect(openings()).toBe(2)
  expect(asked).toBeGreaterThan(2)
})

test('a list that got no answer is asked for again before it is called failed', async ({ page }) => {
  const images = [1, 2, 3].map((n) => ({ id: 5300 + n, filename: `again-${n}.png`, path: `/mock/again-${n}.png`, width: 64, height: 64 }))
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: PICTURE }))
  await page.route('**/api/images?**', (route) => route.fulfill({ json: { images, total: images.length, has_more: false, next_cursor: null } }))
  const asked = await refuse(page, /\/api\/images\?/, 1)
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item:visible')).toHaveCount(3, OPENED)
  expect(asked.get('/api/images')).toBeGreaterThan(1)
  await expect(page.locator('.toast.error')).toHaveCount(0)
})

/** A picture as many parts of the page make one: it steps aside when its file is gone. */
async function showPicture(page: Page, id: number) {
  await page.evaluate((id) => {
    const img = document.createElement('img')
    img.id = `picture-${id}`
    img.addEventListener('error', () => { img.replaceWith(Object.assign(document.createElement('p'), { id: `gone-${id}`, textContent: 'gone' })) }, { once: true })
    img.src = `/api/image-thumbnail/${id}?size=256`
    document.body.append(img)
  }, id)
}

test('a picture that got no answer is asked for again, one that is gone is called gone', async ({ page }) => {
  await page.route(/\/api\/image-thumbnail\/5401/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: PICTURE }))
  await page.route(/\/api\/image-thumbnail\/5402/, (route) => route.fulfill({ status: 404, json: { detail: 'Image not found' } }))
  // An answer that is no picture must not be asked for without end.
  const broken: string[] = []
  await page.route(/\/api\/image-thumbnail\/5403/, (route) => { broken.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'image/png', body: 'no picture' }) })
  await refuse(page, /\/api\/image-thumbnail\/5401/, 2)
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', '1', OPENED)
  for (const id of [5401, 5402, 5403]) await showPicture(page, id)
  await expect.poll(() => page.evaluate(() => (document.getElementById('picture-5401') as HTMLImageElement | null)?.naturalWidth), OPENED).toBe(64)
  await expect(page.locator('#gone-5402')).toHaveCount(1)
  await expect(page.locator('#gone-5403')).toHaveCount(1)
  await expect(page.locator('#gone-5401')).toHaveCount(0)
  expect(broken.length).toBeLessThanOrEqual(5)
})

/** The program is closed and opened again: until then nothing under /api/ is answered. */
async function stoppable(page: Page) {
  const program = { isStopped: false }
  await page.route('**/api/**', (route) => (program.isStopped ? route.abort('connectionrefused') : route.fallback()))
  return program
}

test('while the program is stopped no picture is called gone; it comes when the program is back', async ({ page }) => {
  await page.route(/\/api\/image-thumbnail\/5404/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: PICTURE }))
  const program = await stoppable(page)
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', '1', OPENED)
  program.isStopped = true
  await showPicture(page, 5404)
  await expect(page.locator('#server-gone-banner')).toBeVisible(OPENED)
  // Longer than all the tries for a picture that only got no answer.
  await page.waitForTimeout(9000)
  await expect(page.locator('#gone-5404')).toHaveCount(0)
  program.isStopped = false
  await expect.poll(() => page.evaluate(() => (document.getElementById('picture-5404') as HTMLImageElement | null)?.naturalWidth), OPENED).toBe(64)
  await expect(page.locator('#server-gone-banner')).toHaveCount(0)
})

test('a picture in the Gallery is not called missing while the program is stopped', async ({ page }) => {
  const images = [1, 2].map((n) => ({ id: 5410 + n, filename: `tile-${n}.png`, path: `/mock/tile-${n}.png`, width: 64, height: 64 }))
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: PICTURE }))
  await page.route('**/api/images?**', (route) => route.fulfill({ json: { images, total: images.length, has_more: false, next_cursor: null } }))
  const program = await stoppable(page)
  await page.goto('/')
  const tile = page.locator('#gallery-grid .gallery-item:visible img').first()
  await expect.poll(() => tile.evaluate((img: HTMLImageElement) => img.naturalWidth), OPENED).toBe(64)
  program.isStopped = true
  await page.clock.install()
  await tile.evaluate((img: HTMLImageElement) => { img.src = '/api/image-thumbnail/5411?size=512&again=1' })
  const words = () => tile.evaluate((img: HTMLImageElement) => decodeURIComponent(img.src).includes('<text'))
  // Its three tries: after 2, 8 and 30 seconds.
  for (const wait of [2100, 8100, 30_100]) { await page.waitForTimeout(400); await page.clock.runFor(wait) }
  await expect(page.locator('#server-gone-banner')).toBeVisible(OPENED)
  expect(await words()).toBe(false)
  program.isStopped = false
  await page.clock.runFor(5100)
  await expect.poll(() => tile.getAttribute('src'), OPENED).toContain('again=1')
  await expect.poll(() => tile.evaluate((img: HTMLImageElement) => img.naturalWidth), OPENED).toBe(64)
})
