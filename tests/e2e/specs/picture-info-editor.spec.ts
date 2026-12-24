import fs from 'node:fs'
import path from 'node:path'

import { expect, test, type Page } from '../fixtures/click-ledger'
import { scanAndWait } from '../fixtures/scan-wait'
import { createTestImage } from '../fixtures/test-helpers'

/**
 * Changing the info of a picture from the large view (2026-12-24). It wrote
 * the file, then failed on a function that does not exist: the page said
 * "not saved" about a changed file and offered no way back. Now the page says
 * what happened, shows what the file says, and Undo brings back the same file.
 */

const fixtureDir = path.join(__dirname, '..', '..', '..', '.tmp', 'manual-test', 'picture-info-editor')
const WORD = 'infoeditorprobe'
const file = path.join(fixtureDir, 'info-webui.png')

test.beforeEach(async ({ request }) => {
  fs.mkdirSync(fixtureDir, { recursive: true })
  await createTestImage(fixtureDir, 'info-webui.png', { generator: 'webui', prompt: `${WORD}, 1girl`, color: 'red' })
  await scanAndWait(request, fixtureDir)
})

async function openPicture(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.setItem('aurora-entry-skip', '1')
  })
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => (window as any).App?.AppState?.isLoading === false)).toBe(true)
  const id = await page.evaluate(async (word) => {
    const found = await (await fetch(`/api/images?search=${word}`)).json()
    return found.images[0].id
  }, WORD)
  await page.evaluate((id) => (window as any).App.openGalleryPreview(id), id)
  await expect(page.locator('#modal-prompt-text')).toContainText(WORD)
  await page.evaluate(() => document.getElementById('btn-edit-metadata')!.click())
  await expect(page.locator('#metadata-editor-modal')).toBeVisible()
}

test('an edit is saved, shown and taken back to the byte', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  const before = fs.readFileSync(file)
  await page.setViewportSize({ width: 1366, height: 768 })
  await openPicture(page)

  await page.locator('#meta-edit-prompt').fill('blue sky')
  await page.locator('#btn-meta-edit-save').click()

  await expect(page.locator('#metadata-editor-modal')).toBeHidden()
  const saved = page.locator('.toast', { hasText: 'Image info saved' })
  await expect(saved).toBeVisible()
  await expect(page.locator('#modal-prompt-text')).toContainText('blue sky')
  expect(fs.readFileSync(file).includes(WORD)).toBe(false)

  await saved.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.toast', { hasText: 'back as it was' })).toBeVisible()
  await expect(page.locator('#modal-prompt-text')).toContainText(WORD)
  expect(fs.readFileSync(file).equals(before)).toBe(true)
  expect(errors).toEqual([])
})
