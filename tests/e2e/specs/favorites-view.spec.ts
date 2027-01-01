import { expect, test, type Page } from '../fixtures/click-ledger'
import { cleanupImages, seedImages } from '../fixtures/seed-images'

/**
 * What a first-time user stumbled over (2026-12-24): after taking a heart back
 * on the page of the favorites the numbers disagreed with each other, the daily
 * line counted the picture as one more favorite, and a double click on a
 * thumbnail opened the picture and closed it again.
 */

test.use({ viewport: { width: 1440, height: 900 } })
test.describe.configure({ mode: 'serial' })

const PREFIX = 'favview-'
const DIR = 'favorites-view'

test.beforeAll(() => {
  seedImages({ prefix: PREFIX, token: 'favviewtoken', count: 4, dir: DIR })
})

test.afterAll(() => {
  cleanupImages(PREFIX, [DIR])
})

async function open(page: Page): Promise<number[]> {
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.setItem('aurora-entry-skip', '1')
  })
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item[data-id]').first()).toBeVisible({ timeout: 20_000 })
  const listed = await (await page.request.get('/api/images?limit=50&search=favviewtoken')).json()
  return listed.images.map((image: { id: number }) => image.id)
}

const setFavorite = (page: Page, id: number, isOn: boolean) => page.request.post('/api/collections/favorites', { data: { image_id: id, favorited: isOn } })
const tile = (page: Page, id: number) => page.locator(`#gallery-grid .gallery-item[data-id="${id}"]`)

test('a heart taken back on the page of the favorites: the picture fades, and every number follows', async ({ page }) => {
  const ids = await open(page)
  // Hearts another spec left behind would be counted along.
  const { image_ids: others } = await (await page.request.get('/api/collections/favorites/ids')).json()
  for (const id of others) await setFavorite(page, id, false)
  for (const id of ids.slice(0, 3)) expect((await setFavorite(page, id, true)).ok()).toBe(true)
  await page.reload()
  await page.locator('#collections-list .collection-row').first().click()
  await expect(page.locator('#gallery-grid .gallery-item[data-id]')).toHaveCount(3)
  await expect(page.locator('#image-count')).toContainText(/^3 /)
  await expect(page.locator('#count-all')).toHaveText('3')

  await tile(page, ids[0]).hover()
  await tile(page, ids[0]).locator('.gallery-item-fav').click()

  await expect(page.locator('#image-count')).toContainText(/^2 /)
  await expect(page.locator('#count-all')).toHaveText('2')
  await expect(tile(page, ids[0]).locator('img').first()).toHaveCSS('opacity', '0.35')
  await expect(tile(page, ids[1]).locator('img').first()).toHaveCSS('opacity', '1')
  // Nothing was made a favorite today with a click, so the daily line has nothing to say.
  await expect(page.locator('#gallery-comfort-ribbon')).toBeHidden()

  // One more click brings it back.
  await tile(page, ids[0]).locator('.gallery-item-fav').click()
  await expect(page.locator('#image-count')).toContainText(/^3 /)
  await expect(page.locator('#count-all')).toHaveText('3')
  await expect(tile(page, ids[0]).locator('img').first()).toHaveCSS('opacity', '1')
  for (const id of ids) await setFavorite(page, id, false)
})

test('the daily line counts what became a favorite and forgets one taken back', async ({ page }) => {
  const ids = await open(page)
  const favorites = () => page.evaluate(() => (window as any).GalleryComfort._read().day.favorites)
  const press = async (id: number) => {
    await tile(page, id).hover()
    await tile(page, id).locator('.gallery-item-fav').click()
  }
  await press(ids[0])
  await expect.poll(favorites).toBe(1)
  await press(ids[1])
  await expect.poll(favorites).toBe(2)
  await press(ids[0])
  await expect.poll(favorites).toBe(1)
  await press(ids[1])
  await expect.poll(favorites).toBe(0)
})

test('a double click on a thumbnail opens the picture and leaves it open', async ({ page }) => {
  const ids = await open(page)
  // The second click comes when the window is already there, as with a fast disk.
  await tile(page, ids[2]).click()
  await expect(page.locator('#image-modal.visible')).toBeVisible()
  await page.mouse.down({ clickCount: 2 })
  await page.mouse.up({ clickCount: 2 })
  await page.waitForTimeout(400)
  await expect(page.locator('#image-modal.visible')).toBeVisible()

  // A single click beside it still closes it.
  await page.mouse.click(4, 450)
  await expect(page.locator('#image-modal.visible')).toHaveCount(0)
})

test('a heart given while the favorites are being read stays', async ({ page }) => {
  const ids = await open(page)
  await page.waitForLoadState('networkidle')
  let asked = 0
  let letGo = () => {}
  const held = new Promise<void>((resolve) => { letGo = resolve })
  await page.route('**/api/collections/favorites/ids', async (route) => {
    const response = await route.fetch()
    // Counted once the answer is there: the first one is from before the click.
    if ((asked += 1) === 1) await held
    await route.fulfill({ response })
  })
  // An import reads them again every few seconds; its answer is from before the click.
  const reading = page.evaluate(async () => { await (window as any).App.recountLibrary() })
  await expect.poll(() => asked).toBe(1)
  const given = page.waitForResponse((answer) => answer.url().endsWith('/api/collections/favorites') && answer.request().method() === 'POST')
  await tile(page, ids[1]).hover()
  await tile(page, ids[1]).locator('.gallery-item-fav').click()
  await given
  letGo()
  await reading
  await expect(tile(page, ids[1]).locator('.gallery-item-fav')).toHaveClass(/is-favorited/)
  await setFavorite(page, ids[1], false)
})

test('the numbers of the library follow an import, at most once every few seconds', async ({ page }) => {
  await open(page)
  await page.waitForLoadState('networkidle')
  let stats = 0
  page.on('request', (request) => { if (request.url().includes('/api/stats')) stats += 1 })
  await page.evaluate(async () => {
    const count = (window as any).countLibraryDuringImport
    await Promise.all([count(), count()])
    await count()
  })
  expect(stats).toBe(1)
})

// Last: a page that opens after an import still follows it.
test('a favorite whose file is imported again has its heart at once', async ({ page }) => {
  const ids = await open(page)
  await setFavorite(page, ids[0], true)
  await page.reload()
  await expect(tile(page, ids[0]).locator('.gallery-item-fav')).toHaveClass(/is-favorited/)
  const { path } = await (await page.request.get(`/api/images/${ids[0]}`)).json().then((answer) => answer.image ?? answer)
  await page.request.post('/api/images/remove-selected', { data: { image_ids: [ids[0]] } })
  const readAgain = () => page.evaluate(() => (window as any).App.readLibraryAgain())
  await readAgain()
  await expect(tile(page, ids[0])).toHaveCount(0)

  // The same file under another id: a favorite is remembered by where its file lies.
  const folder = path.replace(/[\\/][^\\/]+$/, '')
  expect((await page.request.post('/api/scan', { data: { folder_path: folder } })).ok()).toBe(true)
  const idNow = async () => {
    const listed = await (await page.request.get('/api/images?limit=200')).json()
    return listed.images.find((image: { path: string }) => image.path === path)?.id ?? null
  }
  await expect.poll(idNow, { timeout: 20_000 }).not.toBeNull()
  const again = await idNow()
  await readAgain()
  await expect(tile(page, again).locator('.gallery-item-fav')).toHaveClass(/is-favorited/)
  await setFavorite(page, again, false)
})
