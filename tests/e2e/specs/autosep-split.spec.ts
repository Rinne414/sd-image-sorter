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
