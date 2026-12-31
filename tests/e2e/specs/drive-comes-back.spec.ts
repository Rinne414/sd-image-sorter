import path from 'node:path'

import { expect, test, type APIRequestContext, type Page } from '../fixtures/click-ledger'
import { markModelsReady } from '../fixtures/model-status'
import { dbPath, runBackendScript, tmpRoot } from '../fixtures/seed-images'

/**
 * A drive that is not connected: the program says that the files cannot be found, never that the library is
 * empty, and once the drive is there again the pictures come back by themselves with everything on them.
 */

test.use({ viewport: { width: 1366, height: 768 } })

const PICTURES = 5

interface Shelf { id: string, name: string, folder: string, away: string, root: string }
let shelf: Shelf

/** Moving a folder waits for the program to let go of the pictures it is just reading. */
const move = (from: string, to: string) => runBackendScript(`
import os, time
for turn in range(100):
    try:
        os.rename(${JSON.stringify(from)}, ${JSON.stringify(to)})
        break
    except PermissionError:
        time.sleep(0.1)
else:
    raise SystemExit("the folder could not be moved")
`)

async function ownLibrary(request: APIRequestContext, count = PICTURES): Promise<Shelf> {
  const name = `drive-${Date.now()}-${process.env.TEST_WORKER_INDEX || 0}`
  const { library } = await (await request.post('/api/libraries', { data: { name } })).json()
  const root = path.join(tmpRoot, 'drive-comes-back', name)
  const folder = path.join(root, 'drive', 'pictures')
  runBackendScript(`
import sqlite3
from pathlib import Path
from PIL import Image
folder = Path(${JSON.stringify(folder)})
folder.mkdir(parents=True)
with sqlite3.connect(${JSON.stringify(dbPath)}, timeout=30) as conn:
    for n in range(${count}):
        path = folder / f"${name}-{n}.png"
        Image.effect_noise((240, 320), 40 + n * 12).convert("RGB").save(path)
        stat = path.stat()
        conn.execute("INSERT INTO images (path, filename, generator, prompt, width, height, file_size, source_size, source_mtime_ns, is_readable, metadata_status, user_rating, library_id) VALUES (?,?,'nai','red umbrella',240,320,?,?,?,1,'complete',?,?)",
            (str(path), path.name, stat.st_size, stat.st_size, stat.st_mtime_ns, 5 if n == 0 else 0, ${JSON.stringify(library.id)}))
`)
  return { id: library.id, name, folder, away: path.join(root, 'away'), root }
}

async function open(page: Page, view: 'entry' | 'gallery', lang = 'en') {
  await markModelsReady(page, [])
  await page.addInitScript(([id, language, isEntry]) => {
    localStorage.setItem('sd-image-sorter-lang', language as string)
    localStorage.setItem('sd-library-workspace-v1', JSON.stringify({ v: 2, currentId: id }))
    if (isEntry) {
      localStorage.removeItem('aurora-entry-skip')
      sessionStorage.removeItem('sd-sorter-entry-skip-session')
    }
  }, [shelf.id, lang, view === 'entry'] as const)
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.appReady)).toBe('1')
}

const lookAgain = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')))

test.afterEach(async ({ page, request }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await request.delete(`/api/libraries/${shelf.id}`)
  runBackendScript(`import shutil; shutil.rmtree(${JSON.stringify(shelf.root)}, ignore_errors=True)`)
})

for (const [lang, words] of [['en', 'plug it in and they come back by themselves'], ['zh-CN', '接好后图会自己回来']] as const) {
  test(`the pictures of a drive come back to the Gallery when it is there again (${lang})`, async ({ page, request }) => {
    shelf = await ownLibrary(request)
    move(shelf.folder, shelf.away)
    await open(page, 'gallery', lang)
    const card = page.locator('#gallery-empty-state')
    await expect(page.locator('#gallery-unreadable-banner')).toBeVisible({ timeout: 15_000 })
    await expect(card.locator('h3')).toHaveAttribute('data-i18n', 'gallery.allMissingTitle')
    await expect(card.locator('h3 + p')).toContainText(words)
    // The first steps are for a library that never had a picture.
    await expect(card.locator('.onboarding-steps')).toBeHidden()

    move(shelf.away, shelf.folder)
    await lookAgain(page)

    await expect(page.locator('#gallery-grid .gallery-item')).toHaveCount(PICTURES)
    await expect(page.locator('#gallery-unreadable-banner')).toBeHidden()
    await expect(page.locator('.toast').filter({ hasText: String(PICTURES) }).first()).toBeVisible()
  })
}

test('the first page says that the files cannot be found, and shows the pictures once they are back', async ({ page, request }) => {
  shelf = await ownLibrary(request)
  move(shelf.folder, shelf.away)
  await open(page, 'entry')
  const cover = page.locator('#entry-hero-credit')
  await expect(page.locator('#entry-page')).toBeVisible()
  await expect(cover).toContainText('cannot be found', { timeout: 15_000 })
  await expect(cover).not.toContainText('library is empty')
  await expect(page.locator('#entry-count-gallery')).toHaveText('0')

  move(shelf.away, shelf.folder)
  await page.waitForTimeout(1600) // the first look at missing files comes 1.5 s after the start
  await expect(async () => {
    await lookAgain(page)
    await expect(page.locator('#entry-count-gallery')).toHaveText(String(PICTURES), { timeout: 3500 })
  }).toPass({ timeout: 20_000 })
  await expect(cover).not.toContainText('cannot be found')
})

test('a cover that found nothing in an empty library looks again after an import', async ({ page, request }) => {
  shelf = await ownLibrary(request, 0)
  await open(page, 'entry')
  const cover = page.locator('#entry-hero-credit')
  await expect(cover).toContainText('The library is empty')
  await page.evaluate(() => (window as unknown as { EntryPage: { hide: () => void } }).EntryPage.hide())
  runBackendScript(`
import sqlite3
from pathlib import Path
from PIL import Image
path = Path(${JSON.stringify(shelf.folder)}) / "${shelf.name}-new.png"
Image.effect_noise((240, 320), 60).convert("RGB").save(path)
with sqlite3.connect(${JSON.stringify(dbPath)}, timeout=30) as conn:
    conn.execute("INSERT INTO images (path, filename, generator, width, height, file_size, is_readable, metadata_status, library_id) VALUES (?,?,'nai',240,320,?,1,'complete',?)",
        (str(path), path.name, path.stat().st_size, ${JSON.stringify(shelf.id)}))
`)

  await page.evaluate(() => (window as unknown as { EntryPage: { show: () => void } }).EntryPage.show())

  await expect(page.locator('#entry-count-gallery')).toHaveText('1')
  await expect(cover).not.toContainText('The library is empty')
})
