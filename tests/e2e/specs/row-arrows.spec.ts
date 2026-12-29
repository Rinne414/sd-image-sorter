import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * The sources above the pictures ("NovelAI 232", "ComfyUI 313", ...) and the
 * quick filters are rows that scroll sideways, with no scroll bar. On a laptop
 * the last ones were simply cut off, and when the cut fell between two of them
 * nothing said that there were more. An arrow stands at that end now; pressing
 * it brings the rest.
 */

const MOCK_IMAGE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#789"/></svg>'

async function gallery(page: Page, look: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MOCK_IMAGE_SVG }))
  await page.route('**/api/stats', (route) => route.fulfill({
    json: {
      total_images: 1650,
      generators: [
        { generator: 'nai', count: 419 }, { generator: 'comfyui', count: 864 }, { generator: 'forge', count: 182 },
        { generator: 'webui', count: 130 }, { generator: 'unknown', count: 38 }, { generator: 'fooocus', count: 17 },
      ],
      checkpoints: [], loras: [], top_tags: [],
    },
  }))
  await page.route('**/api/images?**', (route) => route.fulfill({
    json: { images: [{ id: 5401, filename: 'row.png', path: '/mock/row.png', width: 64, height: 64 }], total: 1, has_more: false, next_cursor: null },
  }))
  await page.addInitScript((chosen) => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
    if (chosen) localStorage.setItem('sd-look', chosen)
  }, look)
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item')).toHaveCount(1)
  await expect(page.locator('#count-comfyui')).toHaveText('864')
}

const row = (page: Page, selector: string) => ({
  before: page.locator(`${selector} > .row-arrow-before`),
  after: page.locator(`${selector} > .row-arrow-after`),
})

/** Pressed where it stands: click() would scroll the row to it first, and at the end of the row the arrow is gone. */
async function press(page: Page, arrow: Locator) {
  const box = (await arrow.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

/** Three presses with Segoe UI, four with the wider DejaVu Sans of Linux. */
async function pressToTheEnd(page: Page, arrow: Locator) {
  for (let presses = 0; presses < 5 && await arrow.isVisible(); presses += 1) {
    await press(page, arrow)
    await page.waitForTimeout(600)
  }
  await expect(arrow).toBeHidden()
}

for (const look of ['', 'pro-b']) {
  test(`sources that do not fit are behind an arrow, and one press brings them (${look || "today's"} look)`, async ({ page }) => {
    await gallery(page, look, 1280, 720)
    const { before, after } = row(page, '#generator-tabs-scroll')
    await expect(after).toBeInViewport({ ratio: 0.98 })
    await expect(after).toHaveAccessibleName('More to the right')
    await expect(before).toBeHidden()

    // Forward until nothing is left: a few presses for six sources.
    await pressToTheEnd(page, after)
    const others = page.locator('.gen-tab[data-gen="others"]')
    await expect(others).toBeInViewport({ ratio: 0.98 })
    // What the arrow brought can be pressed: nothing lies on it.
    await others.click({ timeout: 2000 })
    await expect(others).toHaveAttribute('aria-selected', 'true')

    await expect(before).toBeInViewport({ ratio: 0.98 })
    await pressToTheEnd(page, before)
    await expect(page.locator('.gen-tab[data-gen="nai"]')).toBeInViewport({ ratio: 0.98 })
  })
}

test('quick filters that do not fit are behind an arrow as well', async ({ page }) => {
  await gallery(page, '', 1280, 720)
  const { before, after } = row(page, '.gallery-quick-chips')
  await expect(after).toBeInViewport({ ratio: 0.98 })
  await press(page, after)
  await expect(after).toBeHidden()
  await expect(before).toBeVisible()
  await expect(page.locator('.gallery-quick-chips .gallery-chip').last()).toBeInViewport({ ratio: 0.98 })
})

test('no arrow where everything fits, and the keyboard needs none', async ({ page }) => {
  await gallery(page, '', 2200, 1200)
  for (const selector of ['#generator-tabs-scroll', '.gallery-quick-chips']) {
    await expect(row(page, selector).before).toBeHidden()
    await expect(row(page, selector).after).toBeHidden()
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await expect(row(page, '#generator-tabs-scroll').after).toBeVisible()
  // The row takes its place first: right after the resize it still moves.
  let last = ''
  await expect.poll(async () => {
    const now = JSON.stringify(await page.locator('#generator-tabs-scroll').evaluate((node) => [node.getBoundingClientRect().left, node.clientWidth, node.scrollWidth]))
    const isStill = now === last
    last = now
    return isStill
  }, { intervals: [250] }).toBe(true)
  // Tab goes from source to source and brings each one out from under the arrow.
  await page.locator('.gen-tab[data-gen="nai"]').focus()
  for (const source of ['comfyui', 'forge', 'webui', 'unknown', 'others']) {
    await page.keyboard.press('Tab')
    const tab = page.locator(`.gen-tab[data-gen="${source}"]`)
    await expect(tab).toBeFocused()
    await expect.poll(() => tab.evaluate((element) => {
      const box = element.getBoundingClientRect()
      const hits = [box.left + 6, box.right - 6].map((x) => document.elementFromPoint(x, box.top + box.height / 2))
      return hits.every((hit) => element.contains(hit))
    })).toBe(true)
  }
})
