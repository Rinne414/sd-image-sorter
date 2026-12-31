import type { Page } from '@playwright/test'

/** The page says the same for half a second, and nothing moves. */
export async function wordsSettled(page: Page): Promise<void> {
  await page.evaluate(() => { (window as any).wordsBefore = null })
  await page.waitForFunction(() => {
    const all = window as any
    const now = document.body.innerText
    const isSame = all.wordsBefore === now
    all.wordsBefore = now
    return isSame && !document.getAnimations().some((each) => each.playState === 'running' && each.effect?.getTiming().iterations !== Infinity)
  }, null, { polling: 500 })
}

/** One screen further down in all that scrolls; false at the end. */
export const scrollFurther = (page: Page): Promise<boolean> => page.evaluate(() => [...document.querySelectorAll('*')].filter((each) => {
  if (each.clientHeight < 150 || each.scrollHeight < each.clientHeight + 20 || !/auto|scroll/.test(getComputedStyle(each).overflowY) || !each.checkVisibility()) return false
  const before = each.scrollTop
  each.scrollTop += each.clientHeight * 0.9
  return each.scrollTop !== before
}).length > 0)

/**
 * What is wrong with the words in sight, measured where the letters are drawn: cut with nothing to read them whole
 * (no title), down to a letter or two or pushed out of its line, standing out of their own button, or lying over other words. An empty list when all is well.
 */
export const faultsOfWords = (page: Page): Promise<string[]> => page.evaluate(() => {
  interface Edges { left: number, right: number, top: number, bottom: number }
  interface Shown extends Edges { text: string, own: Element }
  const SIDE = 1.5
  const LEAST_WIDE = 32
  const GIVES_WAY = '.folder-row-prefix' // the folders before the name, so that the name itself can be read
  const LINE = 3 // the box of a letter is higher than the letter
  const isInView = (r: DOMRect) => r.width > 1 && r.height > 1 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth

  const placeOf = (node: Element) => {
    const names: string[] = []
    for (let each: Element | null = node; each && names.length < 3; each = each.parentElement) {
      names.unshift(`${each.tagName.toLowerCase()}${each.id ? `#${each.id}` : ''}${[...each.classList].slice(0, 2).map((name) => `.${name}`).join('')}`)
    }
    return names.join(' ')
  }

  /** The parts of these lines that can be seen, and the frame that cuts one of them; what can be scrolled to is not cut. */
  function clipped(own: Element, rects: DOMRect[]): { seen: Edges[], by: Element | null } {
    const parts = rects.map(({ left, right, top, bottom }) => ({ left, right, top, bottom }))
    let by: Element | null = null
    for (let each: Element | null = own; each && each !== document.body; each = each.parentElement) {
      const style = getComputedStyle(each)
      if (style.position === 'fixed') break
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue
      const box = each.getBoundingClientRect()
      const isCut = parts.some((r) => (r.right > box.right + SIDE && r.left < box.right)
        || (r.bottom > box.bottom + LINE && r.top < box.bottom - LINE) || (r.top < box.top - LINE && r.bottom > box.top + LINE))
      if (isCut && !/auto|scroll/.test(style.overflowX + style.overflowY)) by ??= each
      parts.forEach((r) => {
        r.left = Math.max(r.left, box.left)
        r.right = Math.min(r.right, box.right)
        r.top = Math.max(r.top, box.top)
        r.bottom = Math.min(r.bottom, box.bottom)
      })
    }
    return { seen: parts.filter((r) => r.right - r.left > 2 && r.bottom - r.top > 2), by }
  }

  /** The words before them on a line that ends in "…" leave these no room at all. */
  function isPushedOut(own: Element, rects: DOMRect[]): boolean {
    let line: Element | null = own
    while (line && getComputedStyle(line).textOverflow !== 'ellipsis') line = line.parentElement
    if (!line || !rects.length) return false
    const box = line.getBoundingClientRect()
    return isInView(box) && clipped(line, [box]).seen.length > 0 && rects.every((r) => r.left >= box.right - 2)
  }

  /** Two words in one place; one that lies under something with a ground of its own is another layer. */
  function isOver(a: Shown, b: Shown): boolean {
    if (a.own === b.own || a.own.contains(b.own) || b.own.contains(a.own)) return false
    const left = Math.max(a.left, b.left)
    const top = Math.max(a.top, b.top)
    const width = Math.min(a.right, b.right) - left
    const height = Math.min(a.bottom, b.bottom) - top
    if (width <= 3 || height <= 6) return false
    const stack = document.elementsFromPoint(left + width / 2, top + height / 2)
    const at = [a, b].map(({ own }) => stack.findIndex((each) => each.contains(own)))
    if (at.includes(-1)) return false
    return !stack.slice(0, Math.max(...at)).some((each) => !(each.contains(a.own) && each.contains(b.own))
      && !/rgba\(.*, 0\)|transparent/.test(getComputedStyle(each).backgroundColor))
  }

  const faults: string[] = []
  const shown: Shown[] = []
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (texts.nextNode()) {
    const text = texts.currentNode.textContent!.trim().slice(0, 48)
    const own = texts.currentNode.parentElement!
    if (!text || own.closest('script, style, option, svg, .toast') || !own.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
    const range = document.createRange()
    range.selectNodeContents(texts.currentNode)
    const rects = [...range.getClientRects()].filter(isInView)
    const { seen, by } = clipped(own, rects)
    if (!seen.length) {
      if (!own.closest(GIVES_WAY) && isPushedOut(own, rects)) faults.push(`nothing left: "${text}" ${placeOf(own)}`)
      continue
    }
    if (by && !own.closest('[title]:not([title=""])') && !by.querySelector('[title]')) faults.push(`cut: "${text}" ${placeOf(own)}`)
    else if (by && !own.closest(GIVES_WAY) && Math.max(...seen.map((r) => r.right - r.left)) < LEAST_WIDE) faults.push(`next to nothing left: "${text}" ${placeOf(own)}`)
    const box = own.closest('button, [role="tab"], [role="button"]')?.getBoundingClientRect()
    if (box && seen.some((r) => r.right > box.right + SIDE || r.left < box.left - SIDE || r.bottom > box.bottom + LINE || r.top < box.top - LINE)) faults.push(`out of its button: "${text}" ${placeOf(own)}`)
    seen.forEach((edges) => shown.push({ text, own, ...edges }))
  }
  shown.forEach((a, index) => shown.slice(index + 1).filter((b) => isOver(a, b)).forEach((b) => faults.push(`over each other: "${a.text}" and "${b.text}" ${placeOf(a.own)}`)))
  return [...new Set(faults)]
})
