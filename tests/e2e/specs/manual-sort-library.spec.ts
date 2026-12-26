import { expect, test, type Page } from '../fixtures/click-ledger'
import { cleanupImages, seedImages } from '../fixtures/seed-images'
import { resizeAndSettleUiScale } from '../fixtures/ui-scale'

/**
 * Manual Sort progress and the library it belongs to (V3.5 issue #17).
 *
 * There is one saved sort session for every library. Opening Manual Sort in
 * another library must say whose images the unfinished sort holds, and a
 * resume must ask first (it moves or copies that library's files). A session
 * of the open library resumes as before, without an extra question.
 */

test.describe.configure({ mode: 'serial' })

// An earlier spec may have emptied the library: the favorites need a picture.
test.beforeAll(() => seedImages({ prefix: 'sortlib-', token: 'sortlibtoken', count: 1, dir: 'manual-sort-library' }))
test.afterAll(() => cleanupImages('sortlib-', ['manual-sort-library']))

const SHOT_DIR = '../../.tmp/v35-fix'
const VIEWPORTS = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
] as const

function savedSession(libraryId: string | null, mixed = false) {
  return {
    done: false,
    mode: 'slot',
    index: 2,
    total: 9,
    remaining: 7,
    operation_mode: 'copy',
    folders: { w: 'C:/sort-library-spec/w' },
    image: { id: 910001, filename: 'sort-library-spec.png', path: 'C:/sort-library-spec/a.png' },
    tags: [],
    library_id: libraryId,
    library_mixed: mixed,
  }
}

async function openManualWithSession(page: Page, session: ReturnType<typeof savedSession>) {
  await page.route('**/api/sort/current', (route) => route.fulfill({ json: session }))
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'zh-CN')
    localStorage.setItem('sd-library-workspace-v1', JSON.stringify({ v: 2, currentId: 'main' }))
  })
  await page.goto('/')
  await page.waitForFunction(() => {
    const w = window as any
    return document.documentElement.dataset.appReady === '1'
      && typeof w._switchSortingSub === 'function'
      && typeof w.App?.switchView === 'function'
  })
  await page.evaluate(() => {
    const w = window as any
    w.App.switchView('sorting')
    w._switchSortingSub('manual')
  })
  await expect(page.locator('#sort-setup')).toBeVisible()
  await expect(page.locator('#sort-resume-banner')).toBeVisible()
}

test('a saved sort of another library says so and asks before resuming', async ({ page }) => {
  const created = await page.request.post('/api/libraries', { data: { name: 'Sort elsewhere' } })
  expect(created.ok()).toBe(true)
  const otherId: string = (await created.json()).library.id
  try {
    await page.setViewportSize({ width: 1366, height: 768 })
    await openManualWithSession(page, savedSession(otherId))

    const line = page.locator('#sort-resume-banner .resume-library')
    await expect(line).toBeVisible()
    await expect(line).toHaveText('这份进度属于图库「Sort elsewhere」，不是当前打开的图库。')

    for (const viewport of VIEWPORTS) {
      await resizeAndSettleUiScale(page, viewport)
      await expect(line).toBeInViewport()
      await expect(page.locator('#btn-resume-sorting')).toBeInViewport()
      const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth))
      expect(overflow).toBe(0)
      await page.screenshot({ path: `${SHOT_DIR}/sort-library-banner-${viewport.width}.png` })
    }

    await page.click('#btn-resume-sorting')
    const dialog = page.locator('#confirm-modal.visible')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('#confirm-title')).toHaveText('继续另一个图库的整理？')
    await expect(dialog.locator('#confirm-message')).toContainText('属于图库「Sort elsewhere」')
    await expect(dialog.locator('#confirm-message')).toContainText('当前打开的是「')
    await page.screenshot({ path: `${SHOT_DIR}/sort-library-confirm-${VIEWPORTS[2].width}.png` })

    await page.click('#btn-confirm-cancel')
    await expect(page.locator('#confirm-modal.visible')).toHaveCount(0)
    await expect(page.locator('#sort-setup')).toBeVisible()
    await expect(page.locator('#sort-interface')).toBeHidden()
    await expect(line).toBeVisible()

    await page.click('#btn-resume-sorting')
    await expect(page.locator('#confirm-modal.visible')).toBeVisible()
    await page.click('#btn-confirm-ok')
    await expect(page.locator('#sort-interface')).toBeVisible()
  } finally {
    await page.request.delete(`/api/libraries/${encodeURIComponent(otherId)}`)
  }
})

test('a saved sort whose images span libraries says so', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await openManualWithSession(page, savedSession(null, true))

  await expect(page.locator('#sort-resume-banner .resume-library')).toHaveText('这份进度里的图片来自多个图库。')
  await page.click('#btn-resume-sorting')
  await expect(page.locator('#confirm-modal.visible #confirm-message')).toContainText('来自多个图库')
  await page.click('#btn-confirm-cancel')
  await expect(page.locator('#sort-setup')).toBeVisible()
})

test('a saved sort of the open library resumes without an extra question', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await openManualWithSession(page, savedSession('main'))

  await expect(page.locator('#sort-resume-banner .resume-library')).toBeHidden()
  await page.click('#btn-resume-sorting')
  await expect(page.locator('#sort-interface')).toBeVisible()
  await expect(page.locator('#confirm-modal.visible')).toHaveCount(0)
})

test('another library offers its own collections as destinations, not those of the last one', async ({ page }) => {
  const added = await page.request.post('/api/libraries', { data: { name: 'Second shelf' } })
  expect(added.ok()).toBe(true)
  const secondId: string = (await added.json()).library.id
  const collect = async (name: string, library: string) => {
    const made = await page.request.post('/api/collections', { data: { name }, headers: { 'X-SD-Library-Id': library } })
    expect(made.ok()).toBe(true)
    return String((await made.json()).id)
  }
  const first = await collect('Only in the first', 'main')
  try {
    await collect('Only in the second', secondId)
    await page.addInitScript((id) => localStorage.setItem('manual_sort_bracket_winner_v1', id), first)
    await openManualWithSession(page, savedSession('main'))
    const winner = page.locator('#bracket-winner-collection')
    await expect(winner.locator('option', { hasText: 'Only in the first' })).toHaveCount(1)
    await expect(winner).toHaveValue(first)

    await page.evaluate((id) => (window as any).LibraryWorkspace.setCurrentLibraryId(id, { reloadGallery: false }), secondId)
    await expect(winner.locator('option', { hasText: 'Only in the second' })).toHaveCount(1)
    await expect(winner.locator('option', { hasText: 'Only in the first' })).toHaveCount(0)
    // What was remembered for the first library is no destination here: nothing is collected, and no error comes.
    await expect(winner).toHaveValue('')
    expect(await page.evaluate(() => (window as any).getBracketWinnerDest())).toBe('')
  } finally {
    await page.request.delete(`/api/collections/${first}`, { headers: { 'X-SD-Library-Id': 'main' } })
    await page.request.delete(`/api/libraries/${encodeURIComponent(secondId)}`)
  }
})

test('the favorites stand once among the destinations, by the name the page gives them', async ({ page }) => {
  const { images } = await (await page.request.get('/api/images?limit=1')).json()
  const before = (await (await page.request.get('/api/collections/favorites/ids')).json()).image_ids.map(Number)
  await page.request.post('/api/collections/favorites', { data: { image_id: images[0].id, favorited: true } })
  try {
    await openManualWithSession(page, savedSession('main'))
    for (const select of ['#cull-keep-collection', '#cull-reject-collection', '#bracket-winner-collection']) {
      await expect(page.locator(select).locator('option', { hasText: /^收藏$/ })).toHaveCount(1)
      await expect(page.locator(select).locator('option', { hasText: 'Favorites' })).toHaveCount(0)
    }
  } finally {
    if (!before.includes(images[0].id)) await page.request.post('/api/collections/favorites', { data: { image_id: images[0].id, favorited: false } })
  }
})

test('starting another mode over a sort of another library names whose progress it discards', async ({ page }) => {
  const created = await page.request.post('/api/libraries', { data: { name: 'Discard elsewhere' } })
  expect(created.ok()).toBe(true)
  const otherId: string = (await created.json()).library.id
  try {
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.addInitScript(() => localStorage.setItem('manual_sort_mode_v1', 'slot'))
    await openManualWithSession(page, { ...savedSession(otherId), mode: 'bracket' })
    const discardCalls: string[] = []
    await page.route('**/api/sort/session', (route) => {
      discardCalls.push(route.request().method())
      return route.fulfill({ json: { status: 'ok' } })
    })

    await page.click('#btn-start-sorting')
    const dialog = page.locator('#confirm-modal.visible')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('#confirm-message')).toContainText(
      '要丢弃的这份进度（连同撤销记录）属于图库「Discard elsewhere」，不是当前打开的图库。')
    await expect(dialog.locator('#btn-confirm-ok')).toBeInViewport()

    await page.click('#btn-confirm-cancel')
    await expect(page.locator('#sort-setup')).toBeVisible()
    expect(discardCalls).toEqual([])
  } finally {
    await page.request.delete(`/api/libraries/${encodeURIComponent(otherId)}`)
  }
})
