import { expect, test, type Page, type Route } from '../fixtures/click-ledger'
import { cleanupImages, dbPath, runBackendScript, seedImages } from '../fixtures/seed-images'

// A request may still be on its way when a test ends.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

/**
 * An answer that comes late belongs to the picture it was asked for, and going
 * from one picture to the next never undoes what was done to the first.
 */

test.describe.configure({ mode: 'serial' })

const PREFIX = 'late-answers-'
const DIR = 'e2e-late-answers'
let ids: number[] = []

test.beforeAll(() => {
  seedImages({ prefix: PREFIX, token: 'lateanswers', count: 3, dir: DIR })
  ids = JSON.parse(runBackendScript(`
import json, sqlite3
with sqlite3.connect(${JSON.stringify(dbPath)}) as conn:
    print(json.dumps([row[0] for row in conn.execute("SELECT id FROM images WHERE filename LIKE ? ORDER BY filename", (${JSON.stringify(PREFIX)} + "%",))]))
`))
})

test.afterAll(() => cleanupImages(PREFIX, [DIR]))

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('sd-image-sorter-lang', 'en') })
  await page.setViewportSize({ width: 1366, height: 768 })
})

/** Answers only when let() is called. */
async function heldBack(page: Page, url: string | RegExp, method: string, json: unknown) {
  const waiting: Route[] = []
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback()
    waiting.push(route)
  })
  return {
    asked: () => expect.poll(() => waiting.length).toBeGreaterThan(0),
    let: () => Promise.all(waiting.splice(0).map((route) => route.fulfill({ json: json as any }))),
  }
}

async function openCensor(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => typeof (window as any).App?.addToCensorQueue === 'function')
  await page.evaluate((all) => (window as any).App.addToCensorQueue(all), ids)
  await expect(page.locator('#view-censor.active')).toBeVisible()
  await goTo(page, ids[0]!)
  await page.evaluate(() => { (window as any).__CENSOR_STATE__.style = 'black_bar' })
}

const openPicture = (page: Page) => page.evaluate(() => {
  const state = (window as any).__CENSOR_STATE__
  return state.isLoadingImage || state.pendingActiveId !== null ? null : state.activeId
})

async function goTo(page: Page, id: number) {
  await page.evaluate((target) => (window as any).loadCanvasImage(target), id)
  await expect.poll(() => openPicture(page)).toBe(id)
}

/** What the queue keeps of a picture: is its top left corner black? */
const isCovered = (page: Page, id: number) => page.evaluate(async (target) => {
  const item = (window as any).__CENSOR_STATE__.queue.find((entry: any) => entry.id === target)
  const image = new Image()
  image.src = item.currentDataUrl || item.previewDataUrl || item.originalUrl
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 20
  const context = canvas.getContext('2d')!
  context.drawImage(image, 0, 0)
  const [r, g, b] = context.getImageData(4, 4, 1, 1).data
  return r! + g! + b! < 60
}, id)

async function detectCorner(page: Page) {
  await page.evaluate((id) => {
    const w = window as any
    w.setCensorTab('review')
    const review = (0, eval)('CensorReviewState')
    review.regions = [{ box: [0, 0, 16, 16], class: 'x', confidence: 0.9 }]
    review.data = { image_width: 64, image_height: 96 }
    review.excluded = new Set()
    review.detectedForId = id
    w.updateCensorReviewPanel()
  }, ids[0]!)
}

async function drawStroke(page: Page) {
  await page.evaluate(() => (window as any).setTool('pen'))
  const box = (await page.locator(`#${await page.evaluate(() => (window as any).__CENSOR_STATE__.activeCanvasId || 'censor-canvas')}`).boundingBox())!
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.7, { steps: 5 })
  await page.mouse.up()
}

for (const size of ['ordinary', 'very large'] as const) {
  test(`a cover approved in the review stays on the picture when the page goes on (${size} picture)`, async ({ page }) => {
    if (size === 'very large') {
      await page.addInitScript(() => { (window as any).__SD_SORTER_TEST_FLAGS__ = { censorLowMemoryPixelThreshold: 100 } })
    }
    await openCensor(page)
    await drawStroke(page)
    await detectCorner(page)
    expect(await isCovered(page, ids[0]!)).toBe(false)

    await page.locator('#btn-review-approve').click()

    await expect.poll(() => openPicture(page)).toBe(ids[1]!)
    expect(await isCovered(page, ids[0]!)).toBe(true)
    await goTo(page, ids[0]!)
    expect(await isCovered(page, ids[0]!)).toBe(true)
    // The stroke drawn before is still under it: one step back brings it, not the bare picture.
    expect(await page.evaluate((id) => (window as any).__CENSOR_STATE__.queue.find((item: any) => item.id === id).isModified, ids[0]!)).toBe(true)
  })
}

test('looking at pictures one after the other does not count as working on them', async ({ page }) => {
  await openCensor(page)
  await goTo(page, ids[1]!)
  await goTo(page, ids[2]!)
  await goTo(page, ids[0]!)

  expect(await page.evaluate(() => (window as any).__CENSOR_STATE__.queue
    .map((item: any) => [Boolean(item.currentDataUrl), Boolean(item.isModified), Boolean(item.isProcessed)])))
    .toEqual(ids.map(() => [false, false, false]))
})

test('somebody who went to another picture while a cover was made stays there', async ({ page }) => {
  await openCensor(page)
  await detectCorner(page)
  await page.evaluate(() => {
    const w = window as any
    const make = w.applyDetectedRegionsToItem
    w.applyDetectedRegionsToItem = async (...args: unknown[]) => {
      await new Promise((go) => { w.__goOn = go })
      return make(...args)
    }
  })
  await page.locator('#btn-review-approve').click()
  await goTo(page, ids[2]!)

  await page.evaluate(() => (window as any).__goOn())

  await expect(page.locator('.toast').last()).toContainText(`${PREFIX}00`)
  expect(await openPicture(page)).toBe(ids[2]!)
  expect(await isCovered(page, ids[0]!)).toBe(true)
  expect(await isCovered(page, ids[2]!)).toBe(false)
})

test('a batch of finer covers keeps the one on the picture that was open', async ({ page }) => {
  await openCensor(page)
  await drawStroke(page)
  const mask = await page.evaluate((id) => {
    const queue = (window as any).__CENSOR_STATE__.queue
    const item = queue.find((entry: any) => entry.id === id)
    item.regions = [{ box: [0, 0, 16, 16] }]
    const canvas = document.createElement('canvas')
    canvas.width = item.width
    canvas.height = item.height
    canvas.getContext('2d')!.fillRect(0, 0, 16, 16)
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, 16, 16)
    return canvas.toDataURL()
  }, ids[0]!)
  await page.route('**/api/censor/batch-refine-mask', (route) => route.fulfill({
    json: { results: [{ image_id: ids[0], status: 'ok', mask, image_width: 64, image_height: 96 }], errors: [], completed: 1, refined: 1, failed: 0, total: 1 },
  }))
  await page.evaluate(() => (window as any).runSam3BatchRefine())
  await expect.poll(() => openPicture(page)).toBe(ids[0]!)

  await goTo(page, ids[1]!)

  expect(await isCovered(page, ids[0]!)).toBe(true)
})

test('tags saved for one picture do not appear under the next one', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => Boolean((window as any).Gallery?.openPreview))
  const added = await heldBack(page, '**/api/tags/bulk/add', 'POST', { op_id: null, undo_available: false })
  await page.route(`**/api/images/${ids[0]}`, async (route) => {
    const answer = await route.fetch()
    await route.fulfill({ response: answer, json: { ...(await answer.json()), tags: [{ tag: 'only_on_the_first', confidence: 0.9 }] } })
  })
  await page.evaluate((id) => (window as any).Gallery.openPreview(id), ids[0]!)
  await expect(page.locator('#modal-tags-list')).toContainText(/only.on.the.first/)
  await page.evaluate(() => {
    const { Gallery } = window as any
    Gallery._enterTagEdit();
    (document.querySelector('#modal-tags-add-input') as HTMLInputElement).value = 'late_word'
    Gallery._saveModalTags()
  })
  await added.asked()
  await page.evaluate((id) => (window as any).Gallery.openPreview(id), ids[1]!)
  await expect(page.locator('#modal-tags-list')).not.toContainText(/only.on.the.first/)
  await page.evaluate(() => (window as any).Gallery._enterTagEdit())

  await added.let()

  await expect(page.locator('.toast').last()).toBeVisible()
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => {
    const { Gallery } = window as any
    return { editing: Gallery._tagsEditMode, tags: Gallery._lastModalTags.map((tag: any) => tag.tag) }
  })).toEqual({ editing: true, tags: [] })
})

test('a description saved for one picture does not close the one being written under the next', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => Boolean((window as any).Gallery?.openPreview))
  const saved = await heldBack(page, `**/api/images/${ids[0]}/caption`, 'PATCH', { ai_caption: 'said about the first', nl_caption: '' })
  const write = (words: string) => page.evaluate((text) => {
    (window as any).Gallery._enterCaptionEdit();
    (document.querySelector('#modal-caption-edit-ai') as HTMLTextAreaElement).value = text
  }, words)
  const open = async (id: number) => {
    await page.evaluate((target) => (window as any).Gallery.openPreview(target), id)
    await expect.poll(() => page.evaluate(() => (window as any).Gallery._lastModalImage?.id)).toBe(id)
  }
  await open(ids[0]!)
  await write('said about the first')
  await page.evaluate(() => { (window as any).Gallery._saveModalCaption() })
  await saved.asked()
  await open(ids[1]!)
  await write('typed under the second')

  await saved.let()

  await expect(page.locator('.toast').last()).toBeVisible()
  expect(await page.locator('#modal-caption-edit-ai').inputValue()).toBe('typed under the second')
  await expect(page.locator('#modal-caption-text')).not.toContainText('said about the first')
})

test('a mask saved or removed late leaves the window of the next picture alone', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => Boolean((window as any).MaskEditor?.open))
  const saved = await heldBack(page, `**/api/masks/${ids[0]}`, 'PUT', { ok: true })
  const removed = await heldBack(page, `**/api/masks/${ids[1]}`, 'DELETE', { ok: true })
  const open = async (id: number) => {
    await page.evaluate((target) => (window as any).MaskEditor.open(target), id)
    await expect.poll(() => page.evaluate(() => Boolean((window as any).MaskEditor._maskCanvas))).toBe(true)
  }
  const state = () => page.evaluate(() => {
    const editor = (window as any).MaskEditor
    const pixel = editor._maskCanvas.getContext('2d').getImageData(3, 3, 1, 1).data[0]
    return { of: editor._imageId, isOpen: !document.getElementById('mask-editor-modal')!.hidden, pixel }
  })
  const paint = () => page.evaluate(() => {
    const context = (window as any).MaskEditor._maskCanvas.getContext('2d')
    context.fillStyle = '#000'
    context.fillRect(0, 0, 20, 20)
  })

  await open(ids[0]!)
  await page.evaluate(() => { (window as any).MaskEditor.save() })
  await saved.asked()
  await page.evaluate(() => (window as any).MaskEditor.close())
  await open(ids[1]!)
  await saved.let()
  await page.waitForTimeout(400)
  expect(await state()).toMatchObject({ of: ids[1], isOpen: true })

  await page.evaluate(() => { (window as any).MaskEditor.deleteMask() })
  await removed.asked()
  await page.evaluate(() => (window as any).MaskEditor.close())
  await open(ids[2]!)
  await paint()
  await removed.let()
  await page.waitForTimeout(400)
  expect(await state()).toEqual({ of: ids[2], isOpen: true, pixel: 0 })
})

test.describe('Reverse Prompt', () => {
  const give = (page: Page, name: string) => page.evaluate(async (fileName) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 8
    const blob = await new Promise<Blob>((done) => canvas.toBlob((made) => done(made!)))
    void (window as any).ReversePrompt._handleFile(new File([blob], fileName, { type: 'image/png' }))
  }, name)
  const promptOf = (route: Route) => ((route.request().postData() || '').includes('pic-a') ? 'apple, red hat' : 'ocean, blue boat')
  const answer = (route: Route) => route.fulfill({
    json: { prompt: promptOf(route), negative_prompt: '', generator: 'webui', source_temp_path: 'x/pic.png' },
  })
  const recorded = (page: Page) => page.evaluate(() => (window as any).ReversePrompt.state.recorded?.prompt ?? null)

  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => Boolean((window as any).ReversePrompt?._handleFile))
    await page.evaluate(() => (window as any).App.switchView('reverse'))
  })

  test('the picture opened last is the one shown, also when the first is read last', async ({ page }) => {
    const first: Route[] = []
    await page.route('**/api/parse-image', (route) => (promptOf(route).startsWith('apple') ? void first.push(route) : answer(route)))
    await give(page, 'pic-a.png')
    await expect.poll(() => first.length).toBe(1)
    await give(page, 'pic-b.png')
    await expect.poll(() => recorded(page)).toBe('ocean, blue boat')

    await answer(first[0]!)

    await page.waitForTimeout(500)
    expect(await recorded(page)).toBe('ocean, blue boat')
  })

  test('words suggested for one picture are not offered for the next', async ({ page }) => {
    await page.route('**/api/parse-image', answer)
    const suggested = await heldBack(page, '**/api/tags/suggest-upsample', 'POST', { proposed_tags: [{ tag: 'suggested_for_the_apple' }], model: 'x' })
    await give(page, 'pic-a.png')
    await expect.poll(() => recorded(page)).toBe('apple, red hat')
    await page.evaluate(() => {
      const { ReversePrompt } = window as any
      ReversePrompt._tipoWeightsInstalled = async () => true
      const draft = document.getElementById('reverse-draft') as HTMLTextAreaElement
      draft.value = 'apple, red hat'
      draft.dispatchEvent(new Event('input', { bubbles: true }))
      ReversePrompt.suggestTipo()
    })
    await suggested.asked()
    await give(page, 'pic-b.png')
    await expect.poll(() => recorded(page)).toBe('ocean, blue boat')

    await suggested.let()

    await page.waitForTimeout(500)
    await expect(page.locator('#reverse-tipo-results')).not.toContainText('suggested')
  })
})

test('Approve follows the covers: a cover taken back in the review waits again, and Redo brings both back', async ({ page }) => {
  await openCensor(page)
  await drawStroke(page)
  await page.evaluate(() => (window as any).setCensorTab('review'))
  const approve = page.locator('#btn-review-approve')
  const line = page.locator('#censor-review-status')
  await expect(approve).toBeEnabled()
  await expect(line).toContainText('covered already')

  await page.keyboard.press('Control+z')
  await expect(approve).toBeDisabled()
  await expect(line).toContainText('Detect first')

  await page.keyboard.press('Control+y')
  await expect(approve).toBeEnabled()
  await expect(line).toContainText('covered already')
})

/* ---- Another library, choice or page meanwhile ---- */

/** The page of today's layout with a second, empty library whose answers are made here. */
async function withSecondLibrary(page: Page) {
  await page.route('**/api/**', (route) => (
    route.request().headers()['x-sd-library-id'] === 'second'
      ? route.fulfill({ json: { images: [], collections: [], total: 0, total_images: 0, generators: [], roots: [], folders: [], count: 0, ids: [] } })
      : route.fallback()))
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
}
const toSecondLibrary = (page: Page) => page.evaluate(() => (window as any).LibraryWorkspace.setCurrentLibraryId('second'))
const settled = (page: Page) => page.evaluate(() => new Promise((go) => { setTimeout(go, 150) }))

test('numbers and collections of the library that was left do not come back', async ({ page }) => {
  await withSecondLibrary(page)
  const own = (url: string) => (address: URL) => address.pathname === url
  const waiting: Route[] = []
  for (const url of ['/api/stats', '/api/collections']) {
    await page.route(own(url), (route) => (route.request().headers()['x-sd-library-id'] === 'second' ? route.fallback() : void waiting.push(route)))
  }
  await page.evaluate(() => { void (window as any).loadStats(); void (window as any).CollectionsUI.refresh() })
  await expect.poll(() => waiting.length).toBeGreaterThanOrEqual(2)

  await toSecondLibrary(page)
  await Promise.all(waiting.map((route) => route.fulfill({ json: { generators: [{ generator: 'nai', count: 77 }], total_images: 77, collections: [{ id: 5, slug: 'old', name: 'OLD ONE', count: 1 }] } })))
  await settled(page)

  expect(await page.evaluate(() => (window as any).App.AppState.analytics.totalImages)).toBe(0)
  expect(await page.evaluate(() => (window as any).CollectionsUI._collections)).toEqual([])
})

test('a preview of Auto-Separate does not outlive its library, and more rows never join another filter', async ({ page }) => {
  await withSecondLibrary(page)
  await page.evaluate(() => { (window as any).App.switchView('sorting'); (window as any)._switchSortingSub('autosep') })
  const rows = (count: number) => ids.slice(0, count).map((id) => ({ id, filename: `${id}.png`, width: 64, height: 96 }))
  const waiting: Route[] = []
  await page.route(/\/api\/images\?/, (route) => (route.request().headers()['x-sd-library-id'] === 'second' ? route.fallback() : void waiting.push(route)))
  const answer = async (page: Page, run: string, json: unknown) => {
    await page.evaluate(run)
    await expect.poll(() => waiting.length).toBeGreaterThan(0)
    return { let: () => Promise.all(waiting.splice(0).map((route) => route.fulfill({ json: json as any }))) }
  }
  const count = page.locator('#autosep-preview .stat-number')

  const more = await answer(page, "AutoSepState.matchCount = 500; void openAutoSepOverflowModal()", { images: rows(3), total: 500, has_more: false })
  await expect(page.locator('#autosep-overflow-description')).toHaveText('')
  await page.evaluate("App.hideModal('autosep-overflow-modal'); _resetAutoSepOverflowState('another filter'); AutoSepState.matchCount = 2")
  await more.let()
  await settled(page)
  expect(await page.evaluate('[AutoSepState.overflowImages.length, AutoSepState.matchCount]')).toEqual([0, 2])

  const preview = await answer(page, 'void updateAutoSepPreview()', { images: rows(2), total: 611, has_more: false })
  await toSecondLibrary(page)
  await preview.let()
  await settled(page)
  await expect(count).toHaveText('0')
  expect(await page.evaluate('AutoSepState.matchCount')).toBe(0)
})

test('New pictures: whoever went on to another library stays there, and its marker is not touched', async ({ page }) => {
  await withSecondLibrary(page)
  const written: string[] = []
  page.on('request', (request) => { if (['POST', 'PATCH'].includes(request.method())) written.push(`${request.method()} ${new URL(request.url()).pathname}`) })
  const news = await heldBack(page, '**/api/new-pictures?**', 'GET', { remembered: true, after: '2026-12-01 10:00:00', newest_time: '2026-12-02 10:00:00', count: 2, ids: ids.slice(0, 2) })
  await page.evaluate(() => { (window as any).__opened = (window as any).NewPictures.open() })
  await news.asked()
  await toSecondLibrary(page)
  await page.evaluate(() => (window as any).App.switchView('promptlab'))
  await news.let()

  expect(await page.evaluate(() => (window as any).__opened)).toBe(false)
  await expect(page.locator('#view-promptlab')).toHaveClass(/active/)
  expect(written.filter((one) => /pinned|marker/.test(one))).toEqual([])
})

test('the comparison shown is the one of the two pictures chosen last', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
  await page.evaluate(() => { (window as any).App.switchView('promptlab'); (window as any).PromptLab.activateMode('compare') })
  await expect(page.locator(`#pl-compare-b option[value="${ids[2]}"]`)).toBeAttached()
  const waiting: Route[] = []
  await page.route('**/api/prompts/compare?**', (route) => void waiting.push(route))
  const choose = (id: number) => page.evaluate(([a, b]) => {
    for (const [name, value] of [['pl-compare-a', a], ['pl-compare-b', b]] as const) (document.getElementById(name) as HTMLSelectElement).value = String(value)
    void (window as any).PromptLab.runCompare()
  }, [ids[0]!, id] as const)
  await choose(ids[1]!)
  await choose(ids[2]!)
  await expect.poll(() => waiting.length).toBeGreaterThanOrEqual(2)
  const answerOf = (route: Route) => {
    const b = Number(new URL(route.request().url()).searchParams.get('id_b'))
    return { prompt_common: [], prompt_only_a: [], prompt_only_b: [`only-${b}`], image_a: { id: ids[0], filename: 'a.png' }, image_b: { id: b, filename: 'b.png' } }
  }
  for (const route of waiting.reverse()) await route.fulfill({ json: answerOf(route) as any })
  await settled(page)

  await expect(page.locator('#pl-compare-result')).toContainText(`only-${ids[2]}`)
  await expect(page.locator('#pl-compare-result')).not.toContainText(`only-${ids[1]}`)
})
