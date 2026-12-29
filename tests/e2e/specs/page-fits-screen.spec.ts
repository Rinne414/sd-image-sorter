import { expect, test, type Page } from '../fixtures/click-ledger'
import { cleanupImages, seedImages } from '../fixtures/seed-images'

/**
 * A page ends where the screen ends, unless something is further down.
 *
 * Nearly every page could be scrolled into nothing: 56 px on a laptop (the bar
 * at the top was counted twice) and 466 px at 2560, where the whole page is
 * scaled up and 100vh came out as 1.3 screens. The Gallery had the opposite
 * fault: with few pictures its panel ended in the middle of the screen, a line
 * across the page.
 *
 * Both looks, every page, at the three desktop sizes.
 */

test.describe.configure({ mode: 'serial' })
test.setTimeout(240_000)

const PREFIX = 'fits-'
const DIR = 'page-fits-screen'
const SIZES = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
] as const

test.beforeAll(() => seedImages({ prefix: PREFIX, token: 'fitstoken', count: 3, dir: DIR }))
test.afterAll(() => cleanupImages(PREFIX, [DIR]))

async function open(page: Page, look: 'today' | 'pro', size: (typeof SIZES)[number]) {
  await page.setViewportSize(size)
  await page.addInitScript((name) => {
    localStorage.setItem('aurora-entry-skip', '1')
    if (name === 'pro') localStorage.setItem('sd-look', 'pro')
  }, look)
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
}

/** What may follow the lowest thing: the rest of its frame and the page's own edge. */
const EDGE = 64

/** How tall the page is, how tall the screen, and where the lowest thing on the page ends. */
const heights = (page: Page, view: string) => page.evaluate((name) => {
  const shown = document.getElementById(`view-${name}`)!
  let lowest = 0
  for (const node of shown.querySelectorAll('button, input, select, textarea, img, canvas, p, span, h1, h2, h3, h4, label, a, li, td')) {
    const style = getComputedStyle(node)
    if (style.position === 'fixed' || style.visibility === 'hidden' || !(node as HTMLElement).checkVisibility()) continue
    const box = node.getBoundingClientRect()
    if (box.width && box.height) lowest = Math.max(lowest, box.bottom + window.scrollY)
  }
  const scale = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale-current')) || 1
  return { page: document.documentElement.scrollHeight, screen: window.innerHeight, lowest: Math.round(lowest), scale }
}, view)

for (const look of ['today', 'pro'] as const) {
  for (const size of SIZES) {
    test(`no page scrolls into nothing (${look}, ${size.width}x${size.height})`, async ({ page }) => {
      await open(page, look, size)
      // Few pictures: of a long list only the rows in sight are drawn, and nothing could be said about its end.
      await page.evaluate(() => (window as any).GalleryToolbar.search('fitstoken'))
      await expect(page.locator('#gallery-grid .gallery-item')).toHaveCount(3)
      const views = await page.evaluate(() => [...document.querySelectorAll('.view[id^="view-"]')].map((node) => node.id.slice(5)))
      expect(views.length).toBeGreaterThan(9)
      const empty: string[] = []
      for (const view of views) {
        await page.evaluate((name) => (window as any).App.switchView(name), view)
        await expect(page.locator(`#view-${view}`)).toBeVisible()
        await page.waitForTimeout(250)
        const found = await heights(page, view)
        if (found.page > Math.max(found.screen, found.lowest + EDGE * found.scale) + 1) empty.push(`${view}: ${JSON.stringify(found)}`)
      }
      expect(empty).toEqual([])
    })
  }

  test(`Read Image with a picture in it ends with the screen (${look})`, async ({ page }) => {
    // Two columns with a guessed height each: 14 px too much below the pro look's title.
    const words = Array.from({ length: 400 }, (_, n) => `word number ${n}`).join(', ')
    await page.route('**/api/parse-image*', (route) => route.fulfill({
      json: { generator: 'webui', width: 64, height: 64, prompt: words, negative_prompt: words, metadata: {}, loras: [] },
    }))
    for (const size of SIZES) {
      await open(page, look, size)
      await page.evaluate(() => (window as any).App.switchView('reader'))
      await page.locator('#view-reader input[type="file"]').first().setInputFiles({
        name: 'read-me.png', mimeType: 'image/png',
        buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
      })
      await expect(page.locator('.reader-container.reader-has-image')).toBeVisible()
      await expect(page.locator('#reader-prompt-text')).toContainText('word number 399')
      const ends = await page.evaluate(() => {
        const right = document.querySelector('.reader-right')!
        return { page: document.documentElement.scrollHeight, screen: window.innerHeight, scrollsItself: right.scrollHeight > right.clientHeight }
      })
      expect(ends.page, `${size.width}`).toBeLessThanOrEqual(ends.screen)
      expect(ends.scrollsItself).toBe(true)
    }
  })

  test(`few pictures: the Gallery's panel still reaches the bottom of the screen (${look})`, async ({ page }) => {
    for (const size of SIZES) {
      await open(page, look, size)
      await page.locator('#gallery-search-input').fill('fitstoken')
      await page.locator('#gallery-search-input').press('Enter')
      await expect(page.locator('#gallery-grid .gallery-item')).toHaveCount(3)
      const ends = await page.evaluate(() => ({
        panel: Math.round(document.querySelector('.gallery-container')!.getBoundingClientRect().bottom),
        screen: window.innerHeight,
      }))
      expect(ends.panel).toBeGreaterThanOrEqual(ends.screen - 1)
    }
  })
}

/** Laptop to large screen; at 1280 px the English names do not fit and all tabs go by their icons. */
const HEADERS = [
  { lang: 'zh-CN', width: 1280 }, { lang: 'zh-CN', width: 1366 }, { lang: 'zh-CN', width: 1920 },
  { lang: 'en', width: 1366 }, { lang: 'en', width: 1440 }, { lang: 'en', width: 1920 }, { lang: 'en', width: 2560 },
] as const

test('a search that finds nothing does not make the page taller than a small screen', async ({ page }) => {
  // Files other specs left behind bring a banner of their own.
  await page.route('**/api/images/missing-summary', (route) => route.fulfill({ json: { total: 0 } }))
  await open(page, 'today', { width: 1366, height: 768 })
  await page.fill('#gallery-search-input', 'zzqqxxnothing')
  await page.press('#gallery-search-input', 'Enter')
  await expect(page.locator('#gallery-empty-state .empty-actions').first()).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0)
})

for (const size of SIZES) {
  test(`the large preview of a scrambled picture keeps its buttons in sight (${size.width}x${size.height})`, async ({ page }) => {
    await open(page, 'today', size)
    await page.evaluate(() => (window as any).App.switchView('reader'))
    await page.locator('#reader-tool-tab-obfuscation').click()
    await page.evaluate(async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 832, height: 1216 })
      const paint = canvas.getContext('2d')!
      paint.fillStyle = '#3a7'
      paint.fillRect(0, 0, 832, 1216)
      const blob: Blob = await new Promise((done) => canvas.toBlob((made) => done(made!), 'image/png'))
      const files = new DataTransfer()
      files.items.add(new File([blob], 'tall.png', { type: 'image/png' }))
      const input = document.getElementById('obfuscate-file-input') as HTMLInputElement
      input.files = files.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await page.locator('.obfuscate-item .obfuscate-thumb').first().click()
    const dialog = page.locator('#obfuscate-preview-modal .modal-content')
    await expect(dialog).toBeVisible()
    await expect.poll(() => dialog.evaluate((node) => {
      const frame = node.getBoundingClientRect()
      const picture = node.querySelector('img')!.getBoundingClientRect()
      const buttons = [...node.querySelectorAll('.obfuscate-preview-actions .btn')].map((button) => button.getBoundingClientRect())
      return {
        scrolls: node.scrollHeight > node.clientHeight,
        pictureShown: picture.height > 300,
        buttonsInside: buttons.length === 2 && buttons.every((box) => box.bottom <= frame.bottom && box.top >= picture.bottom),
      }
    })).toEqual({ scrolls: false, pictureShown: true, buttonsInside: true })
  })
}

test('no page tab loses its word while the others keep theirs', async ({ page }) => {
  for (const look of ['today', 'pro'] as const) {
    for (const { lang, width } of HEADERS) {
      await page.addInitScript((value) => localStorage.setItem('sd-image-sorter-lang', value), lang)
      await open(page, look, { width, height: 800 } as never)
      await page.waitForTimeout(500)
      const tabs = await page.locator('.nav-tabs > .nav-tab:visible').evaluateAll((nodes) => nodes.map((node) => {
        const word = node.querySelector('.tab-text') as HTMLElement
        const shown = word.checkVisibility() && word.getBoundingClientRect().width > 8 && word.scrollWidth <= word.clientWidth + 1
        return { id: node.id, shown }
      }))
      expect(tabs.length, `${look} ${lang} ${width}`).toBeGreaterThan(5)
      // With the wider DejaVu Sans (Linux) the English names do not fit at 1366 px either: all tabs go by their icons there too.
      const isWiderFont = process.platform !== 'win32' && look === 'today' && lang === 'en' && width === 1366
      if (isWiderFont && tabs.every((tab) => !tab.shown)) continue
      expect(tabs.filter((tab) => !tab.shown).map((tab) => tab.id), `${look} ${lang} ${width}`).toEqual([])
    }
  }
})

test('the tabs stay where they are when the page changes', async ({ page }) => {
  // The bar was laid out anew for each page, with or without the Gallery's two
  // buttons: the tab just clicked jumped up to 370 px to the side. A page opened
  // from More brings a tab of its own; that one moved the others by up to 262 px.
  const places = () => page.locator('.nav-tabs > .nav-tab:visible:not(.nav-tab-visiting), #nav-tools-toggle').evaluateAll(
    (nodes) => nodes.map((node) => `${node.id} ${Math.round(node.getBoundingClientRect().left)}`))
  for (const look of ['today', 'pro'] as const) {
    for (const { lang, width } of HEADERS) {
      await page.addInitScript((value) => localStorage.setItem('sd-image-sorter-lang', value), lang)
      await open(page, look, { width, height: 800 } as never)
      await page.waitForTimeout(500)
      const inGallery = await places()
      for (const view of ['censor', 'reader']) {
        await page.evaluate((name) => (window as any).App.switchView(name), view)
        await page.waitForTimeout(400)
        expect(await places(), `${look} ${lang} ${width} ${view}`).toEqual(inGallery)
      }
      for (const view of ['makeset', 'dataset', 'reverse', 'promptlab', 'artist']) {
        await page.evaluate((name) => (window as any).App.switchView(name), view)
        await page.waitForTimeout(400)
        expect(await places(), `${look} ${lang} ${width} ${view}`).toEqual(inGallery)
        const own = page.locator(`#nav-tab-${view}`)
        await expect(own, `${look} ${lang} ${width} ${view}`).toBeVisible()
        const over = await own.evaluate((tab) => tab.getBoundingClientRect().right - (document.querySelector('.nav-actions') as HTMLElement).getBoundingClientRect().left)
        expect(over, `${look} ${lang} ${width} ${view}: its tab ends before the buttons`).toBeLessThanOrEqual(0)
      }
    }
  }
})

test('a page that comes in is never taller than the screen on its way', async ({ page }) => {
  // It rose into its place from 8 px below: the scroll bar flashed each time.
  await open(page, 'today', { width: 1920, height: 1080 })
  for (const view of ['reader', 'similar', 'censor', 'reader']) {
    const tallest = await page.evaluate(async (name) => {
      let most = 0
      let watching = true
      const look = () => {
        most = Math.max(most, document.documentElement.scrollHeight - window.innerHeight)
        if (watching) requestAnimationFrame(look)
      }
      ;(window as any).App.switchView(name)
      requestAnimationFrame(look)
      await new Promise((done) => setTimeout(done, 450))
      watching = false
      return most
    }, view)
    expect(tallest, view).toBeLessThanOrEqual(0)
  }
})

test('the "all features" button shows one icon and holds what it shows', async ({ page }) => {
  for (const look of ['today', 'pro'] as const) {
    for (const size of SIZES) {
      await open(page, look, size)
      const button = page.locator('.nav-actions .nav-catalog-key')
      await expect(button).toBeVisible()
      await expect(button.locator('svg:visible')).toHaveCount(1)
      const spill = await button.evaluate((node) => {
        const frame = node.getBoundingClientRect()
        return [...node.children]
          .map((child) => child.getBoundingClientRect())
          .filter((box) => box.width && (box.left < frame.left - 1 || box.right > frame.right + 1)).length
      })
      expect(spill, `${look} ${size.width}`).toBe(0)
    }
  }
})
