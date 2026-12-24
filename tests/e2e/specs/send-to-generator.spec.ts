import { expect, test, type Page } from '@playwright/test'

/**
 * The small window that sends a picture back to its generator: the generator that made the picture stands first,
 * what cannot be done is said in a line instead of a grey button, and its keys do nothing to the Gallery behind it.
 */

test.use({ viewport: { width: 1366, height: 768 } })

const MOCK_IMAGE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#789"/></svg>'
const RECIPE = {
  has_prompt: true, metadata_source: 'file', source_format: 'sd', webui_is_original: true, webui_text: 'a red boat\nSteps: 20', webui_settings_line: 'Steps: 20',
  nai_text: 'a red boat', comfyui: { has_api_prompt: false, has_workflow: false }, comfyui_url: 'http://127.0.0.1:8188',
}

/** The Gallery with a search in it, and the window open for its first picture. */
async function openWindow(page: Page, recipe: object) {
  const images = [1, 2].map((n) => ({ id: 5400 + n, filename: `boat-${n}.png`, path: `/mock/boat-${n}.png`, width: 64, height: 64 }))
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MOCK_IMAGE_SVG }))
  await page.route('**/api/images**', async (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/api/images') await route.fulfill({ json: { images, total: images.length, has_more: false, next_cursor: null } })
    else if (pathname.endsWith('/generator-recipe')) await route.fulfill({ json: recipe })
    else if (pathname === '/api/images/5401') await route.fulfill({ json: { image: images[0] } })
    else await route.fallback()
  })
  await page.addInitScript(() => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.appReady)).toBe('1')
  await page.locator('#gallery-search-input').fill('boat')
  await page.locator('#gallery-search-input').press('Enter')
  await expect.poll(() => page.evaluate(() => (window as any).App.AppState.filters.search)).toBe('boat')
  await page.locator('#gallery-grid .gallery-item').first().click({ button: 'right' })
  await page.locator('.gallery-context-menu').getByText('Send to generator…', { exact: true }).click()
  await expect(page.locator('#send-to-generator-panel .stg-row').first()).toBeVisible()
}

const rows = (page: Page) => page.locator('#send-to-generator-panel .stg-row-label')

test('a picture made in ComfyUI offers to run it again first, the copies come after it', async ({ page }) => {
  await openWindow(page, { ...RECIPE, comfyui: { has_api_prompt: true, has_workflow: false } })
  await expect(rows(page)).toHaveText(['Run again', 'ComfyUI', 'WebUI / Forge', 'NovelAI'])
  // Without the workflow there is nothing to paste onto the canvas: a line says what works, no grey button.
  await expect(page.locator('#stg-copy-workflow')).toHaveCount(0)
  await expect(page.locator('#stg-save-workflow')).toBeEnabled()
  await expect(page.locator('#send-to-generator-panel')).toContainText('keeps only the run recipe')
})

test('a picture without a prompt says so once, and nothing in the window is greyed out', async ({ page }) => {
  await openWindow(page, { ...RECIPE, has_prompt: false, webui_text: '', nai_text: '' })
  await expect(rows(page)).toHaveText(['WebUI / NovelAI', 'ComfyUI'])
  await expect(page.locator('#send-to-generator-panel')).toContainText('no prompt to copy')
  await expect(page.locator('#send-to-generator-panel button')).toHaveCount(0)
})

test('Escape closes the window and leaves the search, and a view letter does nothing behind it', async ({ page }) => {
  await openWindow(page, RECIPE)
  const mode = () => page.evaluate(() => (window as any).App.AppState.viewMode)
  const before = await mode()
  await page.keyboard.press(before === 'large' ? 'g' : 'l')
  expect(await mode()).toBe(before)
  await page.keyboard.press('Escape')
  await expect(page.locator('#send-to-generator-panel')).toHaveCount(0)
  await expect(page.locator('#gallery-search-input')).toHaveValue('boat')
  expect(await page.evaluate(() => (window as any).App.AppState.filters.search)).toBe('boat')
})
