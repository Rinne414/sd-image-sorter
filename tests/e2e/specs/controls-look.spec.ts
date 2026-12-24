import { expect, test, type Page } from '../fixtures/click-ledger'

/**
 * Controls that did not look like what they are: lists to choose from without
 * their arrow, and the censor page's detect buttons without words or with
 * words cut off.
 */

async function open(page: Page, look: string, language: string): Promise<void> {
  await page.addInitScript(([name, lang]) => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', lang)
    if (name === 'pro') localStorage.setItem('sd-look', 'pro')
  }, [look, language])
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
}

test('while pictures are picked the only numbers on them are the order of picking', async ({ page }) => {
  // Each picture that was not picked showed its place in the list (1, 2, 3 …)
  // where the picked ones show theirs: the third picture could read "1".
  const drawn = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#789"/></svg>'
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: drawn }))
  await page.route('**/api/images?**', (route) => route.fulfill({
    json: { images: [1, 2, 3, 4].map((n) => ({ id: 6100 + n, filename: `n${n}.png`, path: `/mock/n${n}.png`, width: 64, height: 64 })), total: 4, has_more: false, next_cursor: null },
  }))
  await open(page, 'today', 'en')
  const cards = page.locator('#gallery-grid .gallery-item')
  await expect(cards).toHaveCount(4)
  await page.locator('#btn-toggle-select').click()
  await cards.nth(2).click()
  await page.mouse.move(2, 700)
  const shown = () => cards.evaluateAll((all) => all.map((card) => {
    const place = card.querySelector('.gallery-item-order')
    return Boolean(place) && getComputedStyle(place!).display !== 'none' && getComputedStyle(place!).opacity !== '0'
  }))
  await expect.poll(shown).toEqual([false, false, false, false])
  await cards.nth(1).hover()
  await expect.poll(shown).toEqual([false, true, false, false])
})

for (const look of ['today', 'pro']) {
  test(`every list to choose from shows its arrow (${look})`, async ({ page }) => {
    await open(page, look, 'zh-CN')
    const without = await page.evaluate(() => [...document.querySelectorAll('select')]
      .filter((list) => {
        const style = getComputedStyle(list)
        // A list that another control stands in for is not shown itself.
        if (style.display === 'none') return false
        return style.appearance === 'none' && style.backgroundImage === 'none'
      })
      .map((list) => `${list.closest('.view, .modal')?.id ?? ''} ${list.id || list.className}`))
    expect(without).toEqual([])
    // Nor do the training page's own lists hide that they are lists.
    const standIns = await page.evaluate(() => [...document.querySelectorAll('.dataset-custom-dropdown')]
      .map((list) => getComputedStyle(list, '::after').borderRightWidth))
    expect(standIns.length).toBeGreaterThan(10)
    expect(standIns.filter((width) => width === '0px')).toEqual([])
  })

  test(`no list of the training page cuts off what is chosen (${look})`, async ({ page }) => {
    for (const language of ['zh-CN', 'en']) {
      await page.setViewportSize({ width: 1366, height: 768 })
      await open(page, look, language)
      const cut = await page.evaluate(async () => {
        const w = window as any
        w.App.switchView('dataset')
        const found = new Set<string>()
        for (const tab of document.querySelectorAll<HTMLElement>('#view-dataset [role="tab"]')) {
          tab.click()
          document.querySelectorAll<HTMLDetailsElement>('#view-dataset details').forEach((fold) => { fold.open = true })
          await new Promise((resolve) => setTimeout(resolve, 150))
          for (const button of document.querySelectorAll<HTMLElement>('.dataset-custom-dropdown-display')) {
            if (button.checkVisibility() && button.scrollWidth > button.clientWidth) {
              found.add(`${button.parentElement!.dataset.selectId}: ${button.textContent}`)
            }
          }
        }
        return [...found]
      })
      expect(cut, language).toEqual([])
    }
  })

  test(`the detect buttons of the censor page say what they do and nothing is cut (${look})`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    for (const [language, words] of [['zh-CN', ['检测这张', '检测全部', '设置']], ['en', ['Detect this', 'Detect all', 'Settings']]] as const) {
      await open(page, look, language)
      await page.evaluate(() => (window as any).App.switchView('censor'))
      const buttons = page.locator('#btn-auto-detect-current, #btn-auto-detect-all-sidebar, #btn-open-detect-modal')
      await expect(buttons).toHaveCount(3)
      for (const word of words) await expect(buttons.filter({ hasText: word })).toBeVisible()
      const tight = await buttons.evaluateAll((all) => all.filter((button) => {
        const edge = button.getBoundingClientRect()
        const last = button.lastElementChild!.getBoundingClientRect()
        const label = button.querySelector('.censor-detect-label')!.getBoundingClientRect()
        const key = button.querySelector('kbd')?.getBoundingClientRect()
        return button.scrollWidth > button.clientWidth || edge.right - last.right < 6 || (key ? key.left < label.right : false)
      }).map((button) => button.id))
      expect(tight, language).toEqual([])
    }
  })
}
