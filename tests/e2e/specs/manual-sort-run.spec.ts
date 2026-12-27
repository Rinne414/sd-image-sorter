import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page } from '../fixtures/click-ledger'
import { cleanupImages, dbPath, runBackendScript, seedImages, tmpRoot } from '../fixtures/seed-images'

/**
 * A manual sort that ended could not be taken back: its own undo goes press by press and ends with it, and
 * "Recent moves and copies" did not know it. And what an undo says, and what stays on screen after it, is true.
 */

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1366, height: 768 } })

const SEED = { prefix: 'sortrun-', token: 'sortruntoken', count: 4, dir: 'e2e-sort-run' }
const home = path.join(tmpRoot, SEED.dir)
const sorted = path.join(tmpRoot, `${SEED.dir}-sorted`)
let ids: number[] = []

test.beforeEach(() => {
  fs.rmSync(sorted, { recursive: true, force: true })
  seedImages(SEED)
  ids = JSON.parse(runBackendScript(`
import json, sqlite3
with sqlite3.connect(${JSON.stringify(dbPath)}) as conn:
    print(json.dumps([row[0] for row in conn.execute("SELECT id FROM images WHERE filename LIKE 'sortrun-%' ORDER BY filename")]))
`))
})
test.afterEach(() => {
  cleanupImages(SEED.prefix, [SEED.dir, `${SEED.dir}-sorted`])
})

async function openApp(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'zh-CN')
  })
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1'
    && typeof (window as any)._switchSortingSub === 'function')
}

/** The sort is on the server; the page goes on with it as after a restart. */
async function goOnWithASort(page: Page) {
  await page.request.delete('/api/sort/session')
  const started = await page.request.post('/api/sort/start', {
    data: { image_ids: ids, mode: 'slot', operation_mode: 'move', folders: { w: path.join(sorted, 'keep'), a: path.join(sorted, 'later') } },
  })
  expect(started.ok(), await started.text()).toBe(true)
  await openApp(page)
  await page.evaluate(() => {
    const w = window as any
    w.App.switchView('sorting')
    w._switchSortingSub('manual')
  })
  await page.locator('#btn-resume-sorting').click()
  await expect(page.locator('#sort-interface')).toBeVisible()
}

const filesIn = (folder: string) => (fs.existsSync(folder) ? fs.readdirSync(folder).sort() : [])

test('a finished sort offers the way back for all of it, there and in the recent moves', async ({ page }) => {
  await goOnWithASort(page)
  for (const [key, left] of [['w', 3], ['a', 2], ['w', 1]] as const) {
    await page.keyboard.press(key)
    await expect.poll(() => filesIn(home).length).toBe(left)
    await page.waitForTimeout(400)
  }
  await page.keyboard.press('Space')

  const banner = page.locator('#pipeline-next-step')
  await expect(banner).toBeVisible()
  await expect(banner.locator('.pns-actions button').last()).toHaveText(/撤销这次移动/)
  expect([filesIn(path.join(sorted, 'keep')).length, filesIn(path.join(sorted, 'later')).length]).toEqual([2, 1])

  await page.evaluate(() => (window as any).RecentMoves.open())
  const row = page.locator('#recent-moves-list .recent-moves-row').first()
  await expect(row).toContainText('移动了 3 个文件')
  await expect(row.locator('.recent-moves-where')).toHaveText('keep、later')
  await row.getByRole('button', { name: '撤销' }).click()

  await expect.poll(() => filesIn(home)).toEqual(ids.map((_, n) => `sortrun-0${n}.png`))
  await expect(row).toContainText('已撤销')
  // "Sorting done, undo this move" is over with it.
  await expect(banner).toBeHidden()
})

test('dropping an unfinished sort says that its files stay and where to take them back', async ({ page }) => {
  await goOnWithASort(page)
  await page.keyboard.press('w')
  await expect.poll(() => filesIn(home).length).toBe(3)
  await page.waitForTimeout(400)
  await page.keyboard.press('Escape')
  await page.locator('#btn-discard-session').click()
  await page.locator('#btn-confirm-ok').click()
  await expect(page.locator('#toast-container .toast.success').last()).toContainText('它分好的 1 个文件留在现在的位置')
  expect(filesIn(path.join(sorted, 'keep'))).toHaveLength(1)
})

test('what an undo left alone is said in the language of the page, whatever the file is called', async ({ page }) => {
  const token = 'd'.repeat(32)
  await page.route('**/api/batch-move/undo', (route) => route.fulfill({ json: { status: 'started', run_token: token } }))
  await page.route('**/api/batch-move/progress', (route) => route.fulfill({
    json: {
      status: 'done', current: 2, total: 2, moved: 1, errors: 1, operation: 'undo', run_kind: 'undo', run_token: token,
      recent_errors: [{
        image_id: 1,
        filename: '灯塔.png',
        error: "another file named '灯塔.png' is already in '图'. Move or rename it, then undo again. / “图”里已经有另一个“灯塔 a very long english name.png”。请先把它移走或改名，再撤销",
      }],
    },
  }))
  await openApp(page)
  const toast = page.locator('#toast-container .toast').last()
  await page.evaluate((run) => (window as any).undoGalleryMove(run, false), token)
  await expect(toast).toContainText('1 张保持现状。“图”里已经有另一个“灯塔 a very long english name.png”。请先把它移走或改名，再撤销')
  await expect(toast).not.toContainText('another file')

  await page.evaluate(() => (window as any).I18n.setLang('en'))
  await page.evaluate((run) => (window as any).undoGalleryMove(run, false), token)
  await expect(page.locator('#toast-container .toast').last()).toContainText("another file named '灯塔.png' is already in '图'. Move or rename it, then undo again.")
  await expect(page.locator('#toast-container .toast').last()).not.toContainText('请先')
})

test('an undo that empties the folder shown in the gallery leads back to all folders; one that does not stays there', async ({ page }) => {
  const token = 'c'.repeat(32)
  await page.route('**/api/batch-move/undo', (route) => route.fulfill({ json: { status: 'started', run_token: token } }))
  await page.route('**/api/batch-move/progress', (route) => route.fulfill({
    json: { status: 'done', current: 1, total: 1, moved: 1, errors: 0, operation: 'undo', run_kind: 'undo', run_token: token, recent_errors: [] },
  }))
  await openApp(page)
  const line = page.locator('#folder-tree-browsing')
  const folderOf = () => page.evaluate(() => (window as any).App.AppState.filters.folder ?? null)
  const undoIn = async (folder: string) => {
    await page.evaluate((shown) => (window as any).FolderTreeUI.browse(shown), folder)
    await expect(line).toBeVisible()
    await page.evaluate((run) => (window as any).undoGalleryMove(run, false), token)
  }
  await undoIn(path.join(sorted, 'a folder that is empty now'))
  await expect(line).toHaveCount(0)
  expect(await folderOf()).toBeNull()

  await undoIn(home)
  await expect(page.locator('#toast-container .toast.success').last()).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(line).toBeVisible()
  expect(await folderOf()).not.toBeNull()
})

test('the folder counts on the left follow a move by a rule and its undo', async ({ page }) => {
  const asked: string[] = []
  await openApp(page)
  page.on('request', (request) => { if (request.url().endsWith('/api/folders')) asked.push(request.url()) })
  const before = asked.length
  await page.route('**/api/batch-move/progress', (route) => route.fulfill({
    json: { status: 'done', current: 2, total: 2, moved: 2, errors: 0, operation: 'move', run_token: 'e'.repeat(32), recent_errors: [] },
  }))
  await page.evaluate(() => {
    const w = window as any
    w.App.switchView('sorting')
    w._switchSortingSub('autosep')
    w.showAutosepMoveProgress(2)
    void w.pollAutosepMoveProgress(2, '')
  })
  await expect(page.locator('#pipeline-next-step')).toBeVisible()
  await expect.poll(() => asked.length).toBeGreaterThan(before)
})

test('a double click on the answer of a question does not go through to the picture behind it', async ({ page }) => {
  await openApp(page)
  // Only this spec's pictures: other specs leave newer ones in the shared test library.
  await page.locator('#gallery-search-input').fill(SEED.token)
  await page.locator('#gallery-search-input').press('Enter')
  const card = page.locator(`.gallery-item[data-id="${ids[0]}"]`)
  await expect(card).toBeVisible()
  const opened = await page.evaluate(() => {
    const w = window as any
    w.__behind = []
    for (const type of ['pointerdown', 'mousedown', 'click', 'dblclick']) {
      document.addEventListener(type, (event) => w.__behind.push(`${type} ${(event.target as Element).closest('.gallery-item') ? 'picture' : 'other'}`))
    }
    w.App.showConfirm('Move?', 'Move two pictures', () => { w.__behind.push('yes') })
    return true
  })
  expect(opened).toBe(true)
  const ok = page.locator('#btn-confirm-ok')
  await expect(ok).toBeVisible()
  const box = (await ok.boundingBox())!
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(at.x, at.y)
  await page.mouse.down({ clickCount: 1 })
  await page.mouse.up({ clickCount: 1 })
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/visible/)
  await page.waitForTimeout(120)
  await page.mouse.down({ clickCount: 2 })
  await page.mouse.up({ clickCount: 2 })
  const behind: string[] = await page.evaluate(() => (window as any).__behind)
  expect(behind.filter((one) => one.startsWith('yes'))).toEqual(['yes'])
  expect(behind.filter((one) => one.startsWith('dblclick') || one.endsWith('picture'))).toEqual([])
  await expect(page.locator('#image-modal')).not.toHaveClass(/visible/)
  // An ordinary double click on a picture still opens it.
  await card.dblclick()
  await expect(page.locator('#image-modal')).toHaveClass(/visible/)
})

test('a sort whose start is answered after its page was left takes no key pressed on another page', async ({ page }) => {
  await goOnWithASort(page)
  await page.evaluate(() => {
    const w = window as any
    w.App.switchView('gallery')
    // The late answer: it puts the sort and its keys up although nobody is there any more.
    w.activateSortingUi('slot')
  })
  await page.keyboard.press('w')
  await page.waitForTimeout(400)
  expect(filesIn(home)).toHaveLength(4)
  expect(filesIn(path.join(sorted, 'keep'))).toEqual([])

  await page.evaluate(() => {
    const w = window as any
    w.App.switchView('sorting')
    w._switchSortingSub('manual')
  })
  const goOn = page.locator('#btn-resume-sorting')
  const isRunning = page.locator('#sort-interface')
  await expect.poll(async () => (await goOn.isVisible()) || isRunning.isVisible()).toBe(true)
  if (await goOn.isVisible()) await goOn.click()
  await expect(isRunning).toBeVisible()
  await page.keyboard.press('w')
  await expect.poll(() => filesIn(path.join(sorted, 'keep')).length).toBe(1)
})
