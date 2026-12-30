import { expect, test, type Page } from '../fixtures/click-ledger'

// After an update the classic page says once what changed (the running
// version's summary from its release notes), with a link to the full notes.
// A fresh install says nothing; a reload does not show it again.
const SUMMARY_ZH = '读图能直接粘贴 QQ 里的图片。'
const SUMMARY_EN = 'Reader takes pictures from QQ.'

async function serveWhatsNew(page: Page, updated: boolean, failed: Record<string, unknown> | null = null) {
  await page.route('**/api/updates/whats-new', (route) =>
    route.fulfill({
      json: {
        available: true,
        version: '9.9.9',
        title: 'Test',
        summary_zh: SUMMARY_ZH,
        summary_en: SUMMARY_EN,
        notes_url: 'https://github.com/Rinne414/sd-image-sorter/releases/tag/v9.9.9',
        updated,
        previous_version: updated ? '9.9.8' : null,
        failed_update: failed,
      },
    }),
  )
}

const toast = (page: Page) => page.locator('#toast-container .toast', { hasText: /9\.9\.9/ })

// Automated browsers skip the notice unless a test opts in (whats-new.js).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sd-whats-new-in-automation', '1'))
})

const FAILED = { version: '10.0.0', at: 1750000000.5, reason: 'file_locked', file: 'backend/main.py', is_restored: true }

test('an update that could not be installed is told once, with the reason and another try', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => localStorage.setItem('sd-image-sorter-lang', 'zh-CN'))
  await serveWhatsNew(page, false, FAILED)
  const asked: string[] = []
  await page.route('**/api/updates/status**', (route) => {
    asked.push('status')
    return route.fulfill({ json: { current_version: '9.9.9', latest_version: '10.0.0', has_update: true } })
  })
  await page.route('**/api/updates/apply', (route) => {
    asked.push('apply')
    return route.fulfill({ status: 503, json: { error: 'not now', type: 'HTTPException', status_code: 503 } })
  })
  await page.goto('/')
  const told = page.locator('#toast-container .toast.error')
  await expect(told).toContainText('没能更新到 10.0.0：backend/main.py 正被别的程序占用，常见的是杀毒软件。原来的版本已经恢复，可以照常使用。', { timeout: 10000 })
  await expect(told.locator('.toast-close-btn')).toBeInViewport()

  await told.locator('.toast-action-btn', { hasText: '再试一次' }).click()
  await expect.poll(() => asked).toEqual(['status', 'apply'])

  await page.reload()
  await page.waitForTimeout(3500)
  await expect(page.locator('#toast-container .toast', { hasText: '没能更新到' })).toHaveCount(0)
})

test('an update that left old files missing leads to the full package', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    ;(window as any).open = (url: string) => { (window as any).__opened = url }
  })
  await serveWhatsNew(page, false, { ...FAILED, reason: 'disk_full', file: '', is_restored: false })
  await page.goto('/')
  const told = page.locator('#toast-container .toast.error')
  await expect(told).toContainText('Version 10.0.0 could not be installed: the disk is full. Some of the old files could not be put back either.', { timeout: 10000 })
  await told.locator('.toast-action-btn').click()
  expect(await page.evaluate(() => (window as any).__opened)).toBe('https://github.com/Rinne414/sd-image-sorter/releases/latest')
})

test('a fresh install says nothing and remembers the version', async ({ page }) => {
  await serveWhatsNew(page, false)
  await page.addInitScript(() => localStorage.removeItem('sd-whats-new-seen-version'))
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sd-whats-new-seen-version')), { timeout: 10000 }).toBe('9.9.9')
  await expect(toast(page)).toHaveCount(0)
})

test('after an update the summary shows once, with the full notes link', async ({ page }) => {
  await serveWhatsNew(page, false)
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('whats-new-test-seeded')) {
      localStorage.setItem('sd-whats-new-seen-version', '9.9.8')
      sessionStorage.setItem('whats-new-test-seeded', '1')
    }
  })
  await page.goto('/')
  const shown = toast(page)
  await expect(shown).toBeVisible({ timeout: 10000 })
  await expect(shown).toContainText(new RegExp(`${SUMMARY_EN.replace('.', '\\.')}|${SUMMARY_ZH}`))
  await expect(shown.locator('.toast-action-btn')).toHaveText(/Full notes|完整说明/)

  // Shown once: a reload in the same window says nothing.
  await page.reload()
  await page.waitForTimeout(3500)
  await expect(toast(page)).toHaveCount(0)
})

test('an install updated before the notice existed still hears about it', async ({ page }) => {
  await serveWhatsNew(page, true)
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('whats-new-test-seeded')) {
      localStorage.removeItem('sd-whats-new-seen-version')
      sessionStorage.setItem('whats-new-test-seeded', '1')
    }
  })
  await page.goto('/')
  await expect(toast(page)).toBeVisible({ timeout: 10000 })
})
