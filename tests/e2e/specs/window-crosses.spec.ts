import { expect, test } from '../fixtures/click-ledger'

/**
 * The cross of a window closes it. The one of the statistics did nothing in
 * every release up to 3.11.0: each window wires its own, and no test pressed it.
 */

test.use({ viewport: { width: 1920, height: 1080 } })

// The pages whose windows are wired when the page is opened first.
const PAGES = ['reader', 'sorting', 'censor', 'promptlab', 'dataset', 'gallery']

test('every window with a cross is closed by it', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.setItem('aurora-entry-skip', '1')
  })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', '1')
  for (const view of PAGES) {
    await page.evaluate((name) => { void (window as any).switchView(name) }, view)
    await expect(page.locator(`#view-${view}`)).toHaveClass(/active/)
    await page.waitForLoadState('networkidle')
  }
  const found = await page.evaluate(() => {
    const { showModal, hideModal } = window as any
    const windows = [...document.querySelectorAll<HTMLElement>('.modal[id]')].filter((node) => node.querySelector('.modal-close'))
    const deaf = windows.filter((node) => {
      showModal(node.id)
      node.querySelector<HTMLElement>('.modal-close')!.click()
      const isOpen = node.classList.contains('visible')
      if (isOpen) hideModal(node.id)
      return isOpen
    })
    return { count: windows.length, deaf: deaf.map((node) => node.id) }
  })
  expect(found.count).toBeGreaterThan(25)
  expect(found.deaf).toEqual([])
})
