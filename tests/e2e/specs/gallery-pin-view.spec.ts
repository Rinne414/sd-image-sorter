import { expect, test, type Page } from '../fixtures/click-ledger'
import {
  makeWordLibrary,
  numbers,
  openWordLibrary,
  removeWordLibrary,
  searchFor,
  type WordLibrary,
} from '../fixtures/word-library'

/**
 * A set of pictures opened in the Gallery ("5 picked by the assistant", "12 new
 * pictures"). It used to be opened inside the search and filters that were on,
 * which hid most of it without a word. Now the set is shown whole, and closing
 * it brings back what was shown before, search words and all.
 *
 * Library of 30: the prompts of 0-3 say "umbrella", those of 0-9 "rain".
 */

test.describe.configure({ mode: 'serial' })

const COUNT = 30
let library: WordLibrary | undefined
let other: WordLibrary | undefined
let ids: number[] = []

test.beforeAll(async ({ request }) => {
  library = await makeWordLibrary(request, {
    name: 'Opened sets', prefix: 'pinview-', dir: 'gallery-pin-view', count: COUNT,
    tags: { '1girl': numbers(0, COUNT - 1) },
    prompts: { umbrella: numbers(0, 3), rain: numbers(0, 9) },
  })
  other = await makeWordLibrary(request, {
    name: 'Another library', prefix: 'pinother-', dir: 'gallery-pin-other', count: 4, tags: { '1girl': numbers(0, 3) },
  })
  const listed = await (await request.get('/api/images?limit=100&sort_by=name_asc', { headers: { 'X-SD-Library-Id': library.id } })).json()
  ids = listed.images.map((image: { id: number }) => image.id)
  expect(ids).toHaveLength(COUNT)
})

test.afterAll(async ({ request }) => {
  await removeWordLibrary(request, library)
  await removeWordLibrary(request, other)
})

const cards = (page: Page) => page.locator('#gallery-grid .gallery-item')
const banner = (page: Page) => page.locator('#gallery-pin-banner')
const title = (page: Page) => page.locator('#gallery-pin-banner-title')
const box = (page: Page) => page.locator('#gallery-search-input')
const close = (page: Page) => page.locator('#gallery-pin-banner-clear').click()
/** Pictures by their number in the library, opened as other parts of the program do. */
const openSet = (page: Page, which: number[], source = 'assistant', sortBy?: string) => page.evaluate(
  ({ images, source, sortBy }) => (window as any).GalleryPin.open(images, { source, sortBy }),
  { images: which.map((n) => ids[n]), source, sortBy },
)
const selected = (page: Page) => page.evaluate(() => (window as any).App.getSelectedGalleryCount())
const filters = (page: Page) => page.evaluate(() => {
  const { filters } = (window as any).App.AppState
  return { search: filters.search, sortBy: filters.sortBy, generators: filters.generators.length, inSet: filters.collectionId !== null }
})

test('a set shows all its pictures whatever was searched for, and closing it brings the search back', async ({ page }) => {
  await openWordLibrary(page, library!)
  await page.locator('#gallery-sort').selectOption('name_asc')
  await page.locator('.gen-tab[data-gen="nai"]').click()
  await searchFor(page, 'umbrella')
  await expect(cards(page)).toHaveCount(4)
  const before = await filters(page)

  await openSet(page, [3, 12, 13, 14, 15])
  await expect(title(page)).toHaveText('5 picked by the assistant')
  await expect(cards(page)).toHaveCount(5)
  await expect(box(page)).toHaveValue('')
  await expect(page.locator('.gen-tab[data-gen="all"]')).toHaveClass(/active/)
  await expect.poll(() => selected(page)).toBe(5)
  expect(await filters(page)).toEqual({ ...before, search: '', generators: 14, inSet: true })

  // The same after the page was loaded again.
  await page.reload()
  await expect(title(page)).toHaveText('5 picked by the assistant')
  await expect(cards(page)).toHaveCount(5)

  await expect(page.locator('#gallery-pin-banner-clear')).toHaveAttribute('title', 'Close this set and go back to what was shown before')
  await close(page)
  await expect(banner(page)).toBeHidden()
  await expect(box(page)).toHaveValue('umbrella')
  await expect(cards(page)).toHaveCount(4)
  await expect(page.locator('.gen-tab[data-gen="nai"]')).toHaveClass(/active/)
  await expect(page.locator('#gallery-sort')).toHaveValue('name_asc')
  expect(await filters(page)).toEqual(before)
  await expect.poll(() => selected(page)).toBe(0)
})

test('a search inside a set looks through the set, and closing it still goes back to where it was opened', async ({ page }) => {
  await openWordLibrary(page, library!)
  await searchFor(page, 'rain')
  await expect(cards(page)).toHaveCount(10)
  await openSet(page, [2, 3, 20, 21])
  await expect(cards(page)).toHaveCount(4)
  await searchFor(page, 'umbrella')
  await expect(cards(page)).toHaveCount(2)
  await expect(banner(page)).toBeVisible()

  await close(page)
  await expect(box(page)).toHaveValue('rain')
  await expect(cards(page)).toHaveCount(10)
})

test('a set made from a set closes to that one first, one of the same kind takes its place', async ({ page }) => {
  await openWordLibrary(page, library!)
  await openSet(page, numbers(20, 24), 'new')
  await expect(title(page)).toHaveText('5 new pictures')
  await openSet(page, numbers(10, 19), 'new')
  await expect(title(page)).toHaveText('10 new pictures')
  await expect(cards(page)).toHaveCount(10)
  await openSet(page, [18, 11, 14], 'described', 'set_order')
  await expect(title(page)).toHaveText('3 closest to your description')
  await expect(page.locator('#gallery-sort')).toHaveValue('set_order')
  const shown = () => page.evaluate(() => (window as any).App.AppState.images.map((image: { id: number }) => image.id))
  await expect.poll(shown).toEqual([ids[18], ids[11], ids[14]])

  await close(page)
  await expect(title(page)).toHaveText('10 new pictures')
  await expect(cards(page)).toHaveCount(10)
  // "Closest first" belongs to the set that was closed.
  await expect(page.locator('#gallery-sort')).toHaveValue('newest')
  expect(await page.locator('#gallery-sort option[value="set_order"]').evaluate((option) => (option as HTMLOptionElement).hidden)).toBe(true)

  await close(page)
  await expect(banner(page)).toBeHidden()
  await expect(page.locator('#image-count')).toContainText(String(COUNT))
})

test('another filter chosen instead of a ranked set does not keep its order', async ({ page }) => {
  await openWordLibrary(page, library!)
  await openSet(page, [18, 11, 14], 'described', 'set_order')
  await expect(page.locator('#gallery-sort')).toHaveValue('set_order')
  await page.evaluate(() => (window as any).CollectionsUI.browse((window as any).CollectionsUI._favoritesId))
  await expect(banner(page)).toBeHidden()
  expect((await filters(page)).sortBy).toBe('newest')
  await expect(page.locator('#gallery-sort')).toHaveValue('newest')
})

test('a set belongs to its library: it is there again after a look at another one', async ({ page }) => {
  await openWordLibrary(page, library!)
  await searchFor(page, 'umbrella')
  await expect(cards(page)).toHaveCount(4)
  await openSet(page, [3, 12, 13, 14, 15])
  await expect(cards(page)).toHaveCount(5)

  const goTo = (id: string) => page.evaluate((target) => (window as any).LibraryWorkspace.setCurrentLibraryId(target), id)
  await goTo(other!.id)
  await expect(cards(page)).toHaveCount(4)
  await expect(banner(page)).toBeHidden()

  await goTo(library!.id)
  await expect(title(page)).toHaveText('5 picked by the assistant')
  await expect(cards(page)).toHaveCount(5)
  await close(page)
  await expect(box(page)).toHaveValue('umbrella')
  await expect(cards(page)).toHaveCount(4)
})

test('a set opened in the version before is closed like it was then', async ({ page }) => {
  await openWordLibrary(page, library!)
  const made = await page.evaluate((images) => (window as any).App.API.post('/api/collections/pinned', { image_ids: images }), [ids[5], ids[6]])
  // What that version kept: the set in a place of its own, and only the collection from before.
  await page.evaluate(({ id, key }) => {
    localStorage.setItem('sd-image-sorter-gallery-pin', JSON.stringify({ id, count: 2, source: 'similar', previous: { collectionId: null, scope: 'library', typed: 'rain', selecting: false } }))
    const saved = JSON.parse(localStorage.getItem(key)!)
    delete saved.pin
    localStorage.setItem(key, JSON.stringify({ ...saved, collectionId: id }))
  }, { id: made.collection_id, key: await page.evaluate(() => (window as any).filterStateStorageKey()) })

  await page.reload()
  await expect(title(page)).toHaveText('2 from Find Similar')
  await expect(cards(page)).toHaveCount(2)
  await close(page)
  await expect(box(page)).toHaveValue('rain')
  await expect(cards(page)).toHaveCount(10)
})
