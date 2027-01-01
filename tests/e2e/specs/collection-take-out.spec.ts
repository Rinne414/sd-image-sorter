import { expect, test, type Page } from '../fixtures/click-ledger'
import { makeWordLibrary, openWordLibrary, removeWordLibrary, type WordLibrary } from '../fixtures/word-library'

/**
 * A picture could be put into a collection and never taken out of it; the button next to it removes from the
 * whole library. Now it leaves the collection, stays in the gallery, and one press puts it back.
 */

const COUNT = 8
const INSIDE = 5
let library: WordLibrary
let ids: number[] = []
let collection = 0

const own = () => ({ 'X-SD-Library-Id': library.id })

test.beforeEach(async ({ request }, info) => {
  library = await makeWordLibrary(request, { name: `Out of a collection ${info.testId}`, prefix: 'takeout-', dir: 'collection-take-out', count: COUNT, tags: {} })
  const { images } = await (await request.get(`/api/images?limit=${COUNT}`, { headers: own() })).json()
  ids = images.map((image: { id: number }) => image.id)
  collection = (await (await request.post('/api/collections', { headers: own(), data: { name: 'Keepers' } })).json()).id
  await request.post(`/api/collections/${collection}/items/bulk`, { headers: own(), data: { image_ids: ids.slice(0, INSIDE), member: true } })
})

test.afterEach(({ request }) => removeWordLibrary(request, library))

const tiles = (page: Page) => page.locator('#gallery-grid .gallery-item')
const card = (page: Page, id: number) => page.locator(`#gallery-grid .gallery-item[data-id="${id}"]`)
const takeOut = (page: Page) => page.locator('#btn-take-out-of-collection')
const inside = async (page: Page): Promise<number[]> =>
  (await (await page.request.get(`/api/collections/${collection}/images`, { headers: own() })).json()).image_ids.sort((a: number, b: number) => a - b)
const sorted = (list: number[]) => [...list].sort((a, b) => a - b)
const openCollection = async (page: Page) => {
  await page.locator('#collections-list [data-action="browse"]').filter({ hasText: 'Keepers' }).click()
  await expect(tiles(page)).toHaveCount(INSIDE)
}

test('picked pictures leave the collection that is shown, stay in the gallery, and can be put back', async ({ page }) => {
  await openWordLibrary(page, library)
  await page.locator('#btn-toggle-select').click()
  await card(page, ids[0]!).click()
  // Outside of a collection there is nothing to take them out of.
  await expect(page.locator('#btn-add-selected-to-collection')).toBeVisible()
  await expect(takeOut(page)).toBeHidden()
  await page.locator('#btn-clear-selection').click()

  await openCollection(page)
  await card(page, ids[0]!).click()
  await card(page, ids[1]!).click()
  await expect(takeOut(page)).toBeVisible()
  // One row of buttons, also on a small laptop.
  await page.setViewportSize({ width: 1280, height: 720 })
  const tops = await page.locator('.gallery-action-bar-buttons > *:not([hidden])').evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)))
  expect(tops.length).toBeGreaterThan(4)
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(10)
  await takeOut(page).click()
  await expect(tiles(page)).toHaveCount(INSIDE - 2)
  expect(await inside(page)).toEqual(sorted(ids.slice(2, INSIDE)))
  await expect(page.locator('.collection-row-count').filter({ hasText: String(INSIDE - 2) })).toHaveCount(1)
  // The tab over the pictures counts the same ones.
  await expect(page.locator('#count-all')).toHaveText(String(INSIDE - 2))
  await expect(page.locator('#gallery-action-bar')).toBeHidden()

  await page.locator('.toast').filter({ hasText: 'Taken out of Keepers: 2' }).locator('.toast-action-btn').click()
  await expect(tiles(page)).toHaveCount(INSIDE)
  await expect(page.locator('#count-all')).toHaveText(String(INSIDE))
  expect(await inside(page)).toEqual(sorted(ids.slice(0, INSIDE)))

  await page.locator('#collections-clear-browse').click()
  await expect(tiles(page)).toHaveCount(COUNT)
})

test('one picture is taken out with the right mouse button, and all of them at once', async ({ page }) => {
  await openWordLibrary(page, library)
  await card(page, ids[0]!).click({ button: 'right' })
  const item = page.locator('.gallery-context-menu [role="menuitem"]').filter({ hasText: 'Take out of the collection' })
  await expect(page.locator('.gallery-context-menu')).toBeVisible()
  await expect(item).toHaveCount(0)
  await page.keyboard.press('Escape')

  await openCollection(page)
  await card(page, ids[0]!).click({ button: 'right' })
  await item.click()
  await expect(tiles(page)).toHaveCount(INSIDE - 1)
  expect(await inside(page)).toEqual(sorted(ids.slice(1, INSIDE)))

  await page.locator('#btn-toggle-select').click()
  await page.locator('#btn-select-all').click()
  await expect(takeOut(page)).toBeEnabled()
  await takeOut(page).click()
  await expect(tiles(page)).toHaveCount(0)
  expect(await inside(page)).toEqual([])
  await page.locator('#collections-clear-browse').click()
  await expect(tiles(page)).toHaveCount(COUNT)
})
