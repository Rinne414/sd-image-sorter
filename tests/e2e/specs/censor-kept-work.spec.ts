import type { Page, Route } from '@playwright/test'
import { expect, test } from '../fixtures/click-ledger'

/**
 * Censoring that is not saved yet outlives the window (reload, crash, power cut):
 * it is written to the browser's own database a moment after every change and
 * comes back with the queue. What was saved, taken out or belongs to another
 * library never comes back, and what is lost is told.
 */

test.use({ viewport: { width: 1366, height: 768 } })

const PICTURE = `
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
  <rect width="640" height="640" fill="#d9e2f2"/>
</svg>
`.trim()

const IMAGES = [
  { id: 9601, filename: 'kept-first.png', path: 'L:/kept-first.png', width: 640, height: 640 },
  { id: 9602, filename: 'kept-second.png', path: 'L:/kept-second.png', width: 640, height: 640 },
  { id: 9603, filename: 'kept-huge.png', path: 'L:/kept-huge.png', width: 6000, height: 5000 },
]

/** The names the server gives; a test changes one to stand for another library. */
let names: Record<number, string> = {}

test.beforeEach(async ({ page }) => {
  names = Object.fromEntries(IMAGES.map(({ id, filename }) => [id, filename]))
  await prepare(page)
  await openAgain(page)
  await page.evaluate(`CensorEdit.addToQueue(${JSON.stringify(IMAGES.map(({ id }) => id))})`)
  await waitForActive(page, IMAGES[0]!.id)
})

/** A window in English whose three pictures come from here. */
async function prepare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.setItem('sd-sorter-entry-skip-session', '1')
  })
  const picture = (route: Route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: PICTURE })
  for (const { id } of IMAGES) {
    await page.route(`**/api/image-thumbnail/${id}**`, picture)
    await page.route(`**/api/image-file/${id}**`, picture)
  }
  await page.route('**/api/censor/mask-cache/**', picture)
  await page.route('**/api/images/export-data', (route) => {
    const wanted: number[] = route.request().postDataJSON().image_ids
    const images = IMAGES.filter(({ id }) => wanted.includes(id)).map((image) => ({ ...image, filename: names[image.id], prompt: '', tags: [] }))
    return route.fulfill({ json: { images, missing_ids: [] } })
  })
}

async function openPage(page: Page): Promise<void> {
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
}

/** The window is opened again and the censor page with it. */
async function openAgain(page: Page): Promise<void> {
  await openPage(page)
  await page.locator('.nav-tab[data-view="censor"]').click()
  await expect(page.locator('#view-censor.active')).toBeVisible()
}

async function waitForActive(page: Page, id: number): Promise<void> {
  await expect.poll(() => page.evaluate('CensorState.activeId')).toBe(id)
  await expect.poll(() => page.evaluate('CensorState.isLoadingImage')).toBe(false)
}

/** A red line across the middle of the open picture. */
async function draw(page: Page): Promise<void> {
  await page.evaluate("CensorState.currentTool = 'pen'")
  const box = (await page.locator('#canvas-container').boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width / 2 - 60, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 60, y, { steps: 6 })
  await page.mouse.up()
}

const item = (id: number) => `CensorState.queue.find((one) => one.id === ${id})`
const kept = (page: Page, id: number) => expect.poll(() => page.evaluate(`CensorWork.isKept(${item(id)})`)).toBe(true)
const queueIds = (page: Page) => page.evaluate('CensorState.queue.map((one) => one.id)')
const lastWords = (page: Page) => page.locator('#toast-container .toast').last()
/** How many records the browser's database holds. */
const records = (page: Page) => page.evaluate(() => new Promise((resolve) => {
  const opening = indexedDB.open('sd-image-sorter-censor')
  opening.onsuccess = () => {
    const count = opening.result.transaction('work').objectStore('work').count()
    count.onsuccess = () => { opening.result.close(); resolve(count.result) }
  }
}))
const asksOnLeaving = (page: Page) => page.evaluate(() => {
  const leaving = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(leaving)
  return leaving.defaultPrevented
})
/** Is the middle of the open picture red? */
const isDrawn = (page: Page) => page.evaluate(`(() => {
  const canvas = getActiveCensorCanvas()
  const [red, green, blue] = canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data
  return red > 200 && green < 80 && blue < 80
})()`)

test('a picture that is sent here is the one shown, also when others still wait; what was drawn on those stays', async ({ page }) => {
  const [first, second, third] = IMAGES.map(({ id }) => id) as [number, number, number]
  await draw(page)
  await kept(page, first)
  const send = (ids: number[], options = {}) => page.evaluate(`void window.App.addToCensorQueue(${JSON.stringify(ids)}, ${JSON.stringify(options)})`)
  await page.evaluate(`CensorState.queue = CensorState.queue.filter((one) => one.id !== ${third}); renderQueue()`)

  await page.locator('.nav-tab[data-view="gallery"]').click()
  await send([third])
  await expect(page.locator('#view-censor.active')).toBeVisible()
  await waitForActive(page, third)
  // One that waits in the queue already is opened as well.
  await page.locator('.nav-tab[data-view="gallery"]').click()
  await send([second])
  await waitForActive(page, second)
  // Chosen on the page itself: the open picture stays.
  await page.evaluate(`CensorState.queue = CensorState.queue.filter((one) => one.id !== ${third}); renderQueue()`)
  await send([third], { keepsOpen: true })
  await expect.poll(() => queueIds(page)).toEqual([first, second, third])
  await page.waitForTimeout(300)
  expect(await page.evaluate('CensorState.pendingActiveId ?? CensorState.activeId')).toBe(second)

  await send([first])
  await waitForActive(page, first)
  await expect.poll(() => isDrawn(page)).toBe(true)
})

test('a drawn cover is there again after the window was closed, and closing does not ask', async ({ page }) => {
  await draw(page)
  await kept(page, IMAGES[0]!.id)
  expect(await asksOnLeaving(page)).toBe(false)

  await openAgain(page)

  await expect(lastWords(page)).toContainText('Your last censor queue is back: 3 images. Censored and not saved yet: 1.')
  expect(await queueIds(page)).toEqual(IMAGES.map(({ id }) => id))
  // The first picture opens by itself, as when pictures are added.
  await waitForActive(page, IMAGES[0]!.id)
  expect(await isDrawn(page)).toBe(true)
  expect(await page.evaluate(`itemHasCensorContent(${item(IMAGES[1]!.id)})`)).toBe(false)
})

test('a stroke can still be undone, and done again, after a look at another picture', async ({ page }) => {
  const open = async (index: number) => {
    await page.evaluate(`void loadCanvasImage(${IMAGES[index]!.id})`)
    await waitForActive(page, IMAGES[index]!.id)
  }
  const undo = page.locator('#btn-undo')
  const redo = page.locator('#btn-redo')
  await draw(page)
  await expect(undo).toBeEnabled()

  await open(1)
  await expect(undo).toBeDisabled()
  await open(0)
  await expect(undo).toBeEnabled()
  await undo.click()
  await expect.poll(() => isDrawn(page)).toBe(false)
  // The picture is as it was at the very beginning, not a changed one.
  expect(await page.evaluate(`[${item(IMAGES[0]!.id)}.currentDataUrl, itemHasCensorContent(${item(IMAGES[0]!.id)})]`)).toEqual([null, false])

  await open(1)
  await open(0)
  await expect(redo).toBeEnabled()
  await redo.click()
  await expect.poll(() => isDrawn(page)).toBe(true)
})

test('a filter of the whole queue is undone from another picture without what was drawn since', async ({ page }) => {
  const [first, second] = [IMAGES[0]!.id, IMAGES[1]!.id]
  const urls = () => page.evaluate(`[${item(first)}.currentDataUrl, ${item(second)}.currentDataUrl]`) as Promise<Array<string | null>>
  await page.evaluate(`(() => {
    const snapshots = [${first}, ${second}].map((id) => {
      const one = CensorState.queue.find((entry) => entry.id === id)
      const canvas = createWorkingCanvas(640, 640)
      canvas.getContext('2d').fillRect(0, 0, 640, 640)
      one.currentDataUrl = canvas.toDataURL('image/png')
      one.isModified = true
      return { id, beforeDataUrl: null, beforeModified: false, afterDataUrl: one.currentDataUrl, afterModified: true }
    })
    pushFilterActionHistory({ type: 'filter-batch', targetIds: [${first}, ${second}], snapshots })
    void loadCanvasImage(${first})
  })()`)
  await waitForActive(page, first)
  await draw(page)
  const [drawn] = await urls()
  await page.evaluate(`void loadCanvasImage(${second})`)
  await waitForActive(page, second)

  await page.keyboard.press('Control+z')
  await expect(page.locator('.toast').filter({ hasText: 'Changed since, so left as they are: 1' })).toBeVisible()
  await expect.poll(urls).toEqual([drawn, null])
  await page.keyboard.press('Control+y')
  await expect.poll(async () => Boolean((await urls())[1])).toBe(true)
  expect((await urls())[0]).toBe(drawn)
})

test('steps never move to another picture when pictures are opened faster than they show', async ({ page }) => {
  await draw(page)
  await page.evaluate(`Promise.all([loadCanvasImage(${IMAGES[1]!.id}), loadCanvasImage(${IMAGES[2]!.id}), loadCanvasImage(${IMAGES[1]!.id})])`)
  await waitForActive(page, IMAGES[1]!.id)

  await expect(page.locator('#btn-undo')).toBeDisabled()
  await expect(page.locator('#btn-redo')).toBeDisabled()
  await page.evaluate(`void loadCanvasImage(${IMAGES[0]!.id})`)
  await waitForActive(page, IMAGES[0]!.id)
  await expect(page.locator('#btn-undo')).toBeEnabled()
  expect(await isDrawn(page)).toBe(true)
})

test('a power cut that lost the list of pictures does not lose the covers', async ({ page }) => {
  await draw(page)
  await kept(page, IMAGES[0]!.id)
  await page.evaluate(() => localStorage.removeItem(Object.keys(localStorage).find((key) => key.startsWith('censor-queue-v1'))!))

  await openAgain(page)

  await expect.poll(() => queueIds(page)).toEqual([IMAGES[0]!.id])
  expect(await page.evaluate(`Boolean(${item(IMAGES[0]!.id)}.currentDataUrl)`)).toBe(true)
})

test('the edits of a large picture come back and bring the mask the server forgets', async ({ page }) => {
  const huge = IMAGES[2]!.id
  await page.evaluate(`(() => {
    ${item(huge)}.editOperations = [{ kind: 'mask_effect', style: 'black_bar', block_size: 16, blur_radius: 8,
      mask_ref: 'gone-after-a-restart', mask_bounds: [100, 100, 740, 740], mask_image_width: 6000, mask_image_height: 5000 }]
    renderQueue()
  })()`)
  await kept(page, huge)

  await openAgain(page)

  await expect.poll(() => page.evaluate(`(${item(huge)}?.editOperations || []).length`)).toBe(1)
  const [edit] = await page.evaluate(`${item(huge)}.editOperations`) as Array<Record<string, any>>
  expect(edit!.mask_ref).toBeUndefined()
  expect(edit!.mask_data).toMatch(/^data:image/)
  expect(edit!.mask_bounds).toEqual([100, 100, 740, 740])
})

test('a saved picture is finished: it does not come back, and nothing of it is kept', async ({ page }) => {
  await draw(page)
  await kept(page, IMAGES[0]!.id)
  await page.evaluate(`noteCensorItemSaved(${item(IMAGES[0]!.id)}); renderQueue()`)
  await expect.poll(() => records(page)).toBe(0)

  await openAgain(page)

  await expect(lastWords(page)).toContainText('Your last censor queue is back: 2 images. Already saved and left out: 1.')
  expect(await queueIds(page)).toEqual([IMAGES[1]!.id, IMAGES[2]!.id])
})

test('only the open picture or only the selected ones can be saved; the rest keeps its covers', async ({ page }) => {
  const saved: string[] = []
  const answer = async (route: Route) => {
    saved.push(route.request().postDataJSON().original_image_id)
    await route.fulfill({ json: { status: 'ok', output_path: 'L:/out/one.png', filename: 'one.png', warnings: [], skipped: false } })
  }
  await page.route('**/api/censor/save-data', answer)
  await page.route('**/api/censor/save-original', answer)
  await draw(page)
  await kept(page, IMAGES[0]!.id)
  await page.evaluate(`loadCanvasImage(${IMAGES[1]!.id})`)
  await waitForActive(page, IMAGES[1]!.id)
  await draw(page)
  await kept(page, IMAGES[1]!.id)

  const which = page.locator('#save-which-option')
  await page.locator('#btn-save-all-processed').click()
  await expect(which).toHaveValue('all')
  await expect(page.locator('#save-unedited-label')).toHaveText('No censoring yet: 1')
  await expect(page.locator('#btn-confirm-save-options')).toHaveText('Save All Images')
  await expect(page.locator('#save-which-hint')).toBeHidden()
  await which.selectOption('open')
  await expect(page.locator('#save-which-hint')).toBeVisible()
  await expect(page.locator('#btn-confirm-save-options')).toHaveText('Save')
  await expect(page.locator('#save-unedited-group')).toBeHidden()
  await page.locator('#btn-confirm-save-options').click()
  await expect.poll(() => saved).toEqual([IMAGES[1]!.id])
  await kept(page, IMAGES[0]!.id)

  await page.evaluate(`CensorState.selectedItems = new Set([${IMAGES[0]!.id}, ${IMAGES[2]!.id}])`)
  await page.locator('#btn-save-all-processed').click()
  await expect(which).toHaveValue('all')
  await which.selectOption('selected')
  await page.locator('#save-unedited-option').selectOption('skip')
  await page.locator('#btn-confirm-save-options').click()
  await expect.poll(() => saved).toEqual([IMAGES[1]!.id, IMAGES[0]!.id])
  expect(await queueIds(page)).toEqual(IMAGES.map(({ id }) => id))
})

test('a picture taken out of the queue stays out', async ({ page }) => {
  await draw(page)
  await kept(page, IMAGES[0]!.id)
  await page.keyboard.press('Delete')
  await page.locator('#btn-confirm-ok').click()
  await waitForActive(page, IMAGES[1]!.id)
  await expect.poll(() => records(page)).toBe(0)

  await openAgain(page)

  await expect(lastWords(page)).toContainText('2 images')
  expect(await queueIds(page)).toEqual([IMAGES[1]!.id, IMAGES[2]!.id])
})

test('a cover never lands on another picture with the same number, and its loss is told', async ({ page }) => {
  await draw(page)
  await kept(page, IMAGES[0]!.id)
  names[IMAGES[0]!.id] = 'someone-else.png'

  await openAgain(page)

  await expect(lastWords(page)).toContainText('Censoring that could not be brought back: 1.')
  expect(await page.evaluate(`${item(IMAGES[0]!.id)}.currentDataUrl`)).toBeNull()
  expect(await records(page)).toBe(1)
})

test('a batch right after opening waits for the covers instead of taking the pictures for uncensored', async ({ page }) => {
  await draw(page)
  await kept(page, IMAGES[0]!.id)
  let letGo = () => {}
  const held = new Promise<void>((resolve) => { letGo = resolve })
  await page.route('**/api/images/export-data', async (route) => { await held; await route.fallback() })

  await openAgain(page)
  const seen = page.evaluate(`(async () => {
    const seen = []
    await processCensorBatchItems(async (one) => { seen.push(itemHasCensorContent(one)) })
    return seen
  })()`)
  await page.waitForTimeout(300)
  letGo()

  expect(await seen).toEqual([true, false, false])
})

test('a second window neither takes the covers nor drops them', async ({ page, context }) => {
  await draw(page)
  await kept(page, IMAGES[0]!.id)

  const second = await context.newPage()
  await prepare(second)
  await openAgain(second)
  await expect(lastWords(second)).toContainText('open in another window')
  expect(await second.evaluate(`${item(IMAGES[0]!.id)}.currentDataUrl`)).toBeNull()
  await second.evaluate('CensorState.queue = []; renderQueue()')
  await second.waitForTimeout(700)

  expect(await records(page)).toBe(1)
  expect(await asksOnLeaving(page)).toBe(false)
  await second.close()
})

test('a picture whose edits were all cleared is uncensored again and nothing of it is kept', async ({ page }) => {
  await draw(page)
  await page.evaluate(`${item(IMAGES[0]!.id)}.isProcessed = true`)
  await kept(page, IMAGES[0]!.id)

  await page.evaluate('clearAllEdits()')

  expect(await page.evaluate(`itemHasCensorContent(${item(IMAGES[0]!.id)})`)).toBe(false)
  await expect.poll(() => records(page)).toBe(0)
})

test('when the browser cannot keep it, the page says so and closing still asks', async ({ page }) => {
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError') }
  })

  await draw(page)

  await expect(lastWords(page)).toContainText('could not keep the unsaved censoring')
  expect(await asksOnLeaving(page)).toBe(true)
})
