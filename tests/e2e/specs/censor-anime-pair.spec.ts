import { expect, test, type Page } from '../fixtures/click-ledger'
import { cleanupImages, seedImages } from '../fixtures/seed-images'
import { markModelsReady } from '../fixtures/model-status'

/**
 * The anime pair is the detector that leaves out the least. It is offered once, where the first detection
 * starts, and what happens then follows the answer: the pair looks, or the detector that was there.
 */

test.describe.configure({ mode: 'serial' })
test.use({ animePairAnswer: null })

const PREFIX = 'animepair-'
const TOKEN = 'animepairtoken'
let ids: number[] = []

test.beforeAll(async ({ request }) => {
  seedImages({ prefix: PREFIX, token: TOKEN, count: 2, dir: PREFIX })
  const found = await (await request.get(`/api/images?prompts=${TOKEN}&limit=10`)).json()
  ids = found.images.map((image: { id: number }) => image.id)
  expect(ids).toHaveLength(2)
})

test.afterAll(() => cleanupImages(PREFIX, [PREFIX]))

const pairFile = { name: 'miku_anime_seg_m.onnx', path: 'L:/models/yolo/miku_anime_seg_m.onnx', size_mb: 45.4, profile: 'privacy-censor', recommended_for_censor: true, is_anime_pair: true, capabilities: { supports_mask_output: true } }

function detectors(hasPair: boolean) {
  return {
    status: 'ok',
    recommended_backend: hasPair ? 'legacy' : 'nudenet',
    has_anime_pair: hasPair,
    models: [
      { id: 'legacy', name: 'Legacy YOLO', available: hasPair, files: hasPair ? [pairFile] : [], general_model_count: 0, default_model_path: hasPair ? pairFile.path : null, capabilities: {} },
      { id: 'nudenet', name: 'NudeNet v3', available: true, model_downloaded: true, recommended: true, capabilities: {} },
      { id: 'sam3', name: 'SAM 3', available: false, message: 'not here', capabilities: {} },
    ],
  }
}

/** A computer with NudeNet only, where nobody has answered the offer; the download brings the pair. */
async function newComputer(page: Page, { hasPair = false, downloads = true } = {}) {
  const seen = { asked: [] as Array<Record<string, any>>, downloads: [] as string[] }
  let here = hasPair
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
  await markModelsReady(page, ['censor-nudenet'])
  await page.route('**/api/censor/models', (route) => route.fulfill({ json: detectors(here) }))
  await page.route('**/api/censor/detect', (route) => {
    seen.asked.push(route.request().postDataJSON())
    return route.fulfill({ json: { status: 'ok', image_id: ids[0], model_type: 'x', model_classes: ['pussy'], detections: [{ class: 'pussy', confidence: 0.8, box: [8, 8, 24, 24] }], warnings: [] } })
  })
  await page.route('**/api/models/prepare', (route) => {
    seen.downloads.push(route.request().postDataJSON().model_id)
    here = downloads
    return route.fulfill({ json: { status: 'downloading', model_id: 'censor-anime', run_id: 1 } })
  })
  await page.route('**/api/models/download-progress', (route) => route.fulfill({
    json: { active: false, prepare_result: seen.downloads.length ? { active: false, model_id: 'censor-anime', run_id: 1, status: downloads ? 'done' : 'error', message: downloads ? 'ok' : 'No connection.' } : null },
  }))
  return seen
}

async function openEditor(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => typeof (window as any).App?.addToCensorQueue === 'function')
  await page.evaluate((all) => { (window as any).App.addToCensorQueue(all) }, ids)
  await expect(page.locator('#view-censor.active')).toBeVisible()
  await expect(page.locator('#censor-queue-list .queue-thumb-v2')).toHaveCount(2)
  // The first picture is chosen and drawn a moment after the queue is there.
  await expect.poll(() => page.evaluate(() => {
    const state = (window as any).__CENSOR_STATE__
    return Boolean(state?.activeId) && !state.isLoadingImage
  })).toBe(true)
}

const question = (page: Page) => page.locator('#confirm-modal')
const detect = (page: Page) => page.locator('#btn-auto-detect-current').click()

test('the offer names the size, and "Download" brings the pair and uses it for this detection', async ({ page }) => {
  const seen = await newComputer(page)
  await openEditor(page)

  await detect(page)
  await expect(question(page)).toBeVisible()
  await expect(question(page)).toContainText('106 MB')
  expect(seen.asked).toEqual([])
  await question(page).getByRole('button', { name: 'Download' }).click()

  await expect.poll(() => seen.asked.length).toBe(1)
  expect(seen.downloads).toEqual(['censor-anime'])
  expect(seen.asked[0]).toMatchObject({ model_type: 'legacy', model_path: '', confidence_threshold: 0.5 })
})

test('who says no goes on with the detector that is there and is not asked again', async ({ page }) => {
  const seen = await newComputer(page)
  await openEditor(page)

  await detect(page)
  await question(page).locator('#btn-confirm-cancel').click()
  await expect.poll(() => seen.asked.length).toBe(1)
  expect(seen.asked[0]).toMatchObject({ model_type: 'nudenet' })

  await detect(page)
  await expect.poll(() => seen.asked.length).toBe(2)
  await openEditor(page)
  await detect(page)
  await expect.poll(() => seen.asked.length).toBe(3)
  await expect(question(page)).toBeHidden()
  expect(seen.downloads).toEqual([])
})

test('a question closed without an answer is no "no": it waits until the page is opened anew', async ({ page }) => {
  const seen = await newComputer(page)
  await openEditor(page)

  await detect(page)
  await expect(question(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.poll(() => seen.asked.length).toBe(1)
  expect(seen.asked[0]).toMatchObject({ model_type: 'nudenet' })
  await detect(page)
  await expect.poll(() => seen.asked.length).toBe(2)
  await expect(question(page)).toBeHidden()

  await openEditor(page)
  await detect(page)
  await expect(question(page)).toBeVisible()
  // Another window of the program asks something: that is no answer either.
  await page.evaluate(() => (window as any).App.showConfirm('Another question', '', null, null, { okKey: 'answer.delete' }))
  await expect.poll(() => seen.asked.length).toBe(3)
  expect(await page.evaluate(() => localStorage.getItem('sd-censor-anime-pair'))).toBeNull()
})

test('a download that fails leaves the detection to the detector that is there', async ({ page }) => {
  const seen = await newComputer(page, { downloads: false })
  await openEditor(page)

  await detect(page)
  await question(page).getByRole('button', { name: 'Download' }).click()

  await expect.poll(() => seen.asked.length).toBe(1)
  expect(seen.asked[0]).toMatchObject({ model_type: 'nudenet' })
  await detect(page)
  await expect.poll(() => seen.asked.length).toBe(2)
  await expect(question(page)).toBeHidden()
})

test('with the pair here nothing is asked, and the settings say what looks', async ({ page }) => {
  const seen = await newComputer(page, { hasPair: true })
  await openEditor(page)

  await detect(page)
  await expect.poll(() => seen.asked.length).toBe(1)
  expect(seen.asked[0]).toMatchObject({ model_type: 'legacy' })
  await expect(question(page)).toBeHidden()
  await page.locator('#btn-open-detect-modal').click()
  const cards = page.locator('#censor-capability-panel .censor-capability-card')
  await expect(cards.first()).toContainText('Two models for anime pictures that look together')
  await expect(cards.first()).toHaveClass(/is-recommended/)
  await expect(cards.nth(1)).not.toHaveClass(/is-recommended/)
})

for (const looksFirst of [true, false]) test(`a pair set up in the Model Center is used at once, also where an older model was remembered${looksFirst ? '' : '; a model picked before the first detection stays'}`, async ({ page }) => {
  const older = { ...pairFile, name: 'wenaka_yolov8s-seg.onnx', path: 'L:/models/yolo/wenaka_yolov8s-seg.onnx', is_anime_pair: false }
  const seen = await newComputer(page)
  await page.addInitScript((path) => {
    if (!sessionStorage.getItem('older-path')) localStorage.setItem('censor_model_path', path)
    sessionStorage.setItem('older-path', '1')
  }, older.path)
  let hasPair = false
  await page.route('**/api/censor/models', (route) => {
    const answer = detectors(true)
    answer.models[0].files = hasPair ? [pairFile, older] : [older]
    answer.models[0].default_model_path = (hasPair ? pairFile : older).path
    return route.fulfill({ json: { ...answer, has_anime_pair: hasPair, recommended_backend: hasPair ? 'legacy' : 'both' } })
  })
  await openEditor(page)
  await expect(page.locator('#censor-model-type')).toHaveValue('both')

  hasPair = true
  await page.evaluate(() => { document.dispatchEvent(new CustomEvent('model-status-changed', { detail: { modelId: 'censor-anime' } })) })
  await expect(page.locator('#censor-model-type')).toHaveValue('legacy')
  expect(await page.evaluate(() => localStorage.getItem('censor_model_path'))).toBe('')
  if (looksFirst) {
    await detect(page)
    await expect.poll(() => seen.asked.length).toBe(1)
    expect(seen.asked[0]).toMatchObject({ model_type: 'legacy', model_path: '' })
    await expect(question(page)).toBeHidden()
  }

  // Picked by hand afterwards: that one looks, today and after a reload.
  await page.evaluate((path) => {
    const list = document.getElementById('censor-model-file') as HTMLSelectElement
    list.value = path
    list.dispatchEvent(new Event('change', { bubbles: true }))
  }, older.path)
  const before = seen.asked.length
  await detect(page)
  await expect.poll(() => seen.asked.length).toBe(before + 1)
  await openEditor(page)
  await detect(page)
  await expect.poll(() => seen.asked.length).toBe(before + 2)
  expect(seen.asked.slice(before).map((asked) => asked.model_path)).toEqual([older.path, older.path])
})

test('a pair that arrives while the detectors are still being read is not missed', async ({ page }) => {
  await newComputer(page)
  let asked = 0
  let hasPair = false
  let letGo = () => {}
  const held = new Promise<void>((done) => { letGo = done })
  await page.route('**/api/censor/models', async (route) => {
    asked += 1
    const answer = detectors(hasPair)
    if (asked === 1) await held
    return route.fulfill({ json: answer })
  })
  await openEditor(page)
  await expect.poll(() => asked).toBe(1)

  hasPair = true
  await page.evaluate(() => { document.dispatchEvent(new CustomEvent('model-status-changed', { detail: { modelId: 'censor-anime' } })) })
  letGo()
  await expect.poll(() => asked).toBe(2)
  await expect.poll(() => page.evaluate(() => (window as any).__CENSOR_STATE__.backendModelStatus?.has_anime_pair)).toBe(true)
  await expect(page.locator('#censor-model-type')).toHaveValue('legacy')
})

test('a set asks once for all its pictures', async ({ page }) => {
  const seen = await newComputer(page)
  await page.goto('/')
  await page.waitForFunction(() => Boolean((window as any).MakeSetState && (window as any).offerAnimePair))

  const looks = page.evaluate((all) => {
    const S = (window as any).MakeSetState
    all.forEach((id: number) => S.choose([id], 'keep'))
    return Promise.all(all.map((id: number) => S.detect(id))).then(() => all.map((id: number) => S.get().boxes[id]))
  }, ids)
  await question(page).getByRole('button', { name: 'Download' }).click()

  expect(await looks).toEqual([[[8, 8, 24, 24]], [[8, 8, 24, 24]]])
  expect(seen.downloads).toEqual(['censor-anime'])
  expect(seen.asked).toHaveLength(2)
})
