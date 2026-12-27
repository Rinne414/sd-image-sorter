import { expect, test, type Page } from '../fixtures/click-ledger'

/**
 * The lists of taggers are read from the top: the one this computer should use stands first, then those that are
 * on the disk. The full file of a tagger whose light file gives the same tags is listed only when it is here.
 */

const LIGHT = 'pixai-tagger-v1.0-light'
const FULL = 'pixai-tagger-v1.0'

/** The program answers as on a computer with these taggers on its disk, where the light PixAI is the best choice. */
async function computerWith(page: Page, here: string[]) {
  await page.route('**/api/tagger/models', async (route) => {
    const answer = await route.fetch()
    const json = await answer.json()
    const models = json.models.map((model: { name: string }) => ({ ...model, recommended: model.name === LIGHT }))
    await route.fulfill({ response: answer, json: { ...json, default: LIGHT, models } })
  })
  await page.route('**/api/models/status*', async (route) => {
    const answer = await route.fetch()
    const json = await answer.json()
    const models = json.models.map((card: { id: string; variants?: string[] }) =>
      card.id === 'wd14' ? { ...card, status: 'ready', installed_variants: here } : { ...card, status: 'missing', available: false })
    await route.fulfill({ response: answer, json: { ...json, models } })
  })
  await page.goto('/?shell=today')
  await page.waitForSelector('html[data-app-ready="1"]')
}

// The program may still ask for the state of the models when a test is over.
test.afterEach(async ({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

async function galleryList(page: Page): Promise<string[]> {
  await page.evaluate(() => (window as any).showModal('tag-modal'))
  await expect(page.locator('#tagger-model-current-title')).toHaveText(LIGHT)
  await page.locator('#tagger-model-current').click()
  const cards = page.locator('#tag-model-choice-list .tagger-model-choice')
  await expect(cards.filter({ hasText: 'Download first' }).first()).toBeVisible()
  return cards.evaluateAll((all) => all.map((card) => (card as HTMLElement).dataset.modelValue || ''))
}

test('the recommended tagger stands first, then those on the disk, and your own file last', async ({ page }) => {
  await computerWith(page, ['wd-vit-tagger-v3', 'camie-tagger-v2'])
  const names = await galleryList(page)
  expect(names.slice(0, 3)).toEqual([LIGHT, 'wd-vit-tagger-v3', 'camie-tagger-v2'])
  expect(names.at(-1)).toBe('custom')
  expect(names).toContain('wd-eva02-large-tagger-v3')
  expect(names, 'the same tags for twice the download').not.toContain(FULL)
})

test('"Which model should I pick?" answers in the window, and an answer is taken with one press', async ({ page }) => {
  await computerWith(page, ['wd-vit-tagger-v3'])
  await galleryList(page)
  const advice = page.locator('#tagger-advice')
  await advice.locator('summary').click()
  const forEveryone = advice.locator('[data-advised-tagger="haruka-tagger"]')
  await expect(forEveryone).toHaveAttribute('aria-pressed', 'false')
  await forEveryone.click()
  await expect(forEveryone).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#tagger-model-current-title')).toHaveText('haruka-tagger')
  await expect(page.locator('#tag-model-select')).toHaveValue('haruka-tagger')

  // Who wants sentences is brought to the tab that writes them, where this question has no place.
  await advice.locator('[data-advised-tab="smart"]').click()
  await expect(page.locator('.tagger-tab[data-tagger-tab="smart"]')).toHaveAttribute('aria-selected', 'true')
  await expect(advice).toBeHidden()
})

test('who has the full file sees it, and the description window has the same order', async ({ page }) => {
  await computerWith(page, [FULL])
  expect((await galleryList(page)).slice(0, 2)).toEqual([LIGHT, FULL])
  await page.evaluate(() => (window as any).hideModal('tag-modal'))
  await page.evaluate(() => { void (window as any).SmartTag.open() })
  const options = page.locator('#smart-tag-tagger-1 option')
  await expect(options.filter({ hasText: 'Download first' }).first()).toBeAttached()
  expect((await options.evaluateAll((all) => all.map((one) => (one as HTMLOptionElement).value))).slice(0, 2)).toEqual([LIGHT, FULL])
})
