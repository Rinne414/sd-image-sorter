import type { Page } from '@playwright/test'

/**
 * Every window (dialog) of the page, one after the other: opened on the page it
 * belongs to, handed to `visit` with its folds shut, closed again. Only those
 * with something to press; a window that waits for a picture stays empty.
 */
export async function inEveryWindow(page: Page, visit: (id: string) => Promise<void>) {
  const windows = await page.evaluate(() => [...document.querySelectorAll('.modal[id]')].map((modal) => modal.id))
  let visited = 0
  for (const id of windows) {
    const isOpen = await page.evaluate(async (modalId) => {
      const { App } = window as any
      const modal = document.getElementById(modalId)!
      const view = modal.closest('.view')
      if (view) App.switchView(view.id.replace('view-', ''))
      App.showModal(modalId)
      // Past the moment a window takes focus by itself.
      await new Promise((resolve) => setTimeout(resolve, 150))
      return modal.checkVisibility() && Boolean(modal.querySelector('button'))
    }, id)
    if (!isOpen) continue
    visited += 1
    await setFolds(page, id, false)
    await visit(id)
    await setFolds(page, id, false)
    await page.evaluate((modalId) => { (window as any).App.hideModal(modalId) }, id)
  }
  return visited
}

/** Opens or shuts every fold of a window; answers how many it has. */
export function setFolds(page: Page, id: string, isOpen: boolean): Promise<number> {
  return page.evaluate(([modalId, open]) => {
    const folds = document.getElementById(modalId as string)!.querySelectorAll('details')
    folds.forEach((fold) => { fold.open = open as boolean })
    return folds.length
  }, [id, isOpen] as const)
}
