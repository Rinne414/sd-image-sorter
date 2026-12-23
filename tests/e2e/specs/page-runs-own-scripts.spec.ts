import { deflateSync, crc32 } from 'node:zlib'
import { expect, test, type Page } from '../fixtures/click-ledger'

/**
 * A picture from somebody else is shown, never run: the names in its data stay
 * words, and the browser runs the program's own script files only. The real
 * page, the real reader, a picture made for this.
 */

const PLANTED = 'x" onmouseover="window.__ran = true" data-planted="1'

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body) >>> 0, body.length + 4)
  return out
}

/** A small PNG whose LoRA, sampler and model names try to become part of the page. */
function pictureWithPlantedNames(): Buffer {
  const words = `a cat <lora:${PLANTED}:0.8>\nNegative prompt: dog\n`
    + `Steps: 20, Sampler: Euler" data-planted="2, CFG scale: 7, Seed: 1, Size: 8x8, Model: m" data-planted="3`
  const header = Buffer.alloc(13)
  header.writeUInt32BE(8, 0)
  header.writeUInt32BE(8, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const pixels = deflateSync(Buffer.alloc(8 * (1 + 8 * 3), 90).map((value, index) => (index % 25 === 0 ? 0 : value)))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('tEXt', Buffer.from(`parameters\0${words}`, 'latin1')),
    chunk('IDAT', pixels),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

async function open(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
    const w = window as any
    w.__refused = []
    document.addEventListener('securitypolicyviolation', (event) => {
      w.__refused.push(`${event.violatedDirective} ${event.blockedURI} ${event.sourceFile}:${event.lineNumber}`)
    })
  })
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
}

const refused = (page: Page) => page.evaluate(() => (window as any).__refused as string[])

test('names in a picture stay words on the Read Image page', async ({ page }) => {
  await open(page)
  await page.evaluate(() => (window as any).App.switchView('reader'))
  await page.locator('#reader-file-input').setInputFiles({ name: 'planted.png', mimeType: 'image/png', buffer: pictureWithPlantedNames() })
  const lora = page.locator('#reader-loras .reader-lora-tag')
  await expect(lora).toHaveText(PLANTED)
  await expect(lora).toHaveAttribute('title', PLANTED)
  await expect(page.locator('[data-planted]')).toHaveCount(0)
  // Nothing even tried to run: the first lock held, not only the second.
  expect(await refused(page)).toEqual([])
  expect(await page.evaluate(() => (window as any).__ran)).toBeUndefined()
})

test('the browser itself refuses code that reaches the page as markup', async ({ page }) => {
  await open(page)
  await page.evaluate(() => {
    const box = document.createElement('div')
    box.innerHTML = '<img src="/no-such-picture" onerror="window.__ran = true"><b id="planted" onclick="window.__ran = true">x</b>'
    document.body.append(box)
    document.getElementById('planted')!.click()
  })
  await expect.poll(async () => (await refused(page)).length).toBeGreaterThanOrEqual(2)
  expect(await page.evaluate(() => (window as any).__ran)).toBeUndefined()
})

test('no page of the program needs anything the browser refuses', async ({ page }) => {
  await open(page)
  const views = await page.evaluate(() => [...document.querySelectorAll('.view')].map((view) => view.id.replace('view-', '')))
  expect(views.length).toBeGreaterThan(9)
  for (const view of views) {
    await page.evaluate((name) => (window as any).App.switchView(name), view)
    await page.waitForTimeout(300)
    expect(await refused(page), view).toEqual([])
  }
  // The buttons whose code stood in the markup before.
  await page.evaluate(() => (window as any).App.switchView('sorting'))
  await page.locator('.sorting-sub-tab[data-sorting-sub="manual"]').click()
  await expect(page.locator('#view-manual')).toBeVisible()
  await expect(page.locator('#view-autosep')).toBeHidden()
  await page.locator('.sorting-sub-tab[data-sorting-sub="autosep"]').click()
  await expect(page.locator('#view-autosep')).toBeVisible()
  await expect(page.locator('.sorting-sub-tab.active')).toHaveAttribute('data-sorting-sub', 'autosep')
  expect(await refused(page)).toEqual([])
})

test('a colour of a picture is a button that copies its code', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page)
  await page.evaluate(() => (window as any).App.switchView('reader'))
  await page.locator('#reader-file-input').setInputFiles({ name: 'planted.png', mimeType: 'image/png', buffer: pictureWithPlantedNames() })
  const colour = page.locator('.reader-color-swatch').first()
  await expect(colour).toHaveAccessibleName('Copy #5a5a5a')
  await colour.click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('#5a5a5a')
})
