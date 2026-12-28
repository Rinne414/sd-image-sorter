import { expect, test, type Page } from '../fixtures/click-ledger'
import { markModelsReady } from '../fixtures/model-status'

// A request may still be on its way when a test ends.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

/**
 * What a walk through the training page found (2026-12-27):
 *
 *   1. "Revert" and "Undo" of a caption also work on the sentence, not only on
 *      the tags, and Undo brings a reverted text back;
 *   2. the length under the box counts the sentence too;
 *   3. the question before an export says that masks stay behind, and saving a
 *      mask says it once with the way to change it;
 *   4. the tagger list marks the models that must be downloaded first;
 *   5. a text written in two goes steps back in two.
 */

test.use({ viewport: { width: 1366, height: 768 } })

const AI = 'A girl in a red coat walks through the snow.'

async function openEditor(page: Page, masks: Record<string, boolean> = {}): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('sd-image-sorter-lang', 'en'))
  await page.route('**/api/image-thumbnail/**', (route) => route.fulfill({ status: 204 }))
  await page.route('**/api/tags/export-preview', (route) => route.fulfill({ json: { results: [] } }))
  await page.route('**/api/dataset/export-preview', (route) => route.fulfill({ json: { total: 0, returned: 0, items: [] } }))
  await page.route('**/api/dataset/vocab', (route) => route.fulfill({ json: { vocab: [] } }))
  await page.route('**/api/prompts/categorize', (route) => route.fulfill({ json: { results: [] } }))
  await page.route('**/api/masks/status', (route) => route.fulfill({ json: { masks } }))
  await page.route('**/api/masks/801', (route) => (route.request().method() === 'PUT'
    ? route.fulfill({ json: { saved: true, image_id: 801, width: 1, height: 1 } })
    : route.fulfill({ status: 404, json: { error: 'no mask' } })))
  await page.route('**/api/image-file/**', (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#336699"/></svg>',
  }))
  await page.goto('/')
  await page.waitForFunction(() => typeof (window as any).DatasetMaker?._nlTextFor === 'function')
  await page.evaluate(() => (window as any).App.switchView('dataset'))
  await page.waitForFunction(() => {
    const dm = (window as any).DatasetMaker
    return dm?._trainerContractState?.status === 'ready' && dm?._pendingProjectSettings === null
  })
  await page.evaluate((sentence) => {
    const dm = (window as any).DatasetMaker
    dm.imageIds = [801, 802]
    for (const id of dm.imageIds) {
      dm.meta.set(id, { filename: `steps-${id}.png`, width: 1024, height: 1024 })
      dm.captions.set(id, '1girl, snow')
      dm.nlCaptions.set(id, sentence)
      dm.captionType.set(id, 'mixed')
    }
    dm._renderQueue()
    dm._setPipelineTab('workbench')
    dm._setActive(801)
  }, AI)
}

const tags = (page: Page) => page.locator('#dataset-editor-textarea')
const sentence = (page: Page) => page.locator('#dataset-editor-nl')

test('a sentence written by hand goes back to the AI text and can be fetched again', async ({ page }) => {
  await openEditor(page)
  await expect(sentence(page)).toHaveValue(AI)

  await sentence(page).fill('My own sentence.')
  await page.locator('#btn-dataset-revert-caption').click()
  await expect(sentence(page)).toHaveValue(AI)
  await expect(tags(page)).toHaveValue('1girl, snow')
  expect(await page.evaluate(() => (window as any).DatasetMaker.nlEdits.has(801))).toBe(false)

  await page.locator('#btn-dataset-undo-caption').click()
  await expect(sentence(page)).toHaveValue('My own sentence.')
  await page.locator('#btn-dataset-undo-caption').click()
  await expect(sentence(page)).toHaveValue(AI)

  await page.locator('#btn-dataset-undo-caption').click()
  await expect(page.locator('#toast-container')).toContainText('Nothing to undo for this caption.')
})

test('tags and sentence step back in the order they were written', async ({ page }) => {
  await openEditor(page)
  await tags(page).click()
  await tags(page).press('End')
  await tags(page).pressSequentially(', coat')
  await tags(page).blur()
  await sentence(page).fill('My own sentence.')
  await sentence(page).blur()

  await page.locator('#btn-dataset-undo-caption').click()
  await expect(sentence(page)).toHaveValue(AI)
  await expect(tags(page)).toHaveValue('1girl, snow, coat')
  await page.locator('#btn-dataset-undo-caption').click()
  await expect(tags(page)).toHaveValue('1girl, snow')
})

for (const [name, box, first] of [
  ['tags', '#dataset-editor-textarea', '1girl, snow'],
  ['the sentence', '#dataset-editor-nl', AI],
] as const) {
  test(`${name} written in two goes step back in two`, async ({ page }) => {
    await openEditor(page)
    const field = page.locator(box)
    const write = async (text: string) => {
      await field.click()
      await field.press('ControlOrMeta+End')
      await field.pressSequentially(text)
      await field.blur()
    }
    await write(', one')
    await page.locator('#btn-dataset-next-image').click()
    await page.locator('#btn-dataset-prev-image').click()
    await write(', two')
    await expect(field).toHaveValue(`${first}, one, two`)

    await page.locator('#btn-dataset-undo-caption').click()
    await expect(field).toHaveValue(`${first}, one`)
    await page.locator('#btn-dataset-undo-caption').click()
    await expect(field).toHaveValue(first)
  })
}

for (const [where, ids] of [['of the library', [801, 802]], ['of a folder', [-801, -802]]] as const) {
  test(`the last words are kept when the picture ${where} changes right after them`, async ({ page }) => {
    await openEditor(page)
    const kept = await page.evaluate(([a, b]) => {
      const dm = (window as any).DatasetMaker
      const box = (id: string) => document.getElementById(id) as HTMLTextAreaElement
      const type = (id: string, text: string) => {
        box(id).value = text
        box(id).dispatchEvent(new Event('input', { bubbles: true }))
      }
      dm.imageIds = [a, b]
      for (const id of dm.imageIds) {
        dm.meta.set(id, { filename: `last-${id}.png`, abs_path: `L:/x/last${id}.png`, width: 64, height: 64 })
        dm.captions.set(id, '1girl')
        dm.nlCaptions.set(id, 'A girl.')
        dm.captionType.set(id, 'mixed')
      }
      // No pause anywhere: tags and a sentence on the first picture, the same on the second.
      const texts: string[] = []
      dm._setActive(a)
      type('dataset-editor-textarea', '1girl, hat')
      type('dataset-editor-nl', 'A girl in a hat.')
      dm._setActive(b)
      type('dataset-editor-textarea', '1girl, coat')
      type('dataset-editor-nl', 'A girl in a coat.')
      for (const id of [a, b]) {
        dm._setActive(id)
        texts.push(box('dataset-editor-textarea').value, box('dataset-editor-nl').value)
      }
      return texts
    }, ids)
    expect(kept).toEqual(['1girl, hat', 'A girl in a hat.', '1girl, coat', 'A girl in a coat.'])
  })
}

test('reverting a caption nobody changed says so', async ({ page }) => {
  await openEditor(page)
  await page.locator('#btn-dataset-revert-caption').click()
  await expect(page.locator('#toast-container')).toContainText('You changed nothing in this caption.')
})

test('the length counts what the trainer reads: tags, sentence or both', async ({ page }) => {
  await openEditor(page)
  const counter = page.locator('#dataset-token-counter')
  await expect(counter).toContainText('2 tags + sentence · ≈')
  const tokens = async () => Number((await counter.textContent())!.match(/≈(\d+)/)![1])
  const both = await tokens()

  await page.evaluate(() => {
    const dm = (window as any).DatasetMaker
    dm.captionType.set(801, 'booru')
    dm._applyCaptionBoxVisibility(801)
  })
  await expect(counter).toContainText('2 tags · ≈')
  expect(await tokens()).toBeLessThan(both)
  await page.evaluate(() => {
    const dm = (window as any).DatasetMaker
    dm.captionType.set(801, 'nl')
    dm._applyCaptionBoxVisibility(801)
  })
  await expect(counter).toHaveText(/^sentence · ≈\d+ tokens/)
})

test('the question before an export says that the masks stay behind', async ({ page }) => {
  await openEditor(page, { 801: true, 802: false })
  await page.evaluate(() => {
    const folder = document.getElementById('dataset-output-folder') as HTMLInputElement
    folder.value = 'C:/training/masks'
    folder.dispatchEvent(new Event('input', { bubbles: true }))
    ;(window as any).DatasetMaker._showConfirmModal()
  })
  const summary = page.locator('#dataset-confirm-summary')
  await expect(summary).toContainText('1 picture has a training mask. It is not exported')

  await page.evaluate(() => {
    const dm = (window as any).DatasetMaker
    dm._hideConfirmModal()
    const format = document.getElementById('dataset-mask-export') as HTMLSelectElement
    format.value = [...format.options].find((option) => option.value !== 'none' && !option.disabled)!.value
    dm._showConfirmModal()
  })
  await expect(summary.locator('li').first()).toBeVisible()
  await page.waitForTimeout(400)
  await expect(summary).not.toContainText('training mask. It is not exported')
})

test('saving a mask says once that exports leave it out, and leads to the choice', async ({ page }) => {
  await openEditor(page)
  const save = async () => {
    await page.locator('#btn-dataset-mask-edit').click()
    await expect(page.locator('#mask-editor-status')).toContainText('No mask yet')
    const box = (await page.locator('#mask-editor-canvas').boundingBox())!
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5, { steps: 4 })
    await page.mouse.up()
    await page.locator('#mask-editor-save').click()
    await expect(page.locator('#mask-editor-modal')).toBeHidden()
  }
  const toasts = page.locator('#toast-container')

  await save()
  await expect(toasts).toContainText('Exports leave masks out until you choose a mask format.')
  await toasts.getByRole('button', { name: 'Choose' }).click()
  await expect(page.locator('.dataset-maker')).toHaveAttribute('data-active-tab', 'export')
  const field = page.locator('label', { has: page.locator('#dataset-mask-export') })
  await expect(field).toBeInViewport()

  await page.evaluate(() => (window as any).DatasetMaker._setPipelineTab('workbench'))
  await expect(toasts).not.toContainText('Exports leave masks out')
  await save()
  await expect(toasts).toContainText('Training mask saved')
  await expect(toasts).not.toContainText('Exports leave masks out')
})

test('both lists of taggers say which model must be downloaded first', async ({ page }) => {
  await markModelsReady(page, ['toriigate', 'florence2'])
  await page.route('**/api/tagger/models', (route) => route.fulfill({
    json: {
      default: 'wd-swinv2-tagger-v3',
      models: ['wd-swinv2-tagger-v3', 'wd-eva02-large-tagger-v3'].map((name) => ({ name, best_for: 'tests', runtime_safety_tier: 'stable' })),
    },
  }))
  await openEditor(page)
  await page.route('**/api/models/status', async (route) => {
    const body = await (await route.fetch()).json()
    const card = body.models.find((one: { id: string }) => one.id === 'wd14')
    Object.assign(card, { status: 'ready', available: true, installed_variants: ['wd-swinv2-tagger-v3'] })
    await route.fulfill({ json: body })
  })
  await page.evaluate(() => (window as any).SmartTag.open())
  const options = page.locator('#smart-tag-tagger-1 option')
  await expect(options.nth(1)).toContainText(/Download first \(.+[GM]B\)/)
  await expect(options.nth(0)).not.toContainText('Download first')
  await expect(page.locator('#smart-tag-tagger-1')).toHaveValue('wd-swinv2-tagger-v3')
  await page.evaluate(() => (window as any).SmartTag.close())

  await page.evaluate(() => (window as any).App.switchView('gallery'))
  await page.evaluate(() => (window as any).showModal('tag-modal'))
  await page.locator('#tagger-model-current').click()
  const card = (name: string) => page.locator(`#tag-model-choice-list [data-model-value="${name}"]`)
  await expect(card('wd-eva02-large-tagger-v3')).toContainText(/Download first \(.+[GM]B\)/)
  await expect(card('wd-swinv2-tagger-v3')).not.toContainText('Download first')
  await card('wd-eva02-large-tagger-v3').click()
  await expect(page.locator('#tagger-model-current-note')).toHaveText(/^Download first \(.+[GM]B\)$/)
})
