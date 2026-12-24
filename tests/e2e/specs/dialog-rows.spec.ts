import { expect, test, type Page } from '../fixtures/click-ledger'

/**
 * The rows of every dialog and page, as they are drawn.
 *
 * What made the dialogs look unfinished was small and everywhere: folded rows
 * with the browser's own triangle beside rows with the program's arrow, the
 * button a dialog is for below its lower edge, tick boxes glued to their words,
 * and field names glued to the sentence above them. Each is measured here in
 * every dialog, so a new one cannot bring it back.
 */

test.setTimeout(240_000)

type Look = 'today' | 'pro'
type Lang = 'zh-CN' | 'en'
const LOOKS: Look[] = ['today', 'pro']

async function open(page: Page, look: Look, lang: Lang, size: { width: number; height: number }) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize(size)
  await page.addInitScript(([name, language]) => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', language)
    if (name === 'pro') localStorage.setItem('sd-look', 'pro')
    else localStorage.removeItem('sd-look')
  }, [look, lang] as const)
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
}

const dialogs = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll('.modal[id]')].map((node) => node.id))

/** Opens one dialog (on its own page, when it belongs to one), with every fold open if asked. */
async function showDialog(page: Page, id: string, unfold: boolean) {
  await page.evaluate(async ([name, folds]) => {
    const app = (window as any).App
    const dialog = document.getElementById(name as string)!
    const home = dialog.closest('.view')?.id.slice(5)
    if (home && app.AppState.currentView !== home) app.switchView(home)
    app.showModal(name)
    if (folds) for (const fold of dialog.querySelectorAll('details')) fold.open = true
    await new Promise((done) => setTimeout(done, 200))
  }, [id, unfold] as const)
}

const hideDialog = (page: Page, id: string) =>
  page.evaluate((name) => (window as any).App.hideModal(name), id)

for (const look of LOOKS) {
  test(`every folded row has the program's arrow and none the browser's (${look})`, async ({ page }) => {
    await open(page, look, 'en', { width: 1920, height: 1080 })
    const rows = await page.evaluate(() => {
      // Styles of a hidden page are computed too, once its box exists.
      for (const node of document.querySelectorAll<HTMLElement>('.view, .modal')) node.style.display = 'block'
      const drawn = (node: Element, part: string) => {
        const style = getComputedStyle(node, part)
        return style.content !== 'none' && style.content !== 'normal'
          && (style.maskImage !== 'none' || style.borderRightStyle === 'solid')
      }
      return [...document.querySelectorAll('summary')].map((row) => {
        const style = getComputedStyle(row)
        return {
          name: `${row.closest('.modal, .view')?.id} "${row.textContent!.trim().replace(/\s+/g, ' ').slice(0, 40)}"`,
          // A menu is opened by something that looks like a button.
          menu: row.classList.contains('btn') || style.display === 'inline-flex',
          native: style.display === 'list-item' && /disclosure/.test(style.listStyleType),
          arrow: drawn(row, '::before') || drawn(row, '::after'),
        }
      })
    })
    expect(rows.length).toBeGreaterThan(30)
    expect(rows.filter((row) => row.native).map((row) => row.name)).toEqual([])
    expect(rows.filter((row) => !row.menu && !row.arrow).map((row) => row.name)).toEqual([])
  })

  for (const size of [{ width: 1280, height: 720 }, { width: 1366, height: 768 }]) {
    test(`a dialog opens with the button it is for in sight (${look}, ${size.width}x${size.height})`, async ({ page }) => {
      await open(page, look, 'en', size)
      const hidden: string[] = []
      for (const id of await dialogs(page)) {
        await showDialog(page, id, false)
        const found = await page.evaluate((name) => {
          const rows = [...document.getElementById(name)!.querySelectorAll('.modal-actions, .pub-export-footer')]
            .filter((row) => (row as HTMLElement).checkVisibility({ contentVisibilityAuto: true }))
          const button = [...(rows.pop()?.querySelectorAll('button') || [])]
            .filter((node) => node.checkVisibility()).pop()
          if (!button) return null
          let lower = window.innerHeight
          for (let node = button.parentElement; node && node !== document.body; node = node.parentElement) {
            if (/auto|scroll|hidden/.test(getComputedStyle(node).overflowY)) {
              lower = Math.min(lower, node.getBoundingClientRect().bottom)
            }
          }
          return { button: button.id, below: Math.round(button.getBoundingClientRect().bottom - lower) }
        }, id)
        if (found && found.below > 0) hidden.push(`${id}: ${found.button} is ${found.below}px below the edge`)
        await hideDialog(page, id)
      }
      expect(hidden).toEqual([])
    })
  }

  for (const lang of ['zh-CN', 'en'] as const) {
    test(`tick boxes, field names and folded rows keep their places (${look}, ${lang})`, async ({ page }) => {
      await open(page, look, lang, { width: 1366, height: 768 })
      const faults: string[] = []
      for (const id of await dialogs(page)) {
        await showDialog(page, id, true)
        faults.push(...(await page.evaluate(measureRows, id)))
        await hideDialog(page, id)
      }
      expect(faults).toEqual([])
    })
  }
}

/** Runs in the page: what stands too near, not level, or on two lines in one dialog. */
function measureRows(id: string): string[] {
  const dialog = document.getElementById(id)!
  const zoom = Number(getComputedStyle(document.documentElement).zoom) || 1
  const faults: string[] = []
  const lines = (node: Node) => {
    const range = document.createRange()
    range.selectNodeContents(node)
    return [...range.getClientRects()].filter((box) => box.width > 1 && box.height > 1)
  }
  const texts: Text[] = []
  const walker = document.createTreeWalker(dialog, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const text = walker.currentNode as Text
    const parent = text.parentElement!
    if (text.data.trim() && !parent.closest('script, style, option, textarea')
      && parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) texts.push(text)
  }
  const say = (what: string, text: Text, px: number) =>
    faults.push(`${id}: ${what} ${px.toFixed(1)}px "${text.data.trim().slice(0, 32)}"`)

  // A tick box is level with the first line of its words, with air between.
  for (const box of dialog.querySelectorAll('input[type=checkbox], input[type=radio], .checkbox-custom')) {
    if (!(box as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    const words = texts.find((text) => (box.closest('label') || box.parentElement!).contains(text))
    const line = words && lines(words)[0]
    const frame = box.getBoundingClientRect()
    if (!line || !frame.width || line.left < frame.left || line.left - frame.right > 40 * zoom) continue
    const gap = (line.left - frame.right) / zoom
    if (gap < 5.5) say('tick box glued to its words', words, gap)
    // A card with a title and a line under it has its button in the middle.
    if (box.closest('.mass-tag-scope-card')) continue
    const off = ((line.top + line.bottom) / 2 - (frame.top + frame.bottom) / 2) / zoom
    if (Math.abs(off) > 2.5) say('tick box not level with its words', words, off)
  }

  // A field's name belongs to the field under it, not to the text above it.
  const drawn = texts.map((text) => ({ text, boxes: lines(text) })).filter((one) => one.boxes.length)
  for (const label of dialog.querySelectorAll('.form-group > label:first-child, .form-label, .pub-field > span')) {
    if (label.querySelector('input[type=checkbox], input[type=radio]')) continue
    const own = drawn.find((one) => label.contains(one.text))
    if (!own) continue
    const [name] = own.boxes
    const above = drawn
      .filter((one) => !label.contains(one.text))
      .flatMap((one) => one.boxes)
      .filter((box) => box.bottom <= name.top + 2 && box.right >= name.left && box.left <= name.right)
      .map((box) => (name.top - box.bottom) / zoom)
    const nearest = Math.min(...above)
    if (nearest < 7) say('field name glued to the text above', own.text, nearest)
  }

  // The name of a folded row, a button or a heading does not break in the middle.
  for (const { text, boxes } of drawn) {
    const words = text.data.trim()
    const home = text.parentElement!
    const rows = new Set(boxes.map((box) => Math.round(box.top / 4)))
    if (rows.size > 1 && words.length <= 26 && home.closest('button, summary, h3, h4')) {
      say('name on two lines', text, boxes[boxes.length - 1].top - boxes[0].top)
    }
  }
  return faults
}
