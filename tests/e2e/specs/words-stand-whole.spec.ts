import { expect, test } from '../fixtures/click-ledger'
import { markModelsReady } from '../fixtures/model-status'
import { cleanupImages, seedImages } from '../fixtures/seed-images'
import { faultsOfWords, scrollFurther, wordsSettled } from '../fixtures/words'

/**
 * On every page the words stand whole, inside their buttons and beside each other: in both languages, in the
 * letters of the computer and in wide ones (DejaVu Sans of a Linux is as wide as Verdana).
 */

const VIEWS = ['gallery', 'reader', 'sorting', 'censor', 'similar', 'dataset', 'makeset', 'artist', 'stylemap', 'promptlab', 'reverse']
/** Pages that are several behind tabs. */
const TABS: Record<string, string[]> = {
  sorting: ['[data-sorting-sub="autosep"]', '[data-sorting-sub="manual"]'],
  dataset: ['#dataset-tab-import', '#dataset-tab-workbench', '#dataset-tab-export'],
}
const SEED = { prefix: 'a-rather-long-name-of-a-picture-', token: 'wordsstandwhole', count: 24, dir: 'words-stand-whole' }
const SCREENS = 4

test.beforeAll(() => { seedImages(SEED) })
test.afterAll(() => { cleanupImages(SEED.prefix, [SEED.dir]) })

for (const lang of ['en', 'zh-CN']) for (const font of ['', 'Verdana']) test(`words stand whole on every page, ${lang}${font ? ' in wide letters' : ''}`, async ({ page }) => {
  test.setTimeout(300_000)
  await page.addInitScript((to) => { localStorage.setItem('sd-image-sorter-lang', to) }, lang)
  await markModelsReady(page, [])
  // Some originals are gone, and folders are deep and called by more than one word.
  await page.route('**/api/images/missing-summary*', async (route) => route.fulfill({ json: { ...await (await route.fetch()).json(), total: 12 } }))
  await page.route('**/api/folders', (route) => route.fulfill({ json: { folders: ['src', 'pictures-of-the-evening/lighthouse', 'words-stand-whole'].map((folder) => `D:/pictures/.tmp/${folder}`) } }))
  const faults: string[] = []
  for (const [width, height] of [[1280, 720], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.appReady)).toBe('1')
    if (font) await page.addStyleTag({ content: `* { font-family: ${font}, sans-serif !important }` })
    const look = async (where: string) => {
      for (let screen = 0; screen < SCREENS && (!screen || await scrollFurther(page)); screen += 1) {
        await wordsSettled(page)
        faults.push(...(await faultsOfWords(page)).map((fault) => `${width} ${where}${screen ? ', further down' : ''}: ${fault}`))
      }
    }
    await page.evaluate(() => { (window as any).EntryPage.show() })
    await expect(page.locator('#entry-page')).toBeVisible()
    await look('first page')
    await page.evaluate(() => { (window as any).EntryPage.hide() })
    for (const view of VIEWS) {
      await page.evaluate((to) => { void (window as any).App.switchView(to) }, view)
      await expect(page.locator(`#view-${view}`)).toBeVisible()
      for (const tab of TABS[view] ?? ['']) {
        if (tab) await page.locator(tab).click()
        await look(`${view} ${tab}`)
      }
    }
    await page.evaluate(() => { void (window as any).App.switchView('gallery') })
    await page.locator('#gallery-grid .gallery-item[data-id]').first().waitFor()
    await page.evaluate(() => {
      void (window as any).Gallery.openPreview(Number(document.querySelector<HTMLElement>('#gallery-grid .gallery-item[data-id]')!.dataset.id))
    })
    await expect(page.locator('#image-modal')).toHaveClass(/visible/)
    await expect(page.locator('.modal-color-swatch').first()).toBeAttached()
    await look('large picture')
  }
  expect([...new Set(faults)]).toEqual([])
})
