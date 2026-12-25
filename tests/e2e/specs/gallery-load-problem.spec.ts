import { expect, test, type Page } from '@playwright/test'

/**
 * A search whose pictures do not load. The page used to put the pictures of the
 * search before back under the new words, so they looked like what it found.
 * Now it says in their place that nothing was loaded and why, and offers to try
 * again; when the program answers again the pictures come by themselves.
 * Reading the SAME results once more (a refresh) still keeps the pictures on
 * the page: gallery-core-pins.spec.ts.
 */

test.use({ viewport: { width: 1366, height: 768 } })

const MOCK_IMAGE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#789"/></svg>'
const pictures = [5201, 5202, 5203, 5204].map((id) => ({
  id, filename: `problem-${id}.png`, path: `/mock/problem-${id}.png`, width: 64, height: 64, generator: 'nai',
}))
const FOUND: Record<string, number> = { fox: 2, owl: 1 }

const cards = (page: Page) => page.locator('#gallery-grid .gallery-item')
const card = (page: Page) => page.locator('#gallery-empty-state')
const reason = (page: Page) => card(page).locator('p').first()
const retry = (page: Page) => page.locator('#empty-state-retry-btn')

/** The Gallery with four pictures; "fox" finds two of them, "owl" one. */
async function gallery(page: Page, start: { listFails?: string } = {}) {
  const server = { down: false, listFails: start.listFails ?? '', lists: 0 }
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MOCK_IMAGE_SVG }))
  await page.route('**/api/images/closest', (route) => route.fulfill({
    json: { images: [], image_ids: [], complete: 0, complete_by_generator: {}, words: [], left_out: 0 },
  }))
  await page.route('**/api/images?**', async (route) => {
    server.lists += 1
    if (server.listFails) {
      await route.fulfill({ status: 503, json: { detail: server.listFails } })
      return
    }
    const words = new URL(route.request().url()).searchParams.get('search') ?? ''
    const images = pictures.slice(0, FOUND[words] ?? pictures.length)
    await route.fulfill({ json: { images, total: images.length, has_more: false, next_cursor: null } })
  })
  // Registered last, so it answers first: a stopped program refuses everything.
  await page.route('**/api/**', async (route) => {
    if (server.down) await route.abort('connectionrefused')
    else await route.fallback()
  })
  await page.addInitScript(() => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
  await page.goto('/')
  return server
}

async function search(page: Page, words: string) {
  await page.locator('#gallery-search-input').fill(words)
  await page.locator('#gallery-search-input').press('Enter')
}

test('another search that cannot be loaded says so, and never shows the pictures of the one before', async ({ page }) => {
  const server = await gallery(page)
  await search(page, 'fox')
  await expect(cards(page)).toHaveCount(2)

  server.down = true
  await search(page, 'owl')
  await expect(card(page).locator('h3')).toHaveText('Failed to load images')
  await expect(reason(page)).toHaveText('The program is not answering')
  await expect(cards(page)).toHaveCount(0)
  await expect(page.locator('#image-count')).toHaveText('Not loaded')
  await expect(retry(page)).toHaveText('Try again')
  await expect(retry(page)).toBeInViewport({ ratio: 1 })
  // Nothing here is about an empty library or about filters that find nothing.
  for (const other of ['#empty-state-scan-btn', '#empty-state-clear-filters-btn', '#empty-state-describe-btn', '.onboarding-steps', '.onboarding-tip']) {
    await expect(card(page).locator(other)).toBeHidden()
  }
  // Said once: the card is there, so no message pops up about the same thing.
  await expect(page.locator('.toast').filter({ hasText: 'Failed to load images' })).toHaveCount(0)
  await expect(page.locator('#gallery-closest')).toBeHidden()

  // Nothing is there to select.
  await page.locator('#btn-toggle-select').click()
  await expect(page.locator('#btn-select-all')).toBeDisabled()
  await page.locator('#btn-toggle-select').click()

  // The card follows the language.
  await page.evaluate(() => (window as any).I18n.setLang('zh-CN'))
  await expect(card(page).locator('h3')).toHaveText('加载图片失败')
  await expect(reason(page)).toHaveText('程序没有响应')
  await expect(retry(page)).toHaveText('再试一次')
  await expect(page.locator('#image-count')).toHaveText('未加载')
  await page.evaluate(() => (window as any).I18n.setLang('en'))

  server.down = false
  await retry(page).click()
  await expect(cards(page)).toHaveCount(1)
  await expect(card(page)).toBeHidden()
  await expect(page.locator('#gallery-search-input')).toHaveValue('owl')

  // What an empty search looks like is not touched by it.
  FOUND.nothing = 0
  await search(page, 'nothing')
  await expect(card(page).locator('h3')).toHaveText('No images match your filters')
  await expect(retry(page)).toBeHidden()
  await expect(page.locator('#empty-state-clear-filters-btn')).toBeVisible()
})

test('the pictures come by themselves when the program answers again', async ({ page }) => {
  const server = await gallery(page)
  await expect(cards(page)).toHaveCount(4)
  server.down = true
  await search(page, 'fox')
  await expect(card(page).locator('h3')).toHaveText('Failed to load images')
  await expect(page.locator('#server-gone-banner')).toBeVisible()

  server.down = false
  await page.locator('#btn-server-retry').click()
  await expect(page.locator('#server-gone-banner')).toHaveCount(0)
  await expect(cards(page)).toHaveCount(2)
  await expect(card(page)).toBeHidden()
})

test('left and opened again, the Gallery asks once more', async ({ page }) => {
  const server = await gallery(page)
  await expect(cards(page)).toHaveCount(4)
  server.listFails = 'the disk is asleep'
  await search(page, 'fox')
  await expect(reason(page)).toHaveText('the disk is asleep')

  await page.evaluate(() => (window as any).App.switchView('reader'))
  server.listFails = ''
  await page.evaluate(() => (window as any).App.switchView('gallery'))
  await expect(cards(page)).toHaveCount(2)
})

test('a first load that fails is not an empty library', async ({ page }) => {
  const server = await gallery(page, { listFails: 'the disk is asleep / 硬盘还没有转起来' })
  await expect(card(page).locator('h3')).toHaveText('Failed to load images')
  // A sentence sent in both languages is shown in the one the page has.
  await expect(reason(page)).toHaveText('the disk is asleep')
  await expect(page.locator('#empty-state-scan-btn')).toBeHidden()
  await expect(card(page).locator('.onboarding-steps')).toBeHidden()
  // The search box and the tabs stay: this is no empty library.
  await expect(page.locator('#gallery-search-input')).toBeVisible()

  server.listFails = ''
  await retry(page).click()
  await expect(cards(page)).toHaveCount(4)
})

test('a stopped program is said in words, wherever its answer was missed', async ({ page }) => {
  const server = await gallery(page)
  await expect(cards(page)).toHaveCount(4)
  server.down = true
  const missed = await page.evaluate(async () => {
    const message = (error: Error) => ({ name: error.name, text: error.message })
    const asked = await fetch('/api/anything').then(() => null, message)
    const stop = new AbortController()
    const given = fetch('/api/anything', { signal: stop.signal }).then(() => null, message)
    stop.abort()
    ;(window as any).I18n.setLang('zh-CN')
    const chinese = await (window as any).App.API.get('/api/anything').then(() => null, message)
    ;(window as any).I18n.setLang('en')
    return { asked, given: await given, chinese }
  })
  expect(missed.asked).toEqual({ name: 'TypeError', text: 'The program is not answering' })
  expect(missed.given?.name).toBe('AbortError')
  expect(missed.chinese?.text).toBe('程序没有响应')

  // Things that show the error's own words: none of them says "Failed to fetch".
  await search(page, 'fox')
  await page.locator('#btn-refresh-folders').click()
  await cards(page).first().click({ timeout: 1000 }).catch(() => undefined)
  await page.evaluate(() => (window as any).GalleryPin.open([5201, 5202]).catch(() => undefined))
  await expect(page.locator('#server-gone-banner')).toBeVisible()
  expect(await page.evaluate(() => document.body.innerText)).not.toMatch(/failed to fetch|networkerror/i)
})

test('a picture whose file is on its way shows a plain tile, and comes by itself', async ({ page }) => {
  await page.clock.install()
  const missing = { 5202: true, 5203: true }
  await gallery(page)
  // Registered after the pictures of the page, so it answers first.
  await page.route(/\/api\/image-thumbnail\/520[23]/, async (route) => {
    const id = Number(new URL(route.request().url()).pathname.split('/').pop()) as 5202 | 5203
    if (missing[id]) await route.fulfill({ status: 404, json: { detail: 'Image file not found on disk' } })
    else await route.fallback()
  })
  await page.reload()
  const picture = (id: number) => page.locator(`#gallery-grid .gallery-item[data-id="${id}"] img`)
  const words = async (id: number) => decodeURIComponent((await picture(id).getAttribute('src')) ?? '')
  await expect(picture(5202)).toHaveAttribute('src', /^data:image\/svg/)
  await expect(picture(5203)).toHaveAttribute('src', /^data:image\/svg/)
  expect(await words(5202)).not.toContain('<text')

  // The move of this one is over; the other file is really gone.
  missing[5202] = false
  await page.clock.fastForward(2500)
  await expect(picture(5202)).toHaveAttribute('src', /image-thumbnail\/5202/)
  await expect.poll(async () => {
    await page.clock.fastForward(31_000)
    return words(5203)
  }).toContain('No preview')
  await expect(picture(5202)).toHaveAttribute('src', /image-thumbnail\/5202/)
})
