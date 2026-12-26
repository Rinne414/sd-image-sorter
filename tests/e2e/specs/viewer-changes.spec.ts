import { expect, test, type Page } from '@playwright/test'

/**
 * The picture viewer's "Changed since the last try": only the
 * differences, the compared picture one click away, and no section at all
 * when there is nothing to compare.
 */

const MOCK_IMAGE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#789"/></svg>'

async function mockViewer(page: Page, changes: Record<number, unknown>) {
  const images = [5001, 5002, 5003].map((id) => ({
    id, filename: `try-${id}.png`, path: `/mock/try-${id}.png`, prompt: id === 5003 ? '' : '1girl, rain', generator: 'comfyui',
  }))
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, async (route) => {
    await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MOCK_IMAGE_SVG })
  })
  await page.route('**/api/images**', async (route) => {
    const url = new URL(route.request().url())
    const changed = url.pathname.match(/^\/api\/images\/(\d+)\/changes$/)
    const one = url.pathname.match(/^\/api\/images\/(\d+)$/)
    if (changed) await route.fulfill({ json: changes[Number(changed[1])] ?? { before: null, comparable: false } })
    else if (one) await route.fulfill({ json: { image: images.find((image) => image.id === Number(one[1])), tags: [] } })
    else if (url.pathname === '/api/images') await route.fulfill({ json: { images, total: 3, has_more: false, next_cursor: null } })
    else await route.continue()
  })
  await page.route('**/api/images/missing-summary**', async (route) => {
    await route.fulfill({ json: { total: 0, clearable_total: 0, groups: [] } })
  })
}

test('the viewer lists what changed from the picture before and opens that picture', async ({ page }) => {
  await mockViewer(page, {
    5001: {
      before: { id: 5002, filename: 'try-5002.png' }, after: { id: 5001, filename: 'try-5001.png' },
      comparable: true, same: false, picked: false,
      seed: { before: '1', after: '2', same: false },
      settings: [{ key: 'steps', before: 28, after: 30 }, { key: 'cfg', before: 7, after: 5.5 }],
      loras: { added: [{ name: 'detail', weight: 0.8 }], removed: [], reweighted: [{ name: 'flat', before: 1, after: 0.6 }] },
      prompt: { added: ['umbrella'], removed: ['hat'] },
      negative_prompt: { added: [], removed: [] },
    },
    5002: {
      before: { id: 5003, filename: 'try-5003.png' }, after: { id: 5002, filename: 'try-5002.png' },
      comparable: true, same: true, picked: false,
      seed: { before: '1', after: '2', same: false }, settings: [],
      loras: { added: [], removed: [], reweighted: [] }, prompt: { added: [], removed: [] }, negative_prompt: { added: [], removed: [] },
    },
  })
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()

  await page.evaluate(() => (window as any).Gallery.openPreview(5001))
  const section = page.locator('#modal-changes-section')
  await expect(section).toBeVisible()
  await expect(section.locator('.modal-change-word.is-added').first()).toHaveText('+ umbrella')
  await expect(section.locator('.modal-change-word.is-removed').first()).toHaveText('- hat')
  await expect(section).toContainText('Steps')
  await expect(section.locator('.modal-change-before').first()).toHaveText('28')
  await expect(section.locator('.modal-change-after').first()).toHaveText('30')
  await expect(section).toContainText('+ detail (0.8)')
  await expect(section).toContainText('LoRA flat')
  await expect(section).toContainText('Seed: 1 to 2.')
  // Nothing sticks out of the info column.
  const fits = await section.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)
  expect(fits).toBe(true)

  // Both side by side with one press; closing that comes back to the picture.
  const both = page.locator('#compare-two-modal')
  await section.getByRole('button', { name: 'Side by side' }).click()
  await expect(both).toHaveClass(/visible/)
  await expect(both.locator('.compare-two-name')).toHaveText(['try-5002.png', 'try-5001.png'])
  await page.keyboard.press('Escape')
  await expect(both).not.toHaveClass(/visible/)
  await expect(page.locator('#modal-filename')).toHaveText('try-5001.png')

  // Opened from there, a picture stands in the window that was under the comparison.
  await section.getByRole('button', { name: 'Side by side' }).click()
  await both.locator('.compare-two-open').last().click()
  await expect(both).not.toHaveClass(/visible/)
  await expect(page.locator('#modal-filename')).toHaveText('try-5001.png')
  await expect(section).toBeVisible()

  // The compared picture is one click away; it has the same recipe.
  await section.locator('.modal-change-link').click()
  await expect(page.locator('#modal-filename')).toHaveText('try-5002.png')
  await expect(section).toContainText('Same prompt and settings; only the seed differs. Seed: 1 to 2.')

  // A picture with no generation data shows no section at all.
  await page.evaluate(() => (window as any).Gallery.openPreview(5003))
  await expect(page.locator('#modal-filename')).toHaveText('try-5003.png')
  await expect(section).toBeHidden()
})

test('a word with another weight is told as it was and as it is, and another order is said', async ({ page }) => {
  const recipe = (id: number, prompt: object) => ({
    before: { id: 5003, filename: 'try-5003.png' }, after: { id, filename: `try-${id}.png` }, comparable: true, same: false, picked: false,
    seed: { before: '1', after: '1', same: true }, settings: [], loras: { added: [], removed: [], reweighted: [] },
    prompt: { added: [], removed: [], reweighted: [], reordered: false, ...prompt }, negative_prompt: { added: [], removed: [], reweighted: [], reordered: false },
  })
  await mockViewer(page, {
    5001: recipe(5001, { reweighted: [{ before: '1.2::rei::', after: '1.4::rei::' }] }),
    5002: recipe(5002, { reordered: true }),
  })
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  const section = page.locator('#modal-changes-section')
  await page.evaluate(() => (window as any).Gallery.openPreview(5001))
  await expect(section.locator('.modal-change-word')).toHaveText(['1.2::rei::to1.4::rei::'])
  await expect(section.locator('.modal-change-seed')).toHaveText('The seed is the same.')
  await page.evaluate(() => (window as any).Gallery.openPreview(5002))
  await expect(section.locator('.modal-change-seed')).toHaveText('The words of the prompt stand in another order. The seed is the same.')
})

test('two quite different pictures are told by their first words, the rest with a press', async ({ page }) => {
  const many = (word: string) => Array.from({ length: 40 }, (_none, at) => `${word} ${at}`)
  await mockViewer(page, {
    5001: {
      before: { id: 5002, filename: 'try-5002.png' }, after: { id: 5001, filename: 'try-5001.png' }, comparable: true, same: false, picked: false,
      seed: { before: '1', after: '2', same: false }, settings: [], loras: { added: [], removed: [], reweighted: [] },
      prompt: { added: many('flower'), removed: many('chess piece') }, negative_prompt: { added: [], removed: [] },
    },
  })
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  await page.evaluate(() => (window as any).Gallery.openPreview(5001))

  const words = page.locator('#modal-changes-section .modal-change-word')
  await expect(words.first()).toHaveText('+ flower 0')
  const shown = await words.count()
  expect(shown).toBeLessThan(30)
  await expect(page.locator('#modal-changes-section .is-removed').first()).toHaveText('- chess piece 0')
  const more = page.locator('#modal-changes-section .modal-change-more')
  await expect(more).toHaveText(`${80 - shown} more`)
  await more.click()
  await expect(words).toHaveCount(80)
  await expect(more).toHaveCount(0)
})

test('two selected pictures are compared side by side from the selection bar', async ({ page }) => {
  const asked: string[] = []
  await mockViewer(page, {
    5002: {
      before: { id: 5001, filename: 'try-5001.png' }, after: { id: 5002, filename: 'try-5002.png' },
      comparable: true, same: false, picked: true,
      seed: { before: '1', after: '1', same: true },
      settings: [{ key: 'sampler', before: 'Euler a', after: 'DPM++ 2M' }],
      loras: { added: [], removed: [], reweighted: [] },
      prompt: { added: ['umbrella'], removed: [] },
      negative_prompt: { added: [], removed: [] },
    },
  })
  page.on('request', (request) => {
    if (request.url().includes('/changes')) asked.push(new URL(request.url()).pathname + new URL(request.url()).search)
  })
  await page.route('**/api/collections/favorites', async (route) => {
    await route.fulfill({ json: { image_id: 5002, favorited: true } })
  })
  await page.route('**/api/similarity/compare**', async (route) => {
    await route.fulfill({ json: { id_a: 5001, id_b: 5002, similarity: 0.87 } })
  })
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  const select = (ids: number[]) => page.evaluate((list) => {
    const app = (window as any).App
    app.setSelectionMode(true)
    app.clearSelectedIds?.({ scope: 'visible' })
    app.mutateSelectedIds((selected: Set<number>) => { list.forEach((id) => selected.add(id)) }, { scope: 'visible' })
    app.updateSelectionUI()
    app.emitSelectionStateChanged()
  }, ids)

  // One or three selected: it says what it needs and opens nothing.
  await select([5001])
  await page.locator('#btn-gallery-action-more').click()
  await page.locator('#btn-compare-selected').click()
  await expect(page.locator('#toast-container .toast').last()).toContainText('Select exactly two pictures')
  expect(asked).toEqual([])

  await select([5002, 5001])
  await page.locator('#btn-gallery-action-more').click()
  await page.locator('#btn-compare-selected').click()
  const dialog = page.locator('#compare-two-modal')
  await expect(dialog).toHaveClass(/visible/)
  // The earlier picture is the one compared against, whatever the click order.
  expect(asked).toEqual(['/api/images/5002/changes?against=5001'])
  await expect(dialog.locator('.compare-two-words')).toHaveText([/Earlier\s*try-5001\.png/, /Later\s*try-5002\.png/])
  await expect(dialog.locator('.modal-change-word.is-added')).toHaveText('+ umbrella')
  await expect(dialog.locator('.modal-change-after')).toHaveText('DPM++ 2M')
  await expect(dialog).toContainText('The seed is the same.')
  // How alike the two look is said in the same dialog (it used to be a separate right-click tool).
  await expect(dialog.locator('.compare-two-likeness')).toHaveText('How alike they look: 87%')

  // The right-click menu on two selected pictures opens this same dialog.
  await page.keyboard.press('Escape')
  await expect(dialog).not.toHaveClass(/visible/)
  await page.locator('#gallery-grid .gallery-item[data-id="5001"]').click({ button: 'right' })
  await page.getByRole('menuitem', { name: /Compare these two/ }).click()
  await expect(dialog).toHaveClass(/visible/)
  await expect(dialog.locator('.modal-change-word.is-added')).toHaveText('+ umbrella')

  // Enlarging one shows the same place of the other; dragging moves both, another click shows them whole.
  const shown = () => dialog.locator('.compare-two-stage img').evaluateAll((images) => images.map((image) => (image as HTMLElement).style.transform))
  const [first, second] = [dialog.locator('.compare-two-stage').first(), dialog.locator('.compare-two-stage').last()]
  const frame = (await first.boundingBox())!
  expect(frame.width).toBeGreaterThan(500)
  await first.click({ position: { x: frame.width / 2, y: frame.height / 4 } })
  await expect.poll(async () => (await shown())[0]).toContain('scale(3)')
  expect(new Set(await shown()).size).toBe(1)
  const before = await shown()
  await second.hover()
  await page.mouse.down()
  await page.mouse.move(frame.x + frame.width * 1.2, frame.y + frame.height * 0.7, { steps: 4 })
  await page.mouse.up()
  const moved = await shown()
  expect(moved[0]).toBe(moved[1])
  expect(moved[0]).not.toBe(before[0])
  // Dragged as far as it goes, the picture still fills its frame: its corner stops at the corner.
  await second.hover()
  await page.mouse.down()
  await page.mouse.move(frame.x + frame.width * 3, frame.y + frame.height * 3, { steps: 6 })
  await page.mouse.up()
  const gaps = await dialog.locator('.compare-two-stage').evaluateAll((stages) => stages.map((stage) => {
    const image = stage.firstElementChild as HTMLImageElement
    const [around, all] = [stage.getBoundingClientRect(), image.getBoundingClientRect()]
    const scale = Math.min(all.width / image.naturalWidth, all.height / image.naturalHeight)
    const [width, height] = [image.naturalWidth * scale, image.naturalHeight * scale]
    const [left, top] = [all.left + (all.width - width) / 2, all.top + (all.height - height) / 2]
    return [width > around.width ? left - around.left : 0, height > around.height ? top - around.top : 0].map((gap) => Math.max(0, Math.round(gap)))
  }))
  // The frame has a line of one pixel.
  gaps.flat().forEach((gap) => expect(gap).toBeLessThanOrEqual(2))
  await second.click()
  await expect.poll(async () => (await shown())[0]).toContain('scale(1)')

  // The same with the keyboard.
  await first.focus()
  await page.keyboard.press('+')
  await expect.poll(async () => (await shown())[0]).toContain('scale(1.5)')
  const centred = await shown()
  await page.keyboard.press('ArrowDown')
  await expect.poll(async () => (await shown())[0]).not.toBe(centred[0])
  await page.keyboard.press('0')
  await expect.poll(async () => (await shown())[0]).toContain('scale(1)')

  // A heart without leaving the comparison.
  const heart = dialog.locator('.compare-two-keep').last()
  await expect(heart).toHaveAttribute('aria-pressed', 'false')
  await expect(heart).toHaveText('Favorite')
  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'true')
  await expect(heart).toHaveText('Favorited')

  // Either picture opens in the viewer from here, and closing it comes back to the comparison.
  await dialog.locator('.compare-two-open').last().click()
  await expect(page.locator('#modal-filename')).toHaveText('try-5002.png')
  await expect(page.locator('#modal-filename')).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(page.locator('#image-modal')).not.toHaveClass(/visible/)
  await expect(dialog).toHaveClass(/visible/)
  await page.keyboard.press('Escape')
  await expect(dialog).not.toHaveClass(/visible/)
})
