import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page } from '../fixtures/click-ledger'
import { createTestImage } from '../fixtures/test-helpers'
import { scanAndWait } from '../fixtures/scan-wait'

/**
 * What could not be read is not empty (2026-12-31). With a slow or failing
 * answer the program told people with a full library "The library is empty",
 * "No folders yet. Scan one", "No collections yet" and "No images in the
 * library yet". A list says now that it is being read, or that it could not be
 * read and offers another try; "empty" is said only by the server's own answer.
 */

const fixtureDir = path.join(__dirname, '..', '..', '..', '.tmp', 'manual-test', 'not-read-is-not-empty')
const BROKEN = { status: 500, json: { error: 'Internal server error', type: 'InternalServerError', status_code: 500 } }

test.beforeAll(async ({ request }) => {
  fs.mkdirSync(fixtureDir, { recursive: true })
  await createTestImage(fixtureDir, 'not-read-1.png', { generator: 'webui', prompt: 'notreadprobe, tree', color: 'green' })
  await scanAndWait(request, fixtureDir)
})

/** Answers for this address: held back, broken, or the real ones. */
async function control(page: Page, pathname: string, first: 'late' | 'broken') {
  let mode: 'late' | 'broken' | 'real' = first
  let letGo = () => {}
  const released = new Promise<void>((resolve) => { letGo = resolve })
  await page.route((url) => url.pathname === pathname, async (route) => {
    if (mode === 'late') await released
    if (mode === 'broken') return route.fulfill(BROKEN)
    await route.continue().catch(() => {})
  })
  return { answer: () => { mode = 'real'; letGo() } }
}

async function open(page: Page, { withHome = false } = {}) {
  await page.addInitScript((isHome) => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    if (isHome) localStorage.removeItem('aurora-entry-skip')
    else localStorage.setItem('sd-sorter-entry-skip-session', '1')
  }, withHome)
  await page.goto('/', { waitUntil: 'domcontentloaded' })
}

const LISTS = [
  { name: 'folders', address: '/api/folders', box: '#folder-tree', empty: 'No folders yet', failed: 'The folders could not be read.', row: '.folder-row-open' },
  { name: 'collections', address: '/api/collections', box: '#collections-list', empty: 'No collections yet', failed: 'The collections could not be read.', row: '.collection-row' },
]

/** The list belongs to the library that is open; `id` is opened and the list asked for. */
const openLibrary = (page: Page, tree: string, id: string) => page.evaluate(async ({ tree, id }) => {
  const w = window as any
  w.LibraryWorkspace.getCurrentLibraryId = () => id
  await w[tree].refresh()
}, { tree, id })

for (const { name, tree, address, box, answer, own } of [
  { name: 'folders', tree: 'FolderTreeUI', address: '**/api/folders', box: '#folder-tree', answer: { folders: ['D:/first/rain'], counts: { 'D:/first/rain': 3 } }, own: 'rain' },
  { name: 'collections', tree: 'CollectionsUI', address: '**/api/collections', box: '#collections-list', answer: { collections: [{ id: 5, name: 'Umbrellas', slug: 'umbrellas', item_count: 3 }] }, own: 'Umbrellas' },
]) {
  test(`${name}: what could not be read in one library is not said in the next one`, async ({ page }) => {
    const server = { isBroken: false }
    await page.route(address, (route) => (server.isBroken ? route.fulfill({ status: 500, json: { error: 'Internal server error' } }) : route.fulfill({ json: answer })))
    await open(page)
    const list = page.locator(box)
    await openLibrary(page, tree, 'first')
    await expect(list).toContainText(own)

    server.isBroken = true
    await openLibrary(page, tree, 'second')
    await expect(list).toContainText('could not be read')
    await expect(list).not.toContainText(own)

    // Back in the first one, still without an answer: never "none yet", and its own rows when they are known.
    await openLibrary(page, tree, 'first')
    await expect(list).not.toContainText('No folders yet')
    await expect(list).not.toContainText('No collections yet')
    if (tree === 'FolderTreeUI') {
      await expect(list).toContainText(own)
      await expect(list).not.toContainText('could not be read')
    }

    // Left again while the second one is still being read.
    server.isBroken = false
    await openLibrary(page, tree, 'first')
    await expect(list).toContainText(own)
    await page.unroute(address)
    let release = () => {}
    const held = new Promise<void>((resolve) => { release = resolve })
    await page.route(address, async (route) => { await held; await route.fulfill({ status: 500, json: { error: 'Internal server error' } }).catch(() => {}) })
    await page.evaluate(({ tree }) => {
      const w = window as any
      w.LibraryWorkspace.getCurrentLibraryId = () => 'second'
      void w[tree].refresh()
      w.LibraryWorkspace.getCurrentLibraryId = () => 'first'
      void w[tree].refresh()
    }, { tree })
    await expect(list).toContainText(own)
    await expect(list).not.toContainText('Loading')
    release()
  })
}

test('the folder that was open in one library is not named under the list of another', async ({ page }) => {
  await page.route('**/api/folders', (route) => route.fulfill({ json: { folders: ['D:/first/rain'], counts: { 'D:/first/rain': 3 } } }))
  await open(page)
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', '1')
  await page.evaluate(() => { (window as any).App.AppState.filters.folder = 'D:/first/rain' })
  await openLibrary(page, 'FolderTreeUI', 'first')
  await expect(page.locator('#folder-tree-browsing')).toBeVisible()
  await page.unroute('**/api/folders')
  await page.route('**/api/folders', (route) => route.fulfill({ status: 500, json: { error: 'Internal server error' } }))
  await openLibrary(page, 'FolderTreeUI', 'second')
  await expect(page.locator('#folder-tree')).toContainText('could not be read')
  await expect(page.locator('#folder-tree-browsing')).toHaveCount(0)
})

test('the folders of pictures whose drive is away are not called "none yet"', async ({ page }) => {
  await page.route('**/api/folders', (route) => route.fulfill({ json: { folders: [], counts: {}, all_missing: true } }))
  await open(page)
  const box = page.locator('#folder-tree')
  await expect(box).toContainText('cannot be found')
  await expect(box).not.toContainText('No folders yet')
  await page.evaluate(() => (window as any).I18n.setLang('zh-CN'))
  await expect(box).toContainText('找不到')
})

test('an error inside the program is said in plain words, with one full stop', async ({ page }) => {
  await open(page)
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', '1')
  const said = await page.evaluate(() => {
    const w = window as any
    return w.refusedAnswer({ status: 500 }, { error: 'Internal server error', type: 'InternalServerError', status_code: 500 }).message
  })
  expect(said).toBe('Something went wrong inside the program. Please try again.')

  // Nothing caught it: the line over the page takes the same sentence into its own.
  await page.evaluate((message) => { setTimeout(() => { throw new Error(message) }, 0) }, said)
  const strip = page.locator('#app-error-strip')
  await expect(strip).toContainText('Please try again. Reloading usually fixes it')
  await page.evaluate(() => (window as any).I18n.setLang('zh-CN'))
  await page.waitForTimeout(5200) // it is not said again sooner
  await page.evaluate(() => { setTimeout(() => { throw new Error('程序内部出错了，请再试一次。') }, 0) })
  await expect(strip).toContainText('请再试一次。重新载入')
})

for (const { name, address, box, empty, failed, row } of LISTS) {
  test(`the ${name} of the sidebar are being read, not missing, while the answer is on its way`, async ({ page }) => {
    const server = await control(page, address, 'late')
    await open(page)
    await expect(page.locator(box)).toContainText('Loading')
    await expect(page.locator(box)).not.toContainText(empty)

    server.answer()
    await expect(page.locator(`${box} ${row}`).first()).toBeAttached()
  })

  test(`the ${name} of the sidebar say that they could not be read and can be tried again`, async ({ page }) => {
    const server = await control(page, address, 'broken')
    await open(page)
    await expect(page.locator(box)).toContainText(failed)
    await expect(page.locator(box)).not.toContainText(empty)

    server.answer()
    await page.locator(box).getByRole('button', { name: 'Retry' }).click()
    await expect(page.locator(`${box} ${row}`).first()).toBeAttached()
    await expect(page.locator(box)).not.toContainText(failed)
  })
}

test('Home does not call the library empty when its covers could not be read, and asks again the next time', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('aurora-entry-hero-mode', 'slideshow'))
  const server = await control(page, '/api/entry/hero-pool', 'broken')
  await open(page, { withHome: true })
  await expect(page.locator('#entry-hero-credit')).toHaveText('The cover pictures could not be read')

  server.answer()
  await page.locator('#entry-hero-mode-switch .hero-mode-btn[data-mode="film"]').click()
  await expect(page.locator('#entry-hero-credit')).toHaveText(/^Film strips · \d+ images?$/)
})

/** With its model in place and nothing being indexed, only the numbers of the index are missing. */
async function openSimilar(page: Page) {
  await page.route((url) => url.pathname === '/api/similarity/model-status', (route) => route.fulfill({ json: { available: true, message: '' } }))
  await open(page)
  await page.evaluate(() => (window as any).App.switchView('similar'))
  await expect.poll(() => page.evaluate(() => (window as any).SimilarImages.isCheckingEmbeddingStatus)).toBe(false)
}

test('the similar page says that the index could not be read, not that there are no images', async ({ page }) => {
  const server = await control(page, '/api/similarity/stats', 'broken')
  await openSimilar(page)
  await expect(page.locator('#similar-workflow-badge')).toHaveText('The state of the index could not be read')
  await expect(page.locator('#similar-workflow-status')).not.toContainText('0/0')

  server.answer()
  await page.locator('#btn-similar-status-embed').click()
  await expect(page.locator('#similar-workflow-badge')).not.toHaveText('The state of the index could not be read')
  await expect(page.locator('#similar-workflow-badge')).not.toHaveText('No images in the library yet')
})

test('the similar page loads while its numbers are on their way', async ({ page }) => {
  const server = await control(page, '/api/similarity/stats', 'late')
  await openSimilar(page)
  await expect(page.locator('#similar-workflow-badge')).toHaveText('Loading...')
  await expect(page.locator('#view-similar')).not.toContainText('Start indexing first')
  server.answer()
  await expect(page.locator('#similar-workflow-badge')).not.toHaveText('Loading...')
})

test('one answer that never comes does not keep the program from having started', async ({ page }) => {
  await control(page, '/api/aesthetic/status', 'late')
  await open(page)
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', '1', { timeout: 12_000 })
})

test('a check of the similar model that failed is no missing model', async ({ page }) => {
  const server = await control(page, '/api/similarity/model-status', 'broken')
  await open(page)
  await page.evaluate(() => (window as any).App.switchView('similar'))
  const banner = page.locator('#similar-model-health')
  await expect(banner).toBeVisible()
  await expect(banner).toContainText('Similarity setup could not be checked right now.')
  await expect(page.locator('#similar-workflow-badge')).not.toHaveText('CLIP will download on first index')

  server.answer()
  await banner.getByRole('button', { name: 'Retry' }).click()
  await expect(banner).not.toContainText('could not be checked')
})

for (const { lang, address, says } of [
  { lang: 'en', address: '/api/dataset/projects', says: 'Could not load Dataset projects: Something went wrong inside the program. Please try again.' },
  { lang: 'zh-CN', address: '/api/dataset/projects', says: '无法加载数据集项目：程序内部出错了，请再试一次。' },
  { lang: 'en', address: '/api/dataset/trainers', says: 'The settings of the training set could not be read: Something went wrong inside the program. Please try again.' },
  { lang: 'zh-CN', address: '/api/dataset/trainers', says: '没能读到训练集的设置：程序内部出错了，请再试一次。' },
]) {
  test(`the training editor says in words that ${address} was refused (${lang})`, async ({ page }) => {
    await page.addInitScript((language) => {
      localStorage.setItem('sd-image-sorter-lang', language)
      localStorage.setItem('sd-sorter-entry-skip-session', '1')
    }, lang)
    await control(page, address, 'broken')
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('html')).toHaveAttribute('data-app-ready', '1')
    await page.evaluate(() => (window as any).App.switchView('dataset'))
    await expect(page.locator('#toast-container')).toContainText(says)
    await expect(page.locator('#toast-container')).not.toContainText(/Error:|\/api\/|HTTP|[{}]/)
  })
}
