import { expect, test, type Page } from '../fixtures/click-ledger'

/**
 * The picture viewer's "Color Distribution": always the colors of the picture
 * on show. Going on, the picture before stays in sight until the next one is
 * loaded, and its colors used to stay for good.
 */

const FILLS: Record<number, string> = { 7001: '#c81e1e', 7002: '#1e46c8' }

async function mockTwo(page: Page, waitMs: number) {
  const images = Object.keys(FILLS).map(Number).map((id) => ({
    id, filename: `flat-${id}.png`, path: `/mock/flat-${id}.png`, prompt: 'a flat color', generator: 'comfyui', width: 64, height: 64,
  }))
  await page.route(/\/api\/image-(thumbnail|file)\/(\d+)/, async (route) => {
    const id = Number(route.request().url().match(/image-(?:thumbnail|file)\/(\d+)/)?.[1])
    if (id === 7002 && route.request().url().includes('image-file')) await new Promise((resolve) => setTimeout(resolve, waitMs))
    await route.fulfill({
      status: 200, contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${FILLS[id]}"/></svg>`,
    })
  })
  await page.route('**/api/images**', async (route) => {
    const url = new URL(route.request().url())
    const one = url.pathname.match(/^\/api\/images\/(\d+)$/)
    if (one) await route.fulfill({ json: { image: images.find((image) => image.id === Number(one[1])), tags: [] } })
    else if (url.pathname.endsWith('/changes')) await route.fulfill({ json: { before: null, comparable: false } })
    else if (url.pathname === '/api/images') await route.fulfill({ json: { images, total: 2, has_more: false, next_cursor: null } })
    else if (url.pathname === '/api/images/missing-summary') await route.fulfill({ json: { total: 0, clearable_total: 0, groups: [] } })
    else await route.continue()
  })
}

test('the next picture shows its own colors, also when it takes a while to load', async ({ page }) => {
  await mockTwo(page, 900)
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()

  const palette = page.locator('#modal-color-palette')
  await page.evaluate(() => (window as any).Gallery.openPreview(7001))
  await expect(palette).toContainText(FILLS[7001], { ignoreCase: true })

  await page.evaluate(() => (window as any).Gallery.openPreview(7002))
  await expect(palette).toContainText(FILLS[7002], { ignoreCase: true })
  await expect(palette).not.toContainText(FILLS[7001], { ignoreCase: true })
})
