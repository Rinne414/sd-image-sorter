import { expect, test, type Page } from '../fixtures/click-ledger'
import { cleanupImages, seedImages } from '../fixtures/seed-images'

/**
 * A quick flick: the picture is let go in the moment it reaches its new place. The
 * browser had said "it comes in" and not yet "it is over", the program answered
 * only the second, and the drop was refused without a word. In the same way when
 * the picture under the pointer was just drawn anew.
 */

const PREFIX = 'dropenter-'
const TOKEN = 'dropentertoken'
const DIR = 'manual-test/drop-enter'

test.use({ viewport: { width: 1600, height: 900 } })
test.beforeAll(() => { seedImages({ prefix: PREFIX, token: TOKEN, count: 3, dir: DIR }) })
test.afterAll(() => { cleanupImages(PREFIX, [DIR]) })

async function openPage(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-app-ready', '1', { timeout: 30_000 })
}

/** What the pointer is over is drawn anew once as it is reached: the browser says "it comes in" twice, and never "it is over". */
async function drawAnewWhenReached(page: Page, selector: string) {
  await page.evaluate((selector) => {
    const place = document.querySelector(selector)!
    place.addEventListener('dragenter', (event) => {
      const node = event.target as HTMLElement
      node.replaceWith(node.cloneNode(true))
    }, { once: true })
  }, selector)
}

test('a row of the posting window that is let go as it reaches its place moves there', async ({ page, request }) => {
  const { images } = await (await request.get(`/api/images?search=${TOKEN}&limit=10`)).json()
  const ids: number[] = images.map((image: { id: number }) => image.id)
  expect(ids).toHaveLength(3)
  await openPage(page)
  await page.evaluate((ids) => (window as any).PublishSet.open(ids), ids)
  await expect(page.locator('.pub-item')).toHaveCount(3)
  const row = (id: number) => page.locator(`.pub-item[data-image-id="${id}"]`)
  await drawAnewWhenReached(page, `.pub-item[data-image-id="${ids[2]}"]`)
  const box = (await row(ids[2]!).locator('.pub-item-number').boundingBox())!
  await row(ids[0]!).locator('.pub-item-handle').dragTo(row(ids[2]!).locator('.pub-item-number'), { targetPosition: { x: 4, y: box.height - 2 } })
  await expect.poll(() => page.locator('.pub-item').evaluateAll((all) => all.map((one) => Number((one as HTMLElement).dataset.imageId)))).not.toEqual(ids)
})

test('every place that takes files says so as they come in, other places do not', async ({ page }) => {
  await openPage(page)
  const answers = await page.evaluate(() => {
    const files = new DataTransfer()
    files.items.add(new File(['x'], 'one.png', { type: 'image/png' }))
    const isTaken = (selector: string) => {
      const place = document.querySelector(selector)
      if (!place) return `no ${selector}`
      return !place.dispatchEvent(new DragEvent('dragenter', { dataTransfer: files, bubbles: true, cancelable: true }))
    }
    return {
      training: isTaken('#dataset-dropzone'),
      reader: isTaken('#reader-drop-zone'),
      disguise: isTaken('#obfuscate-drop-zone'),
      nowhere: isTaken('.nav-tabs'),
    }
  })
  expect(answers).toEqual({ training: true, reader: true, disguise: true, nowhere: false })
})

test('the "Drop to import" cover goes when the files leave the Gallery, also when a tile was drawn anew under them', async ({ page }) => {
  await openPage(page)
  await expect(page.locator('#gallery-grid .gallery-item:visible').first()).toBeVisible()
  const cover = page.locator('.gallery-drop-overlay')
  const say = (type: string, on: string, to: string | null) => page.evaluate(([type, on, to]) => {
    const files = new DataTransfer()
    files.items.add(new File(['x'], 'one.png', { type: 'image/png' }))
    const relatedTarget = to ? document.querySelector(to) : null
    document.querySelector(on!)!.dispatchEvent(new DragEvent(type!, { dataTransfer: files, bubbles: true, cancelable: true, relatedTarget }))
  }, [type, on, to])
  const TILE = '#gallery-grid .gallery-item'
  await say('dragenter', TILE, null)
  await expect(cover).toHaveClass(/visible/)
  // From the tile to the room beside it: still in the Gallery.
  await say('dragenter', '#gallery-grid', TILE)
  await say('dragleave', TILE, '#gallery-grid')
  await expect(cover).toHaveClass(/visible/)
  await page.evaluate((tile) => { const node = document.querySelector(tile)!; node.replaceWith(node.cloneNode(true)) }, TILE)
  await say('dragenter', TILE, null)
  await say('dragleave', TILE, '.nav-bar')
  await expect(cover).not.toHaveClass(/visible/)
  // A drag that ends without a word: the next move of the mouse says so.
  await say('dragenter', TILE, null)
  await expect(cover).toHaveClass(/visible/)
  await page.mouse.move(640, 400)
  await expect(cover).not.toHaveClass(/visible/)
})
