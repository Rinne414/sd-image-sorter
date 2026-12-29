import { expect, test, type Page } from '@playwright/test'

/**
 * On a small laptop screen the workbench of Dataset Maker cut off the third
 * step's tab, the "Auto" button and the words on the Smart Tag button wherever
 * the font is wide (DejaVu Sans on Linux).
 */

async function openWorkbench(page: Page, lang: string) {
  await page.addInitScript((code) => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', code)
  }, lang)
  await page.route('**/api/image-thumbnail/**', (route) => route.fulfill({ status: 204 }))
  await page.goto('/')
  await page.waitForFunction(() => typeof (window as any).DatasetMaker?._setActive === 'function')
  await page.evaluate(() => {
    const maker = (window as any).DatasetMaker
    maker.imageIds = [421]
    maker.meta.set(421, { filename: 'fit.png', width: 1024, height: 1024 })
    maker.captions.set(421, '1girl, standing')
    ;(window as any).App.switchView('dataset')
    maker._setActive(421)
  })
  await page.locator('#dataset-tab-workbench').click()
  await expect(page.locator('#btn-dataset-smart-tag')).toBeVisible()
}

for (const lang of ['en', 'zh-CN'] as const) {
  for (const [width, height] of [[1280, 720], [1366, 768]] as const) {
    test(`nothing in the workbench is cut off (${lang}, ${width}x${height})`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await openWorkbench(page, lang)
      // Words by where they are drawn: a box can end before its text does.
      await expect.poll(() => page.evaluate(() => {
        const words = (element: Element) => {
          const range = document.createRange()
          range.selectNodeContents(element)
          return range.getBoundingClientRect()
        }
        const isOutside = (inner: DOMRect, outer: DOMRect) => inner.left < outer.left - 1 || inner.right > outer.right + 1
        const cut: string[] = []
        const tabs = document.querySelector('#view-dataset .dataset-tabs')!
        if (tabs.scrollWidth > tabs.clientWidth + 1) cut.push('steps')
        for (const button of document.querySelectorAll('#btn-dataset-smart-tag, #view-dataset .dataset-tab, .dataset-caption-type-bulk .btn, #dataset-step-setup .btn')) {
          if (!(button as HTMLElement).offsetHeight) continue
          if (isOutside(words(button), button.getBoundingClientRect())) cut.push(`words of ${button.id || button.textContent!.trim()}`)
          const pane = button.closest('.dataset-editor-controls, .dataset-export-pane, .dataset-tabs')!
          if (isOutside(button.getBoundingClientRect(), pane.getBoundingClientRect())) cut.push(button.id || button.textContent!.trim())
        }
        return cut
      })).toEqual([])
    })
  }
}
