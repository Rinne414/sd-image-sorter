import { expect, test, type Page } from '../fixtures/click-ledger'

/**
 * Filter editor layout (owner review 2026-09-30, DESIGN.md rules 18-21):
 * - the model / LoRA lists were capped in a short scroll box while the right
 *   column ended above empty space; they now grow to the left column's height;
 * - cyan / blue / purple / pink colour dots all read as the accent;
 * - the aspect-ratio label repeated the panel title (尺寸与比例);
 * - empty tag / prompt trays left a blank band with a divider.
 */

test.use({ viewport: { width: 1920, height: 1080 } })

async function openFilterEditor(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'zh-CN')
    localStorage.setItem('sd-sorter-entry-skip-session', '1')
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
  await page.locator('#btn-open-filters').click()
  await expect(page.locator('#modal-checkpoint-list')).toBeVisible()
}

test('the model and LoRA lists fill the right column down to the left column', async ({ page }) => {
  await openFilterEditor(page)
  const layout = await page.evaluate(() => {
    const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect()
    return {
      listHeight: box('#modal-checkpoint-list').height,
      loraHeight: box('#modal-lora-list').height,
      rightBottom: box('.filter-column-secondary').bottom,
      leftBottom: box('.filter-column-primary').bottom,
    }
  })
  // The old cap was 32vh (346px at this size).
  expect(layout.listHeight).toBeGreaterThan(500)
  expect(layout.loraHeight).toBe(layout.listHeight)
  expect(Math.abs(layout.rightBottom - layout.leftBottom)).toBeLessThan(2)
})

test('each colour dot shows its own hue, not the accent', async ({ page }) => {
  await openFilterEditor(page)
  const colours = await page.evaluate(() => {
    const out: Record<string, string> = {}
    document.querySelectorAll('input[name="color-hue"]').forEach((input) => {
      const dot = input.parentElement!.querySelector('.filter-hue-dot')!
      out[(input as HTMLInputElement).value] = getComputedStyle(dot).backgroundColor
    })
    return out
  })
  expect(Object.keys(colours)).toHaveLength(12)
  expect(new Set(Object.values(colours)).size).toBe(12)
  const accent = await page.evaluate(() => {
    const probe = document.createElement('span')
    probe.style.background = 'var(--accent)'
    document.body.appendChild(probe)
    const value = getComputedStyle(probe).backgroundColor
    probe.remove()
    return value
  })
  for (const hue of ['cyan', 'blue', 'purple', 'pink']) {
    expect(colours[hue], hue).not.toBe(accent)
  }
})

test('on a laptop the filters get most of the dialog, not its head', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await openFilterEditor(page)
  const room = await page.evaluate(() => {
    const height = (sel: string) => document.querySelector(sel)!.getBoundingClientRect().height
    return height('.filter-modal-grid') / height('.filter-modal-shell')
  })
  // Was just over a half: title, nine counts and the presets each had a row.
  expect(room).toBeGreaterThan(0.68)
})

test('each name above the filters goes to its group, and says what is set there', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await openFilterEditor(page)
  const names = page.locator('#filter-modal .filter-jump')
  await expect(names).toHaveCount(12)
  await expect(page.locator('#filter-modal .filter-jump.is-set')).toHaveCount(0)
  await expect(page.locator('#filter-modal-selection-summary')).toHaveText('还没有设条件，会显示全部图片。')

  // Conditions that used to be left out of the count: "no extra limits" stood
  // there while a date, stars, words or a saturation were set.
  await page.locator('#modal-free-text-search').fill('garden')
  await page.locator('#filter-date-from').fill('2026-05-01')
  await page.locator('#filter-user-rating-min').selectOption('3')
  await page.locator('#filter-saturation-min').fill('40')
  await expect(page.locator('#filter-modal .filter-jump.is-set')).toHaveCount(4)
  await expect(page.locator('#filter-modal-count-text')).toHaveText('garden')
  await expect(page.locator('#filter-modal-count-dates')).toHaveText('2026-05-01 –')
  await expect(page.locator('#filter-modal-count-stars')).toHaveText('3+')
  await expect(page.locator('#filter-modal-count-colors')).toHaveText('1')
  await expect(page.locator('#filter-modal-selection-summary')).toHaveText('已设 4 组条件。')

  const targets: Record<string, string> = {
    generators: '#generator-filters-heading', ratings: '#rating-filters-heading', colors: '[data-i18n="filter.colors"]',
    aesthetic: '[data-i18n="filter.aestheticTitle"]', dates: '[data-i18n="filter.dateTitle"]',
    userRating: '[data-i18n="filter.userRatingTitle"]', dimensions: '[data-i18n="filter.dimensions"]',
    tags: '#modal-tag-search', prompts: '#modal-prompt-search', search: '#modal-free-text-search',
    checkpoints: '#modal-checkpoint-search', loras: '#modal-lora-search',
  }
  for (const [name, heading] of Object.entries(targets)) {
    await page.locator(`#filter-modal .filter-jump[data-filter-jump="${name}"]`).click()
    await expect(page.locator(`#filter-modal .filter-modal-grid ${heading}`).first(), name).toBeInViewport({ ratio: 1 })
  }
})

test('several tags can be typed at once, with either comma', async ({ page }) => {
  await openFilterEditor(page)
  await page.locator('#modal-tag-search').fill('1girl，solo, smile')
  await page.locator('#modal-tag-search').press('Enter')
  await expect(page.locator('#modal-active-tags .active-tag')).toHaveCount(3)
  await expect(page.locator('#filter-modal-count-tags')).toHaveText('3')
})

test('the aspect label says aspect after translations re-apply, and empty trays take no space', async ({ page }) => {
  await openFilterEditor(page)
  await page.evaluate(() => (window as any).UIRefresh.applyTranslations())
  await expect(page.locator('#dimensions-heading')).toHaveText('纵横比例')
  await expect(page.locator('#modal-active-tags')).toBeHidden()
  await expect(page.locator('#modal-active-prompts')).toBeHidden()
})
