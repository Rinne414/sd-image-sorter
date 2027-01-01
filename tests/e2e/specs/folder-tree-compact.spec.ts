import { expect, test } from '../fixtures/click-ledger'

/**
 * The sidebar folder tree shows a chain of folders with one sub-folder each as
 * one row (C:/…/Local/pictures), the way an IDE compacts them, instead of ten
 * rows walking down C: > Users > User > AppData. A folder that holds pictures
 * of its own is never merged into the one below it. The row still filters,
 * expands and keeps the full path in its tooltip.
 */

test.use({ viewport: { width: 1366, height: 768 } })

const CHAIN = 'C:/Users/me/AppData/Local/Temp/walk/pictures'
const FOLDERS = [`${CHAIN}/cats`, `${CHAIN}/dogs`, 'D:/art/own-images', 'D:/art/own-images/sub']

async function openTree(page: import('@playwright/test').Page, lang: 'en' | 'zh-CN', folders = FOLDERS) {
  await page.route('**/api/folders', (route) => route.fulfill({ json: { folders } }))
  await page.addInitScript((value) => {
    localStorage.setItem('sd-image-sorter-lang', value)
    localStorage.setItem('sd-sorter-entry-skip-session', '1')
    localStorage.setItem('aurora-entry-skip', '1')
  }, lang)
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
  await expect(page.locator('#folder-tree .folder-row').first()).toBeVisible()
}

test('a joined row says all its folders, only the one at the top its own name', async ({ page }) => {
  await openTree(page, 'en', ['Forge/txt2img', 'WebUI/txt2img', 'ComfyUI/output'].map((folder) => `D:/art/${folder}`))
  // The looks that show only a folder's own name.
  await page.evaluate(() => { document.documentElement.dataset.look = 'pro' })
  const toggle = page.locator('#folder-tree [data-action="toggle"][data-path="D:/art"]')
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click()
  const name = (folder: string) => page.locator(`#folder-tree .folder-row-open[data-path="D:/art/${folder}"] .folder-row-name`)
  for (const folder of ['Forge/txt2img', 'WebUI/txt2img', 'ComfyUI/output']) {
    const [before, own] = folder.split('/')
    await expect(name(folder).locator('.folder-row-own')).toHaveText(own!)
    await expect(name(folder).locator('.folder-row-prefix')).toHaveText(`${before}/`)
    await expect(name(folder).locator('.folder-row-prefix')).toBeVisible()
  }
  const top = page.locator('#folder-tree .folder-row.is-top .folder-row-name')
  await expect(top.locator('.folder-row-own')).toHaveText('art')
  await expect(top.locator('.folder-row-prefix')).toBeHidden()
})

test('the names of folders many levels down can still be read in a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  // Two in every folder, so that no two levels share a row.
  const levels = Array.from({ length: 9 }, (_, depth) => `D:/pictures${Array.from({ length: depth }, (__, at) => `/evening-pictures-${at + 1}`).join('')}`)
  await openTree(page, 'en', levels.flatMap((folder) => [folder, `${folder}/beside`]))
  await page.evaluate((folders) => {
    const tree = (window as any).FolderTreeUI
    folders.forEach((folder: string) => tree._expanded.add(folder))
    tree._renderTree()
  }, levels)
  const rows = await page.locator('#folder-tree .folder-row').evaluateAll((all) => all.map((row) => {
    const name = row.querySelector<HTMLElement>('.folder-row-own')!
    return { path: (row as HTMLElement).dataset.path!, start: name.parentElement!.getBoundingClientRect().left, width: name.clientWidth, whole: name.scrollWidth }
  }))
  expect(rows).toHaveLength(18)
  expect(rows.filter(({ width, whole }) => width < Math.min(whole, 80))).toEqual([])
  // Each level still starts further in than the one above it.
  const starts = levels.map((folder) => rows.find(({ path }) => path === folder)!.start)
  starts.slice(1).forEach((start, at) => expect(start - starts[at]!).toBeGreaterThanOrEqual(5))
})

test('the folders before a name give way to it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openTree(page, 'en', ['src', 'pictures-of-the-evening/lighthouse'].map((folder) => `D:/pictures/${folder}`))
  const [before, own] = await page.locator('#folder-tree .folder-row-open[data-path$="/lighthouse"] .folder-row-name > span')
    .evaluateAll((all) => all.map((each) => {
      const letters = document.createRange()
      letters.selectNodeContents(each)
      return { width: each.getBoundingClientRect().width, whole: letters.getBoundingClientRect().width }
    }))
  expect(before!.width).toBeLessThan(before!.whole)
  // The smallest part of a pixel too little puts "…" in the place of two letters.
  expect(own!.width).toBeGreaterThan(own!.whole - 0.01)
})

for (const lang of ['en', 'zh-CN'] as const) {
  test(`a chain of single-child folders is one row that still filters and expands (${lang})`, async ({ page }) => {
    await openTree(page, lang)
    const rows = page.locator('#folder-tree .folder-row-open')

    // C: ... pictures is one row, folded like any branch; opening it shows its two children.
    const chainRow = page.locator(`#folder-tree .folder-row-open[data-path="${CHAIN}"]`)
    await expect(chainRow).toHaveCount(1)
    await expect(chainRow).toHaveAttribute('title', CHAIN)
    await expect(chainRow.locator('.folder-row-name')).toHaveText('C:/…/walk/pictures')
    await expect(page.locator('#folder-tree .folder-row-open[data-path="C:/Users"]')).toHaveCount(0)
    const toggle = page.locator(`#folder-tree [data-action="toggle"][data-path="${CHAIN}"]`)
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator(`#folder-tree .folder-row-open[data-path="${CHAIN}/cats"]`)).toHaveCount(0)
    await toggle.click()
    await expect(page.locator(`#folder-tree .folder-row-open[data-path="${CHAIN}/cats"]`)).toBeVisible()
    await expect(page.locator(`#folder-tree .folder-row-open[data-path="${CHAIN}/dogs"]`)).toBeVisible()

    // D:/art/own-images has pictures of its own, so it is not merged into its child.
    await expect(page.locator('#folder-tree .folder-row-open[data-path="D:/art"]')).toHaveCount(0)
    const ownRow = page.locator('#folder-tree .folder-row-open[data-path="D:/art/own-images"]')
    await expect(ownRow.locator('.folder-row-name')).toHaveText('D:/art/own-images')
    expect(await rows.count()).toBeLessThanOrEqual(6)

    // Folding again hides the children; opening brings them back.
    await toggle.click()
    await expect(page.locator(`#folder-tree .folder-row-open[data-path="${CHAIN}/cats"]`)).toHaveCount(0)
    await toggle.click()
    await expect(page.locator(`#folder-tree .folder-row-open[data-path="${CHAIN}/cats"]`)).toBeVisible()

    // Filtering by the row sends the chain's last folder.
    const request = page.waitForRequest((req) => req.url().includes('/api/images') && req.url().includes('folder='))
    await chainRow.click()
    expect(decodeURIComponent((await request).url())).toContain(`folder=${CHAIN}`)
    await expect(chainRow).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#folder-tree-browsing')).toContainText(CHAIN)
  })

  test(`a folder filter set from inside a chain highlights the chain row (${lang})`, async ({ page }) => {
    await openTree(page, lang)
    // A saved scope on a folder above the row's last folder (a link, a restored filter).
    await page.evaluate(() => {
      const tree = (window as any).FolderTreeUI
      tree._active = 'C:/Users/me/AppData'
      tree._renderTree()
    })
    const chainRow = page.locator(`#folder-tree .folder-row-open[data-path="${CHAIN}"]`)
    await expect(chainRow).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#folder-tree .folder-row.is-active')).toHaveCount(1)
  })
}
