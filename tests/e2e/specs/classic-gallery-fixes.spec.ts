import { expect, test, type Page } from '@playwright/test'

// A request may still be on its way when a test ends.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

/**
 * Classic gallery fixes (docs/DESIGN.md §redesign-2026-10, round 3):
 * - on a 1366 laptop the search row stays on one line (§gallery-toolbar);
 *   it used to push the aspect toggle and sort onto a third toolbar row;
 * - the missing-files banner puts the rare record clearing last, apart from
 *   Find Moved Files;
 * - a library whose every file is missing says so instead of "No images yet";
 * - Clear current library is on the gallery page and in Settings;
 * - an error nothing caught is said on screen instead of a silent dead page.
 */

const MOCK_IMAGE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#789"/></svg>'

async function mockLibrary(page: Page, count: number, missing: number) {
  const images = Array.from({ length: count }, (_, index) => ({ id: 5001 + index, filename: `fix-${index + 1}.png`, path: `/mock/fix-${index + 1}.png` }))
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MOCK_IMAGE_SVG }))
  await page.route('**/api/images/missing-summary**', (route) =>
    route.fulfill({
      json: missing > 0
        ? { total: missing, clearable_total: missing, groups: [{ location: 'D:/old', count: missing, reason: 'missing' }] }
        : { total: 0, clearable_total: 0, groups: [] },
    }),
  )
  await page.route('**/api/images**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname !== '/api/images') return route.fallback()
    await route.fulfill({ json: { images, total: images.length, has_more: false, next_cursor: null } })
  })
}

async function open(page: Page, lang: 'en' | 'zh-CN') {
  await page.addInitScript((l) => localStorage.setItem('sd-image-sorter-lang', l), lang)
  await page.goto('/')
  await expect(page.locator('#view-gallery')).toBeVisible()
}

for (const lang of ['en', 'zh-CN'] as const) {
  test(`the search row stays on one line at 1366x768 (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await mockLibrary(page, 24, 0)
    await open(page, lang)
    const box = await page.locator('.gallery-search-box').boundingBox()
    const tools = await page.locator('.gallery-search-tools').boundingBox()
    expect(box && tools).toBeTruthy()
    // same line: the tools start level with the box, not under it
    expect(Math.abs(tools!.y - box!.y)).toBeLessThan(box!.height)
    await expect(page.locator('#gallery-sort')).toBeInViewport()
    await expect(page.locator('.aspect-quick-btn[data-aspect="portrait"]')).toBeInViewport()
  })

  test(`the media toggle shows only with videos and the row still fits at 1366x768 (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await mockLibrary(page, 24, 0)
    // The count comes from the stats the page loads. Calling syncMediaToggle(3)
    // by hand left AppState.analytics.videoCount at 0, so any later filter sync
    // (boot, a late image response) hid the toggle again and the test flaked.
    let videoCount = 0
    await page.route('**/api/stats', async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...(await response.json()), video_count: videoCount } })
    })
    await open(page, lang)
    await expect(page.locator('#media-quick-toggle')).toBeHidden()

    // A library with videos: the toggle joins the row and the row stays one line.
    videoCount = 3
    await page.evaluate(() => (window as any).loadStats())
    await expect(page.locator('#media-quick-toggle')).toBeVisible()
    const box = await page.locator('.gallery-search-box').boundingBox()
    const tools = await page.locator('.gallery-search-tools').boundingBox()
    expect(Math.abs(tools!.y - box!.y)).toBeLessThan(box!.height)
    await expect(page.locator('.media-quick-btn[data-media="video"]')).toBeInViewport()
    await expect(page.locator('#gallery-sort')).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })

  // The row reads its own width (sidebar, language, a video library): it used to
  // break at 1280 in English, at 1536-1680 with videos and at 2560 in Chinese.
  test(`the search row stays on one line at every desktop width, with and without videos (${lang})`, async ({ page }) => {
    await mockLibrary(page, 24, 0)
    await open(page, lang)
    for (const videos of [0, 3]) {
      await page.evaluate((count) => (window as any).syncMediaToggle(count), videos)
      for (const [width, height] of [[1280, 800], [1366, 768], [1536, 864], [1680, 1050], [1920, 1080], [2560, 1440]] as const) {
        await page.setViewportSize({ width, height })
        const where = `${width}px, ${videos ? 'videos' : 'no videos'}`
        await expect.poll(() => page.evaluate(() => {
          const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
          const chips = document.querySelector('.gallery-quick-chips') as HTMLElement
          return {
            oneLine: Math.abs(rect('.gallery-search-tools').top - rect('.gallery-search-box').top) < rect('.gallery-search-box').height,
            sortInView: rect('#gallery-sort').right <= innerWidth,
            pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth > 0,
            // the chips scroll only as the last step: at 1280 (font metrics decide), never wider
            chipsScroll: chips.scrollWidth > chips.clientWidth,
          }
        }), { message: where }).toEqual({ oneLine: true, sortInView: true, pageOverflow: false, chipsScroll: width === 1280 ? expect.any(Boolean) : false })
        if (width !== 1280) {
          await page.locator('.gallery-search-row').screenshot({ path: test.info().outputPath(`search-row-${width}-${videos ? 'videos' : 'pictures'}.png`) })
        }
      }
    }
  })
}

test('missing files: Find Moved Files first, clearing records last; the empty gallery says why', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await mockLibrary(page, 0, 3)
  await open(page, 'en')
  const banner = page.locator('#gallery-unreadable-banner')
  await expect(banner).toBeVisible()
  const order = await banner.locator('.gallery-banner-actions > *').evaluateAll((els) =>
    els.filter((el) => !(el as HTMLElement).hidden).map((el) => el.id || el.className),
  )
  expect(order.indexOf('gallery-unreadable-banner-cta')).toBeLessThan(order.indexOf('gallery-missing-clear-all'))
  expect(order.indexOf('gallery-banner-divider')).toBe(order.indexOf('gallery-missing-clear-all') - 1)

  const empty = page.locator('#gallery-empty-state')
  await expect(empty.locator('h3')).toHaveText('The images of this library cannot be found on disk')
  await expect(empty.locator('p').first()).toContainText('The library has 3 images')
  // the i18n re-apply keeps it
  await page.evaluate(() => (window as any).UIRefresh.applyTranslations())
  await expect(empty.locator('h3')).toHaveText('The images of this library cannot be found on disk')
})

test('Clear current library is on the gallery page and in Settings, asking with the library\'s name', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await mockLibrary(page, 6, 0)
  await open(page, 'en')
  const line = page.locator('#sidebar-library-line')
  await expect(line).toBeInViewport()
  await expect(page.locator('#sidebar-library-name')).not.toBeEmpty()
  const name = ((await page.locator('#sidebar-library-name').textContent()) ?? '').split(' · ')[0]!.trim()

  await page.click('#btn-sidebar-clear-library')
  const message = page.locator('#confirm-modal.visible #confirm-message')
  await expect(message).toContainText(name)
  await page.click('#btn-confirm-cancel')
  await expect(page.locator('#confirm-modal.visible')).toHaveCount(0)

  await page.click('#btn-open-model-manager')
  await page.locator('#btn-settings-clear-library').scrollIntoViewIfNeeded()
  await page.click('#btn-settings-clear-library')
  await expect(message).toContainText(name)
  await page.click('#btn-confirm-cancel')
})

test('an error nothing caught is said on screen with Reload and Copy, paths hidden', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await mockLibrary(page, 3, 0)
  await open(page, 'en')
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('could not read D:\\Pictures\\mine\\a.png')
    }, 0)
  })
  const strip = page.locator('#app-error-strip')
  await expect(strip).toBeVisible()
  await expect(strip).toContainText('could not read <path>')
  await expect(strip).not.toContainText('Pictures')
  await expect(strip.getByRole('button', { name: 'Reload' })).toBeVisible()
  await expect(strip.getByRole('button', { name: 'Copy the error' })).toBeVisible()
})

test('Reset all settings asks first, then clears preferences and keeps the work', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await mockLibrary(page, 3, 0)
  await open(page, 'en')
  const seeded: Record<string, string> = {
    ui_scale_v1: '1.3',
    'sort-audio-enabled': 'true',
    'sidebar_section_collapsed_folders': '1',
    disguise_cover_kind: 'text',
    censor_mask_shape: 'ellipse',
    // work: stays
    disguise_output_folder: 'D:/out',
    censor_output_folder: 'D:/censored',
    'sd-image-sorter-filter-presets': '[{"name":"mine"}]',
    'sd-image-sorter-recent-folders': '["D:/pics"]',
  }
  await page.evaluate((items) => { for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v) }, seeded)
  const read = () => page.evaluate((keys) => Object.fromEntries(keys.map((k) => [k, localStorage.getItem(k)])), Object.keys(seeded))

  await page.click('#btn-open-model-manager')
  await page.locator('#btn-settings-reset-all').scrollIntoViewIfNeeded()
  await page.click('#btn-settings-reset-all')
  await expect(page.locator('#confirm-modal.visible #confirm-title')).toHaveText('Reset all settings?')
  await expect(page.locator('#btn-confirm-cancel')).toBeFocused()
  await page.click('#btn-confirm-cancel')
  expect(await read()).toEqual(seeded)

  await page.click('#btn-settings-reset-all')
  await Promise.all([page.waitForEvent('load'), page.click('#btn-confirm-ok')])
  const after = await read()
  for (const key of ['ui_scale_v1', 'sort-audio-enabled', 'sidebar_section_collapsed_folders', 'disguise_cover_kind', 'censor_mask_shape']) {
    expect(after[key], key).toBeNull()
  }
  for (const key of ['disguise_output_folder', 'censor_output_folder', 'sd-image-sorter-filter-presets', 'sd-image-sorter-recent-folders']) {
    expect(after[key], key).toBe(seeded[key])
  }
})
