import { expect, test } from '../fixtures/click-ledger'
import { makeWordLibrary, numbers, openWordLibrary, removeWordLibrary, type WordLibrary } from '../fixtures/word-library'

/**
 * "Split into subfolders" of "By rule" says what comes of it before anything moves.
 *
 * The page named the target folder only; which folders a split makes and how
 * many pictures go into each was seen on the disk afterwards. The question
 * before a run named neither them nor the conditions.
 *
 * Real backend, a library of its own: 12 pictures, four from NovelAI, the
 * others from ComfyUI; three of them have the tag rain. Nothing is moved.
 */

let library: WordLibrary | undefined

test.beforeAll(async ({ request }) => {
  library = await makeWordLibrary(request, {
    name: 'Split by rule', prefix: 'split-', dir: 'autosep-split', count: 12, fromNovelAI: 4,
    tags: { '1girl': numbers(0, 11), rain: [2, 3, 4] },
  })
})

test.afterAll(({ request }) => removeWordLibrary(request, library))

test('a run asked for in one library is not asked about, and moves nothing, in the library that was opened meanwhile', async ({ page }) => {
  await openWordLibrary(page, library!, 'en')
  let letGo: () => void = () => {}
  const isOpen = new Promise<void>((resolve) => { letGo = resolve })
  let asked = 0
  let moved = 0
  await page.route('**/api/batch-move', (route) => { moved += 1; return route.fulfill({ status: 500, json: { detail: 'not in this test' } }) })
  await page.route('**/api/batch-move/folders', async (route) => { asked += 1; await isOpen; await route.continue() })
  await page.evaluate(() => {
    const w = window as any
    w.App.switchView('sorting')
    w._switchSortingSub('autosep')
    w.setAutoSepFilters({ ...w.FilterStore.createDefaultFilterState(), tags: ['1girl'] })
    w.updateAutoSepPreview()
  })
  await expect(page.locator('#autosep-preview .stat-number')).toHaveText('12')
  await page.locator('#autosep-destination').fill('L:\\nowhere\\sorted')
  await page.locator('#autosep-split-by').selectOption('generator')
  await page.locator('#btn-execute-autosep').click()
  await expect.poll(() => asked).toBeGreaterThan(0)
  await page.evaluate(() => { void (window as any).LibraryWorkspace.setCurrentLibraryId('main') })
  await expect.poll(() => page.evaluate(() => (window as any).LibraryWorkspace.getCurrentLibraryId())).toBe('main')
  letGo()
  await expect(page.locator('.toast', { hasText: 'Nothing was started: another library was opened' })).toBeVisible()
  await expect(page.locator('#confirm-modal')).toBeHidden()
  expect(moved).toBe(0)
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('the page and the question before a run name the folders, their pictures and the conditions', async ({ page }) => {
  await openWordLibrary(page, library!, 'en')
  await page.evaluate(() => {
    const w = window as any
    w.App.switchView('sorting')
    w._switchSortingSub('autosep')
    w.setAutoSepFilters({ ...w.FilterStore.createDefaultFilterState(), tags: ['1girl'] })
    w.updateAutoSepPreview()
  })
  const says = page.locator('#autosep-split-result')
  await expect(page.locator('#autosep-preview .stat-number')).toHaveText('12')
  await expect(says).toBeHidden()

  await page.locator('#autosep-split-by').selectOption('generator')
  await expect(says).toHaveText('2 folders: comfyui (8), nai (4)')
  await expect(page.locator('#autosep-split-by-help')).toBeHidden()

  // Fewer pictures: the folders follow.
  await page.evaluate(() => {
    const w = window as any
    w.setAutoSepFilters({ ...w.FilterStore.createDefaultFilterState(), tags: ['rain'] })
    w.updateAutoSepPreview()
  })
  await expect(says).toHaveText('2 folders: nai (2), comfyui (1)')

  await page.locator('#autosep-destination').fill('L:\\nowhere\\sorted')
  await page.locator('#btn-execute-autosep').click()
  await expect(page.locator('#confirm-modal')).toBeVisible()
  await expect(page.locator('#confirm-list li')).toHaveText([/^Tags: rain$/, /^nai\s*2 pictures$/, /^comfyui\s*1 picture$/])
  await page.locator('#btn-confirm-cancel').click()

  await page.locator('#autosep-split-by').selectOption('')
  await expect(says).toBeHidden()
  await expect(page.locator('#autosep-split-by-help')).toBeVisible()
})

test('the line of folders goes when a condition changes and the pictures have not been counted again', async ({ page }) => {
  await openWordLibrary(page, library!, 'en')
  await page.evaluate(() => {
    const w = window as any
    w.App.switchView('sorting')
    w._switchSortingSub('autosep')
    w.setAutoSepFilters({ ...w.FilterStore.createDefaultFilterState(), tags: ['1girl'] })
    w.updateAutoSepSummary()
    w.updateAutoSepPreview()
  })
  await expect(page.locator('#autosep-preview .stat-number')).toHaveText('12')
  await page.locator('#autosep-split-by').selectOption('generator')
  const says = page.locator('#autosep-split-result')
  await expect(says).toHaveText('2 folders: comfyui (8), nai (4)')

  await page.locator('#autosep-filter-summary .autosep-filter-chip-clear').first().click()
  await expect(page.locator('#autosep-preview .stat-number')).toHaveText('0')
  await expect(says).toBeHidden()
  await expect(page.locator('#autosep-split-by-help')).toBeVisible()
})

test('many folders: every one of them can be read, on the page and in the question', async ({ page }) => {
  const folders = Array.from({ length: 20 }, (_, index) => ({ folder: `model-${index + 1}`, count: 40 - index }))
  await page.route('**/api/batch-move/folders', (route) => route.fulfill({ json: { folders } }))
  await openWordLibrary(page, library!, 'en')
  await page.evaluate(() => {
    const w = window as any
    w.App.switchView('sorting')
    w._switchSortingSub('autosep')
    w.setAutoSepFilters({ ...w.FilterStore.createDefaultFilterState(), tags: ['1girl'] })
    w.updateAutoSepPreview()
  })
  await expect(page.locator('#autosep-preview .stat-number')).toHaveText('12')
  await page.locator('#autosep-split-by').selectOption('checkpoint')
  const says = page.locator('#autosep-split-result')
  await expect(says).toHaveText('20 folders: model-1 (40), model-2 (39), model-3 (38), model-4 (37) and 16 more')

  await says.getByRole('button', { name: 'and 16 more' }).click()
  await expect(says.locator('.autosep-split-row')).toHaveCount(20)
  await expect(says.locator('.autosep-split-row').last()).toHaveText(/^model-20\s*21$/)
  await expect(says.getByRole('button', { name: 'Show fewer' })).toBeFocused()
  await says.getByRole('button', { name: 'Show fewer' }).click()
  await expect(says).not.toContainText('model-20')

  await page.locator('#autosep-destination').fill('L:\\nowhere\\sorted')
  await page.locator('#btn-execute-autosep').click()
  // The conditions, then all twenty; the buttons of the question stay on the screen.
  const rows = page.locator('#confirm-list li')
  await expect(rows).toHaveCount(21)
  await rows.last().scrollIntoViewIfNeeded()
  await expect(rows.last()).toBeInViewport()
  await expect(rows.last()).toHaveText(/^model-20\s*21 pictures$/)
  await expect(page.locator('#btn-confirm-ok')).toBeInViewport()
  await page.locator('#btn-confirm-cancel').click()
})
