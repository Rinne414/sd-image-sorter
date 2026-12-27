import { expect, test, type Page } from '../fixtures/click-ledger'
import { markModelsReady } from '../fixtures/model-status'

/**
 * Phase 4 masked-training mask editor: UI wiring pins (backend stubbed).
 * Endpoint semantics are locked by backend/tests/test_mask_service.py.
 *
 *  - the 🎭 entry appears for gallery images only (local ids have no masks);
 *  - open -> paint -> save PUTs a PNG data URL and closes;
 *  - the auto-subject error path surfaces the backend's message;
 *  - a Lucida that is not set up yet is offered for download first.
 */

test.describe.configure({ mode: 'serial' })

// 1x1 white PNG for stubbing /api/image-file responses.
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

async function seedDatasetQueue(page: Page) {
  await page.route('**/api/image-thumbnail/**', async (route) => {
    await route.fulfill({ status: 204 })
  })
  await page.route('**/api/image-file/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'image/png', body: TINY_PNG })
  })
  await page.route('**/api/masks/status', async (route) => {
    await route.fulfill({ json: { masks: {} } })
  })
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => typeof (window as any).DatasetMaker?._setActive === 'function')
  await page.evaluate(() => {
    const dm = (window as any).DatasetMaker
    dm.imageIds = [701]
    dm.meta.set(701, { filename: 'mask-a.png', width: 1024, height: 1024 })
    dm.captions.set(701, '1girl, standing')
    ;(window as any).App.switchView('dataset')
    dm._setActive(701)
  })
  await page.locator('#dataset-tab-workbench').click()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
})

test('mask editor: open, paint, save PUTs a PNG data URL', async ({ page }) => {
  await seedDatasetQueue(page)

  let savedBody: Record<string, unknown> | null = null
  await page.route('**/api/masks/701', async (route) => {
    if (route.request().method() === 'PUT') {
      savedBody = route.request().postDataJSON() as Record<string, unknown>
      await route.fulfill({ json: { saved: true, image_id: 701, width: 1, height: 1 } })
      return
    }
    await route.fulfill({ status: 404, json: { error: 'no mask' } })
  })

  await expect(page.locator('#dataset-mask-controls')).toBeVisible()
  await page.locator('#btn-dataset-mask-edit').click()
  const modal = page.locator('#mask-editor-modal')
  await expect(modal).toBeVisible()
  await expect(page.locator('#mask-editor-status')).toContainText('No mask yet')

  // Paint one stroke (exclude tool) across the canvas.
  await page.locator('#mask-tool-exclude').click()
  const canvas = page.locator('#mask-editor-canvas')
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  await page.mouse.move(box!.x + box!.width * 0.3, box!.y + box!.height * 0.5)
  await page.mouse.down()
  await page.mouse.move(box!.x + box!.width * 0.7, box!.y + box!.height * 0.5, { steps: 4 })
  await page.mouse.up()

  await page.locator('#mask-editor-save').click()
  await expect(modal).toBeHidden()
  expect(savedBody).not.toBeNull()
  expect(String(savedBody!.data_url)).toMatch(/^data:image\/png;base64,/)
})

test('red covers what is left out and nothing else; undo, and Escape keeps the painting', async ({ page }) => {
  await seedDatasetQueue(page)
  await page.route('**/api/image-file/**', (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#0000ff"/></svg>',
  }))
  await page.route('**/api/masks/701', (route) => route.fulfill({ status: 404, json: { error: 'no mask' } }))
  const colourAt = (x: number, y: number) => page.evaluate(([px, py]) => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const canvas = document.getElementById('mask-editor-canvas') as HTMLCanvasElement
    resolve([...canvas.getContext('2d')!.getImageData(canvas.width * px, canvas.height * py, 1, 1).data].slice(0, 3))
  }))), [x, y])
  const modal = page.locator('#mask-editor-modal')
  const asksBeforeLeaving = () => page.evaluate(() => {
    const leaving = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(leaving)
    return leaving.defaultPrevented
  })
  const paintAcross = async (height: number) => {
    const box = (await page.locator('#mask-editor-canvas').boundingBox())!
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * height)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * height, { steps: 5 })
    await page.mouse.up()
  }

  await page.locator('#btn-dataset-mask-edit').click()
  await expect(page.locator('#mask-editor-status')).toContainText('No mask yet')
  expect(await colourAt(0.5, 0.5)).toEqual([0, 0, 255])
  expect(await asksBeforeLeaving()).toBe(false)

  await page.locator('#mask-tool-exclude').click()
  await paintAcross(0.5)
  const [red, , blue] = await colourAt(0.5, 0.5) as number[]
  expect(red).toBeGreaterThan(80)
  expect(blue).toBeLessThan(200)
  expect(await colourAt(0.5, 0.1)).toEqual([0, 0, 255])

  await page.keyboard.press('Control+z')
  expect(await colourAt(0.5, 0.5)).toEqual([0, 0, 255])
  await page.keyboard.press('Control+y')
  expect((await colourAt(0.5, 0.5) as number[])[0]).toBe(red)

  await page.keyboard.press('Escape')
  await expect(modal).toBeHidden()
  expect(await asksBeforeLeaving()).toBe(true)
  await page.locator('#btn-dataset-mask-edit').click()
  await expect(page.locator('#mask-editor-status')).toContainText('still here')
  expect((await colourAt(0.5, 0.5) as number[])[0]).toBe(red)

  // Cancel throws it away, says so, and can be taken back.
  await page.locator('#mask-editor-cancel').click()
  await page.locator('.toast', { hasText: 'What you painted was not saved.' }).getByRole('button', { name: 'Bring it back' }).click()
  await expect(page.locator('#mask-editor-status')).toContainText('still here')
  expect((await colourAt(0.5, 0.5) as number[])[0]).toBe(red)
  await page.locator('#mask-editor-cancel').click()
  await page.locator('#btn-dataset-mask-edit').click()
  await expect(page.locator('#mask-editor-status')).toContainText('No mask yet')
  expect(await colourAt(0.5, 0.5)).toEqual([0, 0, 255])
  // Nothing painted: nothing to say.
  const wasLost = page.locator('.toast', { hasText: 'What you painted was not saved.' })
  await expect(wasLost).toHaveCount(1)
  await wasLost.click()
  await page.locator('#mask-editor-cancel').click()
  await expect(modal).toBeHidden()
  await expect(wasLost).toHaveCount(0)
  expect(await asksBeforeLeaving()).toBe(false)
})

test('what cannot be undone any more is still painting that is not saved', async ({ page }) => {
  // Large pictures keep three steps. After three undos the first stroke is still
  // there: it was called saved, and Escape threw it away.
  await seedDatasetQueue(page)
  await page.route('**/api/image-file/**', (route) => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="4096" height="4096"><rect width="4096" height="4096" fill="#0000ff"/></svg>',
  }))
  let isStored = true
  await page.route('**/api/masks/701**', (route) => {
    if (route.request().method() === 'DELETE') isStored = false
    if (route.request().method() === 'DELETE') return route.fulfill({ json: { removed: true, image_id: 701 } })
    return isStored
      ? route.fulfill({ contentType: 'image/png', body: TINY_PNG })
      : route.fulfill({ status: 404, json: { error: 'no mask' } })
  })
  const modal = page.locator('#mask-editor-modal')
  const status = page.locator('#mask-editor-status')
  const undo = page.locator('#mask-tool-undo')
  await page.locator('#btn-dataset-mask-edit').click()
  await expect(status).toContainText('Loaded the stored mask')

  await page.locator('#mask-tool-exclude').click()
  const box = (await page.locator('#mask-editor-canvas').boundingBox())!
  for (const at of [0.2, 0.4, 0.6, 0.8]) await page.mouse.click(box.x + box.width * at, box.y + box.height / 2)
  for (let i = 0; i < 3; i += 1) await undo.click()
  await expect(undo).toBeDisabled()
  await expect(status).toHaveText('Changed, not saved yet.')
  await page.keyboard.press('Escape')
  await page.locator('#btn-dataset-mask-edit').click()
  await expect(status).toContainText('still here')

  // Back to the stored mask: that is saved. Removed and undone: that is not.
  await undo.click()
  await expect(status).toHaveText('')
  await page.locator('#mask-editor-delete').click()
  await expect(page.locator('.toast', { hasText: 'Mask removed' })).toBeVisible()
  await expect(status).toHaveText('')
  await undo.click()
  await expect(status).toHaveText('Changed, not saved yet.')
  await page.locator('#mask-tool-redo').click()
  await expect(status).toHaveText('')
  await page.keyboard.press('Escape')
  await expect(modal).toBeHidden()
})

test('the brush in use has the focus when the window opens', async ({ page }) => {
  await seedDatasetQueue(page)
  await page.route('**/api/masks/701', (route) => route.fulfill({ status: 404, json: { error: 'no mask' } }))
  for (const tool of ['include', 'exclude']) {
    await page.locator('#btn-dataset-mask-edit').click()
    await expect(page.locator(`#mask-tool-${tool}`)).toBeFocused()
    await expect(page.locator('.mask-tool.is-active')).toHaveAttribute('id', `mask-tool-${tool}`)
    await page.locator('#mask-tool-exclude').click()
    await page.keyboard.press('Escape')
  }
})

test('mask entry hides for local-source items', async ({ page }) => {
  await seedDatasetQueue(page)
  await expect(page.locator('#dataset-mask-controls')).toBeVisible()
  // Local-source items carry negative ids; the active-changed hook must
  // hide the entry for them (masks are keyed by gallery id only). Driving
  // the hook directly avoids simulating the whole local-import state.
  await page.evaluate(() => (window as any).MaskEditor._refreshEntry(-5))
  await expect(page.locator('#dataset-mask-controls')).toBeHidden()
})

test('auto subject surfaces the server error on 400', async ({ page }) => {
  await markModelsReady(page, ['birefnet'])
  await seedDatasetQueue(page)
  await page.route('**/api/masks/701', async (route) => {
    await route.fulfill({ status: 404, json: { error: 'no mask' } })
  })
  await page.route('**/api/masks/701/auto', async (route) => {
    await route.fulfill({
      status: 400,
      json: { error: 'The BiRefNet model is not downloaded yet. Prepare it in Model Center (~467 MB).' },
    })
  })
  await page.locator('#btn-dataset-mask-edit').click()
  await expect(page.locator('#mask-editor-modal')).toBeVisible()
  await page.locator('#mask-tool-auto').click()
  await expect(page.locator('#mask-editor-status')).toContainText('Prepare it in Model Center')
})

test('Lucida engine selection is explicit and discloses research-only training data', async ({ page }) => {
  await markModelsReady(page, ['lucida'])
  await seedDatasetQueue(page)
  await page.route('**/api/masks/701', async (route) => {
    await route.fulfill({ status: 404, json: { error: 'no mask' } })
  })

  let autoBody: Record<string, unknown> | null = null
  await page.route('**/api/masks/701/auto', async (route) => {
    autoBody = route.request().postDataJSON() as Record<string, unknown>
    await route.fulfill({
      json: {
        image_id: 701,
        method: 'lucida',
        width: 1,
        height: 1,
        data_url: `data:image/png;base64,${TINY_PNG.toString('base64')}`,
        saved: false,
      },
    })
  })

  await page.locator('#btn-dataset-mask-edit').click()
  const method = page.locator('#mask-auto-method')
  // The most precise one is chosen; the other two stay.
  await expect(method).toHaveValue('birefnet')
  await expect(method.locator('option')).toHaveCount(3)
  await expect(page.locator('#mask-lucida-license')).toBeHidden()

  await method.selectOption('lucida')
  await expect(page.locator('#mask-lucida-license')).toBeVisible()
  await expect(page.locator('#mask-lucida-license')).toContainText('research-only')
  await page.locator('#mask-tool-auto').click()

  await expect.poll(() => autoBody).toEqual({ method: 'lucida' })
})

test('Lucida missing: auto mask offers the download before running', async ({ page }) => {
  await page.route('**/api/models/status', (route) => route.fulfill({
    json: {
      status: 'ok',
      models: [{ id: 'lucida', name: 'Lucida', status: 'missing', available: false, download_supported: true }],
      health: {},
    },
  }))
  await page.route('**/api/models/plan**', (route) => route.fulfill({
    json: { model_id: 'lucida', packages: [], restart_likely: false },
  }))
  await seedDatasetQueue(page)
  await page.route('**/api/masks/701', async (route) => {
    await route.fulfill({ status: 404, json: { error: 'no mask' } })
  })
  let autoCalls = 0
  await page.route('**/api/masks/701/auto', async (route) => {
    autoCalls += 1
    await route.fulfill({ status: 400, json: { error: 'Lucida model files are missing.' } })
  })

  await page.locator('#btn-dataset-mask-edit').click()
  await page.locator('#mask-auto-method').selectOption('lucida')
  await page.locator('#mask-tool-auto').click()

  const message = page.locator('#confirm-message')
  await expect(message).toBeVisible()
  await expect(message).toContainText('885 MB')
  await page.locator('#btn-confirm-cancel').click()
  await expect(message).toBeHidden()
  expect(autoCalls).toBe(0)
})

test('a mask without a subject is said as such, alone and in a batch', async ({ page }) => {
  await markModelsReady(page, ['birefnet'])
  await seedDatasetQueue(page)
  await page.route('**/api/masks/701', (route) => route.fulfill({ status: 404, json: { error: 'no mask' } }))
  await page.route('**/api/masks/701/auto', (route) => route.fulfill({
    json: { image_id: 701, method: 'birefnet', width: 1, height: 1, subject: 'none', data_url: `data:image/png;base64,${TINY_PNG.toString('base64')}`, saved: false },
  }))
  await page.route('**/api/masks/auto-batch', (route) => route.fulfill({ json: { job_id: 'job-bare', status: 'running' } }))
  await page.route('**/api/bulk-jobs/job-bare', (route) => route.fulfill({
    json: { status: 'done', result: { saved: 0, skipped: 2, error_count: 0, without_subject: [701] } },
  }))

  await page.locator('#btn-dataset-mask-auto-all').click()
  const said = page.locator('#toast-container .toast').last()
  await expect(said).toContainText('saved 0, 2 had a mask already and keep it. No subject found in 1')
  await expect(said).not.toContainText('failed')
  await page.locator('#btn-dataset-mask-edit').click()
  await page.locator('#mask-tool-auto').click()
  await expect(page.locator('#mask-editor-status')).toContainText('No subject found')
})

test('auto-mask-all stops waiting when the job status keeps failing', async ({ page }) => {
  test.setTimeout(60000)
  await markModelsReady(page, ['birefnet'])
  await seedDatasetQueue(page)
  await page.route('**/api/masks/auto-batch', async (route) => {
    await route.fulfill({ json: { job_id: 'job-lost', status: 'running' } })
  })
  let statusPolls = 0
  await page.route('**/api/bulk-jobs/job-lost', async (route) => {
    statusPolls += 1
    await route.fulfill({ status: 500, contentType: 'text/html', body: '<h1>Internal Server Error</h1>' })
  })

  const button = page.locator('#btn-dataset-mask-auto-all')
  await button.click()
  await expect(button).toBeDisabled()
  // The button comes back and the user is told, instead of polling forever.
  await expect(button).toBeEnabled({ timeout: 30000 })
  await expect(page.locator('.toast').filter({ hasText: 'Lost contact with the auto-mask job' })).toBeVisible()
  const pollsAtStop = statusPolls
  await page.waitForTimeout(1500)
  expect(statusPolls).toBe(pollsAtStop)
})
