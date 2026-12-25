import { expect, test, type Page } from '../fixtures/click-ledger'
import {
  closestTitle as title,
  makeWordLibrary,
  numbers,
  openWordLibrary,
  removeWordLibrary,
  searchFor as search,
  type WordLibrary,
} from '../fixtures/word-library'

/**
 * A page that takes the Gallery's pictures over gets the ones the Gallery shows.
 *
 * After a search in everyday words those are the pictures that match every
 * word. Sorting, the tag editor and the captions got only the filters, which
 * look for the sentence letter by letter: "67 pictures" in the Gallery became
 * "0 pictures" there.
 *
 * Real backend, a library of its own: three of its 70 pictures show a girl with
 * an umbrella in the rain; 67 show a girl.
 */

test.describe.configure({ mode: 'serial' })

const COUNT = 70
let library: WordLibrary | undefined

test.beforeAll(async ({ request }) => {
  library = await makeWordLibrary(request, {
    name: 'Gallery scope',
    prefix: 'scope-',
    dir: 'gallery-scope',
    count: COUNT,
    tags: { '1girl': [...numbers(0, 3), ...numbers(7, COUNT - 1)], rain: [0, 1, 2, 4, 5], umbrella: [0, 1, 2] },
  })
})

test.afterAll(({ request }) => removeWordLibrary(request, library))

async function searchInGallery(page: Page, words: string, found: string) {
  await openWordLibrary(page, library!, 'en')
  await search(page, words)
  await expect(title(page)).toHaveText(found)
}

const sortBy = (page: Page, way: 'autosep' | 'manual') => page.evaluate((name) => {
  const w = window as any
  w.App.switchView('sorting')
  w._switchSortingSub(name)
}, way)

const matching = (page: Page, filters: string) => page.evaluate(async (name) => {
  const w = window as any
  const { filters: asked } = { filters: w.App.buildSelectionFilterRequest(w[name]()) }
  return (await w.App.API.post('/api/images/count', asked)).count
}, filters)

test('sorting by rule takes the pictures the Gallery found, and says which they are', async ({ page }) => {
  await searchInGallery(page, 'girl umbrella rain', '3 pictures match every word')
  await sortBy(page, 'autosep')
  await expect.poll(() => matching(page, 'getAutoSepFilters')).toBe(3)
  await expect(page.locator('#autosep-filter-summary')).toContainText('3 for “girl umbrella rain”')
  // It is what the Gallery shows: nothing asks to take it over again.
  await expect(page.locator('#btn-autosep-resync-scope')).toBeHidden()
})

test('sorting with keys takes them too', async ({ page }) => {
  await searchInGallery(page, 'girl umbrella rain', '3 pictures match every word')
  await sortBy(page, 'manual')
  await expect.poll(() => matching(page, 'getManualSortFilters')).toBe(3)
  await expect(page.locator('#manual-sort-summary-set')).toHaveText(/3 for “girl umbrella rain”/)
})

test('an exact search stays a search', async ({ page }) => {
  await openWordLibrary(page, library!, 'en')
  await search(page, 'scope-0')
  await expect(page.locator('#gallery-grid .gallery-item')).toHaveCount(10)
  await sortBy(page, 'autosep')
  const filters = await page.evaluate(async () => {
    const w = window as any
    const { search: words, collectionId } = await w.GalleryScope.filters()
    return { words, collectionId }
  })
  expect(filters).toEqual({ words: 'scope-0', collectionId: null })
})

test('the tag editor and the captions work on them, more than one page of them too', async ({ page }) => {
  await searchInGallery(page, 'girl smile', '67 pictures match every word')
  await page.evaluate(() => (window as any).MassTagEditor._refreshFilterScope())
  await expect(page.locator('#mass-tag-scope-filter-count')).toContainText('67')
  const scopes = await page.evaluate(async () => {
    const w = window as any
    document.querySelector<HTMLInputElement>('input[name="mass-tag-scope"][value="filter"]')!.checked = true
    const tags = await w.MassTagEditor.resolveScopePayload()
    const captions = await w.VLMCaption._withClosest(w.VLMCaption._getBatchTarget())
    const again = await w.GalleryScope.filters()
    return {
      tags: tags?.scopeSize,
      captions: captions.count,
      sent: Object.keys(captions.payload),
      isOneSet: again.collectionId === captions.payload.filters.collectionId,
    }
  })
  expect(scopes).toEqual({ tags: 67, captions: 67, sent: ['filters'], isOneSet: true })
})
