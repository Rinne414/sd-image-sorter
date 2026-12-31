import { expect, test, type Page } from '@playwright/test'

/**
 * The viewer's Note: saved when the field is left or with Ctrl+Enter, kept per
 * picture, and typing in it never drives the viewer's own keys.
 */

const MOCK_IMAGE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#789"/></svg>'

async function mockViewer(page: Page) {
  const notes: Record<number, string | null> = { 8001: null, 8002: 'for the winter book' }
  const saved: Array<{ id: number; note: string }> = []
  const images = [8001, 8002].map((id) => ({ id, filename: `note-${id}.png`, path: `/mock/note-${id}.png`, prompt: '', generator: 'unknown' }))
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, async (route) => {
    await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MOCK_IMAGE_SVG })
  })
  await page.route('**/api/images**', async (route) => {
    const url = new URL(route.request().url())
    const note = url.pathname.match(/^\/api\/images\/(\d+)\/note$/)
    const one = url.pathname.match(/^\/api\/images\/(\d+)$/)
    if (note) {
      const id = Number(note[1])
      const text = String(route.request().postDataJSON().note || '')
      notes[id] = text || null
      saved.push({ id, note: text })
      await route.fulfill({ json: { image_id: id, note: text } })
    } else if (one) {
      const id = Number(one[1])
      await route.fulfill({ json: { image: { ...images.find((image) => image.id === id), note: notes[id] }, tags: [] } })
    } else if (url.pathname === '/api/images') {
      await route.fulfill({ json: { images, total: 2, has_more: false, next_cursor: null } })
    } else {
      await route.fulfill({ json: { before: null, comparable: false } })
    }
  })
  await page.route('**/api/images/missing-summary**', async (route) => {
    await route.fulfill({ json: { total: 0, clearable_total: 0, groups: [] } })
  })
  return { saved: () => [...saved] }
}

test('a note that could not be saved is not lost when the next picture is already shown', async ({ page }) => {
  const viewer = await mockViewer(page)
  let isFull = true
  await page.route('**/api/images/8001/note', async (route) => {
    if (isFull) await route.fulfill({ status: 500, json: { error: 'The disk is full' } })
    else await route.fallback()
  })
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  await page.evaluate(() => (window as any).Gallery.openPreview(8001))
  const note = page.locator('#modal-note-text')
  await note.fill('fix the left hand')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('#modal-note-status')).toContainText('Not saved:')

  await page.locator('#modal-close').click()
  const says = page.locator('.toast', { hasText: 'The note "fix the left hand" was not saved' })
  await expect(says).toBeVisible()
  isFull = false
  await says.getByRole('button', { name: 'Retry' }).click()
  await expect.poll(() => viewer.saved()).toEqual([{ id: 8001, note: 'fix the left hand' }])
})

async function openNote(page: Page) {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  await page.locator('#gallery-grid .gallery-item[data-id="8001"]').click()
  await expect(page.locator('#modal-filename')).toHaveText('note-8001.png')
  return page.locator('#modal-note-text')
}

test('the Back button of the browser saves the note being typed and closes the viewer', async ({ page }) => {
  const viewer = await mockViewer(page)
  const note = await openNote(page)
  await note.click()
  await page.keyboard.type('fix the left hand')
  await page.goBack()
  await expect(page.locator('#image-modal')).not.toHaveClass(/visible/)
  await expect.poll(() => viewer.saved()).toEqual([{ id: 8001, note: 'fix the left hand' }])
})

test('a note that is still being saved stands in its field when its picture is shown again', async ({ page }) => {
  await mockViewer(page)
  let letGo: () => void = () => {}
  const isOpen = new Promise<void>((resolve) => { letGo = resolve })
  let asked = 0
  await page.route('**/api/images/8001/note', async (route) => { asked += 1; await isOpen; await route.fallback() })
  const note = await openNote(page)
  await note.click()
  await page.keyboard.type('fix the left hand')
  await page.locator('#modal-next-image').click()
  await expect(note).toHaveValue('for the winter book')
  await page.locator('#modal-prev-image').click()
  await expect(page.locator('#modal-filename')).toHaveText('note-8001.png')
  await expect(note).toHaveValue('fix the left hand')
  letGo()
  await expect(page.locator('#modal-note-status')).toHaveText('Saved.')
  // Left as it is, it is not sent a second time.
  await note.click()
  await page.locator('#modal-filename').click()
  await page.waitForTimeout(200)
  expect(asked).toBe(1)
})

test('a note is saved from the viewer and belongs to its picture', async ({ page }) => {
  const viewer = await mockViewer(page)
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()

  await page.evaluate(() => (window as any).Gallery.openPreview(8001))
  const note = page.locator('#modal-note-text')
  await expect(note).toBeVisible()
  await expect(note).toHaveValue('')
  await expect(page.locator('#modal-note-status')).toHaveText('Only in this program. The search finds its words.')

  // Arrow keys typed in the note move the caret, not the viewer.
  await note.click()
  await page.keyboard.type('fix the left hand')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#modal-filename')).toHaveText('note-8001.png')
  expect(viewer.saved()).toEqual([])

  await page.keyboard.press('Control+Enter')
  await expect(page.locator('#modal-note-status')).toHaveText('Saved.')
  expect(viewer.saved()).toEqual([{ id: 8001, note: 'fix the left hand' }])

  // The other picture shows its own note; leaving the field saves an edit.
  await page.evaluate(() => (window as any).Gallery.openPreview(8002))
  await expect(note).toHaveValue('for the winter book')
  await note.fill('for the winter book, page 3')
  await page.locator('#modal-filename').click()
  await expect.poll(() => viewer.saved().at(-1)).toEqual({ id: 8002, note: 'for the winter book, page 3' })

  // Esc leaves the field like every other way out: what was typed is kept, and the viewer stays open.
  await note.click()
  await page.keyboard.press('End')
  await page.keyboard.type(' and more')
  await page.keyboard.press('Escape')
  await expect(page.locator('#modal-note-status')).toHaveText('Saved.')
  await expect(note).toHaveValue('for the winter book, page 3 and more')
  await expect(note).not.toBeFocused()
  expect(viewer.saved().at(-1)).toEqual({ id: 8002, note: 'for the winter book, page 3 and more' })
  await expect(page.locator('#image-modal')).toHaveClass(/visible/)

  // Emptying the field removes the note.
  await note.fill('')
  await page.keyboard.press('Control+Enter')
  await expect(page.locator('#modal-note-status')).toHaveText('Note removed.')
  expect(viewer.saved().at(-1)).toEqual({ id: 8002, note: '' })
})

test('a double click on a picture opens it and does nothing in the view that came up under the mouse', async ({ page }) => {
  const viewer = await mockViewer(page)
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  const card = page.locator('#gallery-grid .gallery-item[data-id="8001"]')
  await expect(card).toBeVisible()
  const view = page.locator('#image-modal')

  // Where that lies in the view; then the picture of the gallery is put right under the same spot.
  await page.evaluate(() => (window as any).Gallery.openPreview(8001))
  await expect(view).toHaveClass(/visible/)
  await expect(page.locator('#modal-filename')).toHaveText('note-8001.png')
  const spot = await page.locator('#modal-note-text').evaluate(async (node) => {
    node.scrollIntoView({ block: 'nearest' })
    // The view slides in: its place counts once two frames agree.
    let last = ''
    for (;;) {
      const box = node.getBoundingClientRect()
      if (last === `${box.left} ${box.top}`) return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
      last = `${box.left} ${box.top}`
      await new Promise((next) => setTimeout(next, 100))
    }
  })
  await page.locator('#modal-close').click()
  await expect(view).not.toHaveClass(/visible/)
  await card.evaluate((tile, { x, y }) => {
    tile.style.transform = ''
    const at = tile.getBoundingClientRect()
    tile.style.transform = `translate(${x - at.left - at.width / 2}px, ${y - at.top - at.height / 2}px)`
    tile.style.zIndex = '50'
  }, spot)
  // The click that closed the view has to be over before the next one can be the first of two.
  await page.waitForTimeout(600)

  await page.mouse.dblclick(spot.x, spot.y)
  await expect(view).toHaveClass(/visible/)
  await expect(page.locator('#modal-filename')).toHaveText('note-8001.png')
  expect(await page.evaluate(() => document.activeElement?.id)).not.toBe('modal-note-text')
  // The keys belong to the view: on to the next picture.
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#modal-filename')).toHaveText('note-8002.png')
  await page.keyboard.press('Escape')
  await expect(view).not.toHaveClass(/visible/)
  expect(viewer.saved()).toEqual([])
})
