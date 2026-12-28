import { expect, test, type Page } from '../fixtures/click-ledger'

/**
 * New pictures that come into the library on their own (a watched folder while
 * somebody generates, the browser extension) used to load the gallery again from
 * its first page: a reader further down saw an empty screen and then another
 * place. The list now stands still while it is read, and a button says how many
 * new pictures wait.
 */

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#789"/></svg>'
const PAGE_ITEMS = 700

interface Library {
  /** `matching` of the `count` new pictures belong to what the gallery shows. */
  arrive: (count: number, matching?: number) => void
  lists: () => number
}

async function openLibrary(page: Page): Promise<Library> {
  const picture = (id: number) => ({ id, filename: `a-${id}.png`, path: `/mock/a-${id}.png`, prompt: `prompt ${id}`, width: 64, height: 64 })
  let all = Array.from({ length: PAGE_ITEMS }, (_, index) => picture(5000 - index))
  let generation = 0
  let lists = 0
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, (route) => route.fulfill({ contentType: 'image/svg+xml', body: SVG }))
  await page.route('**/api/images**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/images/count') return route.fulfill({ json: { count: all.length, exact: true } })
    if (url.pathname === '/api/images/missing-summary') return route.fulfill({ json: { total: 0, clearable_total: 0, groups: [] } })
    if (url.pathname !== '/api/images') return route.continue()
    lists += 1
    const cursor = url.searchParams.get('cursor')
    const start = Number(cursor || 0)
    const end = Math.min(all.length, start + Number(url.searchParams.get('limit') || 100))
    return route.fulfill({ json: {
      images: all.slice(start, end), total: cursor ? -1 : all.length,
      has_more: end < all.length, next_cursor: end < all.length ? String(end) : null,
    } }).catch(() => {})
  })
  await page.route('**/api/watch/status', (route) => route.fulfill({ json: {
    running: true, paused: false, generation,
    roots: [{ root_id: 1, path: 'D:\\out', library_id: 'main', mode: 'native', state: 'watching', error: null, imported: generation }],
  } }))
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.setItem('aurora-entry-skip', '1')
  })
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item[data-id]').first()).toBeVisible({ timeout: 20_000 })
  return {
    arrive: (count, matching = count) => {
      generation += count
      all = [...Array.from({ length: matching }, (_, index) => picture(9000 + generation - index)), ...all]
    },
    lists: () => lists,
  }
}

/** Asks for the state of the watched folders now instead of in four seconds, and waits for the answer. */
async function lookNow(page: Page) {
  const answer = page.waitForResponse('**/api/watch/status')
  await page.evaluate(() => (window as any).FolderWatch.poke())
  await answer
}

/** The picture a person looks at (by its place on the screen: the page keeps its tiles in no order) and where it stands. */
const place = (page: Page) => page.evaluate(() => {
  const seen = [...document.querySelectorAll<HTMLElement>('#gallery-grid .gallery-item[data-id]')]
    .map((item) => ({ id: item.dataset.id, box: item.getBoundingClientRect() }))
    .filter(({ box }) => box.top > 300)
    .sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)[0]!
  return { id: seen.id, top: Math.round(seen.box.top), left: Math.round(seen.box.left), y: Math.round(window.scrollY) }
})

async function readFurtherDown(page: Page, pictures = 500) {
  await expect.poll(() => page.evaluate((wanted) => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
    return (window as any).App.AppState.images.length >= wanted
  }, pictures), { timeout: 20_000 }).toBe(true)
  await page.evaluate(() => window.scrollBy({ top: -1500, behavior: 'instant' }))
  await expect.poll(() => page.evaluate(() => (window as any).App.AppState.isLoading)).toBe(false)
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
}

const button = (page: Page) => page.locator('#btn-gallery-arrivals')

test.use({ viewport: { width: 1440, height: 900 } })
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

test('pictures that arrive leave the list alone while it is read, and the button brings them', async ({ page }) => {
  const library = await openLibrary(page)
  await readFurtherDown(page)
  const before = await place(page)
  const lists = library.lists()

  library.arrive(1)
  await lookNow(page)
  await expect(button(page)).toHaveText('Show 1 new image')
  library.arrive(2)
  await lookNow(page)
  await expect(button(page)).toHaveText('Show 3 new images')

  expect(await place(page)).toEqual(before)
  expect(library.lists()).toBe(lists)

  await button(page).click()
  await expect(page.locator('#gallery-grid .gallery-item[data-id="9003"]')).toBeInViewport()
  await expect(button(page)).toBeHidden()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('back at the top the new pictures come in by themselves', async ({ page }) => {
  const library = await openLibrary(page)
  await readFurtherDown(page, 300)
  library.arrive(2)
  await lookNow(page)
  await expect(button(page)).toBeVisible()

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))

  await expect(page.locator('#gallery-grid .gallery-item[data-id="9002"]')).toBeInViewport()
  await expect(button(page)).toBeHidden()
})

test('at the top nothing waits: the new picture is simply there', async ({ page }) => {
  const library = await openLibrary(page)
  library.arrive(1)
  await lookNow(page)
  await expect(page.locator('#gallery-grid .gallery-item[data-id="9001"]')).toBeInViewport()
  await expect(button(page)).toBeHidden()
})

test('while pictures are being selected nothing moves under the mouse', async ({ page }) => {
  const library = await openLibrary(page)
  await page.evaluate(() => (window as any).App.setSelectionMode(true))
  await page.locator('#gallery-grid .gallery-item[data-id="4998"]').click({ modifiers: ['Control'] })
  await expect.poll(() => page.evaluate(() => (window as any).App.AppState.selectedIds.size)).toBe(1)
  const before = await place(page)

  library.arrive(1)
  await lookNow(page)

  await expect(button(page)).toHaveText('Show 1 new image')
  expect(await place(page)).toEqual(before)
  await button(page).click()
  await expect(page.locator('#gallery-grid .gallery-item[data-id="9001"]')).toBeVisible()
  expect(await page.evaluate(() => [...(window as any).App.AppState.selectedIds])).toEqual([4998])
})

test('pictures the list would not show are not announced', async ({ page }) => {
  const library = await openLibrary(page)
  await readFurtherDown(page, 300)
  const before = await place(page)
  library.arrive(4, 0)
  await lookNow(page)
  await page.waitForTimeout(600)
  await expect(button(page)).toBeHidden()
  library.arrive(4, 1)
  await lookNow(page)
  await expect(button(page)).toHaveText('Show 1 new image')
  expect(await place(page)).toEqual(before)
})

test('a refresh the person asked for keeps every page that was loaded, and the place', async ({ page }) => {
  const library = await openLibrary(page)
  await readFurtherDown(page)
  const before = await place(page)
  const loaded = await page.evaluate(() => (window as any).App.AppState.images.length)
  const lists = library.lists()

  await page.evaluate(() => (window as any)._refreshScanDrivenViews(true, { refreshGallery: true }))
  await expect.poll(library.lists).toBeGreaterThan(lists)
  await expect.poll(() => page.evaluate(() => (window as any).App.AppState.isLoading)).toBe(false)

  expect(await page.evaluate(() => (window as any).App.AppState.images.length)).toBeGreaterThanOrEqual(loaded)
  expect(await place(page)).toEqual(before)
})

/** Where a picture stands; asked for by its id, because for a moment after a page change nothing is drawn. */
async function expectAsItWas(page: Page, before: { id?: string, top: number, left: number }, { isColumnKept = true } = {}) {
  const isAsItWas = () => page.evaluate(({ id, top, left, isColumnKept }) => {
    const box = document.querySelector(`#gallery-grid .gallery-item[data-id="${id}"]`)?.getBoundingClientRect()
    return Boolean(box) && Math.abs(box!.top - top) <= 2 && (!isColumnKept || Math.abs(box!.left - left) <= 2)
  }, { ...before, isColumnKept })
  await expect.poll(isAsItWas).toBe(true)
  // The gallery holds its place for about a second after a page change.
  await page.waitForTimeout(1500)
  expect(await isAsItWas()).toBe(true)
}

test('pictures that arrived on another page do not move the place to come back to', async ({ page }) => {
  const library = await openLibrary(page)
  await readFurtherDown(page)
  const before = await place(page)
  const loaded = await page.evaluate(() => (window as any).App.AppState.images.length)
  // Whole rows, so that the picture keeps its column too.
  const inOneRow = await page.evaluate((top) => [...document.querySelectorAll('#gallery-grid .gallery-item[data-id]')]
    .filter((item) => Math.round(item.getBoundingClientRect().top) === top).length, before.top)

  await page.evaluate(() => (window as any).switchView('similar'))
  library.arrive(inOneRow * 2)
  await lookNow(page)
  await expect.poll(() => page.evaluate(() => (window as any).App.AppState.galleryNeedsRefresh)).toBe(true)
  const lists = library.lists()
  await page.evaluate(() => (window as any).switchView('gallery'))

  await expect.poll(library.lists).toBeGreaterThan(lists)
  await expectAsItWas(page, before)
  expect(await page.evaluate(() => (window as any).App.AppState.images.length)).toBeGreaterThanOrEqual(loaded)
})

test('a picture that arrives in the moment of coming back waits like any other', async ({ page }) => {
  const library = await openLibrary(page)
  await readFurtherDown(page)
  const before = await place(page)
  const lists = library.lists()
  await page.evaluate(() => (window as any).switchView('similar'))

  library.arrive(1)
  await page.evaluate(() => {
    (window as any).switchView('gallery');
    (window as any)._refreshScanDrivenViews(true, { refreshGallery: true, arrived: true })
  })

  await expect(button(page)).toHaveText('Show 1 new image')
  await expectAsItWas(page, before)
  expect(library.lists()).toBe(lists)

  // Another page and back: it is in the list, and the place is still the same.
  await page.evaluate(() => (window as any).switchView('similar'))
  await page.evaluate(() => (window as any).switchView('gallery'))
  await expect.poll(library.lists).toBeGreaterThan(lists)
  await expect(button(page)).toBeHidden()
  await expectAsItWas(page, before, { isColumnKept: false })
})
