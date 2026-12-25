import { expect, test } from '@playwright/test'

import { cleanupImages, runBackendScript, dbPath, seedImages } from '../fixtures/seed-images'

/**
 * The cards of the large view: how the prompt begins, or that there is none, and every line whole. They used to say
 * "No prompt info yet" for every picture, because the list never carried the prompt.
 */

const PREFIX = 'largecards-'

test.beforeAll(() => {
  seedImages({ prefix: PREFIX, token: 'largecardword', count: 4, dir: 'large-cards' })
  runBackendScript(`
import sqlite3
with sqlite3.connect(${JSON.stringify(dbPath)}) as conn:
    conn.execute("UPDATE images SET prompt = '' WHERE filename = '${PREFIX}01.png'")
    conn.execute("UPDATE images SET prompt = NULL, metadata_status = 'pending' WHERE filename = '${PREFIX}02.png'")
`)
})

test.afterAll(() => cleanupImages(PREFIX, ['large-cards']))

for (const size of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
  test(`a large card says how the prompt begins and cuts no line at ${size.width}`, async ({ page }) => {
    await page.setViewportSize(size)
    await page.addInitScript(() => {
      localStorage.setItem('aurora-entry-skip', '1')
      localStorage.setItem('sd-image-sorter-lang', 'en')
    })
    await page.goto('/')
    await page.locator('#gallery-search-input').fill(PREFIX)
    await page.locator('#gallery-search-input').press('Enter')
    const card = (n: number) => page.locator('#gallery-grid .gallery-item').filter({ hasText: `${PREFIX}0${n}.png` })
    await expect(page.locator('#gallery-grid .gallery-item')).toHaveCount(4)
    await page.locator('.view-btn[data-size="large"]').first().click()

    await expect(card(0).locator('.gallery-item-prompt')).toHaveText('largecardword, 1girl, (silver hair:1.2), smile, frame 0')
    await expect(card(1).locator('.gallery-item-prompt')).toHaveText('No prompt')
    await expect(card(2).locator('.gallery-item-prompt')).toHaveText('Prompt not read yet')

    // The last line ends inside its card.
    const isInside = await card(0).evaluate((node) => {
      const line = node.querySelector('.gallery-item-prompt')!.getBoundingClientRect()
      return line.height >= 14 && line.bottom <= node.getBoundingClientRect().bottom
    })
    expect(isInside).toBe(true)
  })
}
