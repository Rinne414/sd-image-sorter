import { expect, test, type Page } from '../fixtures/click-ledger'
import { cleanupImages, dbPath, runBackendScript, seedImages } from '../fixtures/seed-images'

/**
 * The quality check and the character check tell about the training set they looked at. When another one is opened
 * their results go, and an answer that was still on its way is not shown over the wrong pictures.
 * The character model is not run here: its answers are given by the test.
 */

const PREFIX = 'checks-of-set'
const sets: number[] = []

test.beforeEach(async ({ page, request }) => {
  seedImages({ prefix: PREFIX, token: 'checks of set', count: 4, dir: PREFIX })
  const ids: number[] = JSON.parse(runBackendScript(`
import json, sqlite3
with sqlite3.connect(${JSON.stringify(dbPath)}) as conn:
    print(json.dumps([row[0] for row in conn.execute("SELECT id FROM images WHERE filename LIKE '${PREFIX}%' ORDER BY filename")]))
`))
  await page.addInitScript(() => localStorage.setItem('sd-image-sorter-lang', 'en'))
  await page.goto('/')
  await page.waitForFunction(() => !!(window as any).CharacterPurity && typeof (window as any).DatasetMaker?._loadProject === 'function')
  await page.evaluate(() => (window as any).App.switchView('dataset'))
  await page.waitForFunction(() => {
    const dm = (window as any).DatasetMaker
    return dm?._trainerContractState?.status === 'ready' && dm?._pendingProjectSettings === null
  })
  const settings = await page.evaluate(() => (window as any).DatasetMaker._captureProjectSettingsSnapshot().settings)
  for (const [name, own] of [['First', ids.slice(0, 2)], ['Second', ids.slice(2)]] as const) {
    const items = own.map((id) => ({ item_type: 'library', image_id: id }))
    const answer = await request.post('/api/dataset/projects', { data: { name: `${name} ${Date.now()}`, items, settings } })
    expect(answer.ok(), await answer.text()).toBe(true)
    sets.push((await answer.json()).id)
  }
  await open(page, sets[0]!)
})
test.afterEach(async ({ page, request }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  for (const id of sets.splice(0)) await request.delete(`/api/dataset/projects/${id}`)
  cleanupImages(PREFIX, [PREFIX])
})

const open = async (page: Page, id: number) => {
  await page.evaluate((set) => (window as any).DatasetMaker._loadProject(set), id)
  expect(await page.evaluate(() => (window as any).DatasetMaker._activeProject?.id)).toBe(id)
}

/** The answers to this wait until let() is called. */
async function heldBack(page: Page, address: string) {
  let asked = 0
  let letGo: () => void = () => {}
  const gate = new Promise<void>((resolve) => { letGo = resolve })
  await page.route(address, async (route) => {
    asked += 1
    const answer = await route.fetch()
    await gate
    await route.fulfill({ response: answer })
  })
  return { asked: () => asked, let: () => letGo() }
}

const auditBadges = (page: Page) => page.locator('#dataset-audit-badges')

test('what the quality check found goes with its set', async ({ page }) => {
  await page.locator('#btn-dataset-import-audit').click()
  await expect(auditBadges(page)).not.toBeEmpty()
  await page.locator('#btn-dataset-audit-close').click()
  await open(page, sets[1]!)
  await expect(auditBadges(page)).toBeEmpty()
  await expect(page.locator('#dataset-audit-status')).toBeEmpty()
  await expect(page.locator('#dataset-audit-results')).toBeHidden()
})

test('an answer of the quality check that comes after another set was opened is not shown', async ({ page }) => {
  const answer = await heldBack(page, '**/api/dataset/audit')
  await page.locator('#btn-dataset-import-audit').click()
  await expect.poll(answer.asked).toBe(1)
  await page.locator('#btn-dataset-audit-close').click()
  await open(page, sets[1]!)
  answer.let()
  // The next check can be started: the one before is over.
  await expect(page.locator('#btn-dataset-import-audit')).toBeEnabled()
  await page.waitForTimeout(500)
  await expect(auditBadges(page)).toBeEmpty()
  await expect(page.locator('#dataset-audit-status')).toBeEmpty()
})

test('what the character check found goes with its set, also when it is found later', async ({ page }) => {
  let status = 'running'
  let cancelled = 0
  await page.route('**/api/dataset/character-purity/**', (route) => {
    const url = route.request().url()
    if (url.endsWith('/cancel')) { cancelled += 1; return route.fulfill({ json: { status: 'cancelling' } }) }
    if (url.endsWith('/status')) return route.fulfill({ json: { available: true, preparing: false, prepare_error: null, default_threshold: 0.178, missing_files: [] } })
    return route.fulfill({ json: { status, job_id: 'e2e-ccip', current: 1, total: 2, message: '', result: status === 'done' ? { medoid_image_id: 1, threshold: 0.178, extracted: 2, failed: 0, items: [{ image_id: 1, distance: 0, outlier: false }, { image_id: 2, distance: 0.5, outlier: true }] } : null } })
  })
  await page.route('**/api/dataset/character-purity', (route) => route.fulfill({ json: { status: 'starting', job_id: 'e2e-ccip', total: 2, message: '' } }))
  const results = page.locator('#ccip-results')
  const run = () => page.evaluate(() => (window as any).CharacterPurity.run())

  await run()
  await open(page, sets[1]!)
  status = 'done'
  await expect(page.locator('#ccip-status')).toBeEmpty()
  await page.waitForTimeout(2_500)
  await expect(results).toBeEmpty()
  expect(cancelled).toBe(1)

  await run()
  await expect(results).toContainText('2 images analyzed')
  await open(page, sets[0]!)
  await expect(results).toBeEmpty()
  await expect(page.locator('#ccip-status')).toBeEmpty()
})

const console_ = (page: Page) => page.evaluate(() => {
  const details = document.getElementById('dataset-separation-console') as HTMLDetailsElement
  details.open = true
})

test('the button that adds a trigger word is gone once another set is open, and a late health check does not bring it', async ({ page }) => {
  await page.route('**/api/tags/consistency/report', (route) => {
    const { image_ids } = route.request().postDataJSON() as { image_ids: number[] }
    return route.fulfill({ json: { images: 2, findings: [{ id: 'trigger-coverage', severity: 'high', title_en: 'Trigger missing', title_zh: '', detail_en: '', detail_zh: '', fix: { action: 'add_trigger_to_captions', image_ids, trigger: 'first_girl' } }] } })
  })
  await page.locator('#dataset-tab-workbench').click()
  await console_(page)
  const add = page.locator('#sepcon-health-results').getByRole('button', { name: 'Add trigger to 2 images' })
  await page.locator('#sepcon-health-run').click()
  await expect(add).toBeVisible()
  await open(page, sets[1]!)
  await expect(page.locator('#sepcon-health-results')).toBeEmpty()

  await page.unroute('**/api/tags/consistency/report')
  const answer = await heldBack(page, '**/api/tags/consistency/report')
  await page.locator('#sepcon-health-run').click()
  await expect.poll(answer.asked).toBe(1)
  await open(page, sets[0]!)
  answer.let()
  await expect(page.locator('#sepcon-health-run')).toBeEnabled()
  await expect(page.locator('#sepcon-health-results')).toBeEmpty()
})

test('a new threshold is looked at again for the set that is open now, before it can be applied', async ({ page }) => {
  await page.route('**/api/tags/scores/stats', (route) => route.fulfill({ json: { enabled: true, models: [{ model: 'e2e-tagger' }] } }))
  const asked: number[][] = []
  let isHeld = false
  let letGo: () => void = () => {}
  const gate = new Promise<void>((resolve) => { letGo = resolve })
  await page.route('**/api/tags/rethreshold', async (route) => {
    const { image_ids } = route.request().postDataJSON() as { image_ids: number[] }
    asked.push(image_ids)
    if (isHeld) await gate
    await route.fulfill({ json: { with_scores: image_ids.length, requested: image_ids.length, images_changed: asked.length, tags_added: 0, tags_removed: 1 } })
  })
  await page.locator('#dataset-tab-workbench').click()
  await console_(page)
  await page.evaluate(() => {
    const model = document.getElementById('sepcon-rt-model')!
    ;(model.closest('details') as HTMLDetailsElement).open = true
  })
  const apply = page.locator('#sepcon-rt-apply')
  await expect(page.locator('#sepcon-rt-status')).toContainText('1 would change')
  await expect(apply).toBeEnabled()
  isHeld = true
  await open(page, sets[1]!)
  await expect(apply).toBeDisabled()
  letGo()
  await expect(apply).toBeEnabled()
  expect(asked.at(-1)).not.toEqual(asked[0])
})

test('missed pictures of one tag are not listed over another set', async ({ page }) => {
  await page.locator('#dataset-tab-workbench').click()
  await console_(page)
  const answer = await heldBack(page, '**/api/tags/coverage-gaps')
  await page.evaluate(() => { void (window as any).SeparationConsole.findGaps({ key: 'smile', spelling: 'smile', ids: [] }) })
  await expect(page.locator('#sepcon-gaps')).toContainText('Searching')
  await open(page, sets[1]!)
  await expect(page.locator('#sepcon-gaps')).toBeHidden()
  const back = page.waitForResponse('**/api/tags/coverage-gaps')
  answer.let()
  await back
  await page.waitForTimeout(300)
  await expect(page.locator('#sepcon-gaps')).toBeHidden()
  await expect(page.locator('#sepcon-gaps')).toBeEmpty()
})

test('the list of all tags and the traits to prune are of the set that is open', async ({ page, request }) => {
  const members = await page.evaluate((ids) => Promise.all(ids.map(async (id) => {
    const project = await (await fetch(`/api/dataset/projects/${id}`)).json()
    return project.items.map((item: { image_id: number }) => item.image_id) as number[]
  })), sets.slice())
  for (const [index, tags] of [['blue_eyes', 'old_tower'], ['green_field']].entries()) {
    const answer = await request.post('/api/tags/bulk/add', { data: { image_ids: members[index], tags, dry_run: false } })
    expect(answer.ok(), await answer.text()).toBe(true)
  }
  await open(page, sets[0]!)
  const list = page.locator('#dataset-vocab-list')
  await page.evaluate(() => { (document.getElementById('dataset-vocab-panel') as HTMLDetailsElement).open = true })
  await expect(list).toContainText('old tower')
  await page.evaluate(() => document.getElementById('btn-dataset-trait-pruner')!.click())
  await expect(page.locator('.trait-pruner-panel')).toContainText('blue')
  await open(page, sets[1]!)
  await expect(page.locator('.trait-pruner-panel')).toHaveCount(0)
  await expect(list).toContainText('green field')
  await expect(list).not.toContainText('old tower')
})

test('the progress of an export names the set it is of, also after another one was opened and the page was read again', async ({ page }) => {
  const id = 'e2e-export-of-a-set'
  await page.route('**/api/dataset/export/start', (route) => route.fulfill({ json: { status: 'started', job_id: id, total: 2, output_folder: 'C:/out', message: 'Dataset export started for 2 images.' } }))
  await page.route(`**/api/bulk-jobs/${id}`, (route) => route.fulfill({ json: {
    id, job_id: id, kind: 'dataset_export', status: 'running', processed: 1, total: 2, error_count: 0, error_samples: [], message: 'Exporting', result: {},
  } }))
  await page.locator('#dataset-tab-export').click()
  await page.evaluate(() => { void (window as any).DatasetMaker._startExportJob({ image_ids: [], image_paths: [], image_op: 'copy', output_mode: 'folder', output_folder: 'C:/out' }) })
  const line = page.locator('#dataset-export-progress-text')
  await expect(line).toHaveText(/^Exporting 1 of 2 · “First \d+”$/)
  await open(page, sets[1]!)
  await page.waitForResponse(`**/api/bulk-jobs/${id}`)
  await expect(line).toHaveText(/^Exporting 1 of 2 · “First \d+”$/)
  await page.reload()
  await page.waitForFunction(() => typeof (window as any).DatasetMaker?._loadProject === 'function')
  await page.evaluate(() => (window as any).App.switchView('dataset'))
  await expect(line).toHaveText(/^Exporting 1 of 2 · “First \d+”$/)
})
