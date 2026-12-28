import { expect, test, type Page } from '../fixtures/click-ledger'
import {
  closestCards,
  closestTitle,
  makeWordLibrary,
  numbers,
  openWordLibrary,
  removeWordLibrary,
  searchFor,
  selectedIds,
  type WordLibrary,
} from '../fixtures/word-library'

/**
 * Working with a search's results: the exact ones and, under them, the closest
 * pictures. For the person it is one list: selecting, the big preview and the
 * arrow keys go through all of it, and nothing selected is lost on the way.
 *
 * Library of 70. The prompts of 0-2 say "umbrella, rain", so the search for it
 * finds them exactly. 3 and 4 have both by their tags alone (every word, not
 * exactly), 5-9 have only the rain and 10-13 only the umbrella.
 */

test.describe.configure({ mode: 'serial' })

const COUNT = 70
const EXACT = 3
const EVERY_WORD = 2
const SOME = 9
const FOUND = EXACT + EVERY_WORD
let library: WordLibrary | undefined

test.beforeAll(async ({ request }) => {
  library = await makeWordLibrary(request, {
    name: 'Working with the closest pictures',
    prefix: 'closework-',
    dir: 'gallery-closest-work',
    count: COUNT,
    tags: {
      '1girl': numbers(0, COUNT - 1),
      rain: numbers(0, 9),
      umbrella: [...numbers(0, 4), ...numbers(10, 13)],
    },
    prompts: { 'umbrella, rain': numbers(0, 2) },
  })
})

test.afterAll(({ request }) => removeWordLibrary(request, library))

const open = (page: Page) => openWordLibrary(page, library!)
const card = (page: Page, id: number) => page.locator(`#view-gallery .gallery-item[data-id="${id}"]`)
/** Every picture of the page in its order, and how many of them are exact results. */
const list = (page: Page): Promise<{ ids: number[], exact: number }> => page.evaluate(() => ({
  ids: (window as any).galleryPageList().map((picture: { id: number }) => picture.id),
  exact: (window as any).App.AppState.images.length,
}))
const selection = (page: Page) => page.evaluate(() => {
  const state = (window as any).App.AppState
  return {
    count: (window as any).App.getSelectedGalleryCount(),
    scope: state.selectionScope,
    isAll: Boolean(state.selectionToken),
  }
})
const selectedCount = async (page: Page) => (await selection(page)).count
const previewed = (page: Page) => page.evaluate(() => (window as any).Gallery._currentPreviewId)
const startSelecting = (page: Page) => page.locator('#btn-toggle-select').click()
const selectAll = async (page: Page) => {
  // The click guard counts two presses of one button within 0.3 s as one; nobody is that fast.
  await expect(page.locator('#btn-select-all')).not.toHaveClass(/\bis-busy\b/)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Control+a')
}

/** "umbrella, rain" with its closest pictures under it. */
async function searchUmbrellaInTheRain(page: Page) {
  await searchFor(page, 'umbrella, rain')
  await expect(closestCards(page)).toHaveCount(EVERY_WORD + SOME)
  const { ids, exact } = await list(page)
  expect([exact, ids.length]).toEqual([EXACT, EXACT + EVERY_WORD + SOME])
  return ids
}

/** The Gallery as on a big library: this many pictures loaded, more pages wait. */
async function loadOnly(page: Page, pictures: number) {
  await page.evaluate((size) => (window as any).App.loadImages(false, { pageSizeOverride: size, suppressAutoLoadMore: true }), pictures)
  await expect.poll(async () => (await list(page)).exact).toBe(pictures)
}

test('another order keeps what is selected: closest pictures, ones that are not loaded, and all of them', async ({ page }) => {
  await open(page)
  const ids = await searchUmbrellaInTheRain(page)
  const [exact, everyWord, some] = [ids[0], ids[EXACT], ids[FOUND + 1]]
  await startSelecting(page)
  for (const id of [exact, everyWord, some]) await card(page, id).click()
  await page.locator('#sort-reverse-btn').click()
  await expect(card(page, exact)).toHaveClass(/\bselected\b/)
  await expect(card(page, everyWord)).toHaveClass(/\bselected\b/)
  await expect(card(page, some)).toHaveClass(/\bselected\b/)
  expect((await selectedIds(page)).sort()).toEqual([exact, everyWord, some].sort())
  await page.locator('#sort-reverse-btn').click()
  await page.locator('#btn-clear-selection').click()

  // The first two of a long list: turned round, they are pages away.
  await searchFor(page, '')
  await expect.poll(async () => (await list(page)).ids.length).toBe(COUNT)
  await loadOnly(page, 20)
  const [one, two] = (await list(page)).ids
  await card(page, one).click()
  await card(page, two).click()
  await page.evaluate(() => {
    const app = (window as any).App
    app.updateFilters((filters: { sortBy: string }) => { filters.sortBy = 'oldest' })
    return app.loadImages(false, { pageSizeOverride: 20, suppressAutoLoadMore: true })
  })
  await expect(card(page, one)).toHaveCount(0)
  expect((await selectedIds(page)).sort()).toEqual([one, two].sort())

  // Everything, also in random order, which has no list to go by.
  await selectAll(page)
  await expect.poll(() => selection(page)).toEqual({ count: COUNT, scope: 'filtered', isAll: true })
  await page.locator('#gallery-sort').selectOption('random')
  await expect.poll(() => page.evaluate(() => (window as any).App.AppState.filters.sortBy)).toBe('random')
  await expect.poll(() => selection(page)).toEqual({ count: COUNT, scope: 'filtered', isAll: true })
  await page.locator('#btn-clear-selection').click()
  await expect.poll(() => selectedCount(page)).toBe(0)
  await selectAll(page)
  await expect.poll(() => selectedCount(page)).toBe(COUNT)
})

test('after select all, one click changes one picture, and invert gives exactly that one', async ({ page }) => {
  await open(page)
  const ids = await searchUmbrellaInTheRain(page)
  await startSelecting(page)
  await selectAll(page)
  // The exact ones and those with every word; the others only come close.
  await expect.poll(() => selectedCount(page)).toBe(FOUND)
  await card(page, ids[0]).click()
  await expect.poll(() => selection(page)).toMatchObject({ count: FOUND - 1, scope: 'filtered' })
  await page.locator('#btn-invert-selection-filtered').click()
  await expect.poll(() => selectedIds(page)).toEqual([ids[0]])
  await page.locator('#btn-clear-selection').click()

  // The whole library is held as "everything", not as a list of numbers.
  await searchFor(page, '')
  await expect.poll(async () => (await list(page)).ids.length).toBe(COUNT)
  await selectAll(page)
  await expect.poll(() => selection(page)).toEqual({ count: COUNT, scope: 'filtered', isAll: true })
  const [, second] = (await list(page)).ids
  const menu = page.locator('.gallery-context-menu')
  await card(page, second).click({ button: 'right' })
  await menu.getByText('Deselect Image').click()
  await expect.poll(() => selection(page)).toEqual({ count: COUNT - 1, scope: 'filtered', isAll: true })
  await expect(card(page, second)).not.toHaveClass(/\bselected\b/)
  await card(page, second).click({ button: 'right' })
  await menu.getByText('Select Image', { exact: true }).click()
  await expect.poll(() => selectedCount(page)).toBe(COUNT)
  await card(page, second).click()
  await expect.poll(() => selectedCount(page)).toBe(COUNT - 1)
  await page.locator('#btn-invert-selection-filtered').click()
  await expect.poll(() => selectedIds(page)).toEqual([second])
})

test('right-click selects a picture although selecting was not on', async ({ page }) => {
  await open(page)
  const [first] = (await list(page)).ids
  await card(page, first).click({ button: 'right' })
  await page.locator('.gallery-context-menu').getByText('Select Image', { exact: true }).click()
  await expect(card(page, first)).toHaveClass(/\bselected\b/)
  expect(await selectedIds(page)).toEqual([first])
  await expect(page.locator('#selection-count')).toContainText('1')
})

test('a Shift range goes from the results into the closest pictures', async ({ page }) => {
  await open(page)
  const ids = await searchUmbrellaInTheRain(page)
  await startSelecting(page)
  await card(page, ids[1]).click()
  await card(page, ids[FOUND]).click({ modifiers: ['Shift'] })
  expect(await selectedIds(page)).toEqual(ids.slice(1, FOUND + 1))

  // In another order the range follows what is on the page then.
  await page.locator('#btn-clear-selection').click()
  await page.locator('#sort-reverse-btn').click()
  // Both parts of the list have turned round: the exact results, and a moment later the closest pictures.
  await expect.poll(async () => {
    const now = (await list(page)).ids
    return [now[0] !== ids[0], now[EXACT] !== ids[EXACT]]
  }).toEqual([true, true])
  const turned = (await list(page)).ids
  await card(page, turned[0]).click()
  await card(page, turned[EXACT]).click({ modifiers: ['Shift'] })
  expect(await selectedIds(page)).toEqual(turned.slice(0, EXACT + 1))
})

test('the numbers and select all are right while more pages wait', async ({ page }) => {
  await open(page)
  await searchUmbrellaInTheRain(page)
  await loadOnly(page, 2)
  await expect(page.locator('#image-count')).toContainText(`${FOUND} of ${COUNT}`)
  await startSelecting(page)
  await selectAll(page)
  await expect.poll(() => selectedCount(page)).toBe(FOUND)
})

test('the big preview walks from the last result into the closest pictures and back, and loads on when it must', async ({ page }) => {
  await open(page)
  const ids = await searchUmbrellaInTheRain(page)
  await card(page, ids[EXACT - 1]).click()
  await expect.poll(() => previewed(page)).toBe(ids[EXACT - 1])
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => previewed(page)).toBe(ids[EXACT])
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => previewed(page)).toBe(ids[EXACT - 1])
  await page.keyboard.press('Escape')

  await searchFor(page, '')
  await expect.poll(async () => (await list(page)).ids.length).toBe(COUNT)
  const all = (await list(page)).ids
  await loadOnly(page, 10)
  await card(page, all[9]).click()
  await expect.poll(() => previewed(page)).toBe(all[9])
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => previewed(page)).toBe(all[10])
})

test('the arrow keys go from the results into the closest pictures and back', async ({ page }) => {
  await open(page)
  const ids = await searchUmbrellaInTheRain(page)
  await card(page, ids[EXACT - 1]).focus()
  await page.keyboard.press('ArrowRight')
  await expect(card(page, ids[EXACT])).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(card(page, ids[EXACT - 1])).toBeFocused()
})

test('reading the pictures again: a failure keeps them and the selection, and says what happened', async ({ page }) => {
  let isBroken = false
  await page.route('**/api/images/closest', (route) => isBroken
    ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: 'the disk is asleep' }) })
    : route.continue())
  await open(page)
  const ids = await searchUmbrellaInTheRain(page)
  await startSelecting(page)
  await card(page, ids[EXACT]).click()

  isBroken = true
  const answered = page.waitForResponse('**/api/images/closest')
  await page.evaluate(() => (window as any).App.loadImages(false, { keepPosition: true }))
  await answered
  await expect(closestCards(page)).toHaveCount(EVERY_WORD + SOME)
  await expect(card(page, ids[EXACT])).toHaveClass(/\bselected\b/)
  expect(await selectedIds(page)).toEqual([ids[EXACT]])

  // A new search has nothing to keep; the results above it stay.
  await searchFor(page, 'rain')
  await expect(closestTitle(page)).toHaveText('The closest pictures could not be looked up')
  await expect(page.locator('#gallery-grid .gallery-item')).toHaveCount(EXACT)
  isBroken = false
  await page.locator('#gallery-closest-retry').click()
  await expect(page.locator('#gallery-closest-retry')).toBeHidden()
})

test('the box holds the search after a reload, and the next search starts from nothing', async ({ page }) => {
  await open(page)
  const box = page.locator('#gallery-search-input')
  const tags = () => page.evaluate(() => (window as any).App.AppState.filters.tags)
  await searchUmbrellaInTheRain(page)
  const chips = await page.locator('#gallery-search-preview').innerText()
  await page.reload()
  await expect(closestCards(page)).toHaveCount(EVERY_WORD + SOME)
  await expect(box).toHaveValue('umbrella, rain')
  expect(await page.locator('#gallery-search-preview').innerText()).toBe(chips)

  // Words in Chinese stand for tags, and leave with the search that put them in.
  await searchFor(page, '下雨')
  await expect.poll(tags).toEqual(['rain'])
  await searchFor(page, '雨伞')
  await expect.poll(tags).toEqual(['umbrella'])

  // Words set by another part of the program are in the box, and leave it with the
  // filter. Nobody is typing in it then: what is being typed is never replaced.
  await box.blur()
  const setSearch = (search: string) => page.evaluate((words) => {
    const app = (window as any).App
    app.updateFilters((filters: { search: string, tags: string[] }) => { filters.search = words; filters.tags = [] })
    app.updateFilterSummary()
    return app.loadImages()
  }, search)
  await setSearch('frame 5')
  await expect(box).toHaveValue('frame 5')
  await setSearch('')
  await expect(box).toHaveValue('')

  // An emptied box stays empty.
  await searchFor(page, 'rain')
  await page.locator('#gallery-search-clear').click()
  await expect.poll(async () => (await list(page)).ids.length).toBe(COUNT)
  await page.reload()
  await expect.poll(async () => (await list(page)).ids.length).toBe(COUNT)
  await expect(box).toHaveValue('')
})

test('half a word in the box is not searched before Enter', async ({ page }) => {
  await open(page)
  await searchUmbrellaInTheRain(page)
  await page.locator('#gallery-search-input').fill('umbrella, rain, transp')
  await page.evaluate(() => (window as any).App.loadImages(false, { keepPosition: true }))
  await expect(closestCards(page)).toHaveCount(EVERY_WORD + SOME)
  expect(await page.evaluate(() => (window as any).GalleryToolbar.wordsAndOtherFilters()?.words)).toBe('umbrella, rain')
})

test('other parts of the program know what is selected: the delete question and the assistant', async ({ page }) => {
  await open(page)
  const ids = await searchUmbrellaInTheRain(page)
  const told = () => page.evaluate(() => {
    const view = (window as any).AssistantClient.currentView()
    return { count: view.selected_count, ids: view.selected_ids, isAll: view.selection_is_every_match_of_the_filters }
  })
  await startSelecting(page)
  await card(page, ids[EXACT]).click()
  expect(await told()).toEqual({ count: 1, ids: [ids[EXACT]], isAll: false })

  await page.locator('#btn-gallery-action-more').click()
  await page.locator('#btn-delete-selected-files').click()
  const question = page.locator('#confirm-modal.visible')
  await expect(question).toContainText('closework-0')
  await question.locator('#btn-confirm-cancel').click()
  await page.locator('#btn-clear-selection').click()

  await searchFor(page, '')
  await expect.poll(async () => (await list(page)).ids.length).toBe(COUNT)
  await selectAll(page)
  await expect.poll(() => selectedCount(page)).toBe(COUNT)
  expect(await told()).toEqual({ count: COUNT, ids: [], isAll: true })
  // The changed "select all" goes to the program first: until its answer the number is the one on the page.
  let letGo = () => {}
  const isHeld = new Promise<void>((resolve) => { letGo = resolve })
  await page.route('**/api/images/selection-token', async (route) => { await isHeld; await route.fallback() })
  const answered = page.waitForResponse('**/api/images/selection-token')
  await card(page, (await list(page)).ids[0]).click()
  await expect.poll(() => selectedCount(page)).toBe(COUNT - 1)
  expect(await told()).toEqual({ count: COUNT - 1, ids: [], isAll: false })
  letGo()
  await answered
  await expect(page.locator('#btn-delete-selected-files')).toBeEnabled()
  expect(await told()).toEqual({ count: COUNT - 1, ids: [], isAll: false })
})
