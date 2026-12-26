import { expect, test, type Page } from '../fixtures/click-ledger'
import { cleanupImages, seedImages } from '../fixtures/seed-images'

/**
 * A seed keeps every digit on its way through the page.
 *
 * ComfyUI counts seeds up to 2**64 - 1. The page read them as JavaScript
 * numbers, which are exact only up to 2**53: 7243057331061027841 was shown and
 * copied as 7243057331061028000, which makes another picture, and searching for
 * the right number found nothing.
 */

// The search field stands over pictures only, and an earlier spec may have emptied the library.
test.beforeAll(() => seedImages({ prefix: 'exseed-', token: 'exseedtoken', count: 1, dir: 'exact-seeds' }))
test.afterAll(() => cleanupImages('exseed-', ['exact-seeds']))

const SEED = '7243057331061027841'

async function open(page: Page) {
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.appReady)).toBe('1')
}

test('large seeds are read digit by digit, everything else as before', async ({ page }) => {
  await open(page)
  const read = await page.evaluate((seed) => {
    const { parse } = (window as any).ExactJson
    return [
      parse(`{"seed":${seed},"noise_seed": ${seed} ,"steps":28,"cfg":6.5}`),
      parse('{"seed":314159,"list":[{"seed":-1},{"seed":9007199254740991}]}'),
      // Inside a text nothing is touched.
      parse(JSON.stringify({ text: `{"seed": ${seed}}`, other: 'a "seed": 12345678901234567890, b' })),
    ]
  }, SEED)
  expect(read).toEqual([
    { seed: SEED, noise_seed: SEED, steps: 28, cfg: 6.5 },
    { seed: 314159, list: [{ seed: -1 }, { seed: 9007199254740991 }] },
    { text: `{"seed": ${SEED}}`, other: 'a "seed": 12345678901234567890, b' },
  ])
})

test('the picture window shows the seed that is in the file', async ({ page }) => {
  await open(page)
  // As text: a JavaScript object could not hold this number.
  const metadata = JSON.stringify(`{"_parsed":{"generation_params":{"seed":${SEED},"steps":28}}}`)
  await page.route('**/api/images/4242', (route) => route.fulfill({
    contentType: 'application/json',
    body: `{"image":{"id":4242,"filename":"seed.png","path":"/tmp/seed.png","generator":"comfyui","prompt":"umbrella","width":64,"height":64,"metadata_json":${metadata}},"tags":[]}`,
  }))
  const seeds = await page.evaluate(async () => {
    const app = (window as any).App
    const { image } = await app.API.get('/api/images/4242')
    return (window as any).Gallery._extractParsedData(image).generation_params.seed
  })
  expect(String(seeds)).toBe(SEED)
})

test('the Reader fills its editor with the seed that is in the file', async ({ page }) => {
  await open(page)
  await page.route('**/api/parse-image', (route) => route.fulfill({
    contentType: 'application/json',
    body: `{"generator":"comfyui","prompt":"umbrella","negative_prompt":"","checkpoint":null,"loras":[],"width":64,"height":64,"metadata":{"_parsed":{"generation_params":{"seed":${SEED},"steps":28}}}}`,
  }))
  await page.evaluate(() => (window as any).App.switchView('reader'))
  await page.evaluate(async () => {
    const reader = (window as any).ImageReader
    await reader._handleFile(new File([new Uint8Array([137, 80, 78, 71])], 'seed.png', { type: 'image/png' }))
  })
  await expect(page.locator('#reader-edit-seed')).toHaveValue(SEED)
})

test('a search for a large seed asks for exactly that number', async ({ page }) => {
  await open(page)
  const asked: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname === '/api/images' && url.searchParams.has('seed')) asked.push(url.searchParams.get('seed')!)
  })
  await page.evaluate(() => (window as any).App.switchView('gallery'))
  const box = page.locator('#gallery-search-input')
  await box.fill(`seed:${SEED}`)
  await box.press('Enter')
  await expect.poll(() => asked.at(-1)).toBe(SEED)
  await expect(page.locator('#gallery-search-preview .gsq-chip').first()).toContainText(SEED)

  // Nothing has this seed: the library is not empty for that, and the field stays for the next search.
  await expect(page.locator('#gallery-empty-state')).toHaveClass(/empty-state-no-matches/)
  await expect(box).toBeVisible()
  await box.fill('seed:314159')
  await box.press('Enter')
  await expect.poll(() => asked.at(-1)).toBe('314159')

  // What sorting takes over from the Gallery is the same number.
  const carried = await page.evaluate((seed) => {
    const filters = { ...(window as any).FilterStore.createDefaultFilterState(), seed }
    return [(window as any).serializeAutoSepFilters?.(filters)?.seed, (window as any).serializeManualSortFilters?.(filters)?.seed]
  }, SEED)
  expect(carried).toEqual([SEED, SEED])
})

test('every filter there is counts as one when it finds nothing', async ({ page }) => {
  await open(page)
  const missed = await page.evaluate(() => {
    const own = window as any
    const before = own.App.AppState.filters
    const all = own.createDefaultFilterState()
    // How to list and to look, not what to look for; a collection has words of its own.
    const others = ['sortBy', 'limit', 'tagMode', 'promptMatchMode', 'scope', 'collectionId']
    const some = (field: string) => Array.isArray(all[field]) ? [all[field][0] ?? 'x'] : field === 'hasMetadata' ? false : 'x'
    const counts = (filters: object) => { own.App.AppState.filters = filters; return own._galleryHasActiveFilter() }
    try {
      return { bare: counts(all), missed: Object.keys(all).filter((field) => !others.includes(field) && !counts({ ...all, [field]: some(field) })) }
    } finally {
      own.App.AppState.filters = before
    }
  })
  expect(missed).toEqual({ bare: false, missed: [] })
})
