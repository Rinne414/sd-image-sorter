import { expect, test, type Page } from '../fixtures/click-ledger'

/** The same training set open in two windows: each window writes its whole draft, and nothing written in the other is lost. */

test.use({ viewport: { width: 1366, height: 768 } })

const IDS = [811, 812]

async function openEditor(page: Page, active: number): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('sd-image-sorter-lang', 'en'))
  await page.route('**/api/image-thumbnail/**', (route) => route.fulfill({ status: 204 }))
  await page.route('**/api/tags/export-preview', (route) => route.fulfill({ json: { results: [] } }))
  await page.route('**/api/dataset/export-preview', (route) => route.fulfill({ json: { total: 0, returned: 0, items: [] } }))
  await page.route('**/api/dataset/vocab', (route) => route.fulfill({ json: { vocab: [] } }))
  await page.route('**/api/prompts/categorize', (route) => route.fulfill({ json: { results: [] } }))
  await page.route('**/api/masks/status', (route) => route.fulfill({ json: { masks: {} } }))
  await page.route('**/api/image-file/**', (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><rect width="80" height="60" fill="#336699"/></svg>',
  }))
  await page.goto('/')
  await page.waitForFunction(() => typeof (window as any).DatasetMaker?._nlTextFor === 'function')
  await page.evaluate(() => (window as any).App.switchView('dataset'))
  await page.waitForFunction(() => {
    const dm = (window as any).DatasetMaker
    return dm?._trainerContractState?.status === 'ready' && dm?._pendingProjectSettings === null
  })
  await page.evaluate(([ids, id]) => {
    const dm = (window as any).DatasetMaker
    dm.imageIds = [...ids]
    for (const one of ids) {
      dm.meta.set(one, { filename: `window-${one}.png`, width: 1024, height: 1024 })
      dm.captions.set(one, '1girl, snow')
    }
    dm._renderQueue()
    dm._setPipelineTab('workbench')
    dm._setActive(id)
  }, [IDS, active] as const)
}

const tags = (page: Page) => page.locator('#dataset-editor-textarea')
/** What this browser keeps of the training set. */
const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem((window as any).DatasetMaker._currentDatasetSessionKey()) || '{}').captionEdits)

test('what was written in one window is not lost when the other one saves', async ({ page, context }) => {
  await openEditor(page, IDS[0]!)
  const other = await context.newPage()
  await openEditor(other, IDS[1]!)

  await tags(page).fill('1girl, written in the first window')
  await expect.poll(() => kept(page)).toMatchObject({ [IDS[0]!]: '1girl, written in the first window' })
  await tags(other).fill('1girl, written in the second window')

  const both = { [IDS[0]!]: '1girl, written in the first window', [IDS[1]!]: '1girl, written in the second window' }
  await expect.poll(() => kept(page)).toEqual(both)
  await expect.poll(() => kept(other)).toEqual(both)
  // It is on the page of the other window as well.
  await other.evaluate((id) => (window as any).DatasetMaker._setActive(id), IDS[0]!)
  await expect(tags(other)).toHaveValue('1girl, written in the first window')
})
