import { expect, test } from '../fixtures/click-ledger'

/**
 * The sidebar folder tree unfolds single-child chains so an imported folder
 * is visible without clicking through every level. Walkthroughs (2026-10-04)
 * saw only a collapsed "C:" after importing: the unfolding ran once, at the
 * first load, when a fresh library had no folders yet, and never again.
 */

test.use({ viewport: { width: 1366, height: 768 } })

const DEEP = 'C:/Users/me/AppData/Local/Temp/walk/imgs'
const SECOND = 'D:/art/sets/2026/october'

test('folders imported after an empty start are unfolded down to the folder', async ({ page }) => {
  let folders: string[] = []
  await page.route('**/api/folders', async (route) => {
    await route.fulfill({ json: { folders } })
  })
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.setItem('sd-sorter-entry-skip-session', '1')
  })
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
  await expect(page.locator('#folder-tree .folder-tree-empty')).toBeVisible()

  folders = [DEEP]
  await page.evaluate(() => (window as any).FolderTreeUI.refresh())
  // A chain of single-child folders is one row (see folder-tree-compact.spec.ts):
  // its last folder is the row's path, and it is in view without any click.
  await expect(page.locator('#folder-tree')).toContainText('imgs')
  await expect(page.locator(`#folder-tree .folder-row-open[data-path="${DEEP}"]`)).toBeVisible()

  folders = [DEEP, SECOND]
  await page.evaluate(() => (window as any).FolderTreeUI.refresh())
  await expect(page.locator(`#folder-tree .folder-row-open[data-path="${SECOND}"]`)).toBeVisible()
  await expect(page.locator(`#folder-tree .folder-row-open[data-path="${DEEP}"]`)).toBeVisible()
})

test('one scanned folder opens on its first level of sub-folders', async ({ page }) => {
  // 2026-11-09: a library scanned from one folder showed a single collapsed
  // row; its real folders were one click away. Deeper levels stay folded.
  const ROOT = 'D:/library/pictures'
  const folders = [`${ROOT}/characters/rin`, `${ROOT}/characters/others`, `${ROOT}/commissions`, `${ROOT}/daily`]
  // Direct pictures per folder, as /api/folders sends them; rows add sub-folders up.
  const counts = { [`${ROOT}/characters/rin`]: 3, [`${ROOT}/characters/others`]: 2, [`${ROOT}/commissions`]: 4, [`${ROOT}/daily`]: 1 }
  await page.route('**/api/folders', (route) => route.fulfill({ json: { folders, counts } }))
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.setItem('sd-sorter-entry-skip-session', '1')
    localStorage.setItem('aurora-entry-skip', '1')
  })
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')

  await expect(page.locator(`#folder-tree [data-action="toggle"][data-path="${ROOT}"]`)).toHaveAttribute('aria-expanded', 'true')
  for (const name of ['characters', 'commissions', 'daily']) {
    await expect(page.locator(`#folder-tree .folder-row-open[data-path="${ROOT}/${name}"]`)).toBeVisible()
  }
  await expect(page.locator(`#folder-tree [data-action="toggle"][data-path="${ROOT}/characters"]`)).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator(`#folder-tree .folder-row-open[data-path="${ROOT}/characters/rin"]`)).toHaveCount(0)

  // Each row counts its folder with everything below it (the folder filter is recursive).
  await expect(page.locator(`#folder-tree .folder-row-open[data-path="${ROOT}"] .folder-row-count`)).toHaveText('10')
  await expect(page.locator(`#folder-tree .folder-row-open[data-path="${ROOT}/characters"] .folder-row-count`)).toHaveText('5')
  await expect(page.locator(`#folder-tree .folder-row-open[data-path="${ROOT}/daily"] .folder-row-count`)).toHaveText('1')
})

test('another library and back: what was folded stays folded, what was opened stays open', async ({ page }) => {
  const ROOT = 'D:/library'
  const own = ['output/may', 'output/june', 'sketches/a', 'sketches/b'].map((name) => `${ROOT}/${name}`)
  let folders = own
  await page.route('**/api/folders', (route) => route.fulfill({ json: { folders } }))
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.setItem('sd-sorter-entry-skip-session', '1')
    localStorage.setItem('aurora-entry-skip', '1')
  })
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
  const toggle = (name: string) => page.locator(`#folder-tree [data-action="toggle"][data-path="${name}"]`)
  await toggle(`${ROOT}/sketches`).click()
  const asLeft = async () => {
    await expect(toggle(`${ROOT}/output`)).toHaveAttribute('aria-expanded', 'false')
    await expect(toggle(`${ROOT}/sketches`)).toHaveAttribute('aria-expanded', 'true')
  }
  await asLeft()
  const open = (library: string) => page.evaluate((id) => {
    ;(window as any).LibraryWorkspace.getCurrentLibraryId = () => id
    return (window as any).FolderTreeUI.refresh()
  }, library)

  folders = []
  await open('empty')
  await expect(page.locator('#folder-tree .folder-tree-empty')).toBeVisible()
  folders = own
  await open('default')
  await asLeft()

  // A library opened for the first time shows its own first level.
  folders = ['E:/other/pictures/one', 'E:/other/pictures/two']
  await open('second')
  await expect(toggle('E:/other/pictures')).toHaveAttribute('aria-expanded', 'true')
})

test('a folder that just came stands in view, also when the list was scrolled past its place', async ({ page }) => {
  const ROOT = 'D:/library'
  let folders = Array.from({ length: 24 }, (_, n) => `${ROOT}/day-${n + 10}`)
  await page.route('**/api/folders', (route) => route.fulfill({ json: { folders } }))
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.setItem('sd-sorter-entry-skip-session', '1')
    localStorage.setItem('aurora-entry-skip', '1')
  })
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
  const row = (name: string) => page.locator(`#folder-tree .folder-row-open[data-path="${ROOT}/${name}"]`)
  await expect(row('day-10')).toBeVisible()
  const scrolled = () => page.evaluate(() => document.getElementById('folder-tree')!.scrollTop)
  await page.evaluate(() => { document.getElementById('folder-tree')!.scrollTop = 9999 })
  const before = await scrolled()
  expect(before).toBeGreaterThan(100)

  // Nothing new: the list stays where it was put.
  await page.evaluate(() => (window as any).FolderTreeUI.refresh())
  expect(await scrolled()).toBe(before)

  folders = [`${ROOT}/best`, ...folders]
  await page.evaluate(() => (window as any).FolderTreeUI.refresh())
  await expect(row('best')).toBeInViewport({ ratio: 0.9 })

  // Another library has other folders: none of them came just now. Its list starts at the top and does not run to one of them.
  await page.evaluate(() => { document.getElementById('folder-tree')!.scrollTop = 120 })
  folders = [...folders, `${ROOT}/zz-another`]
  await page.evaluate(() => {
    ;(window as any).LibraryWorkspace.getCurrentLibraryId = () => 'another'
    return (window as any).FolderTreeUI.refresh()
  })
  await expect(row('zz-another')).toBeAttached()
  expect(await scrolled()).toBe(0)
})

test('the folders are open and closed the way they were left, also after the program was closed', async ({ page }) => {
  const ROOT = 'D:/library'
  const folders = ['output/may', 'output/june', 'sketches/a', 'sketches/b'].map((name) => `${ROOT}/${name}`)
  await page.route('**/api/folders', (route) => route.fulfill({ json: { folders } }))
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.setItem('sd-sorter-entry-skip-session', '1')
    localStorage.setItem('aurora-entry-skip', '1')
  })
  const open = async () => {
    await page.goto('/')
    await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
  }
  const toggle = (name: string) => page.locator(`#folder-tree [data-action="toggle"][data-path="${ROOT}${name}"]`)
  await open()
  await toggle('/sketches').click()
  await expect(toggle('/sketches')).toHaveAttribute('aria-expanded', 'true')
  await open()
  await expect(toggle('/sketches')).toHaveAttribute('aria-expanded', 'true')
  await expect(toggle('/output')).toHaveAttribute('aria-expanded', 'false')

  await toggle('').click()
  await expect(toggle('/sketches')).toHaveCount(0)
  await open()
  await expect(toggle('')).toHaveAttribute('aria-expanded', 'false')
})
