import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

import { expect, test, type Page } from '../fixtures/click-ledger'

/**
 * Make a set: new pictures -> pick by prompt -> cover -> order -> export, on one page.
 * Real library rows, files and export; only the detector's answer is fixed.
 */

test.describe.configure({ mode: 'serial' })

const repoRoot = path.resolve(__dirname, '..', '..', '..')
const root = path.join(repoRoot, '.tmp', 'make-set')
const venv = process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']
const venvPython = path.join(repoRoot, 'backend', 'venv', ...venv)
const python = process.env.PW_BACKEND_PYTHON || (fs.existsSync(venvPython) ? venvPython : 'python')
const databasePath = process.env.SD_IMAGE_SORTER_DB_PATH || path.join(repoRoot, 'data', 'images.db')
const SECRET = 'make-set secret prompt'

function py(script: string): string {
  return execFileSync(python, ['-X', 'utf8', '-c', script], { cwd: repoRoot }).toString('utf8').trim()
}

/** Oldest to newest: A1, B1, A2, A3 (one prompt, another program's picture in between), C1, D1. */
function seed(): number[] {
  return JSON.parse(py(`
import json, shutil, sqlite3, datetime
from pathlib import Path
from PIL import Image, PngImagePlugin
root = Path(${JSON.stringify(root)})
shutil.rmtree(root, ignore_errors=True)
(root / "src").mkdir(parents=True)
now = datetime.datetime.now() + datetime.timedelta(minutes=5)
ids = []
with sqlite3.connect(${JSON.stringify(databasePath)}) as conn:
    conn.execute("DELETE FROM images WHERE filename LIKE 'make-set-%'")
    for n, (prompt, generator) in enumerate([("A", "nai"), ("B", "comfyui"), ("A", "nai"), ("A", "nai"), ("C", "comfyui"), ("D", "comfyui")]):
        path = root / "src" / f"make-set-{n}.png"
        info = PngImagePlugin.PngInfo(); info.add_text("parameters", ${JSON.stringify(SECRET)})
        Image.effect_noise((240, 320), 60 + n * 5).convert("RGB").save(path, pnginfo=info)
        stat = path.stat()
        made = (now + datetime.timedelta(seconds=n)).strftime("%Y-%m-%d %H:%M:%S")
        cur = conn.execute("INSERT INTO images (path, filename, generator, prompt, width, height, file_size, source_size, source_mtime_ns, is_readable, metadata_status, created_at, library_order_time) VALUES (?,?,?,?,240,320,?,?,?,1,'complete',?,?)",
            (str(path.resolve()), path.name, generator, prompt + " ${SECRET}", stat.st_size, stat.st_size, stat.st_mtime_ns, made, made))
        ids.append(cur.lastrowid)
print(json.dumps(ids))
`))
}

async function open(page: Page, ids: number[], detect = 200, classes = ['breasts', 'pussy']) {
  await page.addInitScript(() => localStorage.setItem('sd-image-sorter-lang', 'en'))
  // Other specs leave pictures of their own in this library.
  await page.route('**/api/new-pictures?**', (route) => route.fulfill({ json: { ids, count: ids.length, newest_time: null, remembered: false, after: null } }))
  await page.route('**/api/censor/detect', (route) => route.fulfill(detect === 200
    ? { json: { status: 'ok', model_classes: classes, detections: classes.includes('person') ? [{ class: 'person', box: [0, 0, 90, 90] }] : [{ class: 'pussy', box: [40, 60, 120, 140] }, { class: 'breasts', box: [0, 0, 30, 30] }] } }
    : { status: detect, json: { detail: 'no model' } }))
  await page.goto('/?view=makeset')
  await expect(page.locator('.ms-batch').first()).toBeVisible()
}

/** The step's first line is below the step bar, also when the page before was scrolled down. */
async function expectTopOfStep(page: Page, first: string) {
  await expect.poll(() => page.evaluate((selector) => {
    const bar = document.querySelector('.ms-bar')!.getBoundingClientRect()
    return document.querySelector(selector)!.getBoundingClientRect().top - bar.bottom
  }, first)).toBeGreaterThanOrEqual(0)
}

const saved = (page: Page) => page.waitForResponse((answer) => answer.url().endsWith('/api/make-set') && answer.request().method() === 'PATCH')

test.beforeEach(async ({ request }) => {
  await request.patch('/api/make-set', { data: {} })
})

test('one prompt is one batch, and the set goes from picking to files without its prompts', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const [a1, b1, a2, a3, c1, d1] = seed()
  await open(page, [a1, b1, a2, a3, c1, d1])

  // Newest first: C and D (different prompts), then B, then the three of prompt A although B was made in between.
  const batches = page.locator('.ms-batch')
  const idsOf = (index: number) => batches.nth(index).locator('.ms-tile').evaluateAll((tiles) => tiles.map((tile) => Number((tile as HTMLElement).dataset.imageId)))
  await expect(batches).toHaveCount(2)
  expect(await idsOf(0)).toEqual([b1, c1, d1])
  expect(await idsOf(1)).toEqual([a1, a2, a3])
  await expect(batches.nth(1).locator('h3')).toContainText('3 from one prompt')

  // None of the first batch; undo brings it back; leave it out again.
  await page.keyboard.press('Enter')
  await expect(batches.nth(1)).toHaveClass(/is-now/)
  await page.keyboard.press('z')
  await expect(batches.nth(0)).toHaveClass(/is-now/)
  await page.keyboard.press('Enter')

  // The large view flips inside the batch; Space keeps; Enter afterwards goes on, not back into it.
  await batches.nth(1).locator('.ms-look').first().click()
  const large = page.locator('.ms-look-dialog')
  await expect(large.locator('.ms-num')).toHaveText('1 / 3')
  await page.keyboard.press('ArrowRight')
  await expect(large.locator('.ms-num')).toHaveText('2 / 3')
  await page.keyboard.press(' ')
  await page.keyboard.press('Escape')
  await expect(large).toHaveCount(0)
  await expect(batches.nth(1).locator('.is-kept .ms-tile')).toHaveAttribute('data-image-id', String(a2))
  await page.keyboard.press('3')
  await expect(batches.nth(1).locator('.is-kept')).toHaveCount(2)
  const written = saved(page)
  await page.keyboard.press('Enter')
  await written

  // A reload continues where it was.
  await page.reload()
  await expect(page.locator('#make-set-to-censor')).toContainText('2')
  await page.click('#make-set-to-censor')

  // The detector names its finds "class"; only what has to be covered counts.
  const checks = page.locator('.ms-check')
  await expect(checks).toHaveCount(2)
  await expectTopOfStep(page, '.ms-check')
  await expect(checks.first()).toContainText('Covered areas: 1')
  await expect(checks.last()).toContainText('Covered areas: 1')

  // Add one area by dragging, then agree with it.
  await checks.first().getByRole('button', { name: 'Change' }).click()
  const canvas = page.locator('.ms-editor canvas')
  await expect(canvas).toHaveAttribute('data-scale', /.+/)
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.7)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.9, { steps: 4 })
  await page.mouse.up()
  await expect(page.locator('.ms-dock')).toContainText('Covered areas: 2')
  await page.keyboard.press('Escape')
  await page.click('#make-set-all-fine')

  await expectTopOfStep(page, '.ms-lead')

  // The later one becomes the cover.
  const figures = page.locator('.ms-order figure')
  await expect(figures.first()).toHaveAttribute('data-image-id', String(a2))
  await figures.first().focus()
  await page.keyboard.press('ArrowRight')
  await expect(figures.first()).toHaveAttribute('data-image-id', String(a3))
  await page.click('#make-set-to-export')

  await expect(page.locator('#make-set-name')).toBeVisible()
  await expectTopOfStep(page, 'label:has(#make-set-name), label[for="make-set-name"]')

  const target = path.join(root, 'ready')
  await page.fill('#make-set-name', 'yuki')
  await page.fill('#make-set-folder', target)
  await page.click('#make-set-export')
  await expect(page.locator('.ms-result')).toContainText('All 2 written')
  const [folder] = fs.readdirSync(target)
  expect(folder).toMatch(/^\d{8}-yuki$/)
  const files = fs.readdirSync(path.join(target, folder)).sort()
  expect(files.map((name) => name.slice(8))).toEqual(['yuki001.png', 'yuki002.png'])
  for (const name of files) expect(fs.readFileSync(path.join(target, folder, name)).includes(SECRET)).toBe(false)
  // File 1 is A3 with one area, file 2 is A2 with two: compare the pixels with the originals.
  const changed = JSON.parse(py(`
import json
from pathlib import Path
from PIL import Image, ImageChops
out = Path(${JSON.stringify(path.join(target, folder))})
src = Path(${JSON.stringify(path.join(root, 'src'))})
def diff(a, b, area): return ImageChops.difference(Image.open(a).convert("RGB").crop(area), Image.open(b).convert("RGB").crop(area)).getbbox() is not None
rows = []
for name, original in ((sorted(out.iterdir())[0], src / "make-set-3.png"), (sorted(out.iterdir())[1], src / "make-set-2.png")):
    rows.append([diff(name, original, (40, 60, 120, 140)), diff(name, original, (150, 230, 210, 280)), diff(name, original, (0, 0, 240, 55))])
print(json.dumps(rows))
`))
  expect(changed).toEqual([[true, false, false], [true, true, false]])

  // A later change to a covered area: the files on disk are not this set any more, and the page says nothing else.
  await page.locator('.ms-step[data-step="censor"]').click()
  await checks.last().getByRole('button', { name: 'Change' }).click()
  await expect(page.getByRole('button', { name: 'This one is fine' })).toBeEnabled()
  const again = (await canvas.boundingBox())!
  await page.mouse.click(again.x + again.width * 0.8, again.y + again.height * 0.8)
  await expect(page.locator('.ms-dock')).toContainText('Covered areas: 1')
  await page.locator('.ms-step[data-step="export"]').click()
  await expect(page.locator('.ms-result')).toHaveCount(0)
  await page.locator('.ms-step[data-step="censor"]').click()
  await checks.last().getByRole('button', { name: 'Change' }).click()
  await page.keyboard.press('z')
  await expect(page.locator('.ms-dock')).toContainText('Covered areas: 2')
  await page.locator('.ms-step[data-step="export"]').click()
  await expect(page.locator('.ms-result')).toContainText('All 2 written')

  // The next set starts without the pictures already gone through; Undo puts them back.
  await page.click('#make-set-start-next')
  await expect(page.locator('.ms-empty')).toBeVisible()
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.ms-result')).toContainText('All 2 written')
  expect(errors).toEqual([])
})

test('leaving the page while the files are being written is asked about first', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await open(page, seed(), 200, ['pussy'])
  await page.keyboard.press('1')
  await page.keyboard.press('2')
  await page.click('#make-set-to-censor')
  await page.click('#make-set-all-fine')
  await page.click('#make-set-to-export')
  const target = path.join(root, 'left')
  await page.fill('#make-set-folder', target)
  let letGo: () => void = () => {}
  const isOpen = new Promise<void>((resolve) => { letGo = resolve })
  await page.route('**/api/make-set/picture', async (route) => { await isOpen; await route.continue() })
  await page.click('#make-set-export')
  await expect(page.locator('#make-set-export')).toContainText('Writing 1 of 2')

  const question = page.waitForEvent('dialog')
  void page.evaluate(() => window.location.reload()).catch(() => {})
  const dialog = await question
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss()
  letGo()
  await expect(page.locator('.ms-result')).toContainText('All 2 written')
  // Written: nothing is asked any more.
  await page.reload()
  await expect(page.locator('.ms-bar')).toBeVisible()
})

test('a picture that could not be checked never goes out unseen', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  const ids = seed()
  await open(page, ids, 503)
  await page.keyboard.press('1')
  await page.click('#make-set-to-censor')
  await expect(page.locator('.ms-check')).toContainText('Could not check')
  await expect(page.locator('.ms-notice')).toContainText('could not be checked')
  // "All fine" opens it instead of agreeing.
  await page.click('#make-set-all-fine')
  await expect(page.locator('.ms-editor canvas')).toBeVisible()
  // The export refuses until it was looked at.
  await page.locator('.ms-step[data-step="export"]').click()
  await expect(page.locator('#make-set-export')).toBeDisabled()
  await expect(page.locator('.ms-notice')).toContainText('Not looked at yet: 1')
  await page.getByRole('button', { name: 'Have a look' }).click()
  await page.getByRole('button', { name: 'This one is fine' }).click()
  await page.click('#make-set-to-export')
  await expect(page.locator('#make-set-export')).toBeEnabled()
})

test('a picture is seen while it is still being checked, in the size it keeps', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await open(page, seed())
  let answer = () => {}
  const held = new Promise<void>((resolve) => { answer = resolve })
  await page.route('**/api/censor/detect', async (route) => { await held; await route.fallback() })
  await page.keyboard.press('1')
  await page.click('#make-set-to-censor')
  const card = page.locator('.ms-check').first()
  await expect(card).toContainText('Checking')
  const drawn = () => card.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1)
    return { alpha: data[3], shape: Math.round((100 * canvas.width) / canvas.height) }
  })
  await expect.poll(drawn).toEqual({ alpha: 255, shape: 75 })
  const before = await card.boundingBox()
  answer()
  await expect(card).toContainText('Covered areas: 1')
  await expect.poll(async () => Math.abs((await card.boundingBox())!.width - before!.width)).toBeLessThan(2)
})

test('a general model that finds no such parts counts as not checked, and holding Enter agrees with nothing', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await open(page, seed(), 200, ['person', 'car'])
  for (const key of ['1', '2', '3']) await page.keyboard.press(key)
  await page.click('#make-set-to-censor')
  await expect(page.locator('.ms-notice')).toContainText('could not be checked: 3')
  await page.locator('.ms-check').first().getByRole('button', { name: 'Change' }).click()
  await expect(page.getByRole('button', { name: 'This one is fine' })).toBeEnabled()
  await page.locator('.ms-editor canvas').hover()
  await page.keyboard.down('Enter')
  for (let n = 0; n < 5; n += 1) await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await expect(page.locator('.ms-strip .is-ok')).toHaveCount(1)

  // A picture can leave the set from here; what is still unseen keeps its mark.
  await page.getByRole('button', { name: 'Leave out of the set' }).click()
  await expect(page.locator('.ms-strip button')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(page.locator('.ms-check.needs-look')).toHaveCount(1)
})

test('a kept picture stays in the set when the chosen days no longer reach it', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  const ids = seed()
  await open(page, ids)
  await page.keyboard.press('1')
  await expect(page.locator('#make-set-to-censor')).toContainText('1')
  await page.route('**/api/new-pictures?**', (route) => route.fulfill({ json: { ids: ids.slice(3), count: 3, newest_time: null, remembered: false, after: null } }))
  await page.selectOption('#make-set-days', '1')
  await expect(page.locator('.ms-tile')).toHaveCount(4)
  await expect(page.locator('#make-set-to-censor')).toContainText('1')
})

test('Esc and Back close the large view and the editor, not the page', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  // With the entry page on, Esc on a plain page goes Home: an open layer has to come first.
  await page.addInitScript(() => localStorage.removeItem('aurora-entry-skip'))
  await open(page, seed())
  const here = async () => {
    await expect(page.locator('#view-makeset')).toHaveClass(/active/)
    await expect(page.locator('body')).not.toHaveClass(/entry-active/)
  }
  const large = page.locator('.ms-look-dialog')
  await page.locator('.ms-look').first().click()
  await page.keyboard.press('Escape')
  await expect(large).toHaveCount(0)
  await here()
  await page.locator('.ms-look').first().click()
  await page.goBack()
  await expect(large).toHaveCount(0)
  await here()

  await page.keyboard.press('1')
  await page.click('#make-set-to-censor')
  await page.locator('.ms-check').getByRole('button', { name: 'Change' }).click()
  await expect(page.locator('.ms-editor')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.ms-check')).toHaveCount(1)
  await here()
})

test('a choice made just before switching libraries is saved to its own library', async ({ page, request }) => {
  const made = await request.post('/api/libraries', { data: { name: `make-set-other-${Date.now()}` } })
  const body = await made.json()
  const other = (body.library ?? body).id
  try {
    await page.setViewportSize({ width: 1366, height: 768 })
    const ids = seed()
    await open(page, ids)
    const written = saved(page)
    await page.keyboard.press('1')
    await page.evaluate((id) => (window as any).LibraryWorkspace.setCurrentLibraryId(id), other)
    const sent = (await written).request()
    expect(sent.headers()['x-sd-library-id']).not.toBe(other)
    const inOther = await request.get('/api/make-set', { headers: { 'X-SD-Library-Id': other } })
    expect(Object.keys((await inOther.json()).state?.choice ?? {})).toEqual([])
  } finally {
    // Left behind, it shows up in the library menu of every later spec.
    await request.delete(`/api/libraries/${encodeURIComponent(other)}`)
  }
})

test('the Large button reads on a bright picture, and a finished import does not cover the steps', async ({ page }) => {
  const ids = seed()
  await open(page, ids)
  const look = page.locator('.ms-look').first()
  const alpha = () => look.evaluate((button) => {
    const parts = getComputedStyle(button).backgroundColor.match(/[\d.]+/g)!.map(Number)
    return parts.length === 4 ? parts[3] : 1
  })
  expect(await alpha()).toBeGreaterThan(0.75)
  await look.hover()
  await expect.poll(alpha).toBeGreaterThan(0.75)

  await page.evaluate(() => (window as any).App.showPipelineNextStep({ title: 'Imported 3 images. What next?', actions: [] }))
  await expect(page.locator('#pipeline-next-step')).toBeHidden()
})

test('Home, the More menu and the catalog all lead here', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.removeItem('aurora-entry-skip')
  })
  await page.goto('/')
  await page.click('#entry-mission-set')
  await expect(page.locator('#view-makeset')).toHaveClass(/active/)
  await expect(page.locator('#nav-tab-makeset')).toBeVisible()
  await page.click('#nav-tab-gallery')
  await page.click('#nav-tools-toggle')
  await page.click('#nav-tools-makeset')
  await expect(page.locator('#view-makeset')).toHaveClass(/active/)
})
