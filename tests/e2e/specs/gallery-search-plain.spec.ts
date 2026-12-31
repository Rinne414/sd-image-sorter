import { expect, test, type Page } from '../fixtures/click-ledger'
import { cleanupImages, seedImages } from '../fixtures/seed-images'

/**
 * When, which shape and from which program, said in plain words.
 *
 * "昨天的女孩" and "last week cat" searched the prompts for 昨天 and "last week",
 * although the date, shape and generator filters were there under date:, aspect:
 * and generator:. modules/gallery-search-plain.js reads such words as those
 * filters; the line under the box shows what each one was read as.
 */

// A Friday.
const TODAY = '2026-12-25T10:00:00'

// An empty library has no search box: the pictures are this file's own, not what another one left behind.
const PREFIX = 'searchplain-'
const DIR = 'gallery-search-plain'
test.beforeAll(() => seedImages({ prefix: PREFIX, token: 'searchplaintoken', count: 2, dir: DIR }))
test.afterAll(() => cleanupImages(PREFIX, [DIR]))

async function open(page: Page) {
  await page.clock.setFixedTime(new Date(TODAY))
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.appReady)).toBe('1')
}

/** What a search is read as: "from..to" of the days, the other filters, and the words that are left. */
const readAll = (page: Page, queries: string[]) => page.evaluate((all) => all.map((query) => {
  const { scalars, generators, freeText } = (window as any).GallerySearchQuery.parse(query)
  const { dateFrom, dateTo, ...others } = scalars
  return [
    dateFrom || dateTo ? `${dateFrom ?? ''}..${dateTo ?? ''}` : '',
    [...Object.entries(others).map(([name, value]) => `${name}=${value}`), ...generators].join(' '),
    freeText.join(' '),
  ].join(' | ')
}), queries)

async function expectRead(page: Page, table: Record<string, string>) {
  const queries = Object.keys(table)
  const read = await readAll(page, queries)
  expect(Object.fromEntries(queries.map((query, at) => [query, read[at]]))).toEqual(table)
}

test('days, weeks and months said in plain words are dates', async ({ page }) => {
  await open(page)
  await expectRead(page, {
    '昨天的女孩': '2026-12-24..2026-12-24 |  | 女孩',
    '昨天生成的图': '2026-12-24..2026-12-24 |  | ',
    '我今天做的 猫': '2026-12-25..2026-12-25 |  | 猫',
    '前天': '2026-12-23..2026-12-23 |  | ',
    '大前天的图片': '2026-12-22..2026-12-22 |  | ',
    '这周的猫': '2026-12-21..2026-12-25 |  | 猫',
    '上周的猫': '2026-12-14..2026-12-20 |  | 猫',
    '上周三画的': '2026-12-16..2026-12-16 |  | ',
    '上个月 雨伞': '2026-11-01..2026-11-30 |  | 雨伞',
    '去年的图': '2025-01-01..2025-12-31 |  | ',
    '最近的图': '2026-12-19..2026-12-25 |  | ',
    '最近三天的女孩': '2026-12-23..2026-12-25 |  | 女孩',
    '近30天': '2026-11-26..2026-12-25 |  | ',
    '12月3日的雨': '2026-12-03..2026-12-03 |  | 雨',
    // Not yet this year: last year's.
    '12月30号': '2025-12-30..2025-12-30 |  | ',
    '12月1日到5日 猫': '2026-12-01..2026-12-05 |  | 猫',
    '11月的图': '2026-11-01..2026-11-30 |  | ',
    '2025年3月': '2025-03-01..2025-03-31 |  | ',
    '上周以来的猫': '2026-12-14.. |  | 猫',
    '昨天之前': '..2026-12-23 |  | ',
    'yesterday umbrella': '2026-12-24..2026-12-24 |  | umbrella',
    'pictures from last week with a cat': '2026-12-14..2026-12-20 |  | cat',
    'last 30 days, rain': '2026-11-26..2026-12-25 |  | rain',
    'umbrella since yesterday': '2026-12-24.. |  | umbrella',
    'before this month': '..2026-11-30 |  | ',
  })
})

test('the shape, the program and what is missing said in plain words are filters', async ({ page }) => {
  await open(page)
  await expectRead(page, {
    '横图': ' | aspectRatio=landscape | ',
    '竖图 女孩': ' | aspectRatio=portrait | 女孩',
    '横版壁纸': ' | aspectRatio=landscape | 壁纸',
    '方图': ' | aspectRatio=square | ',
    'cat, landscape orientation': ' | aspectRatio=landscape | cat',
    '用nai生成的女孩': ' | nai | 女孩',
    '昨天用 ComfyUI 做的猫': '2026-12-24..2026-12-24 | comfyui | 猫',
    'umbrella made with NovelAI': ' | nai | umbrella',
    '没打标签的图': ' | untagged=true | ',
  })
})

test('words that only look like it are searched as they are', async ({ page }) => {
  await open(page)
  await expectRead(page, {
    // Names, tags, quotes and other filters.
    '"昨天"': ' |  | 昨天',
    'today\'s hat': ' |  | today\'s hat',
    'portrait of a girl': ' |  | portrait of a girl',
    'landscape, mountain': ' |  | landscape, mountain',
    'folder:昨天': ' | folder=昨天 | ',
    'ComfyUI_00012': ' |  | ComfyUI_00012',
    'comfyui': ' |  | comfyui',
    'forge, fire': ' |  | forge, fire',
    '不是昨天的': ' |  | 不是昨天的',
    '前天使': ' |  | 前天使',
    '三月七': ' |  | 三月七',
    '12月的猫耳': '2026-12-01..2026-12-25 |  | 猫耳',
  })
})

test('the line under the box shows the day, and its x takes only that away', async ({ page }) => {
  await open(page)
  await page.evaluate(() => (window as any).I18n.setLang('en'))
  await page.evaluate(() => (window as any).App.switchView('gallery'))
  const box = page.locator('#gallery-search-input')
  await box.fill('last week umbrella')
  await box.press('Enter')
  const chips = page.locator('#gallery-search-preview .gsq-chip')
  await expect(chips.first()).toContainText('last week (2026-12-14..2026-12-20)')
  const dates = () => page.evaluate(() => { const { dateFrom, dateTo, search } = (window as any).App.AppState.filters; return [dateFrom, dateTo, search] })
  await expect.poll(dates).toEqual(['2026-12-14', '2026-12-20', 'umbrella'])
  await chips.first().locator('.gsq-chip-remove').click()
  await expect(box).toHaveValue('umbrella')
  await expect.poll(async () => (await dates())[2]).toBe('umbrella')
  expect((await dates()).slice(0, 2).some(Boolean)).toBe(false)
})
