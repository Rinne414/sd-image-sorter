import type { Page } from '@playwright/test'

/**
 * The library holds pictures a tagger could work on. With none left the start button is off, and the test library
 * is empty at the start of a spec.
 */
export async function markPicturesToTag(page: Page, count = 5): Promise<void> {
  await page.route('**/api/tag/scope-count*', (route) => route.fulfill({ json: { count } }))
}

/**
 * Report the given model cards as installed, on top of the real status.
 *
 * Starting a tagger first checks that its model is on disk and otherwise
 * downloads it. Specs that exercise the start / progress UI stub the tagging
 * endpoints, so the real test server must not go off and download weights.
 * `extraVariants` covers the stand-in tagger names some specs mock.
 */
export async function markModelsReady(
  page: Page,
  modelIds: string[] = ['wd14'],
  { extraVariants = [] }: { extraVariants?: string[] } = {},
): Promise<void> {
  await page.route('**/api/models/status', async (route) => {
    try {
      const response = await route.fetch()
      const body = await response.json()
      for (const card of body?.models ?? []) {
        if (!modelIds.includes(card?.id)) continue
        const variants: string[] = Array.isArray(card.variants) ? card.variants : []
        const installed: string[] = Array.isArray(card.installed_variants) ? card.installed_variants : []
        card.status = 'ready'
        card.available = true
        card.installed_variants = Array.from(new Set([...installed, ...variants, ...extraVariants]))
      }
      await route.fulfill({ response, json: body })
    } catch (error) {
      // The test ended while this status request was still in flight.
      if (page.isClosed() || /disposed|closed/i.test(String(error))) return
      throw error
    }
  })
}
