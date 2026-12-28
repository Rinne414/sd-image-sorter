import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page, type Route } from '../fixtures/click-ledger'
import { cleanupImages, dbPath, runBackendScript, seedImages, tmpRoot } from '../fixtures/seed-images'

/**
 * Keys pressed faster than the program answers: each one does what it was meant for on the picture that was
 * shown, or nothing. An undo takes back the press before it, never an older one.
 */

test.describe.configure({ mode: 'serial' })
test.use({ viewport: { width: 1366, height: 768 } })

const SEED = { prefix: 'sortquick-', token: 'sortquicktoken', count: 4, dir: 'e2e-sort-quick' }
const home = path.join(tmpRoot, SEED.dir)
const sorted = path.join(tmpRoot, `${SEED.dir}-sorted`)
const folders = { w: path.join(sorted, 'keep'), a: path.join(sorted, 'later') }
let ids: number[] = []

test.beforeEach(() => {
  fs.rmSync(sorted, { recursive: true, force: true })
  seedImages(SEED)
  ids = JSON.parse(runBackendScript(`
import json, sqlite3
with sqlite3.connect(${JSON.stringify(dbPath)}) as conn:
    print(json.dumps([row[0] for row in conn.execute("SELECT id FROM images WHERE filename LIKE '${SEED.prefix}%' ORDER BY filename")]))
`))
})
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.request.delete('/api/sort/session')
  cleanupImages(SEED.prefix, [SEED.dir, `${SEED.dir}-sorted`])
})

/** The sort runs on the server; the page goes on with it. */
async function goOnWithASort(page: Page, pictures: number[]) {
  await page.request.delete('/api/sort/session')
  const started = await page.request.post('/api/sort/start', { data: { image_ids: pictures, mode: 'slot', operation_mode: 'move', folders } })
  expect(started.ok(), await started.text()).toBe(true)
  await page.addInitScript(() => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1' && typeof (window as any)._switchSortingSub === 'function')
  await page.evaluate(() => {
    (window as any).App.switchView('sorting');
    (window as any)._switchSortingSub('manual')
  })
  await page.locator('#btn-resume-sorting').click()
  await expect(page.locator('#sort-interface')).toBeVisible()
}

const pressOf = (route: Route) => {
  const asked = new URL(route.request().url()).searchParams
  return [asked.get('action'), asked.get('folder_key')].filter(Boolean).join(' ')
}

/** Presses of the page as the program gets them; the next answer waits for let(). */
async function holdPresses(page: Page) {
  const sent: string[] = []
  let open: () => void = () => {}
  let gate: Promise<void> | null = null
  await page.route('**/api/sort/action?**', async (route) => {
    sent.push(pressOf(route))
    await gate
    await route.continue()
  })
  return {
    sent,
    hold: () => { gate = new Promise((resolve) => { open = resolve }) },
    let: () => { gate = null; open() },
  }
}

const filesIn = (folder: string) => (fs.existsSync(folder) ? fs.readdirSync(folder).sort() : [])
const name = (n: number) => `${SEED.prefix}0${n}.png`
const shown = (page: Page) => page.evaluate(() => (window as any).ManualSortState?.currentImage?.id ?? null)
const isStill = (page: Page) => page.evaluate(() => (window as any).ManualSortState?.isProcessing === false)

test('Z right after a key takes back that key, not the picture sorted before it', async ({ page }) => {
  await goOnWithASort(page, ids)
  await page.keyboard.press('w')
  await expect.poll(() => filesIn(folders.w)).toEqual([name(0)])
  await expect(page.locator('#sort-progress-text')).toHaveText('1 / 4')
  await page.waitForTimeout(300)

  const presses = await holdPresses(page)
  await page.keyboard.press('a')
  await page.keyboard.press('z')
  await expect.poll(() => presses.sent).toEqual(['move a', 'undo'])
  await expect(page.locator('#sort-progress-text')).toHaveText('1 / 4')

  expect(filesIn(folders.w)).toEqual([name(0)])
  expect(filesIn(folders.a)).toEqual([])
  expect(filesIn(home)).toEqual([name(1), name(2), name(3)])
})

test('Z while the last picture is on its way brings it back, and the sort goes on', async ({ page }) => {
  await goOnWithASort(page, ids.slice(0, 2))
  await page.keyboard.press('w')
  await expect(page.locator('#sort-progress-text')).toHaveText('1 / 2')
  await page.waitForTimeout(300)
  const presses = await holdPresses(page)
  presses.hold()
  await page.keyboard.press('a')
  await expect.poll(() => presses.sent).toEqual(['move a'])
  await page.keyboard.press('z')
  presses.let()

  await expect.poll(() => presses.sent).toEqual(['move a', 'undo'])
  await expect.poll(() => filesIn(home)).toContain(name(1))
  await expect(page.locator('#sort-interface')).toBeVisible()
  await expect(page.locator('#sort-progress-text')).toHaveText('1 / 2')
  await expect(page.locator('#toast-container')).not.toContainText('Sorting complete')
  // It is still there to be sorted.
  await page.waitForTimeout(300)
  await page.keyboard.press('w')
  await expect.poll(() => filesIn(folders.w)).toEqual([name(0), name(1)])
})

test('keys pressed while one is on its way, or after Esc, sort nothing and take nothing back', async ({ page }) => {
  await goOnWithASort(page, ids)
  const presses = await holdPresses(page)
  presses.hold()
  await page.keyboard.press('w')
  await expect.poll(() => presses.sent).toEqual(['move w'])
  await page.keyboard.press('a')
  await page.keyboard.press('Escape')
  await page.keyboard.press('a')
  await page.keyboard.press('z')
  presses.let()

  await expect(page.locator('#sort-interface')).toBeHidden()
  // The press before Esc counts, and what is left is said after it.
  await expect(page.locator('#toast-container')).toContainText('1 sorted, 0 skipped, 3 left')
  await page.waitForTimeout(500)
  expect(presses.sent).toEqual(['move w'])
  expect(filesIn(folders.a)).toEqual([])
})

test('a press the program refuses shows the picture again, and the Z waiting behind it is dropped', async ({ page }) => {
  await goOnWithASort(page, ids)
  await page.keyboard.press('w')
  await expect(page.locator('#sort-progress-text')).toHaveText('1 / 4')
  await page.waitForTimeout(300)
  const sent: string[] = []
  await page.route('**/api/sort/action?**', (route) => {
    sent.push(pressOf(route))
    return route.fulfill({ status: 500, json: { detail: 'the disk is full' } })
  })
  await page.keyboard.press('a')
  await page.keyboard.press('z')

  await expect(page.locator('#toast-container .toast.error')).toBeVisible()
  await expect.poll(() => isStill(page)).toBe(true)
  await expect(page.locator('.current-image-wrapper')).not.toHaveClass(/fly-/)
  await expect(page.locator('.current-image-wrapper')).toHaveCSS('opacity', '1')
  expect(sent).toEqual(['move a'])
  expect(await shown(page)).toBe(ids[1])
  expect(filesIn(folders.w)).toEqual([name(0)])
})

for (const [mode, key] of [['slot', 'w'], ['cull', 'd'], ['bracket', 'ArrowLeft']] as const) {
  test(`a key pressed before the first picture stands there sorts nothing (${mode})`, async ({ page }) => {
    await page.request.delete('/api/sort/session')
    await page.addInitScript(() => {
      localStorage.setItem('aurora-entry-skip', '1')
      localStorage.setItem('sd-image-sorter-lang', 'en')
    })
    await page.goto('/')
    await page.waitForFunction(() => document.documentElement.dataset.appReady === '1' && typeof (window as any)._switchSortingSub === 'function')
    await page.evaluate(() => {
      (window as any).App.switchView('sorting');
      (window as any)._switchSortingSub('manual')
    })
    const sent: string[] = []
    // Nothing is really sorted: what is asked is whether the page sends the press.
    await page.route('**/api/sort/action?**', (route) => { sent.push(pressOf(route)); return route.abort() })
    let arrive: () => void = () => {}
    const pictures = new Promise<void>((resolve) => { arrive = resolve })
    let hasStarted = false
    await page.route('**/api/sort/start**', (route) => { hasStarted = true; return route.continue() })
    // Before the start the page asks here whether a sort is still open.
    await page.route('**/api/sort/current**', async (route) => { if (hasStarted) await pictures; await route.continue().catch(() => {}) })

    await page.locator(`.sort-mode-btn[data-sort-mode="${mode}"]`).click()
    if (mode === 'slot') {
      await page.locator('input[name="manual-sort-operation"][value="copy"]').check({ force: true })
      await page.locator('.folder-path-input[data-key="w"]').fill(folders.w)
    }
    await page.locator('#btn-start-sorting').click()
    await expect.poll(() => page.evaluate('ManualSortState.active')).toBe(true)
    await page.keyboard.press(key)
    arrive()
    await expect.poll(() => shown(page)).not.toBeNull()
    expect(sent).toEqual([])
    await page.keyboard.press(key)
    await expect.poll(() => sent.length).toBe(1)
  })
}
