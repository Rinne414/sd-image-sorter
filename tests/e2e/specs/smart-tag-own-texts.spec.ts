import { expect, test, type Page } from '../fixtures/click-ledger'
import { markModelsReady } from '../fixtures/model-status'

/**
 * The AI description window as somebody uses it on a training set.
 *
 *   1. with pictures selected there, a run takes those, and says so;
 *   2. a text written by hand is not covered in silence: the finish notice
 *      names how many there are, and one button shows the other text;
 *   3. a run goes on when its window is closed, and its texts still arrive;
 *   4. the window says what is being done, for how long, and roughly how much
 *      longer;
 *   5. without a cloud API the two local models are one click away, and the
 *      one used last is chosen again on the next visit;
 *   6. your text and the new one are both kept: after the window was closed,
 *      after another run, with what you typed in between, and never in another
 *      training set than their own;
 *   7. a reload, "Save as" and a second press of Run lose no run, and a run the
 *      program no longer knows is not called finished.
 *
 * Every route the window uses is stubbed; no model is loaded.
 */

test.use({ viewport: { width: 1366, height: 768 } })

const OWN = 'my own words about this picture'
const FRESH = 'A red ball lies on the grass.'

interface Run {
  starts: Record<string, any>[]
  snap: Record<string, unknown>
  /** What the library holds as the description of every gallery picture. */
  described: string
  /** The answer to the next start; without it the run begins at once. */
  answer?: Record<string, unknown>
  results: { path: string; caption: string; booru_text: string; nl_text: string }[]
}

async function openWindowOn(page: Page, ids: number[], options: { captionerReady?: boolean; lang?: string } = {}): Promise<Run> {
  const run: Run = { starts: [], snap: { status: 'idle' }, described: '', results: [] }
  await page.addInitScript((lang) => localStorage.setItem('sd-image-sorter-lang', lang), options.lang || 'en')
  await markModelsReady(page, ['wd14', 'toriigate', 'florence2'], { extraVariants: ['model-a'] })
  await page.route('**/api/image-thumbnail/**', (route) => route.fulfill({ status: 204 }))
  await page.route('**/api/dataset/local-thumbnail**', (route) => route.fulfill({ status: 204 }))
  await page.route('**/api/dataset/vocab', (route) => route.fulfill({ json: { vocab: [] } }))
  await page.route('**/api/prompts/categorize', (route) => route.fulfill({ json: { results: [] } }))
  await page.route('**/api/tagger/models', (route) => route.fulfill({
    json: { default: 'model-a', models: [{ name: 'model-a', recommended: true, best_for: 'A best', runtime_safety_tier: 'stable' }] },
  }))
  await page.route('**/api/vlm/settings', (route) => route.fulfill({
    json: { endpoint: '', use_vertex: false, captioner_ready: options.captionerReady !== false },
  }))
  await page.route('**/api/smart-tag/tagged-count', (route) => route.fulfill({ json: { checked: 1, already_tagged: 0 } }))
  await page.route('**/api/smart-tag/start', (route) => {
    run.starts.push(route.request().postDataJSON())
    run.snap = run.answer || { job_id: `job-${run.starts.length}`, status: 'running', active: true, total: ids.length, processed: 0 }
    return route.fulfill({ json: run.snap })
  })
  await page.route('**/api/smart-tag/progress**', (route) => route.fulfill({ json: run.snap }))
  await page.route('**/api/smart-tag/results**', (route) => route.fulfill({
    json: { job_id: 'job-1', offset: 0, limit: 1000, total: run.results.length, results: run.results, has_more: false },
  }))
  await page.route('**/api/tags/export-preview', (route) => route.fulfill({
    json: {
      results: route.request().postDataJSON().image_ids.map((id: number) => ({
        image_id: id, rendered: 'ball', filename: `own-${id}.png`, thumbnail_path: '', nl_source: run.described,
      })),
    },
  }))

  await page.goto('/')
  await page.waitForFunction(() => typeof (window as any).DatasetMaker?._nlTextFor === 'function')
  await page.evaluate(() => (window as any).App.switchView('dataset'))
  await page.waitForFunction(() => {
    const dm = (window as any).DatasetMaker
    return dm?._trainerContractState?.status === 'ready' && dm?._pendingProjectSettings === null
  })
  await fillTrainingSet(page, ids)
  return run
}

/** Ids below zero are pictures from a folder. */
async function fillTrainingSet(page: Page, ids: number[]): Promise<void> {
  await page.evaluate((imageIds) => {
    const dm = (window as any).DatasetMaker
    dm.imageIds = imageIds
    dm._queueSelection = new Set()
    for (const edits of [dm.captionEdits, dm.nlEdits, dm.nlCaptions, dm.localItemPaths, dm.annotationHeads]) edits.clear()
    for (const id of imageIds) {
      dm.meta.set(id, { filename: `own-${id}.png`, width: 1024, height: 1024 })
      if (id < 0) dm.localItemPaths.set(id, `C:/own/${-id}.png`)
      else dm.captions.set(id, 'ball')
    }
  }, ids)
}

/** Another training set on the page, with these pictures. */
async function openTrainingSet(page: Page, project: { id: number; name: string } | null, ids: number[]): Promise<void> {
  await page.evaluate((next) => {
    const dm = (window as any).DatasetMaker
    dm._activeProject = next && { ...next, revision: 1, archived_at: null, items: [], settings: {} }
    dm._annotationHeadsStatus = next ? 'ready' : 'idle'
    dm._annotationHeadsOwner = next && { project_id: next.id, project_revision: 1 }
  }, project)
  await fillTrainingSet(page, ids)
}

/** What the program says when a training set has been loaded. */
const trainingSetIsOpen = (page: Page, id: number) => page.evaluate(
  (projectId) => window.dispatchEvent(new CustomEvent('dataset:changed', { detail: { projectLoad: projectId } })), id)

const write = (page: Page, id: number, text: string) => page.evaluate(
  ([pictureId, words]) => (window as any).DatasetMaker.nlEdits.set(pictureId, words), [id, text] as const)

const wrote = (id: number, text: string) => ({ path: `C:/own/${-id}.png`, caption: text, booru_text: '', nl_text: text })

async function openWindow(page: Page): Promise<void> {
  await page.evaluate(() => (window as any).SmartTag.open())
  await expect(page.locator('#smart-tag-modal')).toHaveClass(/visible/)
  await expect(page.locator('#smart-tag-tagger-1 option')).toHaveCount(1)
}

async function start(page: Page, run: Run): Promise<void> {
  const before = run.starts.length
  await page.locator('#btn-smart-tag-run').click()
  await expect.poll(() => run.starts.length).toBe(before + 1)
}

function finish(run: Run, more: Record<string, unknown> = {}): void {
  run.snap = {
    job_id: `job-${run.starts.length}`,
    status: 'completed',
    active: false,
    total: 3,
    processed: 3,
    succeeded: 3,
    failed: 0,
    caption_result_count: run.results.length,
    settings: { merge_strategy: 'replace', enable_vlm: true, natural_language_mode: 'vlm' },
    ...more,
  }
}

/** The page is loaded again; its training set comes back from the browser. */
async function reload(page: Page): Promise<void> {
  await page.evaluate(() => (window as any).DatasetMaker._saveSession())
  await page.reload()
  await page.waitForFunction(() => typeof (window as any).SmartTag?.open === 'function')
}

async function openTrainingPage(page: Page): Promise<void> {
  await page.evaluate(() => (window as any).App.switchView('dataset'))
  await page.waitForFunction(() => {
    const dm = (window as any).DatasetMaker
    return dm?._trainerContractState?.status === 'ready' && dm?._pendingProjectSettings === null
  })
}

const shown = (page: Page, ids: number[]) => page.evaluate(
  (list) => list.map((id) => (window as any).DatasetMaker._nlTextFor(id)), ids)

// ---------------------------------------------------------------------------
// 1. Which pictures
// ---------------------------------------------------------------------------

test('with pictures selected in the training set, the run takes those, and the whole set is one click away', async ({ page }) => {
  const run = await openWindowOn(page, [71, 72, 73])
  await page.evaluate(() => { (window as any).DatasetMaker._queueSelection = new Set([72]) })
  await openWindow(page)

  await expect(page.locator('#smart-tag-scope')).toBeVisible()
  await expect(page.getByLabel('the 1 you selected')).toBeChecked()
  await start(page, run)
  expect(run.starts[0]!.image_ids).toEqual([72])
  finish(run)
  await expect(page.locator('#smart-tag-done')).toBeVisible()

  await page.getByLabel('all 3 in Dataset Maker').check()
  await start(page, run)
  expect(run.starts[1]!.image_ids).toEqual([71, 72, 73])
})

for (const picked of [[], [71, 72, 73]]) {
  test(`with ${picked.length} of 3 selected there is nothing to choose: the run takes the whole set`, async ({ page }) => {
    const run = await openWindowOn(page, [71, 72, 73])
    await page.evaluate((ids) => { (window as any).DatasetMaker._queueSelection = new Set(ids) }, picked)
    await openWindow(page)

    await expect(page.locator('#smart-tag-scope')).toBeHidden()
    await expect(page.locator('#smart-tag-image-count')).toHaveText('3')
    await start(page, run)
    expect(run.starts[0]!.image_ids).toEqual([71, 72, 73])
  })
}

// ---------------------------------------------------------------------------
// 2. Texts written by hand
// ---------------------------------------------------------------------------

test('a text of your own stays, is named after the run, and one button shows the new one and back', async ({ page }) => {
  const run = await openWindowOn(page, [71, 72, 73])
  await page.evaluate((own) => (window as any).DatasetMaker.nlEdits.set(72, own), OWN)
  await openWindow(page)
  await start(page, run)
  run.described = FRESH
  finish(run)

  const texts = page.locator('#smart-tag-done-texts')
  await expect(texts).toContainText('Pictures that kept your own text: 1.')
  expect(await shown(page, [71, 72, 73])).toEqual([FRESH, OWN, FRESH])

  await texts.getByRole('button', { name: 'Use the new text' }).click()
  await expect(texts).toContainText('Pictures now showing the new text: 1.')
  expect(await shown(page, [71, 72, 73])).toEqual([FRESH, FRESH, FRESH])

  await texts.getByRole('button', { name: 'Bring the old text back' }).click()
  expect(await shown(page, [71, 72, 73])).toEqual([FRESH, OWN, FRESH])
})

test('a saved text in front of the new one is named too, and the new one can be shown over it', async ({ page }) => {
  const run = await openWindowOn(page, [71, 72])
  await page.evaluate((own) => (window as any).DatasetMaker.annotationHeads.set(71, {
    active_revision: { content: { booru_caption: 'ball', nl_caption: own, caption_type: 'both' } },
  }), OWN)
  await openWindow(page)
  await start(page, run)
  run.described = FRESH
  finish(run)

  const texts = page.locator('#smart-tag-done-texts')
  await expect(texts).toContainText('Pictures that kept your own text: 1.')
  expect(await shown(page, [71])).toEqual([OWN])
  await texts.getByRole('button', { name: 'Use the new text' }).click()
  expect(await shown(page, [71])).toEqual([FRESH])
  await texts.getByRole('button', { name: 'Bring the old text back' }).click()
  expect(await shown(page, [71])).toEqual([OWN])
})

test('a run that wrote nothing new about a picture with your own text does not mention it', async ({ page }) => {
  const run = await openWindowOn(page, [71, 72])
  await page.evaluate((own) => (window as any).DatasetMaker.nlEdits.set(72, own), OWN)
  await openWindow(page)
  await start(page, run)
  finish(run)

  await expect(page.locator('#smart-tag-done')).toBeVisible()
  await expect(page.locator('#smart-tag-done-texts')).toBeHidden()
})

test('your own text is named too when the run writes the same words as the last time', async ({ page }) => {
  const run = await openWindowOn(page, [71, 72])
  run.described = FRESH
  await page.evaluate(([own, fresh]) => {
    const dm = (window as any).DatasetMaker
    dm.nlCaptions.set(71, fresh)
    dm.nlCaptions.set(72, fresh)
    dm.nlEdits.set(72, own)
  }, [OWN, FRESH] as const)
  await openWindow(page)
  await start(page, run)
  finish(run)

  const texts = page.locator('#smart-tag-done-texts')
  await expect(texts).toContainText('Pictures that kept your own text: 1.')
  await texts.getByRole('button', { name: 'Use the new text' }).click()
  expect(await shown(page, [71, 72])).toEqual([FRESH, FRESH])
})

test('a run that failed on a picture does not say what it wrote about yours', async ({ page }) => {
  const run = await openWindowOn(page, [71, 72])
  run.described = FRESH
  await page.evaluate(([own, fresh]) => {
    const dm = (window as any).DatasetMaker
    dm.nlCaptions.set(72, fresh)
    dm.nlEdits.set(72, own)
  }, [OWN, FRESH] as const)
  await openWindow(page)
  await start(page, run)
  finish(run, { status: 'warning', succeeded: 1, failed: 1 })

  await expect(page.locator('#smart-tag-done')).toBeVisible()
  await expect(page.locator('#smart-tag-done-texts')).toBeHidden()
})

test('the text of a folder picture that a run took the place of can be brought back', async ({ page }) => {
  const run = await openWindowOn(page, [-5, -6])
  await write(page, -5, OWN)
  await openWindow(page)
  await start(page, run)
  run.results = [wrote(-5, FRESH), wrote(-6, FRESH)]
  finish(run)

  const texts = page.locator('#smart-tag-done-texts')
  await expect(texts).toContainText('Pictures now showing the new text: 1.')
  expect(await shown(page, [-5, -6])).toEqual([FRESH, FRESH])
  await texts.getByRole('button', { name: 'Bring the old text back' }).click()
  expect(await shown(page, [-5, -6])).toEqual([OWN, FRESH])
})

// ---------------------------------------------------------------------------
// 3. The window is closed while a run goes on
// ---------------------------------------------------------------------------

test('a run goes on when its window is closed, its texts arrive, and the message offers the choice about yours', async ({ page }) => {
  const run = await openWindowOn(page, [71, 72])
  await page.evaluate((own) => (window as any).DatasetMaker.nlEdits.set(72, own), OWN)
  await openWindow(page)
  const close = page.locator('#btn-smart-tag-cancel-modal')
  await expect(close).toHaveText('Cancel')
  await start(page, run)
  await expect(close).toHaveText('Close (the run goes on)')
  await close.click()
  await expect(page.locator('#smart-tag-modal')).not.toHaveClass(/visible/)

  run.described = FRESH
  finish(run)
  await expect(page.locator('#toast-container')).toContainText('Smart Tag finished')
  await expect.poll(() => shown(page, [71, 72])).toEqual([FRESH, OWN])
  await page.locator('#toast-container').getByRole('button', { name: 'Use the new text' }).click()
  expect(await shown(page, [71, 72])).toEqual([FRESH, FRESH])
})

test('opening the window again during a run shows the run, not a second start', async ({ page }) => {
  const run = await openWindowOn(page, [71, 72])
  await openWindow(page)
  await start(page, run)
  await page.locator('#btn-smart-tag-cancel-modal').click()
  await openWindow(page)

  await expect(page.locator('#smart-tag-progress')).toBeVisible()
  await expect(page.locator('#btn-smart-tag-cancel-job')).toBeVisible()
  await expect(page.locator('#btn-smart-tag-run')).toBeDisabled()
  finish(run)
  await expect(page.locator('#smart-tag-done')).toBeVisible()
  await expect(page.locator('#btn-smart-tag-cancel-modal')).toHaveText('Close')
  await expect(page.locator('#btn-smart-tag-run')).toBeEnabled()
})

// ---------------------------------------------------------------------------
// 4. What is being done, and for how long
// ---------------------------------------------------------------------------

test('loading a model is said instead of "0 of 3", then the pace tells how much longer', async ({ page }) => {
  const run = await openWindowOn(page, [71, 72, 73])
  await openWindow(page)
  await start(page, run)
  const text = page.locator('#smart-tag-progress-text')
  const going = (more: Record<string, unknown>) => {
    run.snap = { job_id: 'job-1', status: 'running', active: true, total: 9, processed: 0, ...more }
  }

  going({ stage: 'vlm', message_key: 'loading_captioner', message_args: {}, started_at: Date.now() / 1000 - 65 })
  await expect(text).toContainText('1:0')
  await expect(text).toContainText('so far')
  await expect(text).not.toContainText('0/9')

  for (const processed of [1, 2, 3, 4]) {
    going({ stage: 'vlm', message_key: 'captioning_progress', message_args: {}, processed, started_at: Date.now() / 1000 - 70 })
    await expect(text).toContainText(`${processed}/9`)
  }
  await expect(text).toContainText('to go')
})

test('the time to go counts only what was measured, and is left out when it would be a guess', async ({ page }) => {
  await openWindowOn(page, [71])
  const times = (snaps: [Record<string, unknown>, number][]) => page.evaluate((list) => {
    const win = window as any
    win.showProgress(false)
    return list.map(([snap, now]) => win.smartTagTimeText({ started_at: 0, total: 100, stage: 'vlm', ...snap }, now)).at(-1)
  }, snaps)

  // 40 have tags already, the model loads for 90 seconds, then 2 seconds a picture.
  expect(await times([[{ skipped: 40, processed: 40 }, 1], [{ skipped: 40, processed: 41 }, 93], [{ skipped: 40, processed: 43 }, 97]]))
    .toBe(' · 1:37 so far · about 1:54 to go')
  // One slow picture does not shorten the others, and the last one says nothing.
  expect(await times([[{ total: 10, processed: 1 }, 10], [{ total: 10, processed: 2 }, 14], [{ total: 10, processed: 2 }, 100]]))
    .toBe(' · 1:40 so far · about 0:28 to go')
  expect(await times([[{ total: 3, processed: 1 }, 10], [{ total: 3, processed: 2 }, 14], [{ total: 3, processed: 2 }, 60]]))
    .toBe(' · 1:00 so far')
  // The descriptions still come after the tags.
  const both = { stage: 'tagging', settings: { enable_vlm: true, natural_language_mode: 'florence2' } }
  expect(await times([[{ ...both, processed: 10 }, 5], [{ ...both, processed: 90 }, 13]])).toBe(' · 0:13 so far')
})

// ---------------------------------------------------------------------------
// 5. Which model writes the descriptions
// ---------------------------------------------------------------------------

test('without a cloud API the local models are one click away, and the last one used is chosen on the next visit', async ({ page }) => {
  const run = await openWindowOn(page, [71], { captionerReady: false })
  await openWindow(page)
  const box = page.locator('#smart-tag-nl-unconfigured')
  await expect(box).toBeVisible()
  await expect(page.locator('#smart-tag-enable-vlm')).not.toBeChecked()

  await box.getByRole('button', { name: 'Use Florence-2' }).click()
  await expect(box).toBeHidden()
  await expect(page.locator('#smart-tag-enable-vlm')).toBeChecked()
  await expect(page.locator('#smart-tag-nl-mode')).toHaveValue('florence2')
  await start(page, run)
  expect(run.starts[0]).toMatchObject({ enable_vlm: true, natural_language_mode: 'florence2' })
  finish(run)
  await expect(page.locator('#smart-tag-done')).toBeVisible()

  run.snap = { status: 'idle' }
  await page.reload()
  await page.waitForFunction(() => typeof (window as any).SmartTag?.open === 'function')
  await openWindow(page)
  await expect(page.locator('#smart-tag-nl-mode')).toHaveValue('florence2')
  await expect(page.locator('#smart-tag-enable-vlm')).toBeChecked()
  await expect(box).toBeHidden()
})

test('a choice that was only looked at is not remembered', async ({ page }) => {
  await openWindowOn(page, [71], { captionerReady: false })
  await openWindow(page)
  await page.getByRole('button', { name: 'Use ToriiGate' }).click()
  await page.reload()
  await page.waitForFunction(() => typeof (window as any).SmartTag?.open === 'function')
  await openWindow(page)
  await expect(page.locator('#smart-tag-nl-mode')).toHaveValue('vlm')
  await expect(page.locator('#smart-tag-enable-vlm')).not.toBeChecked()
})

for (const viewport of [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
]) {
  test(`the choice of pictures and the notice about your texts stay on screen at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport)
    const run = await openWindowOn(page, [71, 72, 73], { lang: 'zh-CN', captionerReady: false })
    await page.evaluate((own) => {
      const dm = (window as any).DatasetMaker
      dm._queueSelection = new Set([71, 72])
      dm.nlEdits.set(72, own)
    }, OWN)
    await openWindow(page)
    await expect(page.locator('#btn-smart-tag-nl-toriigate')).toBeInViewport({ ratio: 1 })
    await page.locator('#btn-smart-tag-nl-toriigate').click()
    await start(page, run)
    run.described = FRESH
    finish(run)

    const swap = page.locator('#smart-tag-done-texts button')
    await expect(swap).toHaveText('换成新写的')
    await expect(swap).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#btn-smart-tag-run')).toBeInViewport({ ratio: 1 })
    const wide = await page.locator('#smart-tag-modal .modal-content').evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(wide).toBeLessThanOrEqual(1)
  })
}

// ---------------------------------------------------------------------------
// 6. Both texts are kept
// ---------------------------------------------------------------------------

test('your text can still be brought back after the window was closed, and after another run', async ({ page }) => {
  const run = await openWindowOn(page, [-5, -6])
  await write(page, -5, OWN)
  await openWindow(page)
  await start(page, run)
  run.results = [wrote(-5, FRESH)]
  finish(run)
  const back = page.locator('#smart-tag-done-texts').getByRole('button', { name: 'Bring the old text back' })
  await expect(back).toBeVisible()
  await page.locator('#btn-smart-tag-cancel-modal').click()
  await openWindow(page)
  await expect(page.locator('#smart-tag-done-title')).toBeHidden()
  await expect(back).toBeVisible()

  await start(page, run)
  await expect(page.locator('#smart-tag-done')).toBeHidden()
  run.results = [wrote(-5, 'A second text.')]
  finish(run)
  await expect.poll(() => shown(page, [-5])).toEqual(['A second text.'])
  await back.click()
  expect(await shown(page, [-5])).toEqual([OWN])
})

test('what you wrote after changing back is there again after two more changes', async ({ page }) => {
  const run = await openWindowOn(page, [-5])
  await write(page, -5, OWN)
  await openWindow(page)
  await start(page, run)
  run.results = [wrote(-5, FRESH)]
  finish(run)
  const texts = page.locator('#smart-tag-done-texts')
  await texts.getByRole('button', { name: 'Bring the old text back' }).click()
  await write(page, -5, 'my own words, written better')
  await texts.getByRole('button', { name: 'Use the new text' }).click()
  expect(await shown(page, [-5])).toEqual([FRESH])
  await texts.getByRole('button', { name: 'Bring the old text back' }).click()
  expect(await shown(page, [-5])).toEqual(['my own words, written better'])
})

test('a text that was saved as a version meanwhile gives way to the new one, and comes back', async ({ page }) => {
  const run = await openWindowOn(page, [71])
  await write(page, 71, OWN)
  await openWindow(page)
  await start(page, run)
  run.described = FRESH
  finish(run)
  const texts = page.locator('#smart-tag-done-texts')
  await expect(texts).toContainText('Pictures that kept your own text: 1.')
  await page.evaluate((own) => {
    const dm = (window as any).DatasetMaker
    dm.annotationHeads.set(71, { active_revision: { content: { booru_caption: 'ball', nl_caption: own, caption_type: 'both' } } })
    dm.nlEdits.delete(71)
  }, OWN)
  await texts.getByRole('button', { name: 'Use the new text' }).click()
  expect(await shown(page, [71])).toEqual([FRESH])
  await texts.getByRole('button', { name: 'Bring the old text back' }).click()
  expect(await shown(page, [71])).toEqual([OWN])
})

test('the button in a message changes nothing in another training set', async ({ page }) => {
  const run = await openWindowOn(page, [71])
  await openTrainingSet(page, { id: 901, name: 'Set A' }, [71])
  await write(page, 71, OWN)
  await openWindow(page)
  await start(page, run)
  await page.locator('#btn-smart-tag-cancel-modal').click()
  run.described = FRESH
  finish(run)
  const use = page.locator('#toast-container').getByRole('button', { name: 'Use the new text' })
  await expect(use).toBeVisible()

  await openTrainingSet(page, { id: 902, name: 'Set B' }, [71])
  await write(page, 71, 'the text of set B')
  await use.click()
  expect(await shown(page, [71])).toEqual(['the text of set B'])
  await expect(page.locator('#toast-container')).toContainText('These texts are in the training set “Set A”')
})

test('texts written while another training set is open wait until their own is open again', async ({ page }) => {
  const run = await openWindowOn(page, [-5])
  await openTrainingSet(page, { id: 903, name: 'Set A' }, [-5])
  await write(page, -5, OWN)
  await openWindow(page)
  await start(page, run)
  await page.locator('#btn-smart-tag-cancel-modal').click()
  await openTrainingSet(page, { id: 904, name: 'Set B' }, [-9])
  run.results = [wrote(-5, FRESH)]
  finish(run)
  await expect(page.locator('#toast-container')).toContainText('The new texts belong to the training set “Set A”')
  expect(await shown(page, [-9])).toEqual([''])

  // A picture from a folder gets a new number each time a set is opened.
  await openTrainingSet(page, { id: 903, name: 'Set A' }, [-8])
  await page.evaluate(() => (window as any).DatasetMaker.localItemPaths.set(-8, 'C:/own/5.png'))
  await write(page, -8, OWN)
  await trainingSetIsOpen(page, 903)
  await expect(page.locator('#toast-container')).toContainText('The texts written for the training set “Set A” are in it now.')
  expect(await shown(page, [-8])).toEqual([FRESH])
  await openWindow(page)
  await page.locator('#smart-tag-done-texts').getByRole('button', { name: 'Bring the old text back' }).click()
  expect(await shown(page, [-8])).toEqual([OWN])
})

test('a run that waited in the queue and ended during a reload still brings its texts, and names yours', async ({ page }) => {
  const run = await openWindowOn(page, [71, -5])
  await write(page, 71, OWN)
  await openWindow(page)
  run.answer = { pipeline_queued: true, queue_id: 'q-7', queue_position: 1, duplicate: false }
  await start(page, run)
  await expect(page.locator('#smart-tag-progress')).toBeVisible()

  run.described = FRESH
  run.results = [wrote(-5, FRESH)]
  finish(run, { queue_id: 'q-7', found: true })
  await reload(page)
  await openTrainingPage(page)
  await expect.poll(() => shown(page, [-5])).toEqual([FRESH])
  await openWindow(page)
  await expect(page.locator('#smart-tag-done-texts')).toContainText('Pictures that kept your own text: 1.')
  expect(await shown(page, [71, -5])).toEqual([OWN, FRESH])
})

test('answers that take longer than a second end a run only once', async ({ page }) => {
  const run = await openWindowOn(page, [-5])
  await write(page, -5, OWN)
  await openWindow(page)
  await start(page, run)
  await page.unroute('**/api/smart-tag/progress**')
  await page.route('**/api/smart-tag/progress**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500))
    await route.fulfill({ json: run.snap }).catch(() => undefined)
  })
  await page.evaluate(() => {
    const win = window as any
    const showToast = win.showToast
    win.__said = []
    win.showToast = (message: string, ...rest: unknown[]) => { win.__said.push(message); return showToast(message, ...rest) }
  })
  run.results = [wrote(-5, FRESH)]
  finish(run)
  await expect(page.locator('#smart-tag-done-texts')).toContainText('Pictures now showing the new text: 1.')
  await page.waitForTimeout(3000)
  expect(await page.evaluate(() => (window as any).__said)).toEqual(['Smart Tag finished: 3 ok, 0 failed.'])
  await page.locator('#smart-tag-done-texts').getByRole('button', { name: 'Bring the old text back' }).click()
  expect(await shown(page, [-5])).toEqual([OWN])
})

test('a run started while the last one is still being put away stays the one that is shown and stopped', async ({ page }) => {
  const run = await openWindowOn(page, [71])
  const stopped: string[] = []
  await page.route((url) => url.pathname === '/api/smart-tag/cancel', (route) => {
    stopped.push(new URL(route.request().url()).searchParams.get('job_id') || '')
    return route.fulfill({ json: { status: 'running', cancel_requested: true } })
  })
  await openWindow(page)
  await start(page, run)
  await page.evaluate(() => {
    const win = window as any
    win.DatasetMaker._refreshAllCaptions = () => new Promise((resolve) => { win.__putAway = resolve })
  })
  finish(run)
  await page.waitForFunction(() => typeof (window as any).__putAway === 'function')
  await start(page, run)
  await page.evaluate(() => (window as any).__putAway())
  await page.waitForTimeout(1500)
  await expect(page.locator('#smart-tag-progress')).toBeVisible()
  await expect(page.locator('#smart-tag-done')).toBeHidden()
  await page.locator('#btn-smart-tag-cancel-job').click()
  await expect.poll(() => stopped).toEqual(['job-2'])
})

test('opening the window takes the messages down that say the same', async ({ page }) => {
  const run = await openWindowOn(page, [-5])
  await write(page, -5, OWN)
  await openWindow(page)
  await start(page, run)
  await page.locator('#btn-smart-tag-cancel-modal').click()
  run.results = [wrote(-5, FRESH)]
  finish(run)
  const message = page.locator('#toast-container').getByRole('button', { name: 'Bring the old text back' })
  await expect(message).toBeVisible()
  await openWindow(page)
  await expect(message).toHaveCount(0)
  await expect(page.locator('#smart-tag-done-texts').getByRole('button', { name: 'Bring the old text back' })).toBeVisible()
})

test('a tag typed between two runs does not cost the description written before them', async ({ page }) => {
  const run = await openWindowOn(page, [-5])
  await write(page, -5, OWN)
  await openWindow(page)
  await start(page, run)
  run.results = [wrote(-5, FRESH)]
  finish(run)
  const texts = page.locator('#smart-tag-done-texts')
  await expect(texts).toContainText('Pictures now showing the new text: 1.')
  await page.evaluate(() => (window as any).DatasetMaker.captionEdits.set(-5, 'my tag'))
  await start(page, run)
  run.results = [{ ...wrote(-5, 'A second text.'), booru_text: 'ball, grass' }]
  finish(run)
  await expect.poll(() => shown(page, [-5])).toEqual(['A second text.'])
  await texts.getByRole('button', { name: 'Bring the old text back' }).click()
  expect(await shown(page, [-5])).toEqual([OWN])
  expect(await page.evaluate(() => (window as any).DatasetMaker._booruTextFor(-5))).toBe('my tag')
})

test('a new text you worked on and put away is still there after the next run', async ({ page }) => {
  const run = await openWindowOn(page, [-5])
  await write(page, -5, OWN)
  await openWindow(page)
  await start(page, run)
  run.results = [wrote(-5, FRESH)]
  finish(run)
  const texts = page.locator('#smart-tag-done-texts')
  await expect(texts).toContainText('Pictures now showing the new text: 1.')
  await write(page, -5, 'A red ball, corrected by me.')
  await texts.getByRole('button', { name: 'Bring the old text back' }).click()
  await start(page, run)
  run.results = [wrote(-5, 'A second text.')]
  finish(run)
  await expect.poll(() => shown(page, [-5])).toEqual(['A second text.'])

  await expect(texts).toContainText('Pictures with one more text of yours: 1.')
  await texts.getByRole('button', { name: 'Show that text' }).click()
  expect(await shown(page, [-5])).toEqual(['A red ball, corrected by me.'])
  await texts.getByRole('button', { name: 'Show that text' }).click()
  expect(await shown(page, [-5])).toEqual([OWN])
  await texts.getByRole('button', { name: 'Use the new text' }).click()
  expect(await shown(page, [-5])).toEqual(['A second text.'])
})

test('a folder picture whose text was saved as a version is named too', async ({ page }) => {
  const run = await openWindowOn(page, [-5])
  await page.evaluate((own) => (window as any).DatasetMaker.annotationHeads.set(-5, {
    active_revision: { content: { booru_caption: '', nl_caption: own, caption_type: 'nl' } },
  }), OWN)
  await openWindow(page)
  await start(page, run)
  run.results = [wrote(-5, FRESH)]
  finish(run)
  const texts = page.locator('#smart-tag-done-texts')
  await expect(texts).toContainText('Pictures now showing the new text: 1.')
  await texts.getByRole('button', { name: 'Bring the old text back' }).click()
  expect(await shown(page, [-5])).toEqual([OWN])
})

test('without room in the browser it says that the other texts will not outlive a reload', async ({ page }) => {
  const run = await openWindowOn(page, [-5])
  await write(page, -5, OWN)
  await openWindow(page)
  await start(page, run)
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'smart-tag-own-texts') throw new DOMException('full', 'QuotaExceededError')
      return setItem.call(this, key, value)
    }
  })
  run.results = [wrote(-5, FRESH)]
  finish(run)
  await expect(page.locator('#toast-container')).toContainText('The browser has no room left to keep the other texts over a reload.')
  await expect(page.locator('#smart-tag-done-texts').getByRole('button', { name: 'Bring the old text back' })).toBeVisible()
})

test('after a reload the run is followed without opening its window, and its texts arrive', async ({ page }) => {
  const run = await openWindowOn(page, [-5])
  await write(page, -5, OWN)
  await openWindow(page)
  await start(page, run)
  await reload(page)
  await openTrainingPage(page)
  run.results = [wrote(-5, FRESH)]
  finish(run)
  await expect.poll(() => shown(page, [-5])).toEqual([FRESH])
  await page.locator('#toast-container').getByRole('button', { name: 'Bring the old text back' }).click()
  expect(await shown(page, [-5])).toEqual([OWN])
})

test('a reload while the texts are being fetched does not lose them', async ({ page }) => {
  const run = await openWindowOn(page, [-5])
  await write(page, -5, OWN)
  await openWindow(page)
  await start(page, run)
  let isHeld = true
  let asked = 0
  await page.route('**/api/smart-tag/results**', (route) => {
    asked += 1
    return isHeld ? undefined : route.fallback()
  })
  run.results = [wrote(-5, FRESH)]
  finish(run)
  await expect.poll(() => asked).toBe(1)
  isHeld = false
  await reload(page)
  run.snap = { status: 'idle' }
  await openTrainingPage(page)
  await expect.poll(() => shown(page, [-5])).toEqual([FRESH])
})

test('texts that arrive while the draft is being saved go into the new training set', async ({ page }) => {
  const run = await openWindowOn(page, [-5])
  await write(page, -5, OWN)
  await openWindow(page)
  await start(page, run)
  await page.locator('#btn-smart-tag-cancel-modal').click()
  await page.evaluate(() => { (window as any).DatasetMaker._projectBusy = true })
  run.results = [wrote(-5, FRESH)]
  finish(run)
  await page.waitForFunction(() => sessionStorage.getItem('smart-tag-waiting-runs') !== null)
  await page.evaluate(() => {
    const dm = (window as any).DatasetMaker
    const libraryId = dm._draftOwnerLibraryId()
    dm._activeProject = { id: 905, name: 'Saved now', revision: 1, archived_at: null, items: [], settings: {} }
    window.dispatchEvent(new CustomEvent('dataset:saved-as', {
      detail: { fromProjectId: null, libraryId, projectId: 905, name: 'Saved now' },
    }))
    dm._projectBusy = false
  })
  await expect.poll(() => shown(page, [-5])).toEqual([FRESH])
})

test('a run the program no longer knows is not called finished', async ({ page }) => {
  const run = await openWindowOn(page, [71, 72])
  await openWindow(page)
  await start(page, run)
  run.snap = { status: 'idle', active: false }
  await expect(page.locator('#toast-container')).toContainText('This Smart Tag run is no longer known')
  await expect(page.locator('#toast-container')).not.toContainText('Smart Tag finished')
  await expect(page.locator('#btn-smart-tag-run')).toBeEnabled()
  await expect(page.locator('#smart-tag-done')).toBeHidden()
})

test('pressing Run twice before the first press has begun starts one run', async ({ page }) => {
  const run = await openWindowOn(page, [71])
  await openWindow(page)
  await page.evaluate(() => {
    const win = window as any
    const ensure = win.ensureFeatureModel
    win.ensureFeatureModel = async (...args: unknown[]) => {
      await new Promise((resolve) => setTimeout(resolve, 700))
      return ensure(...args)
    }
  })
  await page.locator('#btn-smart-tag-run').click()
  await page.locator('#btn-smart-tag-run').click()
  await expect.poll(() => run.starts.length).toBe(1)
  await page.waitForTimeout(1500)
  expect(run.starts).toHaveLength(1)
  await expect(page.locator('#btn-smart-tag-cancel-job')).toBeVisible()
})

test('as many selected pictures as a folder has do not stand for that folder', async ({ page }) => {
  const run = await openWindowOn(page, [-5, -6, -7])
  await page.evaluate(() => {
    const dm = (window as any).DatasetMaker
    dm._folderScanToken = 'scan-1'
    dm._folderScanTotal = 2
    for (const id of [-5, -6]) dm.meta.set(id, { ...dm.meta.get(id), folder_scan_token: 'scan-1' })
    dm._queueSelection = new Set([-5, -7])
  })
  await openWindow(page)
  await start(page, run)
  expect(run.starts[0].image_paths).toEqual(['C:/own/5.png', 'C:/own/7.png'])
  expect(run.starts[0].dataset_scan_token || null).toBeNull()
})

test('a page can ask for some pictures of the training set, those from a folder too', async ({ page }) => {
  const run = await openWindowOn(page, [71, 72, -5, -6])
  await page.evaluate(() => (window as any).SmartTag.openScoped({ datasetIds: [72, -5] }))
  await expect(page.locator('#smart-tag-tagger-1 option')).toHaveCount(1)
  await expect(page.getByLabel('the 2 you asked for')).toBeChecked()
  await start(page, run)
  expect(run.starts[0]).toMatchObject({ image_ids: [72], image_paths: ['C:/own/5.png'] })
})
