import { expect, test, type Page } from '../fixtures/click-ledger'
import {
  closestCards as cards,
  closestFiles as closest,
  closestReading as reading,
  closestTitle as title,
  isSelecting as selecting,
  makeWordLibrary,
  numbers,
  openWordLibrary,
  removeWordLibrary,
  searchFor as search,
  selectedIds as selected,
  type WordLibrary,
} from '../fixtures/word-library'

/**
 * The closest pictures under the Gallery's exact results.
 *
 * The search box finds what stands in a prompt as typed, so a sentence such as
 * 下雨天撑伞的女孩 found nothing. After the last exact result the Gallery now
 * shows the pictures that have its words, best first, and says how it read each
 * word. They are cards like any other, and those that match every word count as
 * results: the numbers above the grid and "select all" take them in.
 *
 * Real backend, a library of its own: 70 pictures, of which three show a girl
 * with an umbrella in the rain and two more only rain. The first ten are from
 * NovelAI, the others from ComfyUI.
 */

test.describe.configure({ mode: 'serial' })

const PREFIX = 'closest-'
const COUNT = 70
let library: WordLibrary | undefined

test.beforeAll(async ({ request }) => {
  library = await makeWordLibrary(request, {
    name: 'Closest pictures',
    prefix: PREFIX,
    dir: 'gallery-closest',
    count: COUNT,
    fromNovelAI: 10,
    tags: {
      '1girl': [...numbers(0, 3), ...numbers(6, COUNT - 1)],
      rain: [0, 1, 2, 4, 5],
      umbrella: [0, 1, 2],
      holding_umbrella: [0, 1, 2],
    },
  })
})

test.afterAll(({ request }) => removeWordLibrary(request, library))

const openGallery = (page: Page, lang: 'en' | 'zh-CN') => openWordLibrary(page, library!, lang)
const section = (page: Page) => page.locator('#gallery-closest')
const file = (n: number) => `${PREFIX}${String(n).padStart(2, '0')}.png`

test('a sentence no prompt holds shows the closest pictures and how each word was read', async ({ page }) => {
  await openGallery(page, 'zh-CN')
  await search(page, '下雨天撑伞的女孩 饕餮')

  // The first search reads the lists of names: some seconds on a busy computer.
  await expect(title(page)).toHaveText('3 张图片符合其余的词', { timeout: 15_000 })
  await expect(reading(page)).toContainText('撑伞 = holding umbrella / umbrella、女孩 = 1girl')
  await expect(reading(page)).toContainText('看不懂：饕餮')
  await expect(page.locator('#gallery-closest-some')).toHaveText('只符合其中一些词，最接近的在前')
  // The three with every word first, then those with fewer; as many as fit one page.
  await expect.poll(async () => (await closest(page)).slice(0, 3).sort()).toEqual([file(0), file(1), file(2)])
  expect(await closest(page)).toHaveLength(60)
  await expect(page.locator('#gallery-grid .gallery-item')).toHaveCount(0)
  await expect(page.locator('#gallery-empty-state')).toBeHidden()
  // The other way on stays beside the search box.
  await expect(page.locator('#gallery-search-by-meaning')).toBeVisible()

  await page.locator('#gallery-closest-more').click()
  await expect.poll(async () => (await closest(page)).length).toBe(COUNT)
  expect(new Set(await closest(page)).size).toBe(COUNT)
  await expect(page.locator('#gallery-closest-more')).toBeHidden()

  // Words nothing has: the plain card, no section.
  await search(page, 'zxqwv')
  await expect(page.locator('#gallery-empty-state h3').first()).toBeVisible()
  await expect(section(page)).toBeHidden()
})

test('another page and back again: the closest pictures stand where they were left', async ({ page }) => {
  await openGallery(page, 'zh-CN')
  await search(page, '下雨天撑伞的女孩 饕餮')
  await expect.poll(async () => (await closest(page)).length).toBe(60)
  const place = () => page.evaluate(() => Math.round(window.scrollY))
  await page.evaluate(() => window.scrollTo({ top: 700, behavior: 'instant' }))
  await expect.poll(place).toBe(700)

  await page.evaluate("switchView('reader')")
  await expect(section(page)).toBeHidden()
  await page.evaluate("switchView('gallery')")

  await expect(section(page)).toBeVisible()
  await expect.poll(async () => Math.abs(await place() - 700)).toBeLessThanOrEqual(8)
  // Past the last of the steps that bring a page to its top.
  await page.waitForTimeout(900)
  expect(Math.abs(await place() - 700)).toBeLessThanOrEqual(8)
})

test('a search nothing comes close to says which word is not there', async ({ page }) => {
  await openGallery(page, 'zh-CN')
  const card = page.locator('#gallery-empty-state')
  const inCard = page.locator('#gallery-empty-reading')
  await search(page, '饕餮')
  await expect(card).toBeVisible()
  await expect(section(page)).toBeHidden()
  await expect(inCard).toHaveText('看不懂：饕餮')
  await search(page, 'zxqwv')
  await expect(inCard).toHaveText('标签和提示词里都没有：zxqwv')
  await page.evaluate(() => (window as any).I18n.setLang('en'))
  await expect(inCard).toHaveText('In no tag or prompt: zxqwv')
  await expect(card.locator('h3').first()).toHaveText('No images match your filters')

  // Another reason for an empty page has nothing to do with the words of before.
  await page.evaluate(() => {
    const { App } = window as any
    App.updateFilters((filters: { search: string; minWidth: number }) => { filters.search = ''; filters.minWidth = 9000 })
    App.updateFilterSummary()
    return App.loadImages()
  })
  await expect(card).toBeVisible()
  await expect(inCard).toBeHidden()
})

test('a Chinese word after tag: offers the tags the library has', async ({ page }) => {
  await openGallery(page, 'zh-CN')
  const box = page.locator('#gallery-search-input')
  await box.fill('tag:伞')
  const offered = page.locator('#gallery-search-suggest > *')
  await expect(offered.first()).toContainText('umbrella')
  await expect(offered).toHaveCount(2)
  await box.press('Enter')
  await expect(box).toHaveValue('tag:umbrella ')
  await expect(page.locator('#gallery-grid .gallery-item')).toHaveCount(3)
  // The chip under the box says it; no message comes on top of that.
  await expect(page.locator('.toast')).toHaveCount(0)
})

test('a word the library only has something close to is not called a match', async ({ page }) => {
  await openGallery(page, 'zh-CN')
  // No picture has a red one; three have an umbrella.
  await search(page, '红色雨伞')
  await expect(title(page)).toHaveText('没有图片符合“红色雨伞”，这些最接近')
  await expect(reading(page)).toHaveText('标签和提示词里都没有：红色雨伞（最接近的是 umbrella）')
  expect((await closest(page)).sort()).toEqual([file(0), file(1), file(2)])
  await expect(page.locator('#image-count')).toContainText('0')

  // One slip of the keys, beside a word that is there.
  await page.evaluate(() => (window as any).I18n.setLang('en'))
  await search(page, 'rain umbrela')
  await expect(title(page)).toHaveText('No picture matches every word. These come closest')
  await expect(reading(page)).toHaveText('Read as: rainIn no tag or prompt: umbrela (closest: umbrella)')
  expect((await closest(page)).slice(0, 3).sort()).toEqual([file(0), file(1), file(2)])

  // What must not be there is taken away all the same, and the line says what that was.
  await search(page, 'rain without umbrela')
  await expect(title(page)).toHaveText('2 pictures match every word')
  await expect(reading(page)).toHaveText('Read as: rainWithout: umbrela = umbrella')
})

test('what must not be there is not there, and a word no picture has is named', async ({ page }) => {
  await openGallery(page, 'en')
  await search(page, 'rain without umbrella')
  await expect(title(page)).toHaveText('2 pictures match every word')
  await expect(reading(page)).toHaveText('Read as: rainWithout: umbrella')
  expect((await closest(page)).sort()).toEqual([file(4), file(5)])

  // Without something that nobody understands: no picture is called right for it.
  await search(page, 'rain without 饕餮')
  await expect(title(page)).toHaveText('5 pictures match all the other words')
  await expect(reading(page)).toHaveText('Read as: rainNot understood: 饕餮')
  await search(page, 'without 饕餮')
  await expect(section(page)).toBeHidden()
  await expect(page.locator('#gallery-empty-reading')).toHaveText('Not understood: 饕餮')

  // One of two things is enough, and the line says so.
  await search(page, 'umbrella or rain')
  await expect(title(page)).toHaveText('5 pictures match your search')
  await expect(reading(page)).toHaveText('Read as: umbrella or rain')
  await search(page, 'girl, umbrella or rain')
  await expect(title(page)).toHaveText('3 pictures match your search')
  await expect(reading(page)).toHaveText('Read as: girl = 1girl, umbrella or rain')

  // Two words that are one name stay together, and one read as itself is not said twice.
  await search(page, 'girl holding umbrella carousel')
  await expect(title(page)).toHaveText('3 pictures match all the other words')
  await expect(reading(page)).toHaveText('Read as: girl = 1girl, holding umbrellaIn no tag or prompt: carousel')
})

test('pictures that match every word count as results: the numbers, the source tabs and select all', async ({ page }) => {
  await openGallery(page, 'en')
  await search(page, 'girl umbrella rain')
  await expect(title(page)).toHaveText('3 pictures match every word')
  await expect(page.locator('#image-count')).toContainText(`3 of ${COUNT}`)
  await expect(page.locator('#count-all')).toHaveText('3')
  await expect(page.locator('#count-nai')).toHaveText('3')
  await expect(page.locator('#count-comfyui')).toHaveText('0')

  await page.locator('#btn-toggle-select').click()
  await expect(page.locator('#btn-select-all')).toBeEnabled()
  await page.keyboard.press('Control+a')
  await expect.poll(async () => (await selected(page)).length).toBe(3)
  await expect(page.locator('#gallery-closest .gallery-item.selected')).toHaveCount(3)
  await page.locator('#btn-invert-selection-filtered').click()
  await expect.poll(async () => (await selected(page)).length).toBe(0)

  // The tab of another source has none of them, and the numbers stay the same.
  await page.locator('.gen-tab[data-gen="comfyui"]').click()
  await expect(title(page)).toHaveText('No picture matches every word. These come closest')
  await expect(page.locator('#count-nai')).toHaveText('3')
  await expect(page.locator('#btn-select-all')).toBeDisabled()
})

test('they open as one set that is ready to work with, and closing it goes back to the search', async ({ page }) => {
  await openGallery(page, 'en')
  await search(page, 'girl umbrella rain')
  await page.locator('#gallery-closest-open').click()

  await expect(page.locator('#gallery-grid .gallery-item')).toHaveCount(3)
  await expect(page.locator('#gallery-pin-banner-title')).toHaveText('3 for “girl umbrella rain”')
  await expect(page.locator('#gallery-search-input')).toHaveValue('')
  await expect(section(page)).toBeHidden()
  expect(await selecting(page)).toBe(true)
  await expect(page.locator('#selection-count')).toContainText('3')
  await expect(page.locator('#btn-select-all')).toBeEnabled()

  await page.locator('#gallery-pin-banner-clear').click()
  await expect(page.locator('#gallery-search-input')).toHaveValue('girl umbrella rain')
  await expect(title(page)).toHaveText('3 pictures match every word')
  expect(await selecting(page)).toBe(false)
})

test('selecting: pictures with only some of the words join by hand, and none stays selected unseen', async ({ page }) => {
  await openGallery(page, 'en')
  // "frame 50" stands in one prompt; every other prompt has only the first word.
  await search(page, 'frame 50')
  await expect(title(page)).toHaveText('These pictures come close too')
  await expect.poll(async () => (await closest(page)).length).toBe(60)

  await page.locator('#btn-toggle-select').click()
  await page.keyboard.press('Control+a')
  await expect(page.locator('#selection-count')).toContainText('1')
  const first = cards(page).first()
  await expect(first).not.toHaveClass(/\bselected\b/)

  await first.click()
  await expect(page.locator('#selection-count')).toContainText('2')
  await expect(first).toHaveClass(/\bselected\b/)
  const id = Number(await first.getAttribute('data-id'))
  expect(await selected(page)).toContain(id)

  // Read again in place, the picture is still there and still selected.
  await page.evaluate(() => (window as any).App.loadImages(false, { keepPosition: true }))
  await expect(cards(page).first()).toHaveClass(/\bselected\b/)
  expect(await selected(page)).toHaveLength(2)

  // Another search takes both off the page, so they leave the selection too.
  await search(page, 'zxqwv')
  await expect(page.locator('#gallery-empty-state h3').first()).toBeVisible()
  await expect.poll(async () => (await selected(page)).length).toBe(0)
})

test('a slow answer says what it is doing, and a failed one says why and can be tried again', async ({ page }) => {
  await openGallery(page, 'en')
  let answer: 'later' | 'never' = 'later'
  await page.route('**/api/images/closest', async (route) => {
    if (answer === 'never') {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ detail: 'the disk is asleep' }) })
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })
  await search(page, 'girl umbrella rain')
  await expect(title(page)).toHaveText('Looking for the closest pictures…')
  await expect(title(page)).toBeVisible()
  await expect(title(page)).toHaveText('3 pictures match every word')

  answer = 'never'
  await search(page, 'girl rain')
  // Not the card that says nothing was found: nobody knows.
  await expect(title(page)).toHaveText('No exact match, and the closest pictures could not be looked up')
  await expect(reading(page)).toContainText('the disk is asleep')
  await expect(page.locator('#gallery-empty-state')).toBeHidden()

  answer = 'later'
  await page.locator('#gallery-closest-retry').click()
  await expect(title(page)).toHaveText('3 pictures match every word')
  await expect(page.locator('#gallery-closest-retry')).toBeHidden()

  // The program itself stops answering in between: a sentence, and the pictures as soon as it is back.
  let isAway = true
  await page.unroute('**/api/images/closest')
  await page.route(/\/api\/(images\/closest|updates\/boot-id)/, (route) => (isAway ? route.abort('connectionrefused') : route.continue()))
  await search(page, 'girl umbrella')
  await expect(title(page)).toHaveText('No exact match, and the closest pictures could not be looked up')
  await expect(reading(page)).toHaveText('The program is not answering')
  await page.evaluate(() => (window as any).I18n.setLang('zh-CN'))
  await expect(reading(page)).toHaveText('程序没有响应')
  isAway = false
  await expect(title(page)).toHaveText('3 张图片每个词都符合', { timeout: 15_000 })
})

test('a sentence can be read while it is typed, and a very long word does not push the page wide', async ({ page }) => {
  await openGallery(page, 'en')
  const field = page.locator('#gallery-search-input')
  const width = () => field.evaluate((element) => Math.round(element.getBoundingClientRect().width))
  await field.click()
  const narrow = await width()
  await field.pressSequentially('girl umbrella rain in the garden')
  expect(await width()).toBeGreaterThan(narrow + 100)
  await field.blur()
  await expect.poll(width).toBe(narrow)

  await search(page, `girl ${'qwertzuiop'.repeat(14)}`)
  await expect(reading(page)).toContainText('In no tag or prompt: qwertz')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  const right = async (selector: string) => {
    const box = await page.locator(selector).boundingBox()
    return box!.x + box!.width
  }
  expect(await right('#gallery-closest-open')).toBeLessThanOrEqual(await right('.gallery-closest-head') + 1)
  // The chip above it is cut with "…", never through its remove button.
  expect(await right('.gsq-chip-free .gsq-chip-remove')).toBeLessThanOrEqual(await right('.gsq-chip-free'))
})

test('the big preview and the arrow keys walk through the closest pictures in their order', async ({ page }) => {
  await openGallery(page, 'en')
  await search(page, 'girl umbrella rain')
  await expect.poll(async () => (await closest(page)).length).toBe(60)
  // A word read as itself is listed as typed: "umbrella = umbrella" says nothing.
  await expect(reading(page)).toHaveText('Read as: girl = 1girl, umbrella, rain')
  const ids: number[] = await page.evaluate(() => (window as any).GalleryClosest.pictures().map((p: { id: number }) => p.id))
  const opened = () => page.evaluate(() => (window as any).Gallery._currentPreviewId)

  await cards(page).nth(1).click()
  await expect.poll(opened).toBe(ids[1])
  await page.keyboard.press('ArrowRight')
  await expect.poll(opened).toBe(ids[2])
  // From the last picture with every word to the first with some of them.
  await page.keyboard.press('ArrowRight')
  await expect.poll(opened).toBe(ids[3])
  // The last one on the page is not the last one there is.
  await page.evaluate((id) => (window as any).Gallery.openPreview(id), ids[59])
  await expect.poll(opened).toBe(ids[59])
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await closest(page)).length).toBeGreaterThan(60)
  await expect.poll(opened).toBe(await page.evaluate(() => (window as any).GalleryClosest.pictures()[60].id))
  await page.keyboard.press('Escape')

  await cards(page).nth(2).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator(`#gallery-closest .gallery-item[data-id="${ids[3]}"]`)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(page.locator(`#gallery-closest .gallery-item[data-id="${ids[0]}"]`)).toBeFocused()
})

test('the closest pictures line up with the results above in every layout and size', async ({ page }) => {
  await openGallery(page, 'en')
  await search(page, 'frame 5')
  await expect(cards(page).first()).toBeVisible()
  for (const [width, height] of [[1366, 768], [1920, 1080], [2560, 1440]] as const) {
    await page.setViewportSize({ width, height })
    for (const layout of ['large', 'waterfall', 'grid']) {
      await page.locator(`.view-btn[data-size="${layout}"]`).click()
      await expect.poll(() => page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect()
        const above = box('#gallery-grid .gallery-item')
        const below = box('.gallery-closest-grid:not([hidden]) .gallery-item')
        const boxes = [...document.querySelectorAll('.gallery-closest-grid .gallery-item')].map((card) => card.getBoundingClientRect())
        return {
          left: Math.abs((above?.left ?? -99) - (below?.left ?? 99)) <= 1,
          width: Math.abs((above?.width ?? -99) - (below?.width ?? 99)) <= 1,
          overlap: boxes.some((a, i) => boxes.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)),
          sideways: document.documentElement.scrollWidth > window.innerWidth,
        }
      }), `${layout} at ${width}`).toEqual({ left: true, width: true, overlap: false, sideways: false })
    }
  }
})
