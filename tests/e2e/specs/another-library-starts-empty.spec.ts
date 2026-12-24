import { expect, test, type Page } from '../fixtures/click-ledger'

/**
 * Another library is opened while a page shows something found in the one
 * before (2026-12-24): the artist page, the similar pictures and wandering
 * went on showing the old library's pictures, and an answer that was still on
 * its way arrived in the new one.
 */

const PICTURE = { id: 990001, filename: 'old-library.png', path: 'C:/old/old-library.png', width: 64, height: 64, similarity: 0.97 }

async function open(page: Page, view: string) {
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
    localStorage.setItem('aurora-entry-skip', '1')
  })
  await page.route(`**/api/image-thumbnail/${PICTURE.id}**`, (route) => route.fulfill({ status: 404 }))
  await page.goto('/')
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.appReady)).toBe('1')
  await page.evaluate((name) => (window as any).App.switchView(name), view)
  await expect(page.locator(`#view-${view}`)).toBeVisible()
}

const openAnotherLibrary = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new CustomEvent('library-workspace-changed', { detail: { libraryId: 'another' } })))

test('wandering: the pictures and an answer on its way are gone', async ({ page }) => {
  let answers = 0
  let release = () => {}
  await page.route('**/api/similarity/wander', async (route) => {
    answers += 1
    if (answers > 1) await new Promise<void>((resolve) => { release = resolve })
    await route.fulfill({ json: { start: PICTURE, images: [{ ...PICTURE, id: PICTURE.id + answers }], next_start_id: PICTURE.id, left: 5 } })
  })
  await open(page, 'similar')
  // Nothing is looked at yet in this library, so the page keeps its tabs back.
  await page.evaluate(() => document.querySelector<HTMLElement>('[data-target="panel-similar-wander"]')!.click())
  await page.evaluate(() => document.getElementById('btn-wander-random')!.click())
  const seen = page.locator('#wander-results > *')
  await expect(seen).not.toHaveCount(0)

  await expect(page.locator('#btn-wander-more')).toBeEnabled()
  await page.evaluate(() => document.getElementById('btn-wander-more')!.click())
  await expect.poll(() => answers).toBe(2)
  await openAnotherLibrary(page)
  await expect(seen).toHaveCount(0)
  const answered = page.waitForResponse('**/api/similarity/wander')
  release()
  await answered
  await page.waitForTimeout(200)
  await expect(seen).toHaveCount(0)
  await expect(page.locator('#btn-wander-random')).toBeEnabled()
})

test('similar pictures: what was found is gone', async ({ page }) => {
  await open(page, 'similar')
  await page.evaluate((picture) => {
    const similar = (window as any).SimilarImages
    similar.searchResults = [picture]
    similar.renderSearchResults()
  }, PICTURE)
  await expect(page.locator('#similar-results img')).toHaveCount(1)
  await openAnotherLibrary(page)
  await expect(page.locator('#similar-results img')).toHaveCount(0)
  await expect(page.locator('#similar-results')).toContainText('Type a few words')
})

test('the artist page asks for an artist again', async ({ page }) => {
  await open(page, 'artist')
  await page.evaluate(() => {
    document.getElementById('artist-detail-content')!.textContent = 'An artist of the old library'
    document.getElementById('artist-images-preview')!.append(document.createElement('img'))
  })
  await openAnotherLibrary(page)
  await expect(page.locator('#artist-detail-content')).toHaveText('Select an artist to view their images.')
  await expect(page.locator('#artist-images-preview > *')).toHaveCount(0)
})
