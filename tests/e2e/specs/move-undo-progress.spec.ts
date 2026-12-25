import { expect, test, type Page } from '../fixtures/click-ledger'

/**
 * Undoing a move of a thousand pictures takes a minute. The window with the recent moves showed a grey button and
 * nothing else all that time, and after a reload in the middle the program said that the pictures had been moved.
 */

test.use({ viewport: { width: 1366, height: 768 } })

const TOKEN = 'c'.repeat(32)
const FILES = 1096

/** A run that was moved, and an undo that goes on as far as `state.done` says. */
async function undoing(page: Page, state: { status: string, done: number }) {
  await page.route('**/api/batch-move/runs*', (route) => route.fulfill({
    json: {
      total: 1,
      runs: [{ run_token: TOKEN, operation: 'move', destination: 'L:/pictures/sorted', started_at: 1798139000, files: FILES, interrupted: 0, undone: state.status === 'done' }],
    },
  }))
  await page.route('**/api/batch-move/undo', (route) => {
    state.status = 'running'
    return route.fulfill({ json: { status: 'started', total: FILES, run_token: TOKEN, operation: 'undo' } })
  })
  await page.route('**/api/batch-move/progress', (route) => route.fulfill({
    json: state.status === 'idle'
      ? { status: 'idle', current: 0, total: 0 }
      : { status: state.status, current: state.done, total: FILES, moved: state.done, errors: 0, recent_errors: [], operation: 'undo', run_kind: 'undo', run_token: TOKEN },
  }))
}

async function openApp(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.appReady)).toBe('1')
}

test('an undo says how far it is, in its row and on the bar, and then that it is done', async ({ page }) => {
  const state = { status: 'idle', done: 0 }
  await undoing(page, state)
  await openApp(page)
  await page.evaluate(() => (window as any).RecentMoves.open())
  const row = page.locator('#recent-moves-list .recent-moves-row')
  await row.getByRole('button', { name: 'Undo' }).click()
  state.done = 411
  await expect(row.getByRole('button')).toHaveText('Undoing 411 of 1,096')
  await expect(page.locator('#bg-move-progress-text')).toHaveText('Putting back 411/1096')
  // The stop button of the bar stops moves of the gallery, not this.
  await expect(page.locator('#bg-move-cancel')).toBeHidden()

  Object.assign(state, { status: 'done', done: FILES })
  await expect(row).toContainText('Undone')
  await expect(page.locator('#bg-move-progress')).toBeHidden()
  await expect(page.locator('#toast-container .toast').last()).toContainText('1096')
})

test('one question about the progress that gets no answer does not end the undo', async ({ page }) => {
  const state = { status: 'idle', done: 0 }
  await undoing(page, state)
  let lost = 0
  await page.route('**/api/batch-move/progress', (route) => {
    if (state.status === 'idle' || lost === 2) return route.fallback()
    lost += 1
    return route.abort('connectionrefused')
  })
  await openApp(page)
  await page.evaluate(() => (window as any).RecentMoves.open())
  const row = page.locator('#recent-moves-list .recent-moves-row')
  await row.getByRole('button', { name: 'Undo' }).click()
  state.done = 411
  await expect(row.getByRole('button')).toHaveText('Undoing 411 of 1,096')
  expect(lost).toBe(2)
  Object.assign(state, { status: 'done', done: FILES })
  await expect(row).toContainText('Undone')
  await expect(page.locator('#toast-container .toast.error')).toHaveCount(0)
})

test('an undo whose end nobody can read is not called a failed one', async ({ page }) => {
  const state = { status: 'idle', done: 0 }
  await undoing(page, state)
  await page.route('**/api/batch-move/progress', (route) => (state.status === 'idle' ? route.fallback() : route.abort('connectionrefused')))
  await openApp(page)
  await page.evaluate(() => (window as any).RecentMoves.open())
  await page.locator('#recent-moves-list .recent-moves-row').getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('#toast-container .toast').last()).toContainText('The undo ended without a report. Check the folders.', { timeout: 15_000 })
  await expect(page.locator('#toast-container .toast.error')).toHaveCount(0)
})

test('an undo that goes on over a reload is followed to its end and not called a move', async ({ page }) => {
  const state = { status: 'running', done: 200 }
  await undoing(page, state)
  await openApp(page)
  await expect(page.locator('#bg-move-progress-text')).toHaveText('Putting back 200/1096')
  Object.assign(state, { status: 'done', done: FILES })
  await expect(page.locator('#toast-container .toast').last()).toContainText('back where they were')
  await expect(page.locator('#pipeline-next-step')).toBeHidden()
})
