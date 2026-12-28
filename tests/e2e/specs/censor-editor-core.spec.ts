import { expect, test, type Page, type Route } from '../fixtures/click-ledger'
import { markModelsReady } from '../fixtures/model-status'

/**
 * Censor editor characterization pins — part 1 of 2 (canvas core).
 *
 * frontend/js/censor-edit.js is a 7k-line god file queued for redesign. These
 * specs pin the OBSERVABLE editor-core behavior a module split could silently
 * break: queue → canvas load (double-buffer swap), tool switching + keyboard
 * shortcuts, pen strokes → pixels, canvas undo/redo semantics, reset-to-
 * original, the SAVE WIRE FORMATS (/api/censor/save-data vs /save-operations
 * routing + exact payload key sets), the unedited-image choice (export as
 * they are, or leave out),
 * and zoom/queue-navigation. They must pass BEFORE and AFTER the refactor.
 *
 * Detect/review-conveyor behavior is pinned in censor-detect-review.spec.ts.
 * Queue persistence (P3-11) is already pinned by censor-queue-persist.spec.ts.
 *
 * All backend routes the flows touch are stubbed (pattern from
 * dataset-editor-core.spec.ts / mask-editor.spec.ts); state is read through
 * the localhost-only window.__CENSOR_STATE__ debug handle.
 */

test.describe.configure({ mode: 'serial' })

// 1x1 opaque-white PNG. Only used as a stand-in currentDataUrl whose exact
// string must round-trip into the /save-data payload untouched.
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg=='
const WHITE_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}`

// Flat 64x64 test image: the center (32,32) and the corners are the plain
// #d9e2f2 background, so a red pen stroke / black bar is unambiguous.
const MOCK_IMAGE_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="#d9e2f2"/>
  <circle cx="32" cy="10" r="6" fill="#7a93b8"/>
</svg>
`.trim()

const IMAGES = [
  { id: 9301, filename: 'censor-core-a.png', path: 'L:/censor-core-a.png', width: 64, height: 64 },
  { id: 9302, filename: 'censor-core-b.png', path: 'L:/censor-core-b.png', width: 64, height: 64 },
]

const OUTPUT_FOLDER = 'L:/censor-e2e-out'

// Deterministic /api/censor/models payload so the capability panel and the
// detect execution-plan resolution never depend on real local model files.
const MODELS_PAYLOAD = {
  status: 'ok',
  recommended_backend: 'nudenet',
  models: [
    {
      id: 'legacy',
      name: 'Local YOLO',
      available: false,
      files: [],
      general_model_count: 0,
      default_model_path: null,
      capabilities: {},
    },
    { id: 'nudenet', name: 'NudeNet', available: true, model_downloaded: true, recommended: true, capabilities: {} },
    { id: 'sam3', name: 'SAM3', available: false, message: 'not installed in e2e', capabilities: {} },
  ],
}

async function stubCensorBackend(page: Page) {
  const fulfillImage = async (route: Route) => {
    await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MOCK_IMAGE_SVG })
  }
  for (const image of IMAGES) {
    await page.route(`**/api/image-thumbnail/${image.id}**`, fulfillImage)
    await page.route(`**/api/image-file/${image.id}**`, fulfillImage)
  }
  await page.route('**/api/images?**', async (route) => {
    await route.fulfill({
      json: { images: IMAGES, total: IMAGES.length, has_more: false, next_cursor: null },
    })
  })
  await page.route('**/api/images/export-data', async (route) => {
    await route.fulfill({
      json: { images: IMAGES.map((image) => ({ ...image, prompt: '', tags: [] })), missing_ids: [] },
    })
  })
  await page.route('**/api/censor/models', async (route) => {
    await route.fulfill({ json: MODELS_PAYLOAD })
  })
}

/** Real selection → send-to-censor flow (proven by censor-queue-persist). */
async function seedCensorQueue(page: Page) {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.locator('#btn-toggle-select').click()
  await page.locator(`#gallery-grid .gallery-item[data-id="${IMAGES[0].id}"]`).click()
  await page.locator(`#gallery-grid .gallery-item[data-id="${IMAGES[1].id}"]`).click()
  await page.locator('#btn-send-to-censor').click()

  await expect(page.locator('#view-censor.active')).toBeVisible()
  await expect(page.locator('#censor-queue-list .queue-thumb-v2')).toHaveCount(2)
  // The first queue item auto-loads onto the canvas (100ms defer + RAF swap).
  await expect.poll(() => page.evaluate(() => (window as any).__CENSOR_STATE__?.activeId)).toBe(IMAGES[0].id)
  await expect.poll(() => page.evaluate(() => { const state = (window as any).__CENSOR_STATE__; return state?.activeId ? state.isLoadingImage : 'nothing chosen' })).toBe(false)
}

/** RGBA of one pixel on the ACTIVE (double-buffered) canvas. */
function activePixel(page: Page, x: number, y: number) {
  return page.evaluate(([px, py]) => {
    const state = (window as any).__CENSOR_STATE__
    const canvas = document.getElementById(state.activeCanvasId || 'censor-canvas') as HTMLCanvasElement
    const d = canvas.getContext('2d')!.getImageData(px, py, 1, 1).data
    return [d[0], d[1], d[2], d[3]]
  }, [x, y])
}

async function isCenterRed(page: Page) {
  const [r, g, b] = await activePixel(page, 32, 32)
  return r > 200 && g < 80 && b < 80
}

function itemState(page: Page, id: number) {
  return page.evaluate((imageId) => {
    const item = (window as any).__CENSOR_STATE__.queue.find((entry: any) => entry.id === imageId)
    return {
      isModified: Boolean(item?.isModified),
      hasCurrentDataUrl: Boolean(item?.currentDataUrl),
      editOperations: (item?.editOperations || []).length,
      batchStatus: item?.batchStatus ?? null,
    }
  }, id)
}

/** Draw a short pen stroke across the canvas center via real mouse events. */
async function paintPenStrokeAtCenter(page: Page) {
  await page.locator('.tool-btn-v2[data-tool="pen"]').click()
  const canvasId = await page.evaluate(() => (window as any).__CENSOR_STATE__.activeCanvasId)
  const box = await page.locator(`#${canvasId}`).boundingBox()
  expect(box).not.toBeNull()
  const cx = box!.x + box!.width / 2
  const cy = box!.y + box!.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 3, cy, { steps: 2 })
  await page.mouse.up()
}

async function saveAllWithOptions(page: Page, options: { folder?: string, format?: string } = {}) {
  await page.locator('#btn-save-all-processed').click()
  await expect(page.locator('#save-options-modal.visible')).toBeVisible()
  if (options.folder !== undefined) {
    await page.locator('#save-output-folder').fill(options.folder)
  }
  if (options.format !== undefined) {
    await page.selectOption('#save-format-option', options.format)
  }
  await page.locator('#btn-confirm-save-options').click()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
})

test('queue → canvas: auto-load, editor chrome, filename, double-buffer swap on item switch', async ({ page }) => {
  await stubCensorBackend(page)
  await seedCensorQueue(page)

  // Loaded-editor chrome: the has-image class shows the toolbar/status bars,
  // the empty-state card hides, the status bar carries the output filename.
  await expect(page.locator('.censor-main-v2')).toHaveClass(/censor-has-image/)
  await expect(page.locator('#censor-no-image')).toBeHidden()
  await expect(page.locator('#censor-filename')).toHaveText(IMAGES[0].filename)

  const first = await page.evaluate(() => {
    const state = (window as any).__CENSOR_STATE__
    const canvas = document.getElementById(state.activeCanvasId) as HTMLCanvasElement
    return {
      activeCanvasId: state.activeCanvasId,
      width: canvas.width,
      height: canvas.height,
      proxyEditMode: state.proxyEditMode,
      lowMemoryMode: state.lowMemoryMode,
    }
  })
  // Small image: full-resolution buffer, no proxy/low-memory degradation.
  expect(first.width).toBe(64)
  expect(first.height).toBe(64)
  expect(first.proxyEditMode).toBe(false)
  expect(first.lowMemoryMode).toBe(false)

  // A fresh image starts with no undo/redo history.
  await expect(page.locator('#btn-undo')).toBeDisabled()
  await expect(page.locator('#btn-redo')).toBeDisabled()

  // Clicking another queue thumb loads it and swaps to the OTHER buffer canvas.
  await page.locator(`#censor-queue-list .queue-thumb-v2[data-id="${IMAGES[1].id}"]`).click()
  await expect.poll(() => page.evaluate(() => (window as any).__CENSOR_STATE__.activeId)).toBe(IMAGES[1].id)
  await expect(page.locator('#censor-filename')).toHaveText(IMAGES[1].filename)
  await expect(page.locator(`#censor-queue-list .queue-thumb-v2[data-id="${IMAGES[1].id}"]`)).toHaveClass(/active/)
  const secondCanvasId = await page.evaluate(() => (window as any).__CENSOR_STATE__.activeCanvasId)
  expect(secondCanvasId).not.toBe(first.activeCanvasId)
  expect(['censor-canvas', 'censor-canvas-buffer']).toContain(secondCanvasId)
})

test('tool switching: clicks, B/P/E/G shortcuts, [ ] brush size, editable-target guard', async ({ page }) => {
  await stubCensorBackend(page)
  await seedCensorQueue(page)

  const currentTool = () => page.evaluate(() => (window as any).__CENSOR_STATE__.currentTool)

  // Click-based switching toggles the active class across the toolbar.
  await page.locator('.tool-btn-v2[data-tool="eraser"]').click()
  expect(await currentTool()).toBe('eraser')
  await expect(page.locator('.tool-btn-v2[data-tool="eraser"]')).toHaveClass(/active/)
  await expect(page.locator('.tool-btn-v2[data-tool="brush"]')).not.toHaveClass(/active/)

  // Keyboard shortcuts (view-scoped): p=pen, g=clone, b=brush.
  await page.keyboard.press('p')
  expect(await currentTool()).toBe('pen')
  await expect(page.locator('.tool-btn-v2[data-tool="pen"]')).toHaveClass(/active/)
  await page.keyboard.press('g')
  expect(await currentTool()).toBe('clone')
  await page.keyboard.press('b')
  expect(await currentTool()).toBe('brush')

  // [ / ] step brush size by 5 and sync the slider, label, and indicator.
  const brushSize = () => page.evaluate(() => (window as any).__CENSOR_STATE__.brushSize)
  expect(await brushSize()).toBe(30)
  await page.keyboard.press('[')
  expect(await brushSize()).toBe(25)
  await expect(page.locator('#tool-size')).toHaveValue('25')
  await expect(page.locator('#tool-size-value')).toHaveText('25')
  await expect(page.locator('#brush-size-indicator')).toHaveText('25px')
  await page.keyboard.press(']')
  expect(await brushSize()).toBe(30)

  // Shortcuts must NOT fire while typing in an input: the keystroke goes to
  // the field, the tool stays put.
  await page.locator('#btn-queue-filter').click()
  const filterInput = page.locator('#queue-filter-input')
  await expect(filterInput).toBeVisible()
  await expect(filterInput).toBeFocused()
  await page.keyboard.press('e')
  expect(await currentTool()).toBe('brush')
  await expect(filterInput).toHaveValue('e')
})

test('pen stroke paints pixels; canvas undo/redo round-trips pixels and item state', async ({ page }) => {
  await stubCensorBackend(page)
  await seedCensorQueue(page)

  await paintPenStrokeAtCenter(page)

  // Default pen is pure red at full opacity.
  await expect.poll(() => isCenterRed(page)).toBe(true)
  await expect.poll(() => itemState(page, IMAGES[0].id)).toEqual({
    isModified: true,
    hasCurrentDataUrl: true,
    editOperations: 0,
    batchStatus: null,
  })
  await expect(page.locator('#btn-undo')).toBeEnabled()
  await expect(page.locator('#btn-redo')).toBeDisabled()

  // Undo restores the original pixels AND resets the item back to unmodified
  // (undoing to the base state must not leave a stale currentDataUrl behind).
  await page.locator('#btn-undo').click()
  await expect.poll(() => isCenterRed(page)).toBe(false)
  await expect.poll(() => itemState(page, IMAGES[0].id)).toEqual({
    isModified: false,
    hasCurrentDataUrl: false,
    editOperations: 0,
    batchStatus: null,
  })
  await expect(page.locator('#btn-redo')).toBeEnabled()

  // Redo re-applies the stroke.
  await page.locator('#btn-redo').click()
  await expect.poll(() => isCenterRed(page)).toBe(true)
  await expect.poll(() => itemState(page, IMAGES[0].id)).toEqual({
    isModified: true,
    hasCurrentDataUrl: true,
    editOperations: 0,
    batchStatus: null,
  })
})

test('reset-to-original clears edits after confirm and wipes the history', async ({ page }) => {
  await stubCensorBackend(page)
  await seedCensorQueue(page)

  await paintPenStrokeAtCenter(page)
  await expect.poll(() => isCenterRed(page)).toBe(true)

  await page.locator('#btn-clear-edits').click()
  await expect(page.locator('#confirm-modal.visible')).toBeVisible()
  await page.locator('#confirm-modal #btn-confirm-ok').click()

  await expect.poll(() => isCenterRed(page)).toBe(false)
  await expect.poll(() => itemState(page, IMAGES[0].id)).toEqual({
    isModified: false,
    hasCurrentDataUrl: false,
    editOperations: 0,
    batchStatus: null,
  })
  // History is reset, not merely stepped back: nothing to undo OR redo.
  await expect(page.locator('#btn-undo')).toBeDisabled()
  await expect(page.locator('#btn-redo')).toBeDisabled()
})

test('save-all wire format: /save-data payload, strip default, unedited items exported or left out by choice', async ({ page }) => {
  await stubCensorBackend(page)
  const saveDataCalls: Array<Record<string, unknown>> = []
  const saveOpsCalls: Array<Record<string, unknown>> = []
  const saveOriginalCalls: Array<Record<string, unknown>> = []
  await page.route('**/api/censor/save-data', async (route) => {
    saveDataCalls.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({ json: { status: 'ok', saved_path: `${OUTPUT_FOLDER}/out.png`, warnings: [] } })
  })
  await page.route('**/api/censor/save-original', async (route) => {
    saveOriginalCalls.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({ json: { status: 'ok', warnings: [] } })
  })
  await page.route('**/api/censor/save-operations', async (route) => {
    saveOpsCalls.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({ json: { status: 'ok', warnings: [] } })
  })
  await seedCensorQueue(page)
  await expect(
    page.locator('#censor-queue-list [data-testid="censor-batch-outcome-badge"]')
  ).toHaveCount(0)

  const outcomeMapping = await page.evaluate(() => {
    const samples = [
      { batchStatus: 'saved' },
      { batchStatus: 'skipped' },
      { batchStatus: 'failed', batchError: 'Exact failure' },
      { batchStatus: 'refined' },
      { batchStatus: 'done', batchRegionCount: 2 },
      { batchStatus: 'done', batchRegionCount: 0 },
      { batchStatus: 'detected', batchRegionCount: 1 },
      { batchStatus: 'detected', batchRegionCount: 0 },
      { isProcessed: true },
    ]
    return samples.map((sample) => {
      const before = JSON.stringify(sample)
      const outcome = (window as any).getCensorBatchOutcome(sample)
      return { outcome, unchanged: JSON.stringify(sample) === before }
    })
  })
  expect(outcomeMapping).toEqual([
    { outcome: 'saved', unchanged: true },
    { outcome: 'skipped', unchanged: true },
    { outcome: 'failed', unchanged: true },
    { outcome: 'refined', unchanged: true },
    { outcome: 'censored', unchanged: true },
    { outcome: 'no-match', unchanged: true },
    { outcome: 'censored', unchanged: true },
    { outcome: 'no-match', unchanged: true },
    { outcome: null, unchanged: true },
  ])

  await page.evaluate(() => {
    const queue = (window as any).__CENSOR_STATE__.queue
    const renderCensorQueue = (window as any).renderQueue
    queue[0].batchStatus = 'refined'
    queue[1].batchStatus = 'done'
    queue[1].batchRegionCount = 1
    renderCensorQueue()
  })
  const refinedBadge = page.locator(
    `#censor-queue-list [data-testid="censor-batch-outcome-badge"][data-image-id="${IMAGES[0].id}"][data-status="refined"]`
  )
  const censoredBadge = page.locator(
    `#censor-queue-list [data-testid="censor-batch-outcome-badge"][data-image-id="${IMAGES[1].id}"][data-status="censored"]`
  )
  await expect(refinedBadge).toHaveText('Refined')
  await expect(refinedBadge).not.toHaveAttribute('role', 'status')
  await expect(censoredBadge).toHaveText('Censored')
  await expect(censoredBadge).not.toHaveAttribute('role', 'status')
  await page.evaluate(() => {
    const resetBatchStatus = (window as any)._resetBatchStatus
    const renderCensorQueue = (window as any).renderQueue
    resetBatchStatus()
    renderCensorQueue()
  })
  await expect(
    page.locator('#censor-queue-list [data-testid="censor-batch-outcome-badge"]')
  ).toHaveCount(0)

  // Attempt 1 — nothing censored yet. The dialog names how many images have
  // no censoring before anything is saved; with "Leave them out" chosen no
  // request may leave the browser, and the toast says so.
  await page.locator('#btn-save-all-processed').click()
  await expect(page.locator('#save-options-modal.visible')).toBeVisible()
  // Privacy default pinned: metadata option starts on 'strip', format on png.
  await expect(page.locator('#save-metadata-option')).toHaveValue('strip')
  await expect(page.locator('#save-format-option')).toHaveValue('png')
  await expect(page.locator('#save-unedited-group')).toBeVisible()
  await expect(page.locator('#save-unedited-label')).toHaveText('No censoring yet: 2')
  await expect(page.locator('#save-unedited-option')).toHaveValue('include')
  await page.locator('#save-unedited-option').selectOption('skip')
  await page.locator('#save-output-folder').fill(OUTPUT_FOLDER)
  await page.locator('#btn-confirm-save-options').click()
  await expect(page.locator('#toast-container .toast', { hasText: 'Nothing saved' }).first()).toBeVisible()
  expect(saveDataCalls).toHaveLength(0)
  expect(saveOpsCalls).toHaveLength(0)

  // Seed a baked canvas edit on item 1 only (the established in-page pattern).
  await page.evaluate(({ id, dataUrl }) => {
    const item = (window as any).__CENSOR_STATE__.queue.find((entry: any) => entry.id === id)
    item.currentDataUrl = dataUrl
    item.isProcessed = true
  }, { id: IMAGES[0].id, dataUrl: WHITE_PNG_DATA_URL })

  // Attempt 2 — the output folder and the "Leave them out" choice round-trip
  // through localStorage into the reopened modal; exactly ONE save-data POST
  // goes out (item 2 is skipped).
  await page.locator('#btn-save-all-processed').click()
  await expect(page.locator('#save-options-modal.visible')).toBeVisible()
  await expect(page.locator('#save-output-folder')).toHaveValue(OUTPUT_FOLDER)
  await expect(page.locator('#save-unedited-label')).toHaveText('No censoring yet: 1')
  await expect(page.locator('#save-unedited-option')).toHaveValue('skip')
  await page.locator('#btn-confirm-save-options').click()

  await expect.poll(() => saveDataCalls.length).toBe(1)
  expect(saveOpsCalls).toHaveLength(0)
  // The pinned save-data wire format (exact key set + values).
  expect(saveDataCalls[0]).toEqual({
    image_data: WHITE_PNG_DATA_URL,
    filename: 'censor-core-a.png',
    output_folder: OUTPUT_FOLDER,
    metadata_option: 'strip',
    output_format: 'png',
    original_image_id: IMAGES[0].id,
    allow_overwrite: false,
    name_conflict: 'unique',
  })

  await expect(page.locator('#toast-container .toast', { hasText: '1 uncensored image was not exported' }).first()).toBeVisible()
  expect((await itemState(page, IMAGES[0].id)).batchStatus).toBe('saved')
  expect((await itemState(page, IMAGES[1].id)).batchStatus).toBe('skipped')
  const savedBadge = page.locator(
    `#censor-queue-list [data-testid="censor-batch-outcome-badge"][data-image-id="${IMAGES[0].id}"][data-status="saved"]`
  )
  const skippedBadge = page.locator(
    `#censor-queue-list [data-testid="censor-batch-outcome-badge"][data-image-id="${IMAGES[1].id}"][data-status="skipped"]`
  )
  await expect(savedBadge).toBeVisible()
  await expect(savedBadge).toHaveText('Saved')
  await expect(savedBadge).not.toHaveAttribute('role', 'status')
  await expect(savedBadge).toHaveCSS('pointer-events', 'none')
  await expect(skippedBadge).toBeVisible()
  await expect(skippedBadge).toHaveText('Skipped')
  await expect(skippedBadge).not.toHaveAttribute('role', 'status')

  await page.locator('#btn-queue-filter').click()
  await page.locator('#queue-filter-input').fill(IMAGES[0].filename)
  await expect(savedBadge).toBeVisible()
  await expect(skippedBadge).toBeHidden()
  await expect(
    page.locator(`#censor-queue-list .queue-thumb-shell-v2[data-image-id="${IMAGES[1].id}"]`)
  ).toBeHidden()
  expect(await page.evaluate(() => localStorage.getItem('censor_output_folder'))).toBe(OUTPUT_FOLDER)

  // Attempt 3 — reorder + rename only: "Export them as they are" sends the
  // unedited item too, under its queue name, and the toast says it went out
  // uncensored.
  await page.locator('#btn-save-all-processed').click()
  await expect(page.locator('#save-options-modal.visible')).toBeVisible()
  await page.locator('#save-unedited-option').selectOption('include')
  await page.locator('#btn-confirm-save-options').click()

  // The edited item goes out through /save-data again; the unedited one is
  // saved by the server straight from its source file.
  await expect.poll(() => saveDataCalls.length).toBe(2)
  await expect.poll(() => saveOriginalCalls.length).toBe(1)
  expect(saveOpsCalls).toHaveLength(0)
  expect(saveOriginalCalls[0]).toEqual({
    original_image_id: IMAGES[1].id,
    filename: 'censor-core-b.png',
    output_folder: OUTPUT_FOLDER,
    metadata_option: 'strip',
    output_format: 'png',
    allow_overwrite: false,
    name_conflict: 'unique',
  })
  await expect(
    page.locator('#toast-container .toast', { hasText: 'went out as they are. The originals are unchanged.' }).first()
  ).toBeVisible()
  expect((await itemState(page, IMAGES[1].id)).batchStatus).toBe('saved')
  expect(await page.evaluate(() => localStorage.getItem('censor_unedited_option'))).toBe('include')
})

test('saving says that the originals are unchanged, except where a file may be replaced', async ({ page }) => {
  await stubCensorBackend(page)
  await page.route('**/api/censor/save-data', (route) => route.fulfill({ json: { status: 'ok', warnings: [] } }))
  await seedCensorQueue(page)
  await page.evaluate((dataUrl) => {
    for (const item of (window as any).__CENSOR_STATE__.queue) {
      item.currentDataUrl = dataUrl
      item.isProcessed = true
    }
  }, WHITE_PNG_DATA_URL)
  const saved = page.locator('#toast-container .toast', { hasText: 'Saved 2 images to' })
  for (const [conflict, isSaid] of [['unique', true], ['overwrite', false]] as const) {
    await page.locator('#btn-save-all-processed').click()
    await expect(page.locator('#save-options-modal.visible')).toBeVisible()
    await page.locator('#save-output-folder').fill(OUTPUT_FOLDER)
    await page.locator('#save-name-conflict').selectOption(conflict)
    await page.locator('#btn-confirm-save-options').click()
    await expect(saved.last()).toBeVisible()
    expect((await saved.last().innerText()).includes('The originals are unchanged.')).toBe(isSaid)
    await page.evaluate(() => document.querySelectorAll('#toast-container .toast').forEach((toast) => toast.remove()))
  }
})

test('items with edit operations save via /save-operations with the operation list intact', async ({ page }) => {
  await stubCensorBackend(page)
  const saveDataCalls: Array<Record<string, unknown>> = []
  const saveOpsCalls: Array<Record<string, unknown>> = []
  const saveOriginalCalls: Array<Record<string, unknown>> = []
  await page.route('**/api/censor/save-data', async (route) => {
    saveDataCalls.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({ json: { status: 'ok', warnings: [] } })
  })
  await page.route('**/api/censor/save-operations', async (route) => {
    saveOpsCalls.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({ json: { status: 'ok', warnings: [] } })
  })
  await page.route('**/api/censor/save-original', async (route) => {
    saveOriginalCalls.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({ json: { status: 'ok', warnings: [] } })
  })
  await seedCensorQueue(page)

  // Representative non-destructive edit-op list (the proxy-editor format) on
  // the NON-active item 2. A small image with editOperations must STILL route
  // through /save-operations — the routing keys off the op list, not off
  // proxy mode.
  const OPS = [
    {
      kind: 'stroke',
      tool: 'pen',
      points: [{ x: 5, y: 6 }, { x: 9, y: 6 }],
      brush_size: 30,
      pen_color: '#ff0000',
      pen_opacity: 1,
    },
    {
      kind: 'geometry_effect',
      style: 'mosaic',
      block_size: 16,
      blur_radius: 8,
      regions: [{ box: [1, 1, 20, 20], label: 'exposed_breasts', confidence: 0.9 }],
    },
  ]
  await page.evaluate(({ id, ops }) => {
    const item = (window as any).__CENSOR_STATE__.queue.find((entry: any) => entry.id === id)
    item.editOperations = ops
  }, { id: IMAGES[1].id, ops: OPS })

  // Pin that the export extension follows the chosen format (webp here).
  await saveAllWithOptions(page, { folder: OUTPUT_FOLDER, format: 'webp' })

  await expect.poll(() => saveOpsCalls.length).toBe(1)
  // Item 1 has no edits: with the default "Export them as they are" the server
  // saves it from its source under its queue name, never through the op path.
  await expect.poll(() => saveOriginalCalls.length).toBe(1)
  expect(saveDataCalls).toHaveLength(0)
  expect(saveOriginalCalls[0]).toMatchObject({
    original_image_id: IMAGES[0].id,
    filename: 'censor-core-a.webp',
    output_format: 'webp',
  })
  expect(saveOpsCalls[0]).toEqual({
    original_image_id: IMAGES[1].id,
    operations: OPS,
    filename: 'censor-core-b.webp',
    output_folder: OUTPUT_FOLDER,
    metadata_option: 'strip',
    output_format: 'webp',
    allow_overwrite: false,
    name_conflict: 'unique',
  })
})

test('"same as the original" keeps every image in its own format and remembers the choice', async ({ page }) => {
  await stubCensorBackend(page)
  const saveDataCalls: Array<Record<string, unknown>> = []
  const saveOriginalCalls: Array<Record<string, unknown>> = []
  await page.route('**/api/censor/save-data', async (route) => {
    saveDataCalls.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({ json: { status: 'ok', warnings: [] } })
  })
  await page.route('**/api/censor/save-original', async (route) => {
    saveOriginalCalls.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({ json: { status: 'ok', warnings: [] } })
  })
  await seedCensorQueue(page)
  // Item 1 is an edited WebP; item 2 stays unedited.
  await page.evaluate(({ id, dataUrl }) => {
    const item = (window as any).__CENSOR_STATE__.queue.find((entry: any) => entry.id === id)
    item.currentDataUrl = dataUrl
    item.isProcessed = true
    item.originalFilename = 'censor-core-a.webp'
  }, { id: IMAGES[0].id, dataUrl: WHITE_PNG_DATA_URL })

  await saveAllWithOptions(page, { folder: OUTPUT_FOLDER, format: 'original' })

  await expect.poll(() => saveDataCalls.length).toBe(1)
  await expect.poll(() => saveOriginalCalls.length).toBe(1)
  expect(saveDataCalls[0]).toMatchObject({ filename: 'censor-core-a.webp', output_format: 'webp' })
  expect(saveOriginalCalls[0]).toMatchObject({ filename: 'censor-core-b.png', output_format: 'original' })
  expect(await page.evaluate(() => localStorage.getItem('censor_output_format'))).toBe('original')
})

test('save warnings are deduplicated and malformed warning contracts fail explicitly', async ({ page }) => {
  await stubCensorBackend(page)
  const jpegWarning = 'JPEG does not support transparency; transparent pixels were flattened onto a white background.'
  let saveCalls = 0
  await page.route('**/api/censor/save-data', async (route) => {
    saveCalls += 1
    await route.fulfill({
      json: saveCalls === 1
        ? { status: 'ok', warnings: [jpegWarning, jpegWarning] }
        : { status: 'ok', warnings: 'invalid warning payload' },
    })
  })
  await seedCensorQueue(page)

  await page.evaluate(({ ids, dataUrl }) => {
    for (const id of ids) {
      const item = (window as any).__CENSOR_STATE__.queue.find((entry: any) => entry.id === id)
      item.currentDataUrl = dataUrl
      item.isProcessed = true
    }
  }, { ids: IMAGES.map((image) => image.id), dataUrl: WHITE_PNG_DATA_URL })

  await saveAllWithOptions(page, { folder: OUTPUT_FOLDER, format: 'jpg' })

  await expect.poll(() => saveCalls).toBe(2)
  expect((await itemState(page, IMAGES[0].id)).batchStatus).toBe('saved')
  expect((await itemState(page, IMAGES[1].id)).batchStatus).toBe('failed')
  const failedItem = await page.evaluate((id) => {
    return (window as any).__CENSOR_STATE__.queue.find((entry: any) => entry.id === id)
  }, IMAGES[1].id)
  expect(failedItem.batchError).toContain('Censor save response requires a warnings array')
  await expect(page.locator('#toast-container .toast.warning', { hasText: jpegWarning })).toHaveCount(1)
  await expect(page.locator('#toast-container .toast.warning', { hasText: '1 failed' })).toBeVisible()
})

test('zoom controls scale the shared canvas container and fit resets it', async ({ page }) => {
  await stubCensorBackend(page)
  await seedCensorQueue(page)

  const containerTransform = () =>
    page.evaluate(() => (document.getElementById('canvas-container') as HTMLElement).style.transform)

  await expect(page.locator('#zoom-level')).toHaveText('100%')

  await page.locator('#btn-zoom-in').click()
  await expect(page.locator('#zoom-level')).toHaveText('125%')
  expect(await containerTransform()).toContain('scale(1.25)')

  await page.locator('#btn-zoom-in').click()
  await expect(page.locator('#zoom-level')).toHaveText('150%')

  await page.locator('#btn-zoom-out').click()
  await expect(page.locator('#zoom-level')).toHaveText('125%')

  await page.locator('#btn-zoom-fit').click()
  await expect(page.locator('#zoom-level')).toHaveText('100%')
  // Fit also resets the pan offset, not just the scale.
  expect(await containerTransform()).toBe('translate(0px, 0px) scale(1)')
})

test('ArrowRight / ArrowLeft navigate the queue', async ({ page }) => {
  await stubCensorBackend(page)
  await seedCensorQueue(page)

  const activeId = () => page.evaluate(() => (window as any).__CENSOR_STATE__.activeId)

  await page.keyboard.press('ArrowRight')
  await expect.poll(activeId).toBe(IMAGES[1].id)
  await expect(page.locator('#censor-filename')).toHaveText(IMAGES[1].filename)

  // At the end of the queue, ArrowRight is a no-op.
  await page.keyboard.press('ArrowRight')
  await expect.poll(activeId).toBe(IMAGES[1].id)

  await page.keyboard.press('ArrowLeft')
  await expect.poll(activeId).toBe(IMAGES[0].id)
  await expect(page.locator('#censor-filename')).toHaveText(IMAGES[0].filename)
})
/** The answer of the model: the right half stands out, the left half is background. */
async function stubCutOut(page: Page) {
  const asked: any[] = []
  const half = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 64; canvas.height = 64
    const context = canvas.getContext('2d')!
    context.fillStyle = '#d9e2f2'
    context.fillRect(32, 0, 32, 64)
    return canvas.toDataURL('image/png')
  })
  await page.route('**/api/censor/remove-background', async (route) => {
    const body = route.request().postDataJSON()
    asked.push(body)
    await route.fulfill({ json: { status: 'ok', ...(body.mask_only ? { mask: half, preview: null } : { preview: half }) } })
  })
  return { asked, half }
}

/** A black cover over the middle, made before the background goes. */
async function coverTheMiddle(page: Page) {
  await page.evaluate(() => {
    const state = (window as any).__CENSOR_STATE__
    const canvas = document.getElementById(state.activeCanvasId || 'censor-canvas') as HTMLCanvasElement
    const context = canvas.getContext('2d')!
    context.fillStyle = '#000'
    context.fillRect(24, 24, 16, 16)
    ;(window as any).saveCurrentCanvasToState((window as any).pushUndoState())
  })
}

const EMPTY = [0, 0, 0, 0]
const COVER = [0, 0, 0, 255]
const PLAIN = [217, 226, 242, 255]

test('taking the background away keeps the covers made before, and is one step of undo and redo', async ({ page }) => {
  await stubCensorBackend(page)
  await markModelsReady(page, ['birefnet'])
  await seedCensorQueue(page)
  const { asked } = await stubCutOut(page)
  const pageErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(String(err)))
  await coverTheMiddle(page)

  // The key and the tool open the same window. For long it was made and never
  // shown, and this test pressed its buttons by script and did not notice.
  await page.locator('#canvas-wrapper').click({ position: { x: 4, y: 4 } })
  await page.keyboard.press('r')
  const modal = page.locator('#remove-bg-modal')
  await expect(modal.getByRole('dialog', { name: 'Remove Background' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)

  await openRemoveBackground(page)
  const shown = (x: number, y: number) => page.locator('#remove-bg-picture').evaluate((node, [px, py]) => (
    [...(node as HTMLCanvasElement).getContext('2d')!.getImageData(px, py, 1, 1).data]), [x, y])
  await expect(page.locator('#remove-bg-picture')).toBeVisible()
  const apply = page.locator('#remove-bg-apply')
  await expect(apply).toBeInViewport({ ratio: 1 })
  await expect(page.locator('#remove-bg-preview')).toBeHidden()
  expect(await shown(4, 4)).toEqual(EMPTY)
  expect(await shown(36, 32)).toEqual(COVER)

  // Another background needs no new answer of the model, another edge does.
  await page.locator('#remove-bg-fill-mode').selectOption('white')
  expect(await shown(4, 4)).toEqual([255, 255, 255, 255])
  expect(asked).toHaveLength(1)
  await page.locator('#remove-bg-fill-mode').selectOption('transparent')
  await page.locator('#remove-bg-threshold').fill('0.8')
  await expect(apply).toBeDisabled()
  await expect.poll(() => asked.at(-1)).toEqual({
    image_id: IMAGES[0].id, fill_mode: 'transparent', edge_threshold: 0.8, upright: true, mask_only: false,
  })
  await expect(apply).toBeEnabled()
  await apply.click()

  await expect(modal).toHaveCount(0)
  // The message lies over the tabs on the right for three seconds and does not swallow a click.
  const said = page.locator('.toast.success').last()
  await expect(said).toBeVisible()
  const box = (await said.boundingBox())!
  expect(await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('.toast')), [
    box.x + box.width / 2, box.y + box.height / 2])).toBe(false)
  await expect.poll(() => activePixel(page, 4, 4)).toEqual(EMPTY)
  expect(await activePixel(page, 28, 32)).toEqual(EMPTY)
  expect(await activePixel(page, 36, 32)).toEqual(COVER)
  expect(await activePixel(page, 60, 60)).toEqual(PLAIN)

  // The small picture in the queue goes along with undo and redo.
  const small = page.locator(`.queue-thumb-v2[data-id="${IMAGES[0].id}"]`)
  const cutOutSmall = await small.getAttribute('src')
  await page.locator('#btn-undo').click()
  await expect.poll(() => activePixel(page, 4, 4)).toEqual(PLAIN)
  expect(await activePixel(page, 28, 32)).toEqual(COVER)
  await expect(small).not.toHaveAttribute('src', cutOutSmall!)
  await page.locator('#btn-redo').click()
  await expect(small).toHaveAttribute('src', cutOutSmall!)
  await expect.poll(() => activePixel(page, 4, 4)).toEqual(EMPTY)
  expect(await activePixel(page, 36, 32)).toEqual(COVER)
  expect(pageErrors).toEqual([])
})

test('an edge chosen while the program is still cutting counts', async ({ page }) => {
  // The answer for the old edge was shown beside the new number, ready to apply.
  await stubCensorBackend(page)
  await markModelsReady(page, ['birefnet'])
  await seedCensorQueue(page)
  const { asked, half } = await stubCutOut(page)
  let answer = () => {}
  const isAnswered = new Promise<void>((resolve) => { answer = resolve })
  await page.route('**/api/censor/remove-background', async (route) => {
    asked.push(route.request().postDataJSON())
    if (asked.length === 1) await isAnswered
    await route.fulfill({ json: { status: 'ok', preview: half } })
  })

  await openRemoveBackground(page)
  await expect.poll(() => asked.length).toBe(1)
  await page.locator('#remove-bg-threshold').fill('0.8')
  answer()

  await expect.poll(() => asked.map((body) => body.edge_threshold)).toEqual([0.5, 0.8])
  await expect(page.locator('#remove-bg-apply')).toBeEnabled()
})

test('the background of a large picture is gone in the saved file too', async ({ page }) => {
  // A large picture is saved by repeating its steps on the file. The cut-out was
  // only drawn on the screen: the saved file still had its background.
  await page.addInitScript(() => { (window as any).__SD_SORTER_TEST_FLAGS__ = { censorLowMemoryPixelThreshold: 100 } })
  await stubCensorBackend(page)
  await markModelsReady(page, ['birefnet'])
  await seedCensorQueue(page)
  const { asked, half } = await stubCutOut(page)
  const saved: any[] = []
  await page.route('**/api/censor/save-operations', async (route) => {
    saved.push(route.request().postDataJSON())
    await route.fulfill({ json: { status: 'ok', warnings: [] } })
  })

  await openRemoveBackground(page)
  await page.locator('#remove-bg-fill-mode').selectOption('black')
  await page.locator('#remove-bg-apply').click()

  await expect.poll(() => activePixel(page, 4, 4)).toEqual(COVER)
  expect(await activePixel(page, 60, 60)).toEqual(PLAIN)
  expect(asked).toEqual([expect.objectContaining({ upright: true, mask_only: true })])
  await page.locator('#btn-undo').click()
  await expect.poll(() => activePixel(page, 4, 4)).toEqual(PLAIN)
  await page.locator('#btn-redo').click()
  await expect.poll(() => activePixel(page, 4, 4)).toEqual(COVER)

  await page.evaluate((folder) => {
    const state = (window as any).__CENSOR_STATE__
    state.outputFolder = folder
    return (window as any).saveCensorQueueItem(state.queue[0])
  }, OUTPUT_FOLDER)
  expect(saved).toHaveLength(1)
  expect(saved[0].operations).toEqual([{ kind: 'cutout', mask_data: half, fill: 'black' }])
})

async function openRemoveBackground(page: Page) {
  await page.locator('.tool-btn-v2[data-tool="remove-bg"]').click()
  await page.locator('#remove-bg-preview').click()
}

test('background removal on a machine without the model offers to download it first', async ({ page }) => {
  await stubCensorBackend(page)
  let removeCalls = 0
  await page.route('**/api/censor/remove-background', async (route) => {
    removeCalls += 1
    await route.fulfill({ json: { status: 'ok', preview: WHITE_PNG_DATA_URL } })
  })
  await seedCensorQueue(page)
  await page.route('**/api/models/status', (route) => route.fulfill({
    json: {
      status: 'ok',
      models: [{ id: 'birefnet', name: 'BiRefNet', status: 'missing', available: false, download_supported: true }],
      health: {},
    },
  }))
  await page.route('**/api/models/plan**', (route) => route.fulfill({
    json: { model_id: 'birefnet', packages: [], restart_likely: false },
  }))

  await openRemoveBackground(page)
  const message = page.locator('#confirm-message')
  await expect(message).toBeVisible()
  await expect(message).toContainText('467 MB')

  await page.locator('#btn-confirm-cancel').click()
  await expect(message).toBeHidden()
  expect(removeCalls).toBe(0)
})

for (const [status, words] of [
  ['no_match', 'Nothing in this picture stands out from its background.'],
  ['all_subject', 'The model takes this whole picture for the subject, so nothing would be removed.'],
]) {
  test(`background removal says why there is nothing to apply (${status})`, async ({ page }) => {
    await stubCensorBackend(page)
    await markModelsReady(page, ['birefnet'])
    await page.route('**/api/censor/remove-background', (route) => route.fulfill({ json: { status, message: 'x', preview: null } }))
    await seedCensorQueue(page)

    await openRemoveBackground(page)
    await expect(page.locator('#remove-bg-status')).toHaveText(words)
    await expect(page.locator('#remove-bg-apply')).toBeHidden()
    await expect(page.locator('#remove-bg-picture')).toBeHidden()
  })
}

test('text that SAM 3 could not look for is an error, never "nothing found"', async ({ page }) => {
  await stubCensorBackend(page)
  await markModelsReady(page, ['sam3'])
  await seedCensorQueue(page)
  let isBroken = true
  await page.route('**/api/censor/segment-text', (route) => route.fulfill(isBroken
    ? { status: 503, json: { error: 'SAM 3 没能处理这张图，所以什么都没有遮上：x / SAM 3 could not work on this picture, so nothing was covered: x', type: 'HTTPException', status_code: 503 } }
    : { json: { status: 'no_match', message: 'x', mask: null } }))
  const ask = () => page.evaluate(() => {
    (document.getElementById('censor-text-prompt') as HTMLInputElement).value = 'hand'
    return (window as any).segmentCurrentImageByText()
  })

  await ask()
  await expect(page.locator('#toast-container .toast').last()).toContainText('nothing was covered')
  isBroken = false
  await ask()
  await expect(page.locator('#toast-container .toast').last()).toContainText('Nothing in this picture matches "hand".')
})

test('Auto takes the mosaic size from every picture of a batch, not from the one on the canvas', async ({ page }) => {
  await stubCensorBackend(page)
  await page.route(`**/api/image-file/${IMAGES[1].id}**`, (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1600"><defs><linearGradient id="g"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="1600" height="1600" fill="url(#g)"/></svg>`,
  }))
  await seedCensorQueue(page)

  const cell = await page.evaluate(async (id) => {
    const w = window as any
    const state = w.__CENSOR_STATE__
    Object.assign(state, { blockSizeAuto: true, style: 'mosaic' })
    const item = state.queue.find((one: any) => one.id === id)
    await w.applyDetectedRegionsToItem(item, [{ class: 'x', box: [0, 0, 1600, 160] }], { image_width: 1600, image_height: 1600 })
    const image = await w.loadImage(item.currentDataUrl)
    const canvas = document.createElement('canvas')
    canvas.width = 1600
    canvas.height = 1
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const row = ctx.getImageData(0, 0, 1600, 1).data
    let changes = 1
    for (let x = 1; x < 1600; x += 1) if (row[x * 4] !== row[(x - 1) * 4]) changes += 1
    return 1600 / changes
  }, IMAGES[1].id)

  // 1600 px: cells of 16 px. The 64 px picture on the canvas would have given 4.
  expect(cell).toBe(16)
})

test('what was found for typed words covers the picture it was asked for, not the one opened meanwhile', async ({ page }) => {
  await stubCensorBackend(page)
  await markModelsReady(page, ['sam3'])
  await seedCensorQueue(page)
  let answer: () => void = () => {}
  const isLate = new Promise<void>((resolve) => { answer = resolve })
  await page.route('**/api/censor/segment-text', async (route) => {
    expect(route.request().postDataJSON().image_id).toBe(IMAGES[0].id)
    await isLate
    await route.fulfill({ json: { status: 'ok', mask: WHITE_PNG_DATA_URL, mask_bounds: [16, 16, 17, 17], image_width: 64, image_height: 64 } })
  })
  const url = (id: number) => page.evaluate((one) => (window as any).__CENSOR_STATE__.queue.find((item: any) => item.id === one).currentDataUrl || '', id)
  await page.evaluate(() => {
    (document.getElementById('censor-text-prompt') as HTMLInputElement).value = 'hand'
    ;(window as any).segmentCurrentImageByText()
  })
  await page.evaluate((id) => (window as any).loadCanvasImage(id), IMAGES[1].id)
  await expect.poll(() => page.evaluate(() => (window as any).__CENSOR_STATE__.activeId)).toBe(IMAGES[1].id)
  answer()

  await expect(page.locator('#toast-container .toast').last()).toContainText('censor-core-a')
  expect(await url(IMAGES[0].id)).toContain('data:image/png')
  expect(await url(IMAGES[1].id)).toBe('')
})

test('background removal shows the server\'s reason when it cannot run', async ({ page }) => {
  await stubCensorBackend(page)
  await markModelsReady(page, ['birefnet'])
  await page.route('**/api/censor/remove-background', async (route) => {
    await route.fulfill({
      status: 503,
      json: { error: 'The background could not be removed.', type: 'HTTPException', status_code: 503 },
    })
  })
  await seedCensorQueue(page)

  await openRemoveBackground(page)
  await expect(page.locator('#remove-bg-status')).toBeVisible()
  await expect(page.locator('#remove-bg-status')).toContainText('The background could not be removed.')
})

test('NudeNet setup that needs a restart or was declined is not reported as a failed install', async ({ page }) => {
  await stubCensorBackend(page)
  await seedCensorQueue(page)

  const planMessage = (outcome: Record<string, unknown>) => page.evaluate(async (result) => {
    const select = document.getElementById('censor-model-type') as HTMLSelectElement
    select.value = 'nudenet'
    ;(window as any).ensureFeatureModel = async () => result
    const plan = await (window as any).resolveQuickAutoCensorExecutionPlan({ silent: true })
    return String(plan?.message || '')
  }, outcome)

  const restart = await planMessage({ ok: false, needsRestart: true })
  expect(restart).toContain('Restart the app')
  expect(restart).not.toContain('could not be installed')

  const declined = await planMessage({ ok: false, cancelled: true })
  expect(declined).toContain('not downloaded')
})
