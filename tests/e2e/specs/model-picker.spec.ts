import { expect, test, type Page } from '@playwright/test'

/** What the server lists: two already on the disk, two recommended, enough optional ones to scroll. */
const OPTIONAL = ['clip-multilingual', 'aesthetic-waifu', 'aesthetic-anime', 'csd', 'sam3', 'rembg', 'cl-tagger-v2', 'something-new', 'one-more', 'and-another']

function bundle() {
  const item = (id: string, name: string, size: number, more = {}) => ({
    id, name, label: name, group: '', size_bytes: size, status: 'missing', recommended: false, default_selected: false, download_supported: true, ...more,
  })
  return {
    items: [
      item('wd14', 'WD14 Tagger', 1, { status: 'ready', recommended: true, default_selected: true }),
      item('clip', 'CLIP Similarity', 1, { status: 'ready', recommended: true, default_selected: true }),
      item('artist', 'Artist ID / Kaloscope', 2 * 1024 ** 3, { recommended: true, default_selected: true }),
      item('florence2', 'Florence-2 Base', 1024 ** 3, { recommended: true, default_selected: true }),
      ...OPTIONAL.map((id) => item(id, `${id} (optional)`, 100 * 1024 ** 2, id === 'cl-tagger-v2'
        ? { requires_auth: true, gated_download: true, auth_url: 'https://huggingface.co/cella110n/cl_tagger_v2' } : {})),
      item('by-hand', 'Only by hand', 1, { download_supported: false }),
    ],
    excluded: [{ id: 'toriigate', reason: 'x' }],
  }
}

async function openList(page: Page, size = { width: 1366, height: 768 }) {
  await page.setViewportSize(size)
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.route('**/api/models/bulk-bundle', (route) => route.fulfill({ json: bundle() }))
  await page.goto('/')
  await page.waitForFunction(() => typeof (window as any).promptBulkDownloadModels === 'function')
  await page.evaluate(() => { void (window as any).promptBulkDownloadModels() })
  await expect(page.locator('#confirm-modal.visible .model-pick-list')).toBeVisible()
}

const okButton = (page: Page) => page.locator('#btn-confirm-ok')

test('the list says what each model is for, with the recommended ones ticked', async ({ page }) => {
  await openList(page)
  const rows = page.locator('.model-pick-row')
  await expect(rows).toHaveCount(2 + OPTIONAL.length)
  await expect(rows.first()).toContainText('Recognizes artist styles')
  await expect(rows.first()).toContainText('Artist ID / Kaloscope')
  await expect(rows.first()).toContainText('2.00 GB')
  await expect(page.locator('.model-pick-row input:checked')).toHaveCount(2)
  await expect(okButton(page)).toHaveText('Download 2 models (about 3.00 GB)')
  // One the page has no line for shows its own name; the group already says "optional".
  await expect(rows.filter({ hasText: 'something-new' }).locator('.model-pick-words')).toHaveText('something-new')
  await expect(rows.filter({ hasText: 'cl-tagger-v2' }).getByRole('link')).toHaveAttribute('href', 'https://huggingface.co/cella110n/cl_tagger_v2')
  // What is there already is one line, not a row; the program's own ids are nowhere.
  await expect(page.locator('#confirm-note')).toContainText('From this list you already have: WD14 Tagger, CLIP Similarity.')
  await expect(page.locator('#confirm-modal')).not.toContainText('toriigate')
})

test('while the list is being put together the button shows that it works', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  let answer = () => {}
  const asked = new Promise<void>((resolve) => { answer = resolve })
  let requests = 0
  await page.route('**/api/models/bulk-bundle', async (route) => {
    requests += 1
    await asked
    await route.fulfill({ json: bundle() })
  })
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
  await page.locator('#btn-open-model-manager').click()
  await page.locator('[data-settings-tab="models"]').click()
  const button = page.locator('#btn-bulk-download-models')
  await button.click()
  await expect(button).toHaveAttribute('aria-busy', 'true')
  await expect(button).toHaveText('Checking what is here…')
  await page.waitForTimeout(400)
  await button.click({ force: true })
  answer()
  await expect(page.locator('#confirm-modal.visible .model-pick-list')).toBeVisible()
  await expect(button).not.toHaveAttribute('aria-busy', 'true')
  await expect(button).toHaveText('Choose models to download')
  expect(requests).toBe(1)
})

test('the three buttons tick, and the download button always says how much', async ({ page }) => {
  await openList(page)
  await page.getByRole('button', { name: 'Select all' }).click()
  await expect(okButton(page)).toHaveText(`Download ${2 + OPTIONAL.length} models (about 3.98 GB)`)
  await page.getByRole('button', { name: 'Only the recommended ones' }).click()
  await expect(okButton(page)).toHaveText('Download 2 models (about 3.00 GB)')
  await page.getByTestId('bulk-download-select-florence2').uncheck()
  await expect(okButton(page)).toHaveText('Download 1 model (about 2.00 GB)')
  await page.getByRole('button', { name: 'Select none' }).click()
  await expect(okButton(page)).toBeDisabled()
})

test('leaving it with nothing ticked does not switch off the next question', async ({ page }) => {
  await openList(page)
  await page.getByRole('button', { name: 'Select none' }).click()
  await page.locator('#btn-confirm-cancel').click()
  await expect(page.locator('#confirm-modal')).not.toHaveClass(/visible/)
  await page.evaluate(() => (window as any).showConfirm('Another question', 'Really?', () => { (window as any).__said = 'yes' }))
  await expect(okButton(page)).toBeEnabled()
  await expect(okButton(page)).toHaveText('Yes, proceed')
  await expect(page.locator('#confirm-modal .model-pick')).toHaveCount(0)
  await okButton(page).click()
  expect(await page.evaluate(() => (window as any).__said)).toBe('yes')
})

test('a question it takes the place of does not put its words back on it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await page.waitForFunction(() => typeof (window as any).showConfirm === 'function')
  await page.evaluate(() => {
    const w = window as any
    w.showConfirm('First', 'One', null, () => { w.unlockDynamicI18nText('#btn-confirm-ok', 'modal.yes', 'Yes, proceed') }, { okLabel: 'First answer' })
    w.showConfirm('Second', 'Two', null, null, { okLabel: 'Second answer' })
  })
  await expect(okButton(page)).toHaveText('Second answer')
  // The page puts its texts back whenever something changes: the button keeps its own.
  await page.evaluate(() => (window as any).UIRefresh.applyTranslations())
  await expect(okButton(page)).toHaveText('Second answer')
})

for (const size of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
  test(`at ${size.width} px everything is in sight and only the list scrolls`, async ({ page }) => {
    await openList(page, size)
    const seen = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
      const scrolls = [...document.querySelectorAll('#confirm-modal *')].filter((node) => node.scrollHeight > node.clientHeight + 1
        && /auto|scroll/.test(getComputedStyle(node).overflowY) && node.clientHeight > 0)
      const tops = [...document.querySelectorAll('.model-pick-tools .btn')].map((node) => Math.round(node.getBoundingClientRect().top))
      return { dialog: box('#confirm-modal .modal-content').toJSON(), ok: box('#btn-confirm-ok').toJSON(), scrolls: scrolls.map((node) => node.className), rowsOfButtons: new Set(tops).size }
    })
    expect(seen.dialog.top).toBeGreaterThanOrEqual(0)
    expect(seen.dialog.bottom).toBeLessThanOrEqual(size.height)
    expect(seen.ok.bottom).toBeLessThanOrEqual(seen.dialog.bottom)
    expect(seen.rowsOfButtons).toBe(1)
    expect(seen.scrolls.filter((name) => name !== 'model-pick-list')).toEqual([])
    if (size.height === 768) expect(seen.scrolls).toEqual(['model-pick-list'])
  })
}
