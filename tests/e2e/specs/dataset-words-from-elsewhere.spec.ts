import { expect, test, type Page } from '../fixtures/click-ledger'
import { markModelsReady } from '../fixtures/model-status'
import { cleanupImages, dbPath, runBackendScript, seedImages } from '../fixtures/seed-images'

/**
 * The words of library pictures are changed in many places: a tagging run that belongs to another training set, one
 * that was stopped halfway, the large view, the batch editor. The training set that is open shows them without being
 * opened again. Otherwise it looks empty, a word is typed "into the empty field", and the others are gone.
 * No model runs here; the tags are really written, the run around them is told by the test.
 */

const PREFIX = 'words-elsewhere'
const sets: number[] = []
let ids: number[] = []

test.beforeEach(async ({ page, request }) => {
  seedImages({ prefix: PREFIX, token: 'words elsewhere', count: 3, dir: PREFIX })
  ids = JSON.parse(runBackendScript(`
import json, sqlite3
with sqlite3.connect(${JSON.stringify(dbPath)}) as conn:
    print(json.dumps([row[0] for row in conn.execute("SELECT id FROM images WHERE filename LIKE '${PREFIX}%' ORDER BY filename")]))
`))
  await page.addInitScript(() => localStorage.setItem('sd-image-sorter-lang', 'en'))
  await page.goto('/')
  await openTrainingPage(page)
  const settings = await page.evaluate(() => (window as any).DatasetMaker._captureProjectSettingsSnapshot().settings)
  for (const [name, own] of [['All', ids], ['Part', ids.slice(0, 2)]] as const) {
    const items = own.map((id) => ({ item_type: 'library', image_id: id }))
    const answer = await request.post('/api/dataset/projects', { data: { name: `${name} ${Date.now()}`, items, settings } })
    expect(answer.ok(), await answer.text()).toBe(true)
    sets.push((await answer.json()).id)
  }
})
test.afterEach(async ({ page, request }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  for (const id of sets.splice(0)) await request.delete(`/api/dataset/projects/${id}`)
  cleanupImages(PREFIX, [PREFIX])
})

async function openTrainingPage(page: Page) {
  await page.waitForFunction(() => typeof (window as any).DatasetMaker?._loadProject === 'function')
  await page.evaluate(() => (window as any).App.switchView('dataset'))
  await page.waitForFunction(() => {
    const dm = (window as any).DatasetMaker
    return dm?._trainerContractState?.status === 'ready' && dm?._pendingProjectSettings === null
  })
}

const open = async (page: Page, id: number) => {
  await page.evaluate((set) => (window as any).DatasetMaker._loadProject(set), id)
  expect(await page.evaluate(() => (window as any).DatasetMaker._activeProject?.id)).toBe(id)
}
/** What the open training set shows of its first picture. */
const words = (page: Page) => page.evaluate((id) => (window as any).DatasetMaker._booruTextFor(id) as string, ids[0]!)
const addTag = async (page: Page, tag: string) => {
  const answer = await page.request.post('/api/tags/bulk/add', { data: { image_ids: ids, tags: [tag], dry_run: false } })
  expect(answer.ok(), await answer.text()).toBe(true)
  return answer.json()
}

test('a run of another training set ends: the open one shows the new words, and one typed now is added to them', async ({ page }) => {
  await markModelsReady(page, ['wd14'], { extraVariants: ['model-a'] })
  let snap: Record<string, unknown> = { status: 'idle' }
  await page.route('**/api/tagger/models', (route) => route.fulfill({
    json: { default: 'model-a', models: [{ name: 'model-a', recommended: true, best_for: 'A best', runtime_safety_tier: 'stable' }] },
  }))
  await page.route('**/api/smart-tag/tagged-count', (route) => route.fulfill({ json: { checked: 3, already_tagged: 0 } }))
  await page.route('**/api/smart-tag/start', (route) => {
    snap = { job_id: 'job-1', status: 'running', active: true, total: 3, processed: 0 }
    return route.fulfill({ json: snap })
  })
  await page.route('**/api/smart-tag/progress**', (route) => route.fulfill({ json: snap }))

  await open(page, sets[0]!)
  await page.evaluate(() => (window as any).SmartTag.open())
  await expect(page.locator('#smart-tag-tagger-1 option')).toHaveCount(1)
  await page.locator('#btn-smart-tag-run').click()
  await expect.poll(() => snap.status).toBe('running')
  await page.keyboard.press('Escape')
  await expect(page.locator('#smart-tag-modal')).not.toHaveClass(/visible/)
  await open(page, sets[1]!)
  expect(await words(page)).toBe('')

  await addTag(page, 'red_ball')
  snap = { ...snap, status: 'completed', active: false, processed: 3, succeeded: 3, failed: 0, settings: { merge_strategy: 'replace', enable_wd14: true } }
  await expect(page.locator('#toast-container')).toContainText(/3 ok, 0 failed · training set “All \d+”/)
  await expect.poll(() => words(page)).toContain('red ball')
  await page.evaluate(() => (window as any).DatasetMaker._setPipelineTab('workbench'))
  await expect(page.locator('#dataset-tag-pills-wrap')).toContainText('red ball')
  await page.locator('#dataset-tag-add-input').fill('my word')
  await page.locator('#dataset-tag-add-input').press('Enter')
  await expect.poll(() => words(page)).toMatch(/red ball.*my word/)
})

test('tags changed in the large view and taken back in the batch editor are seen in the open training set', async ({ page }) => {
  await open(page, sets[1]!)
  expect(await words(page)).toBe('')
  await page.evaluate((id) => { void (window as any).Gallery.openPreview(id) }, ids[0]!)
  await page.locator('#btn-edit-modal-tags').click()
  await page.locator('#modal-tags-add-input').fill('green tree')
  await page.locator('#btn-save-modal-tags').click()
  await expect.poll(() => words(page)).toContain('green tree')
  await page.locator('#toast-container').getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => words(page)).toBe('')

  const done = await addTag(page, 'blue_sky')
  await open(page, sets[0]!)
  await expect.poll(() => words(page)).toContain('blue sky')
  await page.evaluate((result) => (window as any).MassTagEditor._renderResult(result, true), done)
  await page.evaluate(() => document.getElementById('mass-tag-undo-op')!.click())
  await expect.poll(() => words(page)).toBe('')
})

for (const end of ['cancelled', 'error']) test(`tagging that did not come to its end (${end}): the pictures before that show their words`, async ({ page }) => {
  let progress: Record<string, unknown> = { status: 'idle' }
  await markModelsReady(page, ['wd14'])
  await page.route('**/api/tag/start', (route) => {
    progress = { status: 'running', current: 1, total: 3 }
    return route.fulfill({ json: { status: 'started', total: 3 } })
  })
  await page.route('**/api/tag/progress', (route) => route.fulfill({ json: progress }))
  await open(page, sets[1]!)
  await page.evaluate(() => (window as any).App.switchView('gallery'))
  await page.locator('#btn-tag').click()
  await page.locator('#btn-start-tag').click()
  await expect(page.locator('#tag-progress-container')).toBeVisible()
  await addTag(page, 'old_house')
  progress = { status: end, current: 1, total: 3 }
  await expect.poll(() => words(page), { timeout: 10_000 }).toContain('old house')
})

/** The answers with the words of the pictures wait until let() is called; asked() tells how many did. */
async function holdWords(page: Page) {
  let count = 0
  let open: () => void = () => {}
  const gate = new Promise<void>((resolve) => { open = resolve })
  await page.route('**/api/tags/export-preview', async (route) => {
    // Only names and thumbnails are asked for with these two.
    if (Object.keys(route.request().postDataJSON()).length <= 2) return route.continue()
    const answer = await route.fetch()
    count += 1
    await gate
    await route.fulfill({ response: answer })
  })
  return { let: () => open(), asked: () => count }
}
const wordsOf = (page: Page, at: number) => page.evaluate((id) => (window as any).DatasetMaker._booruTextFor(id) as string, ids[at]!)
const workbench = (page: Page) => page.evaluate(() => (window as any).DatasetMaker._setPipelineTab('workbench'))

test('typing while the new words are on their way does not send them back', async ({ page }) => {
  await open(page, sets[0]!)
  await workbench(page)
  await addTag(page, 'red_ball')
  const held = await holdWords(page)
  await page.evaluate(() => (window as any).LibraryWords.changed())
  await expect.poll(held.asked).toBeGreaterThan(0)
  await page.locator('#dataset-editor-textarea').fill('my own words')
  await expect.poll(() => words(page)).toBe('my own words')
  held.let()
  await expect.poll(() => wordsOf(page, 1)).toContain('red ball')
  expect(await wordsOf(page, 2)).toContain('red ball')
  expect(await words(page)).toBe('my own words')
  await expect(page.locator('#dataset-editor-textarea')).toHaveValue('my own words')
})

test('typing while a training set is still being read leaves no picture of it without its words', async ({ page }) => {
  await addTag(page, 'red_ball')
  await workbench(page)
  const held = await holdWords(page)
  await page.evaluate((id) => { void (window as any).DatasetMaker._loadProject(id) }, sets[0]!)
  await expect.poll(held.asked).toBeGreaterThan(0)
  await page.evaluate(([id]) => {
    const maker = (window as any).DatasetMaker
    maker._setActive(id)
    const field = document.getElementById('dataset-editor-textarea') as HTMLTextAreaElement
    field.value = 'typed early'
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }, ids)
  await expect.poll(() => words(page)).toBe('typed early')
  held.let()
  await expect.poll(() => wordsOf(page, 1)).toContain('red ball')
  await expect.poll(() => wordsOf(page, 2)).toContain('red ball')
  expect(await words(page)).toBe('typed early')
})

test('letters that are typed at the moment the new words arrive stay in the field', async ({ page }) => {
  await open(page, sets[0]!)
  await workbench(page)
  await addTag(page, 'red_ball')
  const seen = await page.evaluate(async () => {
    const maker = (window as any).DatasetMaker
    const field = document.getElementById('dataset-editor-textarea') as HTMLTextAreaElement
    let isRead = false
    const reading = maker._refreshAllCaptions().then((result: { status: string }) => { isRead = true; return result.status })
    let typed = ''
    while (!isRead) {
      typed += 'a'
      field.value = typed
      field.dispatchEvent(new Event('input', { bubbles: true }))
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    return { status: await reading, typed, field: field.value }
  })
  expect(seen).toEqual({ status: 'applied', typed: seen.typed, field: seen.typed })
  await expect.poll(() => words(page)).toBe(seen.typed)
})

test('a saved version of a description stays in the field when the tags of the picture change', async ({ page }) => {
  await open(page, sets[0]!)
  await workbench(page)
  await page.evaluate((id) => {
    const maker = (window as any).DatasetMaker
    maker.annotationHeads.set(id, { active_revision: { id: 1, revision_number: 1, content_sha256: '', created_at: '2026-01-01T00:00:00Z', source: 'manual', author_class: 'user', content: { content_version: 1, booru_caption: 'saved version', nl_caption: '', caption_type: 'booru' } } })
    maker._setActive(id)
  }, ids[0]!)
  await expect(page.locator('#dataset-editor-textarea')).toHaveValue('saved version')
  await addTag(page, 'red_ball')
  await page.evaluate(() => (window as any).LibraryWords.changed())
  await expect.poll(() => wordsOf(page, 1)).toContain('red ball')
  await expect(page.locator('#dataset-editor-textarea')).toHaveValue('saved version')
})

test('a sentence written, taken back or emptied in the large view is the same in the open training set', async ({ page }) => {
  const sentence = () => page.evaluate((id) => (window as any).DatasetMaker._nlTextFor(id) as string, ids[0]!)
  await open(page, sets[1]!)
  await page.evaluate((id) => { void (window as any).Gallery.openPreview(id) }, ids[0]!)
  const write = async (text: string) => {
    await page.locator('#btn-edit-caption').click()
    await page.locator('#modal-caption-edit-nl').fill(text)
    await page.locator('#btn-save-caption').click()
  }
  await write('A ball lies on the grass.')
  await expect.poll(sentence).toBe('A ball lies on the grass.')
  await write('A red ball lies on the grass.')
  await expect.poll(sentence).toBe('A red ball lies on the grass.')
  await write('')
  await expect.poll(sentence).toBe('')
  await page.locator('#toast-container').getByRole('button', { name: 'Undo' }).last().click()
  await expect.poll(sentence).toBe('A red ball lies on the grass.')
})
