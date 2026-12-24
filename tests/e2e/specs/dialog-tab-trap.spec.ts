import { expect, test, type Page } from '@playwright/test'

import { inEveryWindow, setFolds } from '../fixtures/every-window'

/**
 * Tab stays in the window that is open. Three ways it used to get out:
 * a control that was switched off counted as the last one (the Mass Tag
 * confirmation keeps Apply disabled for a 2 s countdown), and so did controls
 * inside a closed fold and the radio buttons of a group that are not chosen.
 * A fold at the end of a window could not be reached at all.
 */

test.use({ viewport: { width: 1366, height: 768 } })

async function openApp(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
  await page.goto('/')
  await page.waitForFunction(() => Boolean((window as any).App?.showModal && (window as any).MassTagEditor))
}

const focusInsideConfirm = (page: Page) => page.evaluate(
  () => Boolean(document.getElementById('mass-tag-confirm-modal')?.contains(document.activeElement)))

test('Tab stays in the Mass Tag confirmation while Apply counts down', async ({ page }) => {
  await openApp(page)
  await page.evaluate(async () => {
    const editor = (window as any).MassTagEditor
    await editor.openModal()
    editor.activeTab = 'add'
    editor._openConfirm({ tags: ['blue_sky'], confidence: 1 }, 3, 'test-signature', 'add')
  })
  await expect(page.locator('#btn-mass-tag-confirm-cancel')).toBeFocused()
  await expect(page.locator('#btn-mass-tag-confirm-apply')).toBeDisabled()
  await page.keyboard.press('Tab')
  expect(await focusInsideConfirm(page)).toBe(true)
  await page.keyboard.press('Shift+Tab')
  expect(await focusInsideConfirm(page)).toBe(true)
})

/**
 * Tab through a window, from its first stop until that one comes round again.
 * Answers with where Tab got out (empty: nowhere) and with the folds it passed by.
 */
async function walkThrough(page: Page, id: string, key: 'Tab' | 'Shift+Tab') {
  const seen: string[] = []
  for (let press = 0; press < 150; press += 1) {
    await page.keyboard.press(key)
    const at = await page.evaluate((modalId) => {
      const modal = document.getElementById(modalId)!
      const element = document.activeElement as HTMLElement
      if (!modal.contains(element)) return { out: element.id || element.className || element.tagName, mark: '' }
      element.dataset.stop ||= String(document.querySelectorAll('[data-stop]').length)
      return { out: '', mark: element.dataset.stop! }
    }, id)
    if (at.out) return { out: `after ${press + 1} x ${key} on ${at.out}`, missed: [] }
    if (seen.includes(at.mark)) break
    seen.push(at.mark)
  }
  const missed = await page.evaluate((modalId) => {
    const folds = [...document.getElementById(modalId)!.querySelectorAll<HTMLElement>('details > summary:first-of-type')]
    const passed = folds.filter((fold) => fold.checkVisibility() && fold.tabIndex >= 0 && !fold.dataset.stop).map((fold) => fold.textContent!.trim().slice(0, 30))
    document.querySelectorAll<HTMLElement>('[data-stop]').forEach((stop) => { delete stop.dataset.stop })
    return passed
  }, id)
  return { out: '', missed }
}

test('Tab stays in every window, with its folds shut and with them open, and reaches every fold', async ({ page }) => {
  test.setTimeout(240_000)
  await openApp(page)
  const faults: string[] = []
  const visited = await inEveryWindow(page, async (id) => {
    for (const folds of ['shut', 'open']) {
      const hasFolds = await setFolds(page, id, folds === 'open')
      if (folds === 'open' && !hasFolds) continue
      for (const key of ['Tab', 'Shift+Tab'] as const) {
        const { out, missed } = await walkThrough(page, id, key)
        if (out) faults.push(`${id}, folds ${folds}: out ${out}`)
        if (missed.length) faults.push(`${id}, folds ${folds}: ${key} passes by ${missed.join(', ')}`)
        await page.evaluate((modalId) => {
          const modal = document.getElementById(modalId)!
          if (!modal.contains(document.activeElement)) modal.querySelector<HTMLElement>('.modal-close, button')?.focus()
        }, id)
      }
    }
  })
  expect(visited).toBeGreaterThan(30)
  expect(faults).toEqual([])
})
