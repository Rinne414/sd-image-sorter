import { expect, test, type Page } from '../fixtures/click-ledger'
import { cleanupImages, dbPath, runBackendScript, seedImages } from '../fixtures/seed-images'

/**
 * Something takes a while, the person meanwhile writes, opens the next thing or goes to another library, and the
 * answer comes then. It belongs to what it was asked for: it never closes a field that is being written in, never
 * lands in the window opened after it, and never touches the picks of another library.
 */

const PREFIX = 'late-answer'
const ELSEWHERE = 'late-elsewhere'
let ids: number[] = []

const seededIds = (prefix: string): number[] => JSON.parse(runBackendScript(`
import json, sqlite3
with sqlite3.connect(${JSON.stringify(dbPath)}) as conn:
    print(json.dumps([row[0] for row in conn.execute("SELECT id FROM images WHERE filename LIKE '${prefix}%' ORDER BY filename")]))
`))

test.beforeEach(async ({ page }) => {
  seedImages({ prefix: PREFIX, token: 'late answer', count: 3, dir: PREFIX })
  ids = seededIds(PREFIX)
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.setItem('aurora-entry-skip', '1')
  })
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
})
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  cleanupImages(PREFIX, [PREFIX])
})

function gate() {
  let open: () => void = () => {}
  const isOpen = new Promise<void>((resolve) => { open = resolve })
  return { isOpen, open }
}
const pictureNow = async (page: Page, id: number) => (await (await page.request.get(`/api/images/${id}`)).json()).image

/** Does it with another library, new and empty, that can be opened. */
async function withOtherLibrary(page: Page, does: (other: string) => Promise<void>) {
  const { library } = await (await page.request.post('/api/libraries', { data: { name: `Late ${Date.now()}` } })).json()
  try {
    await page.evaluate(() => (window as any).LibraryWorkspace.refreshFromServer())
    await does(library.id)
  } finally {
    await page.request.delete(`/api/libraries/${encodeURIComponent(library.id)}`)
  }
}
const goTo = async (page: Page, library: string) => {
  await page.evaluate((id) => { void (window as any).LibraryWorkspace.setCurrentLibraryId(id) }, library)
  await expect.poll(() => page.evaluate(() => (window as any).LibraryWorkspace.getCurrentLibraryId())).toBe(library)
}

test('tagging that waited for its model does not start in the library that was opened meanwhile', async ({ page }) => {
  const held = gate()
  let isHeld = false
  const started: string[] = []
  await page.route('**/api/tag/start', (route) => { started.push(route.request().headers()['x-sd-library-id'] ?? ''); return route.fulfill({ json: { status: 'started' } }) })
  await page.route('**/api/models/status', async (route) => {
    isHeld = true
    await held.isOpen
    const response = await route.fetch()
    const body = await response.json()
    for (const card of body.models) Object.assign(card, card.id === 'wd14' ? { status: 'ready', available: true, installed_variants: card.variants } : {})
    await route.fulfill({ response, json: body })
  })
  await withOtherLibrary(page, async (other) => {
    await page.evaluate(() => { void (window as any).startTagging() })
    await expect.poll(() => isHeld).toBe(true)
    await goTo(page, other)
    held.open()
    await expect(page.locator('.toast', { hasText: 'Nothing was started: another library was opened' })).toBeVisible()
    expect(started).toEqual([])
    await goTo(page, 'main')
    await page.evaluate(() => { void (window as any).startTagging() })
    await expect.poll(() => started).toEqual(['main'])
  })
})

test('a tagging run that ends while another library is open says whose it was, and offers no next step there', async ({ page }) => {
  let status = 'running'
  await page.route('**/api/tag/start', (route) => route.fulfill({ json: { status: 'started' } }))
  await page.route('**/api/tag/progress', (route) => route.fulfill({
    json: { status, current: 3, processed: 3, completed: 3, total: 3, tagged: 3, errors: 0, message: '', message_key: status === 'done' ? 'done' : 'image_done', message_args: {}, run_id: 1, model: 'x', library_id: 'main' },
  }))
  await page.evaluate(() => { (window as any).ensureFeatureModel = async () => ({ ok: true }) })
  await withOtherLibrary(page, async (other) => {
    await page.evaluate(() => { void (window as any).startTagging() })
    await expect(page.locator('#tag-progress-text')).toContainText('3')
    await goTo(page, other)
    status = 'done'
    await expect(page.locator('.toast', { hasText: 'Main library: Tagging complete' })).toBeVisible()
    await expect(page.locator('#pipeline-next-step')).toBeHidden()
  })
})

/** The large view of the first picture while the program writes its caption; let() ends that. */
async function openWhileDescribing(page: Page) {
  const held = gate()
  await page.route('**/api/vlm/caption', async (route) => {
    await held.isOpen
    await page.request.patch(`/api/images/${ids[0]}/caption`, { data: { ai_caption: 'A green hill.', nl_caption: 'A green hill.' } })
    await route.fulfill({ json: { caption: 'A green hill.' } })
  })
  await page.evaluate((id) => { void (window as any).Gallery.openPreview(id) }, ids[0]!)
  await expect(page.locator('#modal-filename')).toContainText(PREFIX)
  await expect(page.locator('#modal-loading-state')).toBeHidden()
  await page.evaluate(() => { void (window as any).Gallery._handleModalAnalysis('caption') })
  return {
    async let() {
      held.open()
      await expect(page.locator('.toast', { hasText: 'Caption updated' })).toBeVisible()
    },
  }
}

test('a caption that is being typed stays when the program has written its own', async ({ page }) => {
  const describing = await openWhileDescribing(page)
  await page.locator('#btn-edit-caption').click()
  await page.locator('#modal-caption-edit-ai').fill('my own words')
  await describing.let()

  await expect(page.locator('#modal-caption-edit-ai')).toHaveValue('my own words')
  await expect(page.locator('#modal-caption-edit-ai')).toBeVisible()
  await page.locator('#btn-save-caption').click()
  await expect(page.locator('#modal-caption-editor')).toBeHidden()
  await expect(page.locator('#modal-caption-text')).toHaveText('my own words')
  // Only what was typed is saved: the sentence, never touched here, is the program's new one.
  expect(await pictureNow(page, ids[0]!)).toMatchObject({ ai_caption: 'my own words', nl_caption: 'A green hill.' })
})

test('a caption editor closed without a change shows what the program wrote meanwhile', async ({ page }) => {
  const describing = await openWhileDescribing(page)
  await page.locator('#btn-edit-caption').click()
  await describing.let()
  await page.locator('#btn-save-caption').click()
  await expect(page.locator('#modal-caption-text')).toHaveText('A green hill.')
  expect(await pictureNow(page, ids[0]!)).toMatchObject({ ai_caption: 'A green hill.', nl_caption: 'A green hill.' })
})

test('a note that is being typed stays when the details of the picture are read again', async ({ page }) => {
  const describing = await openWhileDescribing(page)
  await page.locator('#modal-note-text').fill('for the winter book')
  await describing.let()

  await expect(page.locator('#modal-note-text')).toHaveValue('for the winter book')
  await page.locator('#modal-note-text').blur()
  await expect.poll(async () => (await pictureNow(page, ids[0]!)).note).toBe('for the winter book')
})

test('the next picture opens with its own caption, not with the editor of the one before', async ({ page }) => {
  await page.evaluate((id) => { void (window as any).Gallery.openPreview(id) }, ids[0]!)
  await expect(page.locator('#modal-loading-state')).toBeHidden()
  await page.locator('#btn-edit-caption').click()
  await page.locator('#modal-caption-edit-ai').fill('of the first')
  const held = gate()
  await page.route(`**/api/images/${ids[1]}`, async (route) => { await held.isOpen; await route.continue() })
  await page.evaluate((id) => { void (window as any).Gallery.openPreview(id) }, ids[1]!)
  await expect(page.locator('#modal-caption-editor')).toBeHidden()
  held.open()
  await expect(page.locator('#modal-filename')).toContainText('01.png')
  await expect(page.locator('#modal-caption-editor')).toBeHidden()
})

test('an export told by the posting window belongs to the pictures it was started for', async ({ page }) => {
  const held = gate()
  await page.route('**/api/publish/export', async (route) => {
    await held.isOpen
    await route.fulfill({ json: {
      success: true, output_folder: 'C:/posted', metadata_option: 'strip', caption_file: null, reveal_path: null,
      skipped_existing: [], errors: [], exported: [{ image_id: ids[0], output_name: '01.png', used_censored: false, warnings: [] }],
    } })
  })
  const open = (name: string, own: number[]) => page.evaluate(([told, list]) => {
    const win = window as any
    win.told = win.told || []
    win.PublishSet.open(list, { exported: () => win.told.push(told) })
  }, [name, own] as const)
  const button = page.locator('#btn-pub-export')

  await open('first', ids.slice(0, 1))
  await expect(page.locator('#pub-items .pub-item')).toHaveCount(1)
  await button.click()
  await page.locator('#btn-pub-uncensored-include').click()
  await expect(button).toHaveText('Exporting…')
  await page.locator('#btn-close-publish-set').click()

  await open('second', ids.slice(1))
  await expect(page.locator('#pub-items .pub-item')).toHaveCount(2)
  await expect(button).toBeDisabled()
  await expect(button).toHaveText('The export before is still running…')
  held.open()
  await expect(button).toHaveText('Export set')
  await expect(button).toBeEnabled()
  await expect(page.locator('#pub-result')).toBeHidden()
  await expect(page.locator('.toast', { hasText: 'C:/posted' })).toBeVisible()
  expect(await page.evaluate(() => (window as any).told)).toEqual(['first'])
})

test('the posting window keeps the pictures it was opened with last', async ({ page }) => {
  const held = gate()
  let asked = 0
  await page.route('**/api/publish/censor-pairs', async (route) => {
    asked += 1
    if (asked === 1) await held.isOpen
    await route.continue()
  })
  await page.evaluate((own) => (window as any).PublishSet.open(own), ids)
  await expect.poll(() => asked).toBe(1)
  await page.locator('#btn-close-publish-set').click()
  await page.evaluate((own) => (window as any).PublishSet.open(own), ids.slice(2))
  await expect(page.locator('#pub-items .pub-item')).toHaveCount(1)
  const late = page.waitForResponse('**/api/publish/censor-pairs')
  held.open()
  await late
  await page.waitForTimeout(300)
  await expect(page.locator('#pub-items .pub-item')).toHaveCount(1)
  await expect(page.locator('#btn-pub-export')).toBeEnabled()
})

test('the export of prompts shows the pictures picked last, and nothing is copied or saved before they are read', async ({ page }) => {
  const held = gate()
  let asked = 0
  await page.route('**/api/images/export-data', async (route) => {
    asked += 1
    if (asked === 1) await held.isOpen
    await route.continue()
  })
  const show = (own: number[]) => page.evaluate((list) => {
    const win = window as any
    win.mutateSelectedIds((picked: Set<number>) => { picked.clear(); list.forEach((id: number) => picked.add(id)) }, { scope: 'visible' })
    void win.showExportModalWithFormat('prompt')
  }, own)
  await show(ids.slice(0, 2))
  await expect.poll(() => asked).toBe(1)
  await expect(page.locator('#btn-download-export')).toBeDisabled()
  await expect(page.locator('#btn-copy-export')).toBeDisabled()
  await page.locator('#btn-close-export').click()

  await show(ids.slice(2))
  const text = page.locator('#export-text')
  await expect(text).toHaveValue(/frame 2/)
  const late = page.waitForResponse('**/api/images/export-data')
  held.open()
  await late
  await page.waitForTimeout(300)
  await expect(text).toHaveValue(/frame 2/)
  await expect(text).not.toHaveValue(/frame 0/)
  await expect(page.locator('#btn-download-export')).toBeEnabled()
  await expect(page.locator('#btn-copy-export')).toBeEnabled()
})

test('a delete of everything found that ends after a switch leaves the picks of the other library alone', async ({ page }) => {
  const made = await page.request.post('/api/libraries', { data: { name: `Late ${Date.now()}` } })
  const other = String((await made.json()).library.id)
  seedImages({ prefix: ELSEWHERE, token: 'late elsewhere', count: 3, dir: ELSEWHERE, library: other })
  const picked = seededIds(ELSEWHERE).slice(0, 2)
  let job: Record<string, unknown> = { id: 'job-late', status: 'running', total: 3, processed: 1 }
  // Nothing is deleted here: the job is told by the test.
  await page.route('**/api/images/delete-selected', (route) => route.fulfill({ json: job }))
  await page.route('**/api/bulk-jobs/job-late', (route) => route.fulfill({ json: job }))
  try {
    await page.evaluate(async () => {
      const win = window as any
      await win.selectAllFilteredResults()
      void win.deleteGalleryImagesByIds([], { source: 'selection' })
    })
    await page.locator('#btn-confirm-ok').click()
    await expect(page.locator('#bg-delete-progress')).toBeVisible()
    await page.evaluate(async ([library, own]) => {
      const win = window as any
      await win.LibraryWorkspace.setCurrentLibraryId(library)
      win.mutateSelectedIds((picked: Set<number>) => { own.forEach((id) => picked.add(id)) }, { scope: 'visible' })
    }, [other, picked] as const)
    job = { id: 'job-late', status: 'done', total: 3, processed: 3, result: { deleted: 3, failed: [] } }
    await expect(page.locator('#bg-delete-progress')).toBeHidden()
    await expect(page.locator('.toast', { hasText: 'Moved 3 image files to Trash' })).toBeVisible()
    expect(await page.evaluate(() => [...(window as any).App.AppState.selectedIds])).toEqual(picked)
  } finally {
    await page.evaluate(() => (window as any).LibraryWorkspace.setCurrentLibraryId('main', { reloadGallery: false }))
    cleanupImages(ELSEWHERE, [ELSEWHERE])
    await page.request.delete(`/api/libraries/${encodeURIComponent(other)}`)
  }
})
