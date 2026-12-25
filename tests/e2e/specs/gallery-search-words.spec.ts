import { expect, test, type Page } from '@playwright/test'

/**
 * A Chinese or Japanese word typed into the Gallery search found nothing:
 * prompts and captions are in English. A word the bundled tag-name table knows
 * as a whole name is now read as its tag, and the "read as" chip says so.
 */

const MOCK_IMAGE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#789"/></svg>'

async function mockGallery(page: Page): Promise<{ queries: () => URLSearchParams[]; asked: () => string[][] }> {
  const queries: URLSearchParams[] = []
  const asked: string[][] = []
  const images = Array.from({ length: 6 }, (_, index) => ({
    id: 4001 + index, filename: `words-${index + 1}.png`, path: `/mock/words-${index + 1}.png`, prompt: 'mock',
  }))
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, async (route) => {
    await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MOCK_IMAGE_SVG })
  })
  await page.route('**/api/images**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname !== '/api/images') {
      await route.continue()
      return
    }
    queries.push(url.searchParams)
    await route.fulfill({ json: { images, total: images.length, has_more: false, next_cursor: null } }).catch(() => {})
  })
  await page.route('**/api/images/missing-summary**', async (route) => {
    await route.fulfill({ json: { total: 0, clearable_total: 0, groups: [] } })
  })
  // 猫耳: a tag this library has; 泳装: a known name with no pictures here; anything else: unknown.
  await page.route('**/api/tags/words**', async (route) => {
    const words = new URL(route.request().url()).searchParams.getAll('q')
    asked.push(words)
    const table: Record<string, { tag: string; pictures: number }> = {
      猫耳: { tag: 'cat_ears', pictures: 12 },
      泳装: { tag: 'swimsuit', pictures: 0 },
      黄眼: { tag: 'yellow_eyes', pictures: 7 },
    }
    await route.fulfill({ json: { words: Object.fromEntries(words.filter((word) => table[word]).map((word) => [word, table[word]])) } })
  })
  return { queries: () => [...queries], asked: () => [...asked] }
}

test('a tag typed by its Chinese name is that tag, also when it must not be there', async ({ page }) => {
  const gallery = await mockGallery(page)
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  const input = page.locator('#gallery-search-input')
  await input.fill('tag:猫耳 -tag:猫耳 tag:没有的')
  await expect(page.locator('#gallery-search-preview')).toContainText('cat_ears (猫耳)')
  await input.press('Enter')
  const filters = () => page.evaluate(() => {
    const { tags, excludeTags } = (window as any).App.AppState.filters
    return { tags, excludeTags }
  })
  // A name nobody knows stays as it was typed.
  await expect.poll(filters).toEqual({ tags: ['cat_ears', '没有的'], excludeTags: ['cat_ears'] })
  await expect.poll(() => gallery.queries().at(-1)?.get('tags')).toBe('cat_ears,没有的')
})

test('a search that stands for minutes still knows which filters its words made', async ({ page }) => {
  await mockGallery(page)
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  const input = page.locator('#gallery-search-input')
  await input.fill('猫耳 tag:黄眼')
  await input.press('Enter')
  await expect.poll(() => page.evaluate(() => (window as any).App.AppState.filters.tags)).toEqual(expect.arrayContaining(['cat_ears', 'yellow_eyes']))
  const asWords = () => page.evaluate(() => {
    const asked = (window as any).GalleryToolbar.wordsAndOtherFilters()
    return { words: asked?.words, tags: asked?.filters.tags }
  })
  expect(await asWords()).toEqual({ words: '猫耳', tags: ['yellow_eyes'] })
  // The table is asked again for a new search only; what stands on the page was read long ago.
  await page.clock.setFixedTime(Date.now() + 5 * 60 * 1000)
  expect(await asWords()).toEqual({ words: '猫耳', tags: ['yellow_eyes'] })
})

test('while the words are still being looked up, the page says that it is searching', async ({ page }) => {
  await mockGallery(page)
  let answer = () => {}
  const held = new Promise<void>((resolve) => { answer = resolve })
  await page.route('**/api/tags/words**', async (route) => { await held; await route.fallback() })
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  await page.locator('#gallery-search-input').fill('猫耳')
  await page.locator('#gallery-search-input').press('Enter')
  const said = page.locator('#gallery-search-preview [role="status"]')
  await expect(said).toHaveText('Searching…')
  // The pictures of before stand back: they are not the answer.
  await expect(page.locator('#gallery-grid')).toHaveCSS('opacity', '0.35')
  answer()
  await expect(said).toHaveCount(0)
  await expect(page.locator('#gallery-grid')).toHaveCSS('opacity', '1')
})

test('a Chinese tag name is searched as its tag, and the chip shows what it was read as', async ({ page }) => {
  const gallery = await mockGallery(page)
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  const input = page.locator('#gallery-search-input')

  // Going into the box asks once without words: the server loads its word lists meanwhile.
  await input.focus()
  await expect.poll(() => gallery.asked()).toEqual([[]])
  await input.blur()
  await input.focus()

  // While typing: the chip already names the tag.
  await input.fill('猫耳 silver')
  await expect(page.locator('#gallery-search-preview .gsq-chip').first()).toContainText('cat_ears (猫耳)')

  await input.press('Enter')
  await expect.poll(() => page.evaluate(() => (window as any).App.AppState.filters.tags)).toEqual(['cat_ears'])
  // The English word beside it stays free text.
  expect(await page.evaluate(() => (window as any).App.AppState.filters.search)).toBe('silver')
  await expect.poll(() => gallery.queries().at(-1)?.get('tags')).toBe('cat_ears')
  expect(gallery.queries().at(-1)?.get('search')).toBe('silver')
  // One question for the word, asked once: English words are never sent.
  expect(gallery.asked()).toEqual([[], ['猫耳']])

  // A known name the library has no pictures of is searched as the tag's English words.
  await input.fill('泳装')
  await input.press('Enter')
  await expect.poll(() => page.evaluate(() => (window as any).App.AppState.filters.search)).toBe('swimsuit')
  expect(await page.evaluate(() => (window as any).App.AppState.filters.tags)).toEqual([])

  // An unknown word is left exactly as typed.
  await input.fill('不认识的词')
  await input.press('Enter')
  await expect.poll(() => page.evaluate(() => (window as any).App.AppState.filters.search)).toBe('不认识的词')

  // Clearing the box removes the tag it added.
  await input.fill('猫耳')
  await input.press('Enter')
  await expect.poll(() => page.evaluate(() => (window as any).App.AppState.filters.tags)).toEqual(['cat_ears'])
  await input.fill('')
  await input.press('Enter')
  await expect.poll(() => page.evaluate(() => (window as any).App.AppState.filters.tags)).toEqual([])
})

for (const typed of ['猫耳, 黄眼', '猫耳，黄眼', '猫耳、黄眼,']) {
  test(`a comma stands between two words, it is no part of them: ${typed}`, async ({ page }) => {
    const gallery = await mockGallery(page)
    await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
    await page.goto('/')
    await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
    const input = page.locator('#gallery-search-input')
    await input.fill(typed)
    await input.press('Enter')
    const filters = () => page.evaluate(() => {
      const { tags, search } = (window as any).App.AppState.filters
      return { tags, search }
    })
    await expect.poll(filters).toEqual({ tags: ['cat_ears', 'yellow_eyes'], search: '' })
    await expect.poll(() => gallery.queries().at(-1)?.get('tags')).toBe('cat_ears,yellow_eyes')

    // Each word has its own x, and the other one stays.
    const chips = page.locator('#gallery-search-preview .gsq-chip')
    await expect(chips).toHaveCount(2)
    await chips.filter({ hasText: 'yellow_eyes' }).locator('.gsq-chip-remove').click()
    await expect.poll(filters).toEqual({ tags: ['cat_ears'], search: '' })
    await expect(input).toHaveValue(/^猫耳/)
  })
}

test('a second question that gets no answer leaves the words what they were', async ({ page }) => {
  await mockGallery(page)
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  const read = () => page.evaluate(async () => {
    const words = (window as any).GallerySearchWords
    const typed = { freeText: ['猫耳'], tags: [], excludeTags: [], parts: [] }
    await words.resolve(typed)
    return words.apply(typed).tags
  })
  expect(await read()).toEqual(['cat_ears'])
  await page.clock.setFixedTime(Date.now() + 5 * 60 * 1000)
  await page.route('**/api/tags/words**', (route) => route.fulfill({ status: 500, json: { error: 'no' } }))
  expect(await read()).toEqual(['cat_ears'])
})

test('a filter that only leaves something out is named, with a minus as in the search field', async ({ page }) => {
  await mockGallery(page)
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  const says = (filters: object) => page.evaluate((given) => {
    const w = window as any
    const { tags, ratings } = w.formatFilterSummary({ ...w.createDefaultFilterState(), ...given })
    return { tags, ratings }
  }, filters)
  expect(await says({ excludeTags: ['rain'], excludeRatings: ['explicit'] })).toEqual({ tags: '-rain', ratings: '-Explicit' })
  expect(await says({ tags: ['umbrella'], excludeTags: ['rain'] })).toEqual({ tags: 'umbrella, -rain', ratings: 'All' })
  expect(await says({ excludeTags: ['rain', 'snow', 'fog'] })).toEqual({ tags: '3 left out', ratings: 'All' })
})

test('a comma list with a word nobody knows keeps that word as text', async ({ page }) => {
  await mockGallery(page)
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  const input = page.locator('#gallery-search-input')
  await input.fill('猫耳，不认识的词')
  await input.press('Enter')
  const filters = () => page.evaluate(() => {
    const { tags, search } = (window as any).App.AppState.filters
    return { tags, search }
  })
  await expect.poll(filters).toEqual({ tags: ['cat_ears'], search: '不认识的词' })
  await input.fill('天气，下雨')
  await input.press('Enter')
  await expect.poll(filters).toEqual({ tags: [], search: '天气，下雨' })
})

test('beside a tag typed as tag:NAME the closest pictures are looked for among the pictures with that tag', async ({ page }) => {
  await mockGallery(page)
  const asked: any[] = []
  await page.route('**/api/images/closest', async (route) => {
    asked.push(route.request().postDataJSON())
    await route.fulfill({ json: { images: [], complete: 0, words: [] } })
  })
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  const input = page.locator('#gallery-search-input')
  await input.fill('tag:猫耳 黄眼')
  await input.press('Enter')
  await expect.poll(() => asked.at(-1)?.words).toBe('黄眼')
  expect(asked.at(-1).filters.tags).toEqual(['cat_ears'])
})
