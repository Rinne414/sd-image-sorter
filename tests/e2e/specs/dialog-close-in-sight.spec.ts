import { expect, test, type Page } from '@playwright/test'

import { inEveryWindow, setFolds } from '../fixtures/every-window'

/**
 * The X of a window keeps its corner while the window scrolls. It used to leave
 * with the top part, so at the end of a long window (detection settings,
 * description settings, tagging on a small laptop) the way out was gone. It
 * stands in the flow now and must take no room there: the first part of the
 * window begins where the window's own space ends.
 */

test.use({ viewport: { width: 1280, height: 720 } })

type Corner = { top: number, right: number, isOnTop: boolean, takes: number, scrolled: number, sideways: number }

/** Where the X stands in its window; null for a window that closes by its buttons. */
function cornerOf(page: Page, id: string, where: 'start' | 'end'): Promise<Corner | null> {
  return page.evaluate(async ([modalId, place]) => {
    const content = document.querySelector<HTMLElement>(`#${modalId} .modal-content`)!
    const close = content.querySelector<HTMLElement>(':scope > .modal-close')
    if (!close) return null
    content.scrollTop = place === 'end' ? content.scrollHeight : 0
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const box = content.getBoundingClientRect()
    const x = close.getBoundingClientRect()
    const hit = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2)
    // The first part that is really shown, and where it would begin without the X.
    const first = [...content.children].find((part) => part !== close && getComputedStyle(part).position !== 'absolute' && (part as HTMLElement).offsetHeight > 0)!
    const style = getComputedStyle(content)
    const begin = box.top + content.clientTop + parseFloat(style.paddingTop) + parseFloat(getComputedStyle(first).marginTop) - content.scrollTop
    return {
      top: Math.round(x.top - box.top), right: Math.round(box.right - x.right),
      isOnTop: Boolean(hit && close.contains(hit)),
      takes: Math.round(first.getBoundingClientRect().top - begin),
      scrolled: content.scrollTop,
      sideways: content.scrollWidth - content.clientWidth,
    }
  }, [id, where] as const)
}

for (const look of ['', 'pro-b']) test(`the X of every window stays in its corner, to the very end, and takes no room (${look || "today's"} look)`, async ({ page }) => {
  test.setTimeout(180_000)
  await page.addInitScript((chosen) => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
    if (chosen) localStorage.setItem('sd-look', chosen)
  }, look)
  await page.goto('/')
  await page.waitForFunction(() => Boolean((window as any).App?.showModal && (window as any).MassTagEditor))
  const faults: string[] = []
  const corners = new Map<string, string[]>()
  let long = 0
  await inEveryWindow(page, async (id) => {
    await setFolds(page, id, true)
    const start = await cornerOf(page, id, 'start')
    if (!start) return
    const end = (await cornerOf(page, id, 'end'))!
    if (end.scrolled > 0) long += 1
    if (!start.isOnTop || !end.isOnTop) faults.push(`${id}: the X is covered or out of sight`)
    if (Math.abs(end.top - start.top) > 1 || end.right !== start.right) faults.push(`${id}: the X moves from ${start.top}/${start.right} to ${end.top}/${end.right}`)
    if (Math.abs(start.takes) > 1) faults.push(`${id}: the X pushes the window's parts by ${start.takes}px`)
    if (start.sideways > 0) faults.push(`${id}: scrolls sideways by ${start.sideways}px`)
    corners.set(`${start.top}/${start.right}`, [...(corners.get(`${start.top}/${start.right}`) ?? []), id])
  })
  expect(faults).toEqual([])
  // Several windows are longer than a small laptop is high, or this proves nothing.
  expect(long).toBeGreaterThan(6)
  // One corner for all of them; only the large picture has its own, smaller X.
  const [usual, ...others] = [...corners.values()].sort((a, b) => b.length - a.length)
  expect(usual.length).toBeGreaterThan(20)
  expect(others.flat()).toEqual(['image-modal'])
})

test('a small window stands in the middle of a low screen', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await page.waitForFunction(() => Boolean((window as any).App?.showModal))

  await page.evaluate(() => (window as any).showConfirm('Discard it?', 'An unfinished session is saved.', () => {}, () => {}))

  const card = page.locator('#confirm-modal .modal-content')
  await expect(card).toBeVisible()
  await expect.poll(async () => { // it moves into place while it opens
    const box = (await card.boundingBox())!
    return Math.round(Math.abs(box.y - (720 - box.y - box.height)))
  }).toBeLessThanOrEqual(3)
})
