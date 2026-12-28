import { expect, test, type Page, type Route } from '../fixtures/click-ledger'
import { markModelsReady } from '../fixtures/model-status'

/**
 * Censor editor characterization pins — part 2 of 2 (detect + review conveyor).
 *
 * Pins the AI-detection integration a censor-edit.js redesign could silently
 * break: the /api/censor/detect REQUEST wire format (execution-plan output),
 * region ordering + geometry handling (precise mask vs box shape, polygon
 * stripping), the bake-to-item semantics (isProcessed / thumb marking), and
 * the 审核 review conveyor (detect → checklist → exclude → approve → advance,
 * including the fail-loud path when kept regions cannot be baked — the
 * never-fallback-to-uncensored invariant).
 *
 * The detect backend is fully stubbed (route.fulfill); model readiness is
 * pinned to a deterministic NudeNet-recommended payload so the execution plan
 * never depends on the machine's real model files.
 */

test.describe.configure({ mode: 'serial' })

// 1x1 fully-OPAQUE-white PNG → normalizeMaskDataUrl keeps it a solid mask. A
// legacy operation without mask_bounds covers the whole canvas when scaled. NOTE: the
// widely copy-pasted "TINY_PNG" constant from mask-editor.spec.ts is actually
// a 1x1 semi-transparent RED pixel (255,0,0,127) — do not reuse it for masks.
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg=='
const WHITE_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}`

const MOCK_IMAGE_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="#d9e2f2"/>
  <circle cx="32" cy="10" r="6" fill="#7a93b8"/>
</svg>
`.trim()

const IMAGES = [
  { id: 9401, filename: 'censor-detect-a.png', path: 'L:/censor-detect-a.png', width: 64, height: 64 },
  { id: 9402, filename: 'censor-detect-b.png', path: 'L:/censor-detect-b.png', width: 64, height: 64 },
]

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
  // Detection first checks NudeNet is installed; the detector here is stubbed.
  await markModelsReady(page, ['censor-nudenet'])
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

/** Stub /api/censor/detect and capture every request body. */
async function stubDetect(page: Page, detections: Array<Record<string, unknown>>, extra: Record<string, unknown> = {}) {
  const calls: Array<Record<string, unknown>> = []
  await page.route('**/api/censor/detect', async (route) => {
    calls.push(route.request().postDataJSON() as Record<string, unknown>)
    await route.fulfill({
      json: { status: 'ok', image_id: IMAGES[0].id, model_type: 'nudenet', detections, warnings: [], ...extra },
    })
  })
  return calls
}

async function seedCensorQueue(page: Page) {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.locator('#btn-toggle-select').click()
  await page.locator(`#gallery-grid .gallery-item[data-id="${IMAGES[0].id}"]`).click()
  await page.locator(`#gallery-grid .gallery-item[data-id="${IMAGES[1].id}"]`).click()
  await page.locator('#btn-send-to-censor').click()

  await expect(page.locator('#view-censor.active')).toBeVisible()
  await expect(page.locator('#censor-queue-list .queue-thumb-v2')).toHaveCount(2)
  await expect.poll(() => page.evaluate(() => (window as any).__CENSOR_STATE__?.activeId)).toBe(IMAGES[0].id)
  await expect.poll(() => page.evaluate(() => { const state = (window as any).__CENSOR_STATE__; return state?.activeId ? state.isLoadingImage : 'nothing chosen' })).toBe(false)
}

function activePixel(page: Page, x: number, y: number) {
  return page.evaluate(([px, py]) => {
    const state = (window as any).__CENSOR_STATE__
    const canvas = document.getElementById(state.activeCanvasId || 'censor-canvas') as HTMLCanvasElement
    const d = canvas.getContext('2d')!.getImageData(px, py, 1, 1).data
    return [d[0], d[1], d[2], d[3]]
  }, [x, y])
}

async function isPixelBlack(page: Page, x: number, y: number) {
  const [r, g, b] = await activePixel(page, x, y)
  return r < 40 && g < 40 && b < 40
}

function firstItemRegions(page: Page) {
  return page.evaluate((id) => {
    const item = (window as any).__CENSOR_STATE__.queue.find((entry: any) => entry.id === id)
    return (item?.regions || []).map((region: any) => ({
      label: region.label,
      confidence: region.confidence,
      hasPolygon: 'polygon' in region,
      hasMask: 'mask' in region,
    }))
  }, IMAGES[0].id)
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
})

test('detect current: request wire format, region sort, box bake, processed marking', async ({ page }) => {
  await stubCensorBackend(page)
  // Two boxes, deliberately returned LOW-confidence first: the editor must
  // re-sort them descending before storing.
  const detectCalls = await stubDetect(page, [
    { box: [8, 8, 24, 24], label: 'exposed_breasts', confidence: 0.55, source: 'nudenet' },
    { box: [36, 36, 60, 60], label: 'exposed_buttocks', confidence: 0.92, source: 'nudenet' },
  ])
  await seedCensorQueue(page)

  // black_bar makes the bake pixel-verifiable (mosaic on a flat color is a
  // no-op-looking average).
  await page.selectOption('#censor-style', 'black_bar')

  await page.locator('#btn-auto-detect-current').click()
  await expect.poll(() => detectCalls.length).toBe(1)

  // The pinned detect request: execution plan resolved to the recommended
  // NudeNet backend, empty legacy model path, default confidence 0.5, and the
  // state-default quick privacy targets.
  expect(detectCalls[0]).toEqual({
    image_id: IMAGES[0].id,
    model_path: '',
    model_type: 'nudenet',
    confidence_threshold: 0.5,
    target_classes: ['breasts', 'pussy', 'dick', 'anus', 'buttocks'],
    upright: true,
    // Face guard, region shape and edge growth (2026-09-28) at their defaults.
    face_guard: true,
    shape: 'precise',
    expand_percent: 0,
  })

  await expect(
    page.locator('#toast-container .toast', { hasText: 'Applied box-based auto-censor to 2 regions' }).first()
  ).toBeVisible()

  // Regions stored sorted by confidence, highest first.
  await expect.poll(() => firstItemRegions(page)).toEqual([
    { label: 'exposed_buttocks', confidence: 0.92, hasPolygon: false, hasMask: false },
    { label: 'exposed_breasts', confidence: 0.55, hasPolygon: false, hasMask: false },
  ])

  // Baked: thumb marked processed, censored pixels inside the boxes only.
  await expect(page.locator(`#censor-queue-list .queue-thumb-v2[data-id="${IMAGES[0].id}"]`)).toHaveClass(/processed/)
  await expect.poll(() => isPixelBlack(page, 48, 48)).toBe(true)   // inside box 2
  await expect.poll(() => isPixelBlack(page, 12, 12)).toBe(true)   // inside box 1
  expect(await isPixelBlack(page, 2, 40)).toBe(false)              // outside both
})

test('a part unticked in the detection dialog is left alone', async ({ page }) => {
  await stubCensorBackend(page)
  const detectCalls = await stubDetect(page, [])
  await seedCensorQueue(page)

  await page.locator('#btn-open-detect-modal').click()
  await expect(page.locator('#detect-modal')).toHaveClass(/visible/)
  const part = page.locator('#detect-modal label', { has: page.locator('.target-region-check[value="dick"]') })
  await part.click()
  await expect(part.locator('input')).not.toBeChecked()
  await page.locator('#btn-auto-detect-current-modal').click()

  await expect.poll(() => detectCalls.length).toBe(1)
  expect(detectCalls[0].target_classes).toEqual(['breasts', 'pussy', 'anus', 'buttocks'])
})

test('partial detector warnings are deduplicated and malformed warning contracts fail before bake', async ({ page }) => {
  await stubCensorBackend(page)
  const partialWarning = 'NudeNet detection failed; combined mode used Legacy YOLO only. runtime unavailable'
  let detectCalls = 0
  await page.route('**/api/censor/detect', async (route) => {
    detectCalls += 1
    await route.fulfill({
      json: {
        status: 'ok',
        image_id: detectCalls === 1 ? IMAGES[0].id : IMAGES[1].id,
        model_type: 'both',
        detections: [
          { box: [8, 8, 24, 24], label: 'exposed_breasts', confidence: 0.9, source: 'legacy' },
        ],
        warnings: detectCalls === 1 ? [partialWarning, partialWarning] : 'invalid warning payload',
      },
    })
  })
  await seedCensorQueue(page)
  await page.selectOption('#censor-style', 'black_bar')

  await page.locator('#btn-auto-detect-current').click()
  await expect.poll(() => detectCalls).toBe(1)
  await expect(page.locator('#toast-container .toast.warning .toast-message')).toHaveText(partialWarning)
  await expect(
    page.locator(`#censor-queue-list .queue-thumb-v2[data-id="${IMAGES[0].id}"]`)
  ).toHaveClass(/processed/)

  await page.locator(`#censor-queue-list .queue-thumb-v2[data-id="${IMAGES[1].id}"]`).click()
  await expect.poll(() => page.evaluate(() => (window as any).__CENSOR_STATE__?.activeId)).toBe(IMAGES[1].id)
  await expect.poll(() => page.evaluate(() => { const state = (window as any).__CENSOR_STATE__; return state?.activeId ? state.isLoadingImage : 'nothing chosen' })).toBe(false)
  await page.locator('#btn-auto-detect-current').click()

  await expect.poll(() => detectCalls).toBe(2)
  await expect(page.locator('#toast-container .toast.error')).toContainText(
    'Censor detection response requires a warnings array'
  )
  await expect(
    page.locator(`#censor-queue-list .queue-thumb-v2[data-id="${IMAGES[1].id}"]`)
  ).not.toHaveClass(/processed/)
})

test('detect all preserves item failures instead of reporting false success', async ({ page }) => {
  await stubCensorBackend(page)
  const detectImageIds: number[] = []
  await page.route('**/api/censor/detect', async (route) => {
    const body = route.request().postDataJSON() as { image_id: number }
    detectImageIds.push(body.image_id)
    if (body.image_id === IMAGES[0].id) {
      await route.fulfill({ status: 503, json: { detail: 'Both detection engines failed' } })
      return
    }
    await route.fulfill({
      json: {
        status: 'ok',
        image_id: body.image_id,
        model_type: 'both',
        detections: [],
        warnings: [],
      },
    })
  })
  await seedCensorQueue(page)

  await page.locator('#btn-auto-detect-all-sidebar').click()

  await expect.poll(() => detectImageIds).toEqual(IMAGES.map((image) => image.id))
  await expect(
    page.locator(`#censor-queue-list .queue-thumb-v2[data-id="${IMAGES[0].id}"]`)
  ).toHaveClass(/batch-error/)
  const failedBadge = page.locator(
    `#censor-queue-list [data-testid="censor-batch-outcome-badge"][data-image-id="${IMAGES[0].id}"][data-status="failed"]`
  )
  const noMatchBadge = page.locator(
    `#censor-queue-list [data-testid="censor-batch-outcome-badge"][data-image-id="${IMAGES[1].id}"][data-status="no-match"]`
  )
  await expect(failedBadge).toBeVisible()
  await expect(failedBadge).toHaveText('Failed')
  await expect(failedBadge).toHaveAttribute('type', 'button')
  await expect(failedBadge).toHaveAttribute('aria-label', `Show failure reason for ${IMAGES[0].filename}`)
  await expect(failedBadge).toHaveCSS('pointer-events', 'auto')
  await expect(noMatchBadge).toBeVisible()
  await expect(noMatchBadge).toHaveText('No match')
  await expect(noMatchBadge).not.toHaveAttribute('role', 'status')
  await expect(page.locator('#toast-container .toast.warning')).toContainText(
    'Detection: 1/2 processed · 1 failed'
  )
  await expect(page.locator('#toast-container')).not.toContainText('Detection complete: 2/2 images processed')

  const exactFailureReason = await page.evaluate((imageId) => {
    const item = (window as any).__CENSOR_STATE__.queue.find((entry: any) => entry.id === imageId)
    return item.batchError
  }, IMAGES[0].id)
  expect(exactFailureReason).toBeTruthy()
  await expect(failedBadge).toHaveAttribute('title', `Failure reason: ${exactFailureReason}`)
  await failedBadge.click()
  await expect(page.locator('#toast-container .toast.error .toast-message')).toHaveText(exactFailureReason)

  await page.locator('#btn-open-queue-manager').click()
  await expect(page.locator('#queue-solitaire.active')).toBeVisible()
  const solitaireFailedBadge = page.locator(
    `#qs-sections [data-testid="censor-batch-outcome-badge"][data-image-id="${IMAGES[0].id}"][data-status="failed"]`
  )
  const solitaireNoMatchBadge = page.locator(
    `#qs-sections [data-testid="censor-batch-outcome-badge"][data-image-id="${IMAGES[1].id}"][data-status="no-match"]`
  )
  await expect(solitaireFailedBadge).toBeVisible()
  await expect(solitaireFailedBadge).toHaveText('Failed')
  await expect(solitaireFailedBadge).toHaveAttribute('type', 'button')
  await expect(solitaireFailedBadge).toHaveCSS('pointer-events', 'auto')
  const failureToasts = page.locator('#toast-container .toast.error .toast-message')
  await expect(failureToasts).toHaveCount(0, { timeout: 10_000 })
  await solitaireFailedBadge.focus()
  await solitaireFailedBadge.press('Enter')
  await expect(page.locator('#queue-solitaire.active')).toBeVisible()
  await expect(failureToasts).toHaveCount(1)
  await expect(failureToasts.last()).toHaveText(exactFailureReason)

  await page.evaluate(() => {
    document.querySelectorAll('#toast-container .toast').forEach((toast) => toast.remove())
  })
  await solitaireFailedBadge.focus()
  await solitaireFailedBadge.press('Space')
  await expect(page.locator('#queue-solitaire.active')).toBeVisible()
  await expect(failureToasts).toHaveCount(1)
  await expect(failureToasts.last()).toHaveText(exactFailureReason)

  await expect(solitaireNoMatchBadge).toBeVisible()
  await expect(solitaireNoMatchBadge).toHaveText('No match')
  await expect(solitaireNoMatchBadge).not.toHaveAttribute('role', 'status')
  await expect(solitaireNoMatchBadge).toHaveCSS('pointer-events', 'none')

  await page.evaluate(() => (window as any).I18n.setLang('zh-CN'))
  await expect(failedBadge).toHaveText('失败')
  await expect(failedBadge).toHaveAttribute('aria-label', `显示 ${IMAGES[0].filename} 的失败原因`)
  await expect(failedBadge).toHaveAttribute('title', `失败原因：${exactFailureReason}`)
  await expect(noMatchBadge).toHaveText('未匹配')
  await expect(solitaireFailedBadge).toHaveText('失败')
  await expect(solitaireFailedBadge).toHaveAttribute('aria-label', `显示 ${IMAGES[0].filename} 的失败原因`)
  await expect(solitaireFailedBadge).toHaveAttribute('title', `失败原因：${exactFailureReason}`)
  await expect(solitaireNoMatchBadge).toHaveText('未匹配')
  await expect(page.locator('#queue-solitaire.active')).toBeVisible()

  const solitaireBadgeLayout = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('#qs-sections [data-testid="censor-batch-outcome-badge"]'))
      .map((element) => {
        const badge = element as HTMLElement
        const wrap = badge.closest('.qs-thumb-wrap') as HTMLElement
        const badgeRect = badge.getBoundingClientRect()
        const wrapRect = wrap.getBoundingClientRect()
        return {
          imageId: badge.dataset.imageId,
          wrapWidth: wrapRect.width,
          wrapHeight: wrapRect.height,
          withinHorizontalBounds: badgeRect.left >= wrapRect.left && badgeRect.right <= wrapRect.right,
          withinVerticalBounds: badgeRect.top >= wrapRect.top && badgeRect.bottom <= wrapRect.bottom,
          textClipped: badge.scrollWidth > badge.clientWidth || badge.scrollHeight > badge.clientHeight,
        }
      })
  })
  expect(solitaireBadgeLayout).toEqual([
    {
      imageId: String(IMAGES[0].id),
      wrapWidth: 100,
      wrapHeight: 100,
      withinHorizontalBounds: true,
      withinVerticalBounds: true,
      textClipped: false,
    },
    {
      imageId: String(IMAGES[1].id),
      wrapWidth: 100,
      wrapHeight: 100,
      withinHorizontalBounds: true,
      withinVerticalBounds: true,
      textClipped: false,
    },
  ])
})

test('a detector that did not run is reported as a detector error, with one batch summary line', async ({ page }) => {
  await stubCensorBackend(page)
  // Combined mode where Legacy YOLO cannot load: NudeNet still runs and finds
  // nothing. The backend's prose differs per image (it quotes the exception),
  // which used to stack every copy into the warning toast.
  const failureDetail = (imageId: number) =>
    `The detection model could not be loaded (opset 22 is not supported, image ${imageId}) / 检测模型无法加载`
  await page.route('**/api/censor/detect', async (route) => {
    const body = route.request().postDataJSON() as { image_id: number }
    await route.fulfill({
      json: {
        status: 'ok',
        image_id: body.image_id,
        model_type: 'both',
        detections: [],
        warnings: [`Legacy YOLO detection failed; combined mode used NudeNet only. ${failureDetail(body.image_id)}`],
        failed_backends: [{ backend: 'Legacy YOLO', detail: failureDetail(body.image_id) }],
      },
    })
  })
  await seedCensorQueue(page)

  // A large send keeps only its first window in the queue; later pictures are
  // fetched page by page during the batch and never join it. Their notes must
  // still reach the summary.
  const LATE_IMAGE = { id: 9403, filename: 'censor-detect-late.png', path: 'L:/censor-detect-late.png', width: 64, height: 64 }
  const fulfillImage = (route: Route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MOCK_IMAGE_SVG })
  await page.route(`**/api/image-file/${LATE_IMAGE.id}**`, fulfillImage)
  await page.route(`**/api/image-thumbnail/${LATE_IMAGE.id}**`, fulfillImage)
  await page.route('**/api/images/export-data', async (route) => {
    const body = route.request().postDataJSON() as { selection_token?: string }
    if (body?.selection_token !== 'late-token') return route.fallback()
    await route.fulfill({
      json: { images: [...IMAGES, LATE_IMAGE], total: 3, count: 3, offset: 0, has_more: false, next_offset: null },
    })
  })
  await page.evaluate(() => {
    (window as any).__CENSOR_STATE__.tokenQueueSource = { selectionToken: 'late-token', hasMore: true, nextOffset: 2 }
  })

  await page.locator('#btn-run-auto-censor').click()

  const badges = page.locator('#censor-queue-list [data-testid="censor-batch-outcome-badge"]')
  await expect(badges).toHaveCount(2)
  const firstBadge = badges.and(page.locator(`[data-image-id="${IMAGES[0].id}"]`))
  await expect(firstBadge).toHaveAttribute('data-status', 'detector-error')
  await expect(firstBadge).toHaveText('Detector error')
  await expect(firstBadge).toHaveAttribute('type', 'button')
  await expect(firstBadge).toHaveAttribute('title', new RegExp(`Legacy YOLO: .*image ${IMAGES[0].id}`))
  await expect(page.locator('[data-testid="censor-batch-outcome-badge"][data-status="no-match"]')).toHaveCount(0)

  // One short line for the whole batch, and no "lower the threshold" advice
  // for a result a threshold cannot fix.
  const warnings = page.locator('#toast-container .toast.warning')
  await expect(warnings).toHaveCount(1)
  await expect(warnings.first().locator('.toast-message')).toHaveText(
    'Legacy YOLO did not run on 3 images, so those results may be incomplete.'
  )
  await expect(page.locator('#toast-container')).not.toContainText('found no regions')
  await expect(page.locator('#toast-container')).not.toContainText('Batch processing complete')

  // The full notes stay one click away: each once, with its image count.
  await warnings.first().locator('.toast-action-btn').click()
  const notes = page.locator('#censor-batch-notes')
  await expect(notes).toBeVisible()
  await expect(notes.locator('.guide-steps li')).toHaveCount(3)
  await expect(notes.locator('.guide-steps li').first()).toContainText(/^1 image(?!s)/)
  await notes.locator('[data-guide-close]').click()
  await expect(notes).toHaveCount(0)

  // The badge keeps the reason after the toast is gone, in the interface
  // language only (the backend sends "<English> / <中文>").
  await firstBadge.click()
  const reason = page.locator('#toast-container .toast.warning .toast-message').last()
  await expect(reason).toContainText(
    `Legacy YOLO: The detection model could not be loaded (opset 22 is not supported, image ${IMAGES[0].id})`
  )
  await expect(reason).not.toContainText('检测模型无法加载')

  await page.evaluate(() => (window as any).I18n.setLang('zh-CN'))
  await expect(firstBadge).toHaveText('检测器出错')
})

/**
 * Tester report (2026-09-29): "clicking Detect shows no progress and no
 * feedback, then a pile of 'detection complete' notices pops up at once".
 * A cold model load takes seconds; a single detect showed nothing, Detect All
 * showed a bare "Processing..." (its progress text was reset by the page-wide
 * translation pass), and every repeat click started another run.
 */
test('a running detection says so, keeps its progress text, and ignores repeat clicks', async ({ page }) => {
  await stubCensorBackend(page)
  let detectCalls = 0
  let release = () => {}
  let held = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/api/censor/detect', async (route) => {
    detectCalls += 1
    const body = route.request().postDataJSON() as { image_id: number }
    await held
    await route.fulfill({
      json: { status: 'ok', image_id: body.image_id, model_type: 'nudenet', detections: [], warnings: [] },
    })
  })
  await seedCensorQueue(page)

  const overlay = page.locator('#censor-loading')
  const message = page.locator('#censor-loading-msg')
  const detectButtons = ['#btn-auto-detect-current', '#btn-auto-detect-all-sidebar', '#btn-run-auto-censor']

  // Single picture: immediate feedback, every detect entry point is busy.
  await page.locator('#btn-auto-detect-current').click()
  await expect(overlay).toBeVisible()
  await expect(message).toContainText(`Detecting · ${IMAGES[0].filename}`)
  for (const selector of detectButtons) {
    await expect(page.locator(selector)).toBeDisabled()
    await expect(page.locator(selector)).toHaveAttribute('aria-busy', 'true')
  }
  await expect.poll(() => detectCalls).toBe(1)
  // The D shortcut is the other way in; it must not start a second run.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('d')
  await page.evaluate(() => (window as any).UIRefresh.applyTranslations())
  await expect(message).toContainText(`Detecting · ${IMAGES[0].filename}`)
  await page.waitForTimeout(300)
  expect(detectCalls).toBe(1)

  release()
  await expect(overlay).toBeHidden()
  for (const selector of detectButtons) {
    await expect(page.locator(selector)).toBeEnabled()
  }
  await expect(page.locator('#toast-container .toast', { hasText: 'No matching regions found' })).toHaveCount(1)
  expect(detectCalls).toBe(1)

  // Detect All: the count survives a translation pass, a second click does nothing.
  held = new Promise<void>((resolve) => { release = resolve })
  detectCalls = 0
  await page.evaluate(() => document.querySelectorAll('#toast-container .toast').forEach((toast) => toast.remove()))
  await page.locator('#btn-auto-detect-all-sidebar').click()
  await expect(message).toContainText('/2')
  await page.evaluate(() => (window as any).UIRefresh.applyTranslations())
  await expect(message).toContainText('/2')
  await page.locator('#btn-auto-detect-all-sidebar').click({ force: true })
  release()
  await expect(overlay).toBeHidden()
  await expect(page.locator('#toast-container .toast', { hasText: 'Detection complete' })).toHaveCount(1)
  expect(detectCalls).toBe(2)
})

test('box shape mode strips polygon/mask geometry from stored regions', async ({ page }) => {
  await stubCensorBackend(page)
  const detectCalls = await stubDetect(page, [
    {
      box: [8, 8, 24, 24],
      polygon: [[8, 8], [24, 8], [24, 24], [8, 24]],
      mask: WHITE_PNG_DATA_URL,
      label: 'exposed_breasts',
      confidence: 0.9,
      source: 'legacy',
    },
  ])
  await seedCensorQueue(page)

  await page.selectOption('#censor-style', 'black_bar')
  await page.selectOption('#censor-mask-shape', 'box')
  // The shape choice persists for the next session.
  expect(await page.evaluate(() => localStorage.getItem('censor_mask_shape'))).toBe('box')

  await page.locator('#btn-auto-detect-current').click()
  await expect.poll(() => detectCalls.length).toBe(1)

  // Box mode: the polygon and per-region mask are DROPPED before storing, so
  // every downstream consumer censors rectangles.
  await expect.poll(() => firstItemRegions(page)).toEqual([
    { label: 'exposed_breasts', confidence: 0.9, hasPolygon: false, hasMask: false },
  ])
  await expect(
    page.locator('#toast-container .toast', { hasText: 'Applied box-based auto-censor to 1 region' }).first()
  ).toBeVisible()
  await expect.poll(() => isPixelBlack(page, 12, 12)).toBe(true)
})

test('precise shape: combined_mask drives a mask bake (not boxes)', async ({ page }) => {
  await stubCensorBackend(page)
  const detectCalls = await stubDetect(
    page,
    [
      {
        box: [8, 8, 24, 24],
        polygon: [[8, 8], [24, 8], [24, 24], [8, 24]],
        label: 'exposed_breasts',
        confidence: 0.9,
        source: 'legacy',
      },
    ],
    { combined_mask: WHITE_PNG_DATA_URL, image_width: 64, image_height: 64 }
  )
  await seedCensorQueue(page)
  await page.selectOption('#censor-style', 'black_bar')

  await page.locator('#btn-auto-detect-current').click()
  await expect.poll(() => detectCalls.length).toBe(1)

  // The mask path announces itself distinctly from the box path.
  await expect(
    page.locator('#toast-container .toast', { hasText: 'Applied auto-censor mask to 1 matched region' }).first()
  ).toBeVisible()
  await expect(page.locator(`#censor-queue-list .queue-thumb-v2[data-id="${IMAGES[0].id}"]`)).toHaveClass(/processed/)
  // The all-white combined mask covers the WHOLE image — including pixels far
  // outside the detection box, which a box bake would never touch.
  await expect.poll(() => isPixelBlack(page, 2, 60)).toBe(true)
})

test('bounded inline combined_mask keeps crop bounds through operation replay', async ({ page }) => {
  await stubCensorBackend(page)
  const detectCalls = await stubDetect(
    page,
    [
      {
        box: [8, 9, 9, 10],
        polygon: [[8, 9], [9, 9], [9, 10], [8, 10]],
        label: 'exposed_breasts',
        confidence: 0.9,
        source: 'legacy',
      },
    ],
    {
      combined_mask: WHITE_PNG_DATA_URL,
      combined_mask_bounds: [8, 9, 9, 10],
      image_width: 64,
      image_height: 64,
    }
  )
  await seedCensorQueue(page)
  await page.selectOption('#censor-style', 'black_bar')

  const operation = await page.evaluate((mask) => {
    return (window as any).createMaskEffectOperation({
      mask,
      mask_bounds: [8, 9, 9, 10],
      image_width: 64,
      image_height: 64,
    })
  }, WHITE_PNG_DATA_URL)
  expect(operation.mask_bounds).toEqual([8, 9, 9, 10])
  expect(operation.mask_image_width).toBe(64)
  expect(operation.mask_image_height).toBe(64)

  await page.locator('#btn-auto-detect-current').click()
  await expect.poll(() => detectCalls.length).toBe(1)
  await expect.poll(() => isPixelBlack(page, 8, 9)).toBe(true)
  await expect.poll(() => isPixelBlack(page, 2, 60)).toBe(false)
})

test('review conveyor: detect → checklist → exclude one → approve bakes and advances', async ({ page }) => {
  await stubCensorBackend(page)
  // Both regions carry polygons AND a combined mask; excluding one must force
  // the approve path onto the per-region BOXES (the precise mask covers all
  // regions and cannot stand in for a subset — the bug the review caught).
  const detectCalls = await stubDetect(
    page,
    [
      {
        box: [4, 4, 20, 20],
        polygon: [[4, 4], [20, 4], [20, 20], [4, 20]],
        label: 'exposed_breasts',
        confidence: 0.9,
        source: 'legacy',
      },
      {
        box: [40, 40, 60, 60],
        polygon: [[40, 40], [60, 40], [60, 60], [40, 60]],
        label: 'exposed_pussy',
        confidence: 0.7,
        source: 'legacy',
      },
    ],
    { combined_mask: WHITE_PNG_DATA_URL, image_width: 64, image_height: 64 }
  )
  await seedCensorQueue(page)
  await page.selectOption('#censor-style', 'black_bar')

  await page.locator('.censor-tab[data-censor-tab="review"]').click()
  await expect(page.locator('#censor-review-progress')).toContainText('1 / 2')
  await expect(page.locator('#btn-review-approve')).toBeDisabled()
  await expect(page.locator('#censor-review-status')).toContainText('Detect first')

  await page.locator('#btn-review-detect').click()
  await expect.poll(() => detectCalls.length).toBe(1)
  await expect(page.locator('#censor-review-status')).toContainText('2 regions found')

  // Checklist rows: label (underscores humanized) + confidence, sorted desc.
  const rows = page.locator('#censor-review-regions .censor-review-region')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0).locator('.censor-review-region-label')).toHaveText('exposed breasts')
  await expect(rows.nth(0).locator('.censor-review-region-conf')).toHaveText('90%')
  await expect(rows.nth(1).locator('.censor-review-region-conf')).toHaveText('70%')
  // The annotation overlay lights up while reviewing.
  await expect.poll(() =>
    page.evaluate(() => (document.getElementById('censor-review-overlay') as HTMLElement).style.opacity)
  ).toBe('1')
  await expect(page.locator('#btn-review-approve')).toBeEnabled()

  // Exclude the second region.
  await rows.nth(1).locator('input[type="checkbox"]').uncheck()
  await expect(rows.nth(1)).toHaveClass(/is-excluded/)

  await page.locator('#btn-review-approve').click()
  await expect(
    page.locator('#toast-container .toast', { hasText: 'Approved 1 region;' }).first()
  ).toBeVisible()

  // The kept region baked (thumb processed) and the conveyor auto-advanced.
  await expect(page.locator(`#censor-queue-list .queue-thumb-v2[data-id="${IMAGES[0].id}"]`)).toHaveClass(/processed/)
  await expect.poll(() => page.evaluate(() => (window as any).__CENSOR_STATE__.activeId)).toBe(IMAGES[1].id)
  await expect(page.locator('#censor-review-progress')).toContainText('2 / 2')
  // Review state resets for the next image: checklist emptied, overlay off.
  await expect(rows).toHaveCount(0)
  await expect.poll(() =>
    page.evaluate(() => (document.getElementById('censor-review-overlay') as HTMLElement).style.opacity)
  ).toBe('0')
})

test('review detection surfaces partial warnings and rejects malformed warnings before approval', async ({ page }) => {
  await stubCensorBackend(page)
  const partialWarning = 'NudeNet detection failed; combined mode used Legacy YOLO only. runtime unavailable'
  let detectCalls = 0
  await page.route('**/api/censor/detect', async (route) => {
    detectCalls += 1
    await route.fulfill({
      json: {
        status: 'ok',
        image_id: IMAGES[0].id,
        model_type: 'both',
        detections: [
          { box: [8, 8, 24, 24], label: 'exposed_breasts', confidence: 0.9, source: 'legacy' },
        ],
        warnings: detectCalls === 1 ? [partialWarning, partialWarning] : 'invalid warning payload',
      },
    })
  })
  await seedCensorQueue(page)
  await page.locator('.censor-tab[data-censor-tab="review"]').click()

  const rows = page.locator('#censor-review-regions .censor-review-region')
  await page.locator('#btn-review-detect').click()
  await expect.poll(() => detectCalls).toBe(1)
  await expect(page.locator('#toast-container .toast.warning .toast-message')).toHaveText(partialWarning)
  await expect(rows).toHaveCount(1)
  await expect(page.locator('#btn-review-approve')).toBeEnabled()

  await page.locator('#btn-review-detect').click()
  await expect.poll(() => detectCalls).toBe(2)
  await expect(page.locator('#censor-review-status')).toContainText(
    'Censor detection response requires a warnings array'
  )
  await expect(rows).toHaveCount(0)
  await expect(page.locator('#btn-review-approve')).toBeDisabled()
  await expect.poll(() =>
    page.evaluate(() => (document.getElementById('censor-review-overlay') as HTMLElement).style.opacity)
  ).toBe('0')
})

test('review approve fails loud when kept regions cannot be baked (never-fallback)', async ({ page }) => {
  await stubCensorBackend(page)
  // Polygon-only detections (no boxes). Excluding one strips the polygons off
  // the kept region, which then has NO usable geometry — the approve must
  // refuse to pass the image off as censored and must stay on it.
  const detectCalls = await stubDetect(
    page,
    [
      { polygon: [[4, 4], [20, 4], [20, 20], [4, 20]], label: 'exposed_breasts', confidence: 0.9, source: 'legacy' },
      { polygon: [[40, 40], [60, 40], [60, 60], [40, 60]], label: 'exposed_pussy', confidence: 0.7, source: 'legacy' },
    ],
    { combined_mask: WHITE_PNG_DATA_URL, image_width: 64, image_height: 64 }
  )
  await seedCensorQueue(page)

  await page.locator('.censor-tab[data-censor-tab="review"]').click()
  await page.locator('#btn-review-detect').click()
  await expect.poll(() => detectCalls.length).toBe(1)

  const rows = page.locator('#censor-review-regions .censor-review-region')
  await expect(rows).toHaveCount(2)
  await rows.nth(1).locator('input[type="checkbox"]').uncheck()

  await page.locator('#btn-review-approve').click()
  await expect(
    page.locator('#toast-container .toast', { hasText: "Couldn't censor the kept regions" }).first()
  ).toBeVisible()

  // Fail-loud semantics: no advance, nothing marked processed, and the
  // checklist stays so the user can retry (e.g. with Box shape).
  expect(await page.evaluate(() => (window as any).__CENSOR_STATE__.activeId)).toBe(IMAGES[0].id)
  await expect(page.locator('#censor-review-progress')).toContainText('1 / 2')
  await expect(
    page.locator(`#censor-queue-list .queue-thumb-v2[data-id="${IMAGES[0].id}"]`)
  ).not.toHaveClass(/processed/)
  await expect(rows).toHaveCount(2)
  await expect(page.locator('#btn-review-approve')).toBeEnabled()
})

// ---------------------------------------------------------------------------
// Manual edits survive AI detection. Detection used to redraw from the
// original (full-size canvas) or replace the operation list (large images),
// so strokes made before it silently disappeared — even when it found nothing.
// ---------------------------------------------------------------------------

/** Draw a short red pen stroke across the canvas center via real mouse events. */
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

async function isCenterRed(page: Page) {
  const [r, g, b] = await activePixel(page, 32, 32)
  return r > 200 && g < 80 && b < 80
}

/** Detect returns whatever `boxes.current` holds, so one test can re-run it. */
async function stubDetectBoxes(page: Page, boxes: { current: number[][] }) {
  await page.route('**/api/censor/detect', async (route) => {
    await route.fulfill({
      json: {
        status: 'ok',
        image_id: IMAGES[0].id,
        model_type: 'nudenet',
        detections: boxes.current.map((box) => ({ box, label: 'exposed_breasts', confidence: 0.9, source: 'nudenet' })),
        warnings: [],
      },
    })
  })
}

test('auto-detect keeps manual strokes; a re-run replaces only its own earlier result', async ({ page }) => {
  await stubCensorBackend(page)
  const boxes = { current: [[36, 36, 60, 60]] }
  await stubDetectBoxes(page, boxes)
  await seedCensorQueue(page)
  await page.selectOption('#censor-style', 'black_bar')

  await paintPenStrokeAtCenter(page)
  await expect.poll(() => isCenterRed(page)).toBe(true)

  await page.locator('#btn-auto-detect-current').click()
  await expect.poll(() => isPixelBlack(page, 48, 48)).toBe(true)
  expect(await isCenterRed(page)).toBe(true)

  // Different settings, different region: the first auto result goes, the
  // manual stroke stays.
  boxes.current = [[2, 40, 14, 60]]
  await page.locator('#btn-auto-detect-current').click()
  await expect.poll(() => isPixelBlack(page, 8, 50)).toBe(true)
  expect(await isPixelBlack(page, 48, 48)).toBe(false)
  expect(await isCenterRed(page)).toBe(true)
})

test('auto-detect that finds nothing leaves manual strokes alone', async ({ page }) => {
  await stubCensorBackend(page)
  await stubDetectBoxes(page, { current: [] })
  await seedCensorQueue(page)

  await paintPenStrokeAtCenter(page)
  await expect.poll(() => isCenterRed(page)).toBe(true)

  await page.locator('#btn-auto-detect-current').click()
  await expect(
    page.locator('#toast-container .toast', { hasText: 'No matching regions found' }).first()
  ).toBeVisible()
  expect(await isCenterRed(page)).toBe(true)
  expect(await page.evaluate((id) => {
    const item = (window as any).__CENSOR_STATE__.queue.find((entry: any) => entry.id === id)
    return Boolean(item.currentDataUrl) && item.isProcessed !== false
  }, IMAGES[0].id)).toBe(true)
})

test('large images (edit operations): auto-detect adds its operation after the manual ones', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as any).__SD_SORTER_TEST_FLAGS__ = { censorLowMemoryPixelThreshold: 1 }
  })
  await stubCensorBackend(page)
  const boxes = { current: [[36, 36, 60, 60]] }
  await stubDetectBoxes(page, boxes)
  await seedCensorQueue(page)
  expect(await page.evaluate(() => (window as any).__CENSOR_STATE__.proxyEditMode)).toBe(true)
  await page.selectOption('#censor-style', 'black_bar')

  await paintPenStrokeAtCenter(page)
  const kinds = () => page.evaluate((id) => {
    const item = (window as any).__CENSOR_STATE__.queue.find((entry: any) => entry.id === id)
    return (item.editOperations || []).map((op: any) => op.kind)
  }, IMAGES[0].id)
  await expect.poll(kinds).toEqual(['stroke'])

  await page.locator('#btn-auto-detect-current').click()
  await expect.poll(kinds).toEqual(['stroke', 'geometry_effect'])

  // A re-run swaps the auto operation; one with no hits removes it.
  boxes.current = [[2, 40, 14, 60]]
  await page.locator('#btn-auto-detect-current').click()
  await expect.poll(kinds).toEqual(['stroke', 'geometry_effect'])
  boxes.current = []
  await page.locator('#btn-auto-detect-current').click()
  await expect.poll(kinds).toEqual(['stroke'])
})
