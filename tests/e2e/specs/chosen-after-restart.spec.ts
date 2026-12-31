import { expect, test } from '../fixtures/click-ledger'
import { makeWordLibrary, openWordLibrary, removeWordLibrary, type WordLibrary } from '../fixtures/word-library'

/** What was chosen before the program was closed is shown as chosen when it opens again. */

const FROM_NAI = 3
let library: WordLibrary

test.beforeEach(async ({ request }, info) => {
  library = await makeWordLibrary(request, { name: `Chosen before ${info.testId}`, prefix: 'chosen-', dir: 'chosen-after-restart', count: 7, tags: {}, fromNovelAI: FROM_NAI })
})

test.afterEach(({ request }) => removeWordLibrary(request, library))

test('the generator whose pictures are listed is the one that is marked', async ({ page }) => {
  await openWordLibrary(page, library)
  const tab = (name: string) => page.locator(`#generator-tabs .gen-tab[data-gen="${name}"]`)
  await tab('nai').click()
  await expect(page.locator('#gallery-grid .gallery-item')).toHaveCount(FROM_NAI)

  await page.reload()
  await expect(page.locator('#gallery-grid .gallery-item')).toHaveCount(FROM_NAI)
  await expect(tab('nai')).toHaveAttribute('aria-selected', 'true')
  await expect(tab('all')).toHaveAttribute('aria-selected', 'false')

  // Any other way to change the filters marks it as well.
  await page.evaluate(() => { (window as any).App.updateFilters((filters: any) => { filters.generators = ['comfyui'] }) })
  await expect(tab('comfyui')).toHaveAttribute('aria-selected', 'true')
  await expect(tab('nai')).toHaveAttribute('aria-selected', 'false')
})

test('the brush of the censor page keeps its size', async ({ page }) => {
  await openWordLibrary(page, library)
  const openCensor = () => page.evaluate(async () => {
    const { App } = window as any
    App.addToCensorQueue(App.AppState.images.slice(0, 1).map((image: { id: number }) => image.id))
  })
  await openCensor()
  const size = page.locator('#tool-size')
  await expect(size).toHaveValue('30')
  await size.fill('115')
  await size.blur()
  await page.keyboard.press(']')
  await expect(size).toHaveValue('120')

  await page.reload()
  await expect(size).toHaveValue('120')
  await expect(page.locator('#tool-size-value')).toHaveText('120')
  expect(await page.evaluate('CensorState.brushSize')).toBe(120)
})
