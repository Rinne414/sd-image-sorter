import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page } from '../fixtures/click-ledger'
import { cleanupImages, runBackendScript, seedImages, dbPath, tmpRoot } from '../fixtures/seed-images'

/**
 * A training set whose pictures were moved into the export folder, exported there again.
 * It used to rename every picture (name_2, name_2_2 ...) while the question before it
 * spoke of two sets in the folder. Real files, real export; nothing is stubbed.
 */

const PREFIX = 'moveagain-'
const DIR = 'e2e-move-again'
const OUT = path.join(tmpRoot, 'e2e-move-again-out')

test.use({ viewport: { width: 1366, height: 768 } })

function seededIds(): number[] {
  return JSON.parse(runBackendScript(`
import json, sqlite3
with sqlite3.connect(${JSON.stringify(dbPath)}) as conn:
    print(json.dumps([row[0] for row in conn.execute("SELECT id FROM images WHERE filename LIKE '${PREFIX}%' ORDER BY id")]))
`)) as number[]
}

function filesIn(folder: string): string[] {
  return fs.readdirSync(folder).filter((name) => !name.endsWith('.json')).sort()
}

async function openSet(page: Page, ids: number[], originals: 'move' | 'copy' = 'move'): Promise<void> {
  await page.goto('/')
  await page.waitForSelector('html[data-app-ready="1"]')
  await page.evaluate(() => (window as any).App.switchView('dataset'))
  await page.waitForFunction(() => {
    const dm = (window as any).DatasetMaker
    return dm?._trainerContractState?.status === 'ready' && dm?._pendingProjectSettings === null
  })
  await page.evaluate(({ imageIds, folder, op }) => {
    const dm = (window as any).DatasetMaker
    const set = (id: string, value: string) => {
      const field = document.getElementById(id) as HTMLInputElement
      field.value = value
      field.dispatchEvent(new Event('input', { bubbles: true }))
      field.dispatchEvent(new Event('change', { bubbles: true }))
    }
    dm.imageIds = imageIds
    dm._renderQueue()
    dm._updateCount()
    set('dataset-trigger', 'myword')
    set('dataset-output-folder', folder)
    set('dataset-image-op', op)
    const kohya = document.getElementById('dataset-kohya-layout') as HTMLInputElement
    if (kohya.checked) kohya.click()
    dm._setPipelineTab('export')
  }, { imageIds: ids, folder: OUT, op: originals })
}

async function exportOnce(page: Page): Promise<void> {
  const go = page.locator('#btn-dataset-confirm-go')
  await expect(go).toBeEnabled({ timeout: 20_000 })
  const done = page.waitForResponse((response) => /\/api\/bulk-jobs\//.test(response.url()) && response.request().method() === 'GET'
    && response.ok(), { timeout: 20_000 })
  await go.click()
  await done
}

test.beforeEach(async ({ page }) => {
  fs.rmSync(OUT, { recursive: true, force: true })
  cleanupImages(PREFIX, [DIR])
  seedImages({ prefix: PREFIX, token: 'moveagainword', count: 3, dir: DIR })
  await page.addInitScript(() => localStorage.setItem('sd-image-sorter-lang', 'en'))
})

test.afterEach(() => {
  cleanupImages(PREFIX, [DIR])
  fs.rmSync(OUT, { recursive: true, force: true })
})

test('a moved training set stays where it is when it is exported again', async ({ page }) => {
  const ids = seededIds()
  const pair = (index: number) => [`${PREFIX}0${index}.png`, `${PREFIX}0${index}.txt`]
  const expected = [0, 1, 2].flatMap(pair)
  await openSet(page, ids)

  await page.locator('#btn-dataset-export').click()
  await exportOnce(page)
  await expect.poll(() => (fs.existsSync(OUT) ? filesIn(OUT) : []), { timeout: 20_000 }).toEqual(expected)
  expect(fs.readdirSync(path.join(tmpRoot, DIR))).toEqual([])
  const result = page.locator('#dataset-result-modal')
  await expect(result).toBeVisible({ timeout: 20_000 })
  await page.keyboard.press('Escape')
  await expect(result).toBeHidden()

  // The same words again: a text that changes would go to the real Recycle Bin of this PC.
  await openSet(page, ids)
  await page.locator('#btn-dataset-export').click()
  await expect(page.locator('#btn-dataset-confirm-go')).toBeEnabled({ timeout: 20_000 })
  await expect(page.locator('#dataset-confirm-folder-note')).toBeHidden()
  await exportOnce(page)

  await expect(result).toBeVisible({ timeout: 20_000 })
  expect(filesIn(OUT)).toEqual(expected)
  await page.keyboard.press('Escape')

  // A text edited there is named before it is written over. Not exported: it would go to the real Recycle Bin.
  fs.writeFileSync(path.join(OUT, `${PREFIX}01.txt`), 'written by hand')
  await openSet(page, ids)
  await page.locator('#btn-dataset-export').click()
  await expect(page.locator('#btn-dataset-confirm-go')).toBeEnabled({ timeout: 20_000 })
  await expect(page.locator('#dataset-confirm-folder-note')).toHaveText(
    `Written over, and possibly changed by you: ${PREFIX}01.txt. The old files go to the Recycle Bin.`)
  await page.locator('#btn-dataset-confirm-cancel').click()
  expect(fs.readFileSync(path.join(OUT, `${PREFIX}01.txt`), 'utf8')).toBe('written by hand')
})

test('copying them there after a move leaves one of each', async ({ page }) => {
  const ids = seededIds()
  const folders = () => page.evaluate(() => (window as any).FolderTreeUI.libraryFolders().map((one: any) => String(one.path).split(/[\\/]/).pop()))
  await openSet(page, ids)
  await expect.poll(folders).toContain(DIR)
  await page.locator('#btn-dataset-export').click()
  await exportOnce(page)
  const result = page.locator('#dataset-result-modal')
  await expect(result).toBeVisible({ timeout: 20_000 })
  await page.keyboard.press('Escape')
  const before = filesIn(OUT)
  // The gallery's folders follow the pictures without a reload.
  await expect.poll(folders).toContain('e2e-move-again-out')
  expect(await folders()).not.toContain(DIR)

  await openSet(page, ids, 'copy')
  await page.locator('#btn-dataset-export').click()
  await expect(page.locator('#btn-dataset-confirm-go')).toBeEnabled({ timeout: 20_000 })
  await expect(page.locator('#dataset-confirm-folder-note')).toBeHidden()
  await exportOnce(page)
  await expect(result).toBeVisible({ timeout: 20_000 })
  expect(filesIn(OUT)).toEqual(before)
})
