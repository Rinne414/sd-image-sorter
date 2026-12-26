import path from 'node:path'

import { expect, test } from '../fixtures/click-ledger'
import { cleanupImages, seedImages } from '../fixtures/seed-images'

/**
 * Find Moved Files: a review left from an earlier run stays in reach
 * (2026-10-26). The "Need your choice" group opened only when THIS run found
 * an ambiguous match, so with an older pending review (the count said 1) its
 * "Review & fix these matches" button sat inside a closed group.
 */

const FOLDER = path.join(__dirname, '..', 'fixtures')

// The gallery toolbar folds while the library is empty, and an earlier spec may have emptied it.
test.beforeAll(() => seedImages({ prefix: 'recta-', token: 'rectatoken', count: 1, dir: 'reconnect-review-cta' }))
test.afterAll(() => cleanupImages('recta-', ['reconnect-review-cta']))

test('an earlier pending review keeps its button in sight after a run without new ones', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.addInitScript(() => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-sorter-entry-skip-session', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
  // The page reads the progress once at start-up too, so the run only counts
  // after Start: idle before, running once, then done.
  let started = false
  let polls = 0
  await page.route('**/api/images/reconnect-missing/start', (route) => {
    started = true
    return route.fulfill({ json: { status: 'started', message: 'started' } })
  })
  await page.route('**/api/images/reconnect-missing/progress', (route) => {
    if (!started) return route.fulfill({ json: { status: 'idle' } })
    polls += 1
    if (polls < 2) return route.fulfill({ json: { status: 'running', step: 'searching', current: 1, total: 2 } })
    return route.fulfill({
      json: {
        status: 'done',
        matched: 0,
        ambiguous: 0,
        missing_total: 1,
        library_missing_total: 1,
        review_pending_total: 1,
        result: { matched: 0, ambiguous: 0, still_missing: 1, missing_total: 1, review_pending_total: 1, updated: [], needs_review: [] },
      },
    })
  })
  await page.goto('/')
  await page.waitForFunction(() => (window as any).App?.AppState?.isLoading === false)

  await page.locator('#btn-reconnect-missing').click()
  await expect(page.locator('#reconnect-modal.visible')).toBeVisible()
  await page.locator('#reconnect-folder-path').fill(FOLDER)
  await page.locator('#btn-start-reconnect').click()

  // The search runs in the background (the dialog closes); its result is read
  // in the reopened dialog once the done answer has been drawn.
  await expect(page.locator('#reconnect-modal.visible')).toHaveCount(0)
  await expect.poll(() => polls, { timeout: 15000 }).toBeGreaterThanOrEqual(2)
  await expect(page.locator('#reconnect-progress-fill')).not.toHaveClass(/is-indeterminate/)
  await page.locator('#btn-reconnect-missing').click()
  await expect(page.locator('#reconnect-modal.visible')).toBeVisible()
  const cta = page.locator('#btn-open-repair-review')
  await expect(cta).toBeVisible({ timeout: 15000 })
  await expect(cta).toContainText('(1)')
})
