import { expect, test } from '../fixtures/click-ledger'

/** What the program says about a tagging run: how far it came, with which model, and what happened to the other pictures. */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sd-image-sorter-lang', 'en'))
  await page.goto('/?shell=today')
  await page.waitForSelector('html[data-app-ready="1"]')
})

test('a stopped run says how many are done and that the others are as they were', async ({ page }) => {
  const told = (progress: object) => page.evaluate(`tagStatusText(${JSON.stringify(progress)})`)
  expect(await told({ message_key: 'cancelled', current: 0, total: 0 }))
    .toBe('Tagging stopped before the first image was done. All images keep the tags they had.')
  expect(await told({ message_key: 'cancelled', current: 3, total: 9 }))
    .toBe('Tagging stopped after 3 of 9. The others keep the tags they had.')
})

test('the summary names the model', async ({ page }) => {
  await page.evaluate(() => (window as any).TagStatsModal.show({
    total_processed: 4, total_tagged: 4, total_errors: 0, avg_tags_per_image: 12, elapsed_seconds: 13, top_tags: [], model: 'haruka-tagger',
  }))
  await expect(page.locator('#tag-stats-modal')).toContainText('Tagged with haruka-tagger')
})

test('the tagging window opens on the way of tagging used last', async ({ page }) => {
  const active = page.locator('#tag-modal .tagger-tab.active')
  const open = () => page.evaluate(() => {
    ;(window as any).V321Integration.openForSelection()
    ;(window as any).showModal('tag-modal')
  })
  await open()
  await expect(active).toHaveAttribute('data-tagger-tab', 'smart')
  await page.locator('.tagger-tab[data-tagger-tab="local"]').click()
  await page.locator('.tagger-tab[data-tagger-tab="aesthetic"]').click()
  // Scoring is no way of tagging: it does not come back by itself.
  await open()
  await expect(active).toHaveAttribute('data-tagger-tab', 'local')
})
