import { expect, test, type Page } from '@playwright/test'

/**
 * A Publish Set export said nothing about what a file lost (its metadata when
 * the original could not be read, transparency flattened for JPEG), and an
 * export the program refused said only "Export failed: HTTP 500".
 */

test.use({ viewport: { width: 1366, height: 768 } })

const MOCK_IMAGE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#789"/></svg>'

async function openSet(page: Page, exportAnswer: { status: number, json: unknown }) {
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: MOCK_IMAGE_SVG }))
  await page.route('**/api/publish/censor-pairs', (route) => route.fulfill({
    json: {
      pairs: [{
        image_id: 7101, filename: 'pose.png', path: 'L:/library/pose.png', found: true, missing: false,
        censored_path: 'L:/library/pose_censored.png', censored_filename: 'pose_censored.png', censored_source: 'disk',
      }],
      total: 1,
      found_count: 1,
    },
  }))
  await page.route('**/api/publish/export', (route) => route.fulfill(exportAnswer))
  await page.addInitScript(() => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
  await page.goto('/')
  await page.waitForFunction(() => typeof (window as any).PublishSet?.open === 'function')
  await page.evaluate(() => (window as any).PublishSet.open([7101]))
  await expect(page.locator('.pub-item')).toHaveCount(1)
  await page.locator('#pub-folder').fill('L:/publish-out')
}

test('a file that lost its metadata says so in the result, and the finishing toast warns', async ({ page }) => {
  const warning = 'The original picture could not be read, so its prompt and metadata were not copied into this save.'
  await openSet(page, {
    status: 200,
    json: {
      success: true,
      exported: [{ index: 1, output_name: '01.png', image_id: 7101, used_censored: true, source_path: 'L:/library/pose_censored.png', metadata: 'minimal', warnings: [warning] }],
      skipped_existing: [],
      errors: [],
      caption_file: null,
      output_folder: 'L:/publish-out',
      reveal_path: 'L:/publish-out/01.png',
      metadata_option: 'minimal',
    },
  })
  await page.locator('#btn-pub-export').click()
  await expect(page.locator('.pub-result-line.pub-result-warn', { hasText: '01.png' })).toContainText(warning)
  await expect(page.locator('#toast-container .toast.warning').last()).toContainText('Publish set exported')
})

test('an export the program refuses says why', async ({ page }) => {
  await openSet(page, {
    status: 500,
    json: { error: 'The output folder cannot be written.', type: 'HTTPException', status_code: 500 },
  })
  await page.locator('#btn-pub-export').click()
  await expect(page.locator('#toast-container .toast.error').last()).toContainText('Export failed: The output folder cannot be written.')
})

test('the result stays readable in a low window: no line over another, and the box keeps its height', async ({ page }) => {
  await openSet(page, {
    status: 200,
    json: {
      success: true,
      exported: Array.from({ length: 12 }, (_, at) => ({ index: at + 1, output_name: `${String(at + 1).padStart(2, '0')}.png`, image_id: 7101, used_censored: true, source_path: 'L:/library/pose_censored.png', metadata: 'strip', warnings: [] })),
      skipped_existing: [],
      errors: [],
      caption_file: null,
      output_folder: 'L:/a folder with a rather long name/and another one inside it/publish-out',
      reveal_path: 'L:/publish-out/01.png',
      metadata_option: 'strip',
    },
  })
  await page.locator('#btn-pub-export').click()
  const box = page.locator('#pub-result')
  await expect(box.locator('.pub-result-file')).toHaveCount(12)
  await expect(box).toBeInViewport({ ratio: 0.9 })
  const places = await box.evaluate((node) => ({
    height: node.clientHeight,
    lines: [...node.querySelectorAll('.pub-result-line')].map((line) => {
      const { top, bottom } = line.getBoundingClientRect()
      return { top, bottom, inner: line.scrollHeight - line.clientHeight }
    }),
    // The button stands beside the words or under them, never on them.
    isOver: (() => {
      const range = document.createRange()
      range.selectNodeContents(node.querySelector('.pub-result-summary')!.firstChild!)
      const button = node.querySelector('.pub-result-open')!.getBoundingClientRect()
      return [...range.getClientRects()].some((line) => line.right > button.left + 1 && line.left < button.right - 1 && line.bottom > button.top + 1 && line.top < button.bottom - 1)
    })(),
  }))
  expect(places.height).toBeGreaterThan(100)
  expect(places.isOver).toBe(false)
  places.lines.forEach((line, at) => {
    expect(line.inner).toBeLessThanOrEqual(1)
    if (at) expect(line.top).toBeGreaterThanOrEqual(places.lines[at - 1].bottom)
  })
})

test('when every file was there already, the result does not look like a success', async ({ page }) => {
  await openSet(page, {
    status: 200,
    json: {
      success: true, exported: [], skipped_existing: ['01.png'], errors: [], caption_file: null,
      output_folder: 'L:/publish-out', reveal_path: 'L:/publish-out/01.png', metadata_option: 'strip',
    },
  })
  await page.locator('#btn-pub-export').click()
  const summary = page.locator('#pub-result .pub-result-summary')
  await expect(summary).toContainText('Exported 0 files')
  await expect(summary).toHaveClass(/pub-result-warn/)
  await expect(summary).not.toContainText('generation info')
})
