import { expect, test, type Page } from '../fixtures/click-ledger'
import {
  closestReading as reading,
  closestTitle as title,
  makeWordLibrary,
  numbers,
  openWordLibrary,
  removeWordLibrary,
  searchFor as search,
  type WordLibrary,
} from '../fixtures/word-library'

// A request may still be on its way when a test ends.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

/**
 * The one line about the optional model that looks at the pictures: the offer
 * when the words alone found little, and how far it is while it looks.
 *
 * Real backend and a library of its own. What the model does is played by
 * the test: its three files are 658 MB, so only the `looking` part of the
 * answer is written over; the ranking itself is the program's.
 */

test.describe.configure({ mode: 'serial' })

const PREFIX = 'sight-'
let library: WordLibrary | undefined

test.beforeAll(async ({ request }) => {
  library = await makeWordLibrary(request, {
    name: 'Looked at',
    prefix: PREFIX,
    dir: 'gallery-sight',
    count: 12,
    tags: { '1girl': numbers(0, 11), umbrella: [0, 1, 2] },
  })
})

test.afterAll(({ request }) => removeWordLibrary(request, library))

type Looking = { installed: boolean; waiting: number; state: string; took_part: boolean }
const MISSING: Looking = { installed: false, waiting: 0, state: 'idle', took_part: false }

/** Plays the model: `now` is what every answer says about it from then on. */
async function playModel(page: Page, now: Looking) {
  const model = { now, searches: 0, told: [] as string[] }
  await page.route('**/api/images/closest', async (route) => {
    const response = await route.fetch()
    model.searches += 1
    await route.fulfill({ response, json: { ...(await response.json()), looking: { download_mb: 658, ...model.now } } })
  })
  await page.route('**/api/images/closest/looking**', async (route) => {
    const what = new URL(route.request().url()).pathname.split('/').pop() as string
    if (what === 'pause') model.now = { ...model.now, state: 'paused' }
    if (what === 'resume') model.now = { ...model.now, state: 'running' }
    if (what !== 'looking') model.told.push(what)
    await route.fulfill({ json: { download_mb: 658, ...model.now } })
  })
  return model
}

const line = (page: Page) => page.locator('#gallery-sight')
const button = (page: Page) => page.locator('#gallery-sight-btn')

test('a search that found little offers the model, one that found everything does not', async ({ page }) => {
  const model = await playModel(page, MISSING)
  await openWordLibrary(page, library!, 'en')

  await search(page, 'umbrella girl')
  await expect(title(page)).toHaveText('3 pictures match every word')
  await expect(line(page)).toBeHidden()

  await search(page, 'umbrella castle')
  await expect(line(page)).toContainText('Only tags and prompts were searched. A model (658 MB) can also look at the pictures themselves.')
  await expect(page.locator('.gallery-closest-head #gallery-sight')).toHaveCount(1)

  // Nothing at all came close: the offer stands in the card.
  await search(page, 'castle')
  await expect(page.locator('#gallery-empty-state')).toBeVisible()
  await expect(page.locator('#gallery-empty-state #gallery-sight')).toBeVisible()

  await page.evaluate(() => {
    ;(window as any).ensureFeatureModel = async (id: string, spec: { sizeHint: string }) => {
      ;(window as any).__asked = [id, spec.sizeHint]
      return { ok: true }
    }
  })
  model.now = { installed: true, waiting: 12, state: 'running', took_part: false }
  const before = model.searches
  await button(page).click()
  await expect(line(page)).toContainText('Looking at your pictures too: 12 to go.')
  expect(model.searches).toBe(before + 1)
  expect(await page.evaluate(() => (window as any).__asked)).toEqual(['siglip2', '658 MB'])
})

test('while it looks the line counts down, can be paused, and the search is asked again at the end', async ({ page }) => {
  const model = await playModel(page, { installed: true, waiting: 12, state: 'running', took_part: true })
  await openWordLibrary(page, library!, 'zh-CN')
  await search(page, '伞 城堡')
  await expect(line(page)).toContainText('正在逐张看图，还剩 12 张。')
  // A word in no tag was looked for in the pictures all the same.
  await expect(reading(page)).toContainText('标签和提示词里都没有：城堡')

  model.now = { ...model.now, waiting: 5 }
  await expect(line(page)).toContainText('还剩 5 张', { timeout: 10_000 })

  await button(page).click()
  await expect(line(page)).toContainText('逐张看图已暂停，还剩 5 张。')
  await button(page).click()
  await expect(line(page)).toContainText('正在逐张看图，还剩 5 张。')
  expect(model.told).toEqual(['pause', 'resume'])

  model.now = { ...model.now, state: 'waiting' }
  await expect(line(page)).toContainText('等其他任务完成后继续', { timeout: 10_000 })

  const before = model.searches
  model.now = { ...model.now, waiting: 0, state: 'idle' }
  await expect(line(page)).toBeHidden({ timeout: 10_000 })
  expect(model.searches).toBe(before + 1)
})

test('pictures that were only looked at are called a guess, once', async ({ page }) => {
  await openWordLibrary(page, library!, 'en')
  // What the model answers for a word that stands nowhere: a few pictures, none with the word.
  await page.route('**/api/images/closest', async (route) => {
    const asked = route.request().postDataJSON()
    const some = await (await route.fetch({ postData: { ...asked, words: 'umbrella castle' } })).json()
    const own = await (await route.fetch()).json()
    const looking = { download_mb: 658, installed: true, waiting: 0, state: 'idle', took_part: true }
    await route.fulfill({ json: { ...some, complete: 0, words: own.words, looking } })
  })
  await search(page, 'castle')
  await expect(title(page)).toHaveText('No tag or prompt says “castle”. These are guesses from how the pictures look and may be wrong')
  await expect(reading(page)).toBeHidden()
})

test('a model that failed says so and can be tried again', async ({ page }) => {
  const model = await playModel(page, { installed: true, waiting: 12, state: 'stopped', took_part: false })
  await openWordLibrary(page, library!, 'en')
  await search(page, 'umbrella castle')
  await expect(line(page)).toContainText('Looking at your pictures stopped with an error: 12 to go.')
  await button(page).click()
  await expect(line(page)).toContainText('Looking at your pictures too: 12 to go.')
  expect(model.told).toEqual(['resume'])
})
