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

test('tagging that was stopped halfway: the pictures before the stop show their words', async ({ page }) => {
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
  progress = { status: 'cancelled', current: 1, total: 3 }
  await expect.poll(() => words(page), { timeout: 10_000 }).toContain('old house')
})
