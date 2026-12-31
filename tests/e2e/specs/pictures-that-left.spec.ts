import { expect, test, type APIRequestContext, type Page } from '../fixtures/click-ledger'
import { closestCards, makeWordLibrary, numbers, openWordLibrary, removeWordLibrary, searchFor, type WordLibrary } from '../fixtures/word-library'

/**
 * Pictures that left the library: thrown away, removed from it, or thrown away as second files. The list was
 * right at once, but the folders, the collections and the name of the library went on counting them.
 */

test.describe.configure({ mode: 'default' })

const COUNT = 12
const IN_COLLECTION = 4
let library: WordLibrary
let ids: number[] = []

const own = () => ({ 'X-SD-Library-Id': library.id })

test.beforeEach(async ({ request }, info) => {
  library = await makeWordLibrary(request, {
    name: `Pictures that left ${info.testId}`,
    prefix: 'left-',
    dir: 'pictures-that-left',
    count: COUNT,
    tags: { rain: numbers(0, 6), umbrella: numbers(0, 3) },
    prompts: { 'umbrella, rain': numbers(0, 1) },
  })
  const { images } = await (await request.get(`/api/images?limit=${COUNT}`, { headers: own() })).json()
  ids = images.map((image: { id: number }) => image.id)
  expect(ids).toHaveLength(COUNT)
  const made = await request.post('/api/collections', { headers: own(), data: { name: 'Keepers' } })
  const collection = (await made.json()).id
  const filled = await request.post(`/api/collections/${collection}/items/bulk`, { headers: own(), data: { image_ids: ids.slice(0, IN_COLLECTION), member: true } })
  expect(filled.ok()).toBe(true)
})

test.afterEach(async ({ page, request }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await removeWordLibrary(request, library)
})

const card = (page: Page, id: number) => page.locator(`#view-gallery .gallery-item[data-id="${id}"]`)

async function expectCounts(page: Page, all: number, inCollection: number) {
  await expect(page.locator('#image-count')).toHaveText(new RegExp(`^${all}\\b`))
  await expect(page.locator('#folder-tree .folder-row-count').first()).toHaveText(String(all))
  await expect(page.locator('.collection-row-count').filter({ hasText: String(inCollection) })).toHaveCount(1)
  await expect(page.locator('#nav-library-chip-label')).toContainText(String(all))
  await expect(page.locator('#generator-tabs .gen-tab[data-gen="all"]')).toContainText(String(all))
}

/** The files stay: the recycle bin of the computer is nothing for a test. The program does everything else. */
async function binWithoutFiles(page: Page, request: APIRequestContext) {
  let gone = 0
  const take = async (image_ids: number[]) => {
    const done = await request.post('/api/images/remove-selected', { headers: own(), data: { image_ids } })
    expect(done.ok()).toBe(true)
    gone = image_ids.length
  }
  await page.route('**/api/images/delete-selected/start', async (route) => {
    await take(route.request().postDataJSON().image_ids)
    await route.fulfill({ json: { status: 'running' } })
  })
  await page.route('**/api/images/delete-selected/progress', (route) => route.fulfill({ json: { status: 'done', deleted: gone, failed: [] } }))
  await page.route('**/api/images/delete-selected', async (route) => {
    await take(route.request().postDataJSON().image_ids)
    await route.fulfill({ json: { deleted: gone, failed: [], permanent_delete: false, trash_used: true } })
  })
}

for (const [what, button] of [['removed from the gallery', '#btn-remove-selected-gallery'], ['moved to the recycle bin', '#btn-delete-selected-files']] as const) {
  test(`every number follows pictures ${what}`, async ({ page, request }) => {
    await binWithoutFiles(page, request)
    await openWordLibrary(page, library)
    await expectCounts(page, COUNT, IN_COLLECTION)
    await page.locator('#btn-toggle-select').click()
    for (const id of [ids[0]!, ids[1]!, ids[COUNT - 1]!]) await card(page, id).click()
    await page.locator(button).evaluate((node) => (node as HTMLElement).click())
    await page.locator('#confirm-modal.visible #btn-confirm-ok').click()

    await expect(card(page, ids[0]!)).toHaveCount(0)
    await expectCounts(page, COUNT - 3, IN_COLLECTION - 2)
  })
}

test('second files that are thrown away lower the size over the list and every number of the library', async ({ page, request }) => {
  const left = new Set(ids)
  const groups = [[ids[0]!, ids[1]!, ids[2]!], [ids[4]!, ids[5]!]]
  await page.route('**/api/duplicates/groups*', (route) => {
    const now = groups
      .map((members, place) => ({ group_id: place + 1, similarity: 0.99, members: members.filter((id) => left.has(id)) }))
      .filter((group) => group.members.length > 1)
    const going = now.reduce((sum, group) => sum + group.members.length - 1, 0)
    return route.fulfill({ json: {
      available: true,
      summary: { group_count: now.length, redundant_count: going, reclaimable_bytes: going * 1024 * 1024, same_count: now.length, alike_count: 0, exact: true },
      groups: now.map((group) => ({ ...group, members: group.members.map((id, place) => ({ id, filename: `${id}.png`, suggested_keep: place === 0, width: 64, height: 64 })) })),
      total_groups: now.length,
      has_more: false,
    } })
  })
  await binWithoutFiles(page, request)
  page.on('request', (sent) => {
    if (sent.url().endsWith('/api/images/delete-selected')) sent.postDataJSON().image_ids.forEach((id: number) => left.delete(id))
  })
  await openWordLibrary(page, library)
  await expectCounts(page, COUNT, IN_COLLECTION)
  await page.locator('#nav-tools-toggle').click()
  await page.locator('#nav-tools-dup-cleaner').click()
  const summary = page.locator('#dup-summary-text')
  await expect(summary).toContainText('3.0 MB')

  // One of the two second files stays: so does the group, without the one that went.
  const first = page.locator('.dup-group').first()
  await first.locator(`.dup-member-check[data-image-id="${ids[2]}"]`).uncheck()
  await first.locator('.dup-group-actions .danger').click()
  await page.locator('#confirm-modal.visible #btn-confirm-ok').click()
  await expect(summary).toContainText('2.0 MB')
  await expect(page.locator('.dup-group')).toHaveCount(2)
  await expect(page.locator(`.dup-member-check[data-image-id="${ids[1]}"]`)).toHaveCount(0)
  await expect(page.locator(`.dup-member-check[data-image-id="${ids[2]}"]`)).toHaveCount(1)

  await page.locator('.dup-group').nth(1).getByTestId('dup-keep-best').click()
  await page.locator('#confirm-modal.visible #btn-confirm-ok').click()
  await expect(summary).toContainText('1.0 MB')
  await expect(page.locator('.dup-group')).toHaveCount(1)

  await page.locator('#btn-close-dup-cleaner').click()
  await expectCounts(page, COUNT - 2, IN_COLLECTION - 1)
  await expect(card(page, ids[1]!)).toHaveCount(0)
})

test('ticks go from the pictures under the results too when the picked ones were sent on', async ({ page }) => {
  await openWordLibrary(page, library)
  await searchFor(page, 'umbrella, rain')
  await expect(closestCards(page).first()).toBeVisible()
  await page.locator('#btn-toggle-select').click()
  await page.locator('#gallery-grid .gallery-item').first().click()
  const under = closestCards(page).first()
  await under.click()
  await expect(under).toHaveClass(/\bselected\b/)
  await page.locator('#btn-send-to-censor').evaluate((node) => (node as HTMLElement).click())
  await expect(page.locator('#view-censor')).toBeVisible()
  await page.locator('#nav-tab-gallery').click()
  await expect(closestCards(page).first()).toBeVisible()
  await expect(page.locator('#view-gallery .gallery-item.selected')).toHaveCount(0)
})

test('OK stays under the pointer while a folder is typed for the copies', async ({ page }) => {
  await openWordLibrary(page, library)
  await page.locator('#btn-toggle-select').click()
  await card(page, ids[0]!).click()
  await page.locator('#btn-copy-selected').evaluate((node) => (node as HTMLElement).click())
  const field = page.locator('#input-modal.visible #input-modal-field')
  await expect(field).toBeVisible()
  await page.evaluate(() => Promise.all(document.getAnimations().map((one) => one.finished.catch(() => null))))
  const ok = page.locator('#btn-input-ok')
  const before = await ok.boundingBox()
  await field.fill('Z:/somewhere else/entirely new')
  await expect(page.locator('.folder-choices-none')).toBeVisible()
  await expect(page.locator('.folder-choice:visible')).toHaveCount(0)
  expect(await ok.boundingBox()).toEqual(before)
  await field.fill('')
  await expect(page.locator('.folder-choice:visible')).not.toHaveCount(0)
  await expect(page.locator('.folder-choices-none')).toBeHidden()
  expect(await ok.boundingBox()).toEqual(before)
})
