import { expect, test, type Page } from '../fixtures/click-ledger'
import { resizeAndSettleUiScale } from '../fixtures/ui-scale'

/**
 * Characterization pins for the similar.js god-file (1,517 lines) — "step 0" of a
 * later VERBATIM decomposition (mirrors the shipped gallery.js -> gallery/*.js,
 * app.js -> app/*.js, image-reader.js pins, censor, dataset, autosep, manual-sort,
 * prompt-lab, v321-ui splits).
 *
 * similar.js publishes TWO globals:
 *   - `window.SimilarImages` — a single object LITERAL (`const SimilarImages = { ...
 *     ~1470 lines... }`) that is NOT wrapped in an IIFE and holds NO closure-private
 *     state (every method uses `this.*` + the `window.*` globals). That is the exact
 *     shape gallery.js / image-reader.js have, so — unlike queue-solitaire.js's
 *     true-IIFE exemption — it is fully splittable by reassembling the object
 *     incrementally (`Object.assign(window.SimilarImages, {...})`). The object is NOT
 *     sealed.
 *   - `window.initSimilar` — the boot remainder: a module-private `let
 *     similarInitialized` guard + `function initSimilar()` that calls
 *     `SimilarImages.init()` once (and `resumeEmbeddingProgress()` thereafter).
 *
 * Cross-module consumers the split must keep working (grep confirms these are the ONLY
 * external runtime entry points):
 *   - app/view-switch.js  -> `window.initSimilar()` when the Similar view activates.
 *   - app/handoffs.js     -> `window.initSimilar()` then `window.SimilarImages.searchByImage(id)`.
 * backend/tests/test_frontend_contract.py does NOT pin any similar.js literal, but its
 * generic per-file rules (no `AppState.*` writes, no `window.App.*` writes) DO cover
 * every future frontend/js/similar/*.js file — similar.js already complies.
 *
 * No DB seeding and no CLIP models: every case drives SimilarImages in-page via direct
 * method calls + route-mocked /api/similarity/* responses (avoids the
 * `.tmp/e2e-data-<port>` cross-run pollution pitfall and the missing-model dependency).
 * It MUST pass before AND after the refactor.
 */

test.describe.configure({ mode: 'serial' })

/**
 * Land on the app, wait for SimilarImages + App.API to exist, and reveal #view-similar
 * so its controls are visible (the view is otherwise display:none). Deliberately does
 * NOT call initSimilar(): the pins below call SimilarImages methods directly, so the
 * real /api/similarity/model-status|stats|progress boot never fires unless a test opts
 * into it via initSimilarView().
 */
async function gotoSimilar(page: Page): Promise<void> {
  await page.goto('/')
  await page.waitForLoadState('domcontentloaded')
  await page.waitForFunction(() => {
    const w = window as any
    return !!w.SimilarImages
      && typeof w.SimilarImages.searchByImage === 'function'
      && typeof w.initSimilar === 'function'
      && typeof w.App?.API?.get === 'function'
  })
  await page.evaluate(() => {
    const view = document.getElementById('view-similar')
    if (!view) return
    document.querySelectorAll('.view').forEach((node) => {
      if (node !== view) (node as HTMLElement).style.display = 'none'
    })
    ;(view as HTMLElement).style.display = 'block'
    view.classList.add('active')
  })
}

/**
 * Run the real init() once with the boot endpoints mocked to a "ready" state, so
 * bindEvents() wires the DOM handlers. Used only by the tab-switch pin.
 */
async function initSimilarView(page: Page): Promise<void> {
  await page.route('**/api/similarity/model-status', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ available: true }) }))
  await page.route('**/api/similarity/stats', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ total_images: 10, embedded_count: 10, pending_count: 0, unreadable_count: 0 }),
    }))
  await page.route('**/api/similarity/progress', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ running: false }) }))
  // Use the real app router so only the Similar view remains active. A direct
  // init() call leaves Gallery's active class in place and its shell can
  // intercept clicks on the Similar sub-tabs.
  await page.evaluate(() => (window as any).App.switchView('similar'))
  await page.waitForFunction(() => (window as any).SimilarImages.isCheckingEmbeddingStatus === false)
}

test.beforeEach(async ({ page }) => {
  await gotoSimilar(page)
})

// ---------------------------------------------------------------------------
// 1. Public surface — the (unsealed) window.SimilarImages other modules depend on.
// ---------------------------------------------------------------------------

test('window.SimilarImages is an unsealed object + window.initSimilar exposing the load-bearing surface', async ({ page }) => {
  const probe = await page.evaluate(() => {
    const S = (window as any).SimilarImages
    // Public entries + the internal methods a bad cut could drop off the reassembled
    // object. searchByImage is the app/handoffs.js seam; init is the initSimilar() seam.
    const requiredFns = [
      'init', 'bindEvents',
      'getScopeQuery', 'loadScopeOptions', 'onScopeChange', 'getEmbeddingStats',
      'refreshWorkflowStatus', 'refreshContentVisibility', 'updateActionAvailability',
      'setEmbeddingUiState', 'resetEmbeddingUi', 'beginSearchRequest', 'beginDuplicateRequest',
      'renderSearchMessage', 'renderDuplicateMessage', 'formatIssueSummary',
      'renderEmbeddingProgress', 'resumeEmbeddingProgress', 'loadModelStatus', 'loadStats',
      'startEmbedding', 'pollEmbedProgress',
      'searchByImage', 'searchByText', 'searchByUpload', 'handleUploadDrop', 'handleUploadInputChange',
      'findDuplicates', 'renderSearchResults', 'renderDuplicateResults',
      'loadMoreSearchResults', 'loadMoreDuplicateResults',
      '_renderSearchResult', '_renderDuplicatePair', '_previewImage', '_sendToEdit',
      '_openInReader', '_openInBuild', '_addToDataset', '_addToCollection', '_t',
    ]
    const requiredProps = [
      'isEmbedding', 'isCheckingEmbeddingStatus', 'embedProgress', 'modelStatus', 'stats',
      'searchResults', 'duplicateResults', 'searchPageSize', 'duplicatePageSize',
      'currentSearchThreshold', 'currentDuplicateThreshold', 'requestSequence',
      'activeSearchToken', 'activeDuplicateToken', 'collectionId',
    ]
    return {
      isObject: S !== null && typeof S === 'object',
      sealed: Object.isSealed(S),
      identity: (window as any).SimilarImages === S,
      initSimilarIsFn: typeof (window as any).initSimilar === 'function',
      missingFns: requiredFns.filter((k) => typeof S[k] !== 'function'),
      missingProps: requiredProps.filter((k) => !(k in S)),
      searchPageSize: S.searchPageSize,
      duplicatePageSize: S.duplicatePageSize,
      searchThreshold: S.currentSearchThreshold,
      dupThreshold: S.currentDuplicateThreshold,
      requestSequence: S.requestSequence,
      collectionId: S.collectionId,
    }
  })

  expect(probe.isObject).toBe(true)
  // Deliberately NOT sealed: the split reassembles it with Object.assign.
  expect(probe.sealed).toBe(false)
  expect(probe.identity).toBe(true)
  expect(probe.initSimilarIsFn).toBe(true)
  expect(probe.missingFns).toEqual([])
  expect(probe.missingProps).toEqual([])
  // Documented default state (the object-literal initializers).
  expect(probe.searchPageSize).toBe(100)
  expect(probe.duplicatePageSize).toBe(500)
  expect(probe.searchThreshold).toBe(0.5)
  expect(probe.dupThreshold).toBe(0.95)
  expect(probe.requestSequence).toBe(0)
  expect(probe.collectionId).toBeNull()
})

// ---------------------------------------------------------------------------
// 2. getScopeQuery + onScopeChange — explicit session/library/collection scope.
// ---------------------------------------------------------------------------

test('getScopeQuery preserves session, library, and positive collection scopes', async ({ page }) => {
  const probe = await page.evaluate(() => {
    const S = (window as any).SimilarImages
    S.currentSearchMode = null // no active search -> onScopeChange never re-fires one
    S.collectionId = null
    S.scope = 'library'
    const libraryScope = S.getScopeQuery()
    S.onScopeChange('current_session')
    const sessionScope = { id: S.collectionId, scope: S.scope, query: S.getScopeQuery() }
    S.onScopeChange('7')
    const afterSet = { id: S.collectionId, scope: S.scope, query: S.getScopeQuery() }
    S.onScopeChange('0')
    const afterZero = { id: S.collectionId, scope: S.scope, query: S.getScopeQuery() }
    S.onScopeChange('')
    const afterEmpty = S.collectionId
    S.onScopeChange('not-a-number')
    const afterNaN = S.collectionId
    return { libraryScope, sessionScope, afterSet, afterZero, afterEmpty, afterNaN }
  })

  expect(probe.libraryScope).toBe('&scope=library')
  expect(probe.sessionScope).toEqual({ id: null, scope: 'current_session', query: '&scope=current_session' })
  expect(probe.afterSet.id).toBe(7)
  expect(probe.afterSet.scope).toBe('library')
  expect(probe.afterSet.query).toBe('&collection_id=7&scope=library')
  expect(probe.afterZero).toEqual({ id: null, scope: 'library', query: '&scope=library' })
  expect(probe.afterEmpty).toBeNull()
  expect(probe.afterNaN).toBeNull()
})

// ---------------------------------------------------------------------------
// 3. getEmbeddingStats — normalizes the backend key aliases + computes pending.
// ---------------------------------------------------------------------------

test('getEmbeddingStats reads the embedded_count/embedded_images aliases and derives pending', async ({ page }) => {
  const probe = await page.evaluate(() => {
    const S = (window as any).SimilarImages
    S.stats = { total_images: 100, embedded_count: 40, pending_count: 55, unreadable_count: 5 }
    const explicit = S.getEmbeddingStats()
    // No pending_count -> falls back to max(0, total - embedded); embedded via the
    // legacy embedded_images alias.
    S.stats = { total_images: 100, embedded_images: 30 }
    const aliased = S.getEmbeddingStats()
    S.stats = null
    const empty = S.getEmbeddingStats()
    return { explicit, aliased, empty }
  })

  expect(probe.explicit).toEqual({ total: 100, embedded: 40, pending: 55, unreadable: 5 })
  expect(probe.aliased).toEqual({ total: 100, embedded: 30, pending: 70, unreadable: 0 })
  expect(probe.empty).toEqual({ total: 0, embedded: 0, pending: 0, unreadable: 0 })
})

// ---------------------------------------------------------------------------
// 4. begin*Request — one shared monotonic sequence, two independent active tokens.
// ---------------------------------------------------------------------------

test('beginSearchRequest / beginDuplicateRequest share requestSequence but track separate active tokens', async ({ page }) => {
  const probe = await page.evaluate(() => {
    const S = (window as any).SimilarImages
    S.requestSequence = 0
    S.activeSearchToken = 0
    S.activeDuplicateToken = 0
    const s1 = S.beginSearchRequest()
    const d1 = S.beginDuplicateRequest()
    const s2 = S.beginSearchRequest()
    return {
      s1, d1, s2,
      sequence: S.requestSequence,
      activeSearch: S.activeSearchToken,
      activeDuplicate: S.activeDuplicateToken,
    }
  })

  // Sequence bumps once per call, regardless of which kind.
  expect(probe.s1).toBe(1)
  expect(probe.d1).toBe(2)
  expect(probe.s2).toBe(3)
  expect(probe.sequence).toBe(3)
  // The active tokens hold the LATEST value of their own kind.
  expect(probe.activeSearch).toBe(3)
  expect(probe.activeDuplicate).toBe(2)
})

// ---------------------------------------------------------------------------
// 5. searchByImage — request URL shape + result cards + load-more toggle.
// ---------------------------------------------------------------------------

test('searchByImage issues the paged/threshold/scope URL, renders scored cards + 7 action buttons, toggles load-more', async ({ page }) => {
  const searchUrls: string[] = []
  let searchResponse: unknown = {}
  await page.route('**/api/similarity/search/**', (route) => {
    searchUrls.push(route.request().url())
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(searchResponse) })
  })

  searchResponse = {
    results: [
      { id: 501, filename: 'alpha.png', similarity: 0.9 },
      { id: 502, filename: 'beta.png', similarity: 0.8 },
    ],
    has_more: true,
    total: 2,
  }
  await page.evaluate(() => {
    const S = (window as any).SimilarImages
    S.isEmbedding = false
    S.isCheckingEmbeddingStatus = false
    S.collectionId = null
    return S.searchByImage(42)
  })

  // URL carries the default page size (100), offset 0, the slider threshold (0.5), no scope.
  expect(searchUrls[0]).toMatch(/\/api\/similarity\/search\/42\?limit=100&offset=0&threshold=0\.50?(?:&|$)/)
  expect(searchUrls[0]).not.toContain('collection_id')

  await expect(page.locator('#similar-results .similar-result')).toHaveCount(2)
  await expect(page.locator('#similar-results .similar-result[data-id="501"] .similar-score')).toHaveText('90.0%')
  await expect(page.locator('#similar-results .similar-result[data-id="502"] .similar-score')).toHaveText('80.0%')

  const actions = await page
    .locator('#similar-results .similar-result[data-id="501"] .similar-action-btn')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-action')))
  expect(actions).toEqual(['similar', 'preview', 'reader', 'edit', 'dataset', 'collection', 'build'])

  // has_more:true -> Load More is shown.
  await expect(page.locator('#btn-similar-load-more')).toBeVisible()

  // Re-run with has_more:false -> Load More hides.
  searchResponse = { results: [{ id: 501, filename: 'alpha.png', similarity: 0.9 }], has_more: false, total: 1 }
  await page.evaluate(() => (window as any).SimilarImages.searchByImage(42))
  await expect(page.locator('#btn-similar-load-more')).toBeHidden()
})

// ---------------------------------------------------------------------------
// 6. activeSearchToken guard — a newer search supersedes an in-flight older one.
// ---------------------------------------------------------------------------

test('a newer image search wins the race and the slower older response is dropped', async ({ page }) => {
  await page.route('**/api/similarity/search/**', async (route) => {
    const url = route.request().url()
    if (url.includes('/search/100')) {
      // Older request resolves LATE.
      await new Promise((resolve) => setTimeout(resolve, 300))
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ results: [{ id: 111, filename: 'old.png', similarity: 0.5 }], has_more: false, total: 1 }),
      })
    } else {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ results: [{ id: 222, filename: 'new.png', similarity: 0.6 }], has_more: false, total: 1 }),
      })
    }
  })

  await page.evaluate(() => {
    const S = (window as any).SimilarImages
    S.isEmbedding = false
    S.isCheckingEmbeddingStatus = false
    S.searchByImage(100) // token N (slow)
    S.searchByImage(200) // token N+1 (fast) -> becomes activeSearchToken
  })

  // The fast, newer response renders.
  await expect(page.locator('#similar-results .similar-result[data-id="222"]')).toHaveCount(1)
  // After the slow one lands it must NOT overwrite the newer results.
  await page.waitForTimeout(600)
  await expect(page.locator('#similar-results .similar-result[data-id="222"]')).toHaveCount(1)
  await expect(page.locator('#similar-results .similar-result[data-id="111"]')).toHaveCount(0)
})

// ---------------------------------------------------------------------------
// 7. searchByText — POST body shape (threshold 0, trimmed query, optional scope).
// ---------------------------------------------------------------------------

test('searchByText posts the trimmed query with explicit scope and optional collection_id', async ({ page }) => {
  let capturedBody: Record<string, unknown> = {}
  await page.route('**/api/similarity/search-text', (route) => {
    capturedBody = JSON.parse(route.request().postData() || '{}')
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ results: [{ id: 601, filename: 'sem.png', similarity: 0.3 }], has_more: false, total: 1 }),
    })
  })

  // Whole-library: no collection_id, threshold pinned to 0 (the slider does NOT apply
  // to cross-modal text search), query trimmed.
  await page.evaluate(() => {
    const S = (window as any).SimilarImages
    S.isEmbedding = false
    S.isCheckingEmbeddingStatus = false
    S.collectionId = null
    S.scope = 'library'
    void S.searchByText('  red dress  ')
  })
  await expect.poll(() => capturedBody).toEqual({ query: 'red dress', limit: 100, offset: 0, threshold: 0, scope: 'library' })
  // 30% would read as a poor hit, and for words it is a very good one: the order says it all.
  await expect(page.locator('#similar-results .similar-result[data-id="601"] .similar-name')).toHaveText('sem.png')
  await expect(page.locator('#similar-results .similar-result[data-id="601"] .similar-score')).toHaveCount(0)

  // Scoped: collection_id is added.
  await page.evaluate(() => {
    const S = (window as any).SimilarImages
    S.collectionId = 7
    void S.searchByText('cat')
  })
  await expect.poll(() => capturedBody).toEqual({
    query: 'cat', limit: 100, offset: 0, threshold: 0, collection_id: 7, scope: 'library',
  })

  await page.evaluate(() => {
    const S = (window as any).SimilarImages
    S.collectionId = null
    S.scope = 'current_session'
    void S.searchByText('session image')
  })
  await expect.poll(() => capturedBody).toEqual({
    query: 'session image', limit: 100, offset: 0, threshold: 0, scope: 'current_session',
  })
})

// ---------------------------------------------------------------------------
// 8. searchByUpload + handleUploadDrop — upload URL shape + image-only drop gate.
// ---------------------------------------------------------------------------

test('searchByUpload posts to the paged upload URL and handleUploadDrop only searches for image files', async ({ page }) => {
  const uploadUrls: string[] = []
  await page.route('**/api/similarity/search-upload**', (route) => {
    uploadUrls.push(route.request().url())
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ results: [{ id: 701, filename: 'up.png', similarity: 0.75 }], has_more: false, total: 1 }),
    })
  })

  await page.evaluate(() => {
    const S = (window as any).SimilarImages
    S.isEmbedding = false
    S.isCheckingEmbeddingStatus = false
    S.collectionId = null
    const file = new File([new Uint8Array([1, 2, 3])], 'ref.png', { type: 'image/png' })
    return S.searchByUpload(file)
  })
  expect(uploadUrls[0]).toMatch(/\/api\/similarity\/search-upload\?limit=100&offset=0&threshold=0\.50?(?:&|$)/)
  await expect(page.locator('#similar-results .similar-result[data-id="701"] .similar-score')).toHaveText('75.0%')

  // Dropping a NON-image fires no upload search.
  await page.evaluate(() => {
    const S = (window as any).SimilarImages
    const dt = new DataTransfer()
    dt.items.add(new File(['not an image'], 'notes.txt', { type: 'text/plain' }))
    S.handleUploadDrop({ preventDefault() {}, dataTransfer: dt } as unknown as DragEvent)
  })
  expect(uploadUrls.length).toBe(1)

  // Dropping an image DOES fire an upload search.
  await page.evaluate(() => {
    const S = (window as any).SimilarImages
    const dt = new DataTransfer()
    dt.items.add(new File([new Uint8Array([9])], 'pic.png', { type: 'image/png' }))
    S.handleUploadDrop({ preventDefault() {}, dataTransfer: dt } as unknown as DragEvent)
  })
  await expect.poll(() => uploadUrls.length).toBe(2)
})

// ---------------------------------------------------------------------------
// 9. findDuplicates — request shape + renders BOTH the new + legacy pair payloads.
// ---------------------------------------------------------------------------

test('findDuplicates issues the threshold/paged URL and renders both {image_a,image_b} and legacy {id1,id2} pairs', async ({ page }) => {
  const dupUrls: string[] = []
  await page.route('**/api/similarity/duplicates**', (route) => {
    dupUrls.push(route.request().url())
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        duplicates: [
          { id1: 11, filename1: 'x1.png', id2: 12, filename2: 'x2.png', similarity: 0.99 },
          { image_a: { id: 21, filename: 'y1.png' }, image_b: { id: 22, filename: 'y2.png' }, similarity: 0.97 },
        ],
        has_more: false,
        total: 2,
      }),
    })
  })

  await page.evaluate(() => {
    const S = (window as any).SimilarImages
    S.isEmbedding = false
    S.isCheckingEmbeddingStatus = false
    return S.findDuplicates()
  })

  // Default duplicate threshold (0.95) + page size (500) + offset 0.
  expect(dupUrls[0]).toContain('threshold=0.95&limit=500&offset=0')

  await expect(page.locator('#similar-duplicates .duplicate-pair')).toHaveCount(2)
  // Legacy id1/id2 shape.
  await expect(page.locator('#similar-duplicates .dup-image[data-id="11"]')).toHaveCount(1)
  await expect(page.locator('#similar-duplicates .dup-image[data-id="12"]')).toHaveCount(1)
  // New image_a/image_b shape.
  await expect(page.locator('#similar-duplicates .dup-image[data-id="21"]')).toHaveCount(1)
  await expect(page.locator('#similar-duplicates .dup-image[data-id="22"]')).toHaveCount(1)

  const scores = await page
    .locator('#similar-duplicates .dup-score')
    .evaluateAll((els) => els.map((el) => el.textContent))
  expect(scores).toEqual(['99.0%', '97.0%'])
})

// ---------------------------------------------------------------------------
// 10. findDuplicates reason branches — insufficient vs too_many render distinct copy.
// ---------------------------------------------------------------------------

test('findDuplicates renders the reason-specific empty message for insufficient_embeddings vs too_many_embeddings', async ({ page }) => {
  const consoleProblems: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      consoleProblems.push(`${message.type()}: ${message.text()}`)
    }
  })

  let dupResponse: unknown = {}
  await page.route('**/api/similarity/duplicates**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dupResponse) }))
  await initSimilarView(page)
  const duplicatesTab = page.locator('.similar-tab[data-target="panel-similar-duplicates"]')
  const duplicatesButton = page.locator('#btn-similar-duplicates')
  const duplicatesPanel = page.locator('#panel-similar-duplicates')
  await duplicatesTab.click()
  await expect(duplicatesPanel).toBeVisible()
  await expect(duplicatesButton).toBeVisible()
  await expect(duplicatesButton).toBeEnabled()

  dupResponse = { duplicates: [], reason: 'insufficient_embeddings', minimum_required: 2, has_more: false, total: 0 }
  const insufficient = await page.evaluate(async () => {
    const S = (window as any).SimilarImages
    S.isEmbedding = false
    S.isCheckingEmbeddingStatus = false
    await S.findDuplicates()
    return {
      rendered: document.querySelector('#similar-duplicates .empty-state')?.textContent ?? null,
      state: S.duplicateEmptyMessage,
    }
  })

  const tooManyResponse = {
    duplicates: [],
    reason: 'too_many_embeddings',
    max_embeddings: 5000,
    embedded_count: 99999,
    has_more: false,
    total: 0,
  }
  dupResponse = tooManyResponse
  const viewports = [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
  ]
  const expected = {
    en: 'This library has 99999 indexed images, more than the quick check handles, so Duplicate Cleanup is scanning it in the background.',
    'zh-CN': '这个图库有 99999 张建好索引的图，超过快速查重的范围，已转到「查重清理」在后台扫描。',
  }
  // Too many for the quick check: the page hands over to Duplicate Cleanup and
  // starts its background scan (recorded here instead of opening the modal).
  await page.evaluate(() => {
    const w = window as any
    w.__dupCleanerOpens = []
    w.DupCleaner = { open: (options: unknown) => { w.__dupCleanerOpens.push(options) } }
  })
  const tooManyResults: Array<{
    lang: keyof typeof expected
    viewport: { width: number; height: number }
    rendered: string | null
    state: string
    visible: boolean
    rect: { left: number; top: number; right: number; bottom: number }
    overflow: number
  }> = []

  for (const viewport of viewports) {
    await resizeAndSettleUiScale(page, viewport)
    for (const lang of ['en', 'zh-CN'] as const) {
      await page.evaluate((language) => (window as any).I18n.setLang(language), lang)
      await duplicatesButton.click()
      const emptyState = page.locator('#similar-duplicates .empty-state')
      await expect(emptyState).toHaveText(expected[lang])
      await emptyState.scrollIntoViewIfNeeded()
      const result = await page.evaluate(() => {
        const S = (window as any).SimilarImages
        const emptyState = document.querySelector<HTMLElement>('#similar-duplicates .empty-state')
        if (!emptyState) throw new Error('Duplicate empty state is missing')
        const rect = emptyState.getBoundingClientRect()
        return {
          rendered: emptyState.textContent,
          state: S.duplicateEmptyMessage,
          visible: rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight,
          rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
          overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        }
      })
      tooManyResults.push({ lang, viewport, ...result })
    }
  }

  // The rendered empty-state text IS the reason-derived message (not the plain default).
  expect(insufficient.rendered).toBe(insufficient.state)
  expect(insufficient.state).toBeTruthy()
  for (const result of tooManyResults) {
    expect(result.rendered).toBe(result.state)
    expect(result.state).toBe(expected[result.lang])
    expect(result.state).not.toBe(insufficient.state)
    expect(result.visible).toBe(true)
    expect(result.rect.left, JSON.stringify(result)).toBeGreaterThanOrEqual(-1)
    expect(result.rect.right, JSON.stringify(result)).toBeLessThanOrEqual(result.viewport.width + 1)
    expect(result.rect.top, JSON.stringify(result)).toBeGreaterThanOrEqual(-1)
    expect(result.rect.bottom, JSON.stringify(result)).toBeLessThanOrEqual(result.viewport.height + 1)
    expect(result.overflow).toBe(0)
  }
  const opens = await page.evaluate(() => (window as any).__dupCleanerOpens)
  expect(opens.length).toBe(tooManyResults.length)
  expect(opens[0]).toEqual({ scan: true })
  expect(consoleProblems).toEqual([])
})

// ---------------------------------------------------------------------------
// 11. searchByImage error branches — "no embedding" warning vs generic failure.
// ---------------------------------------------------------------------------

test('without an index, pictures like one of yours are found by the model that looks at them', async ({ page }) => {
  await page.route('**/api/similarity/search/**', (route) => route.fulfill({ json: {
    query_image_id: 1, count: 1, total: 1, has_more: false, offset: 0, limit: 60, waiting: 7,
    results: [{ id: 2, path: '/tmp/b.png', filename: 'b.png', similarity: 0.94 }],
  } }))
  const seen = await page.evaluate(async () => {
    const S = (window as any).SimilarImages
    S.isEmbedding = false
    S.isCheckingEmbeddingStatus = false
    S.modelStatus = { available: false }
    S.stats = { total_images: 9, embedded_count: 0, pending_count: 9, unreadable_count: 0, finds_by_looking: true }
    S.updateActionAvailability()
    S.refreshWorkflowStatus()
    const isOff = (id: string) => (document.getElementById(id) as HTMLButtonElement).disabled
    const buttons = { byPicture: isOff('btn-similar-search'), byText: isOff('btn-similar-search-text'), duplicates: isOff('btn-similar-duplicates') }
    await S.searchByImage(1)
    return { buttons, text: document.getElementById('similar-results')?.textContent ?? '', note: document.getElementById('similar-looking-note')?.textContent ?? '' }
  })
  // Words are read by the same model; only doubles need the index.
  expect(seen.buttons).toEqual({ byPicture: false, byText: false, duplicates: true })
  expect(seen.text).toContain('94.0%')
  // Seven pictures were not looked at yet: said, not hidden.
  expect(seen.note).toContain('7')
  await page.evaluate(() => (window as any).SimilarImages.beginSearchRequest())
  await expect(page.locator('#similar-looking-note')).toHaveCount(0)
})

test('searchByImage says what to do for a picture without an index entry and gives a generic failure message otherwise', async ({ page }) => {
  let errorResponse: { status: number; body: unknown } = { status: 500, body: {} }
  await page.route('**/api/similarity/search/**', (route) =>
    route.fulfill({ status: errorResponse.status, contentType: 'application/json', body: JSON.stringify(errorResponse.body) }))

  // "has no embedding yet" -> the empty-state names the button that helps, not the server's English.
  errorResponse = { status: 400, body: { detail: 'Image 999 has no embedding yet' } }
  const noEmbedding = await page.evaluate(async () => {
    const S = (window as any).SimilarImages
    S.isEmbedding = false
    S.isCheckingEmbeddingStatus = false
    await S.searchByImage(999)
    return {
      rendered: document.querySelector('#similar-results .empty-state')?.textContent ?? null,
      state: S.searchEmptyMessage,
    }
  })
  expect(noEmbedding.rendered).toBe(await page.evaluate(() => (window as any).I18n.t('similar.notIndexedYet')))
  expect(noEmbedding.state).toBe(noEmbedding.rendered)

  // A generic (500) failure -> the "Search failed: <server message>" empty-state.
  errorResponse = { status: 500, body: {} }
  const generic = await page.evaluate(async () => {
    const S = (window as any).SimilarImages
    await S.searchByImage(5)
    return document.querySelector('#similar-results .empty-state')?.textContent ?? null
  })
  expect(generic).toContain('Server error')
})

// ---------------------------------------------------------------------------
// 12. refreshWorkflowStatus — the setup-state machine drives the workflow card.
// ---------------------------------------------------------------------------

test('refreshWorkflowStatus warns for missing-model + needs-index and marks synced when fully embedded', async ({ page }) => {
  const evalStatus = (available: boolean, total: number, embedded: number, pending: number) =>
    page.evaluate((args) => {
      const S = (window as any).SimilarImages
      S.isEmbedding = false
      S.isCheckingEmbeddingStatus = false
      S.embedProgress = {}
      S.searchResults = []
      S.duplicateResults = []
      S.currentSearchMode = null
      S.modelStatus = { available: args.available }
      S.stats = { total_images: args.total, embedded_count: args.embedded, pending_count: args.pending, unreadable_count: 0 }
      S.refreshWorkflowStatus()
      const card = document.getElementById('similar-workflow-status') as HTMLElement
      const badge = document.getElementById('similar-workflow-badge') as HTMLElement
      const cta = document.getElementById('btn-similar-status-embed') as HTMLButtonElement
      return {
        warning: card.classList.contains('is-warning'),
        synced: card.classList.contains('is-synced'),
        badge: badge.textContent ?? '',
        ctaHidden: cta.hidden,
        ctaDisabled: cta.disabled,
      }
    }, { available, total, embedded, pending })

  // CLIP model missing -> warning, and Start Indexing stays usable: the first
  // index downloads the model with progress instead of sending the user away.
  const modelMissing = await evalStatus(false, 10, 0, 10)
  expect(modelMissing.warning).toBe(true)
  expect(modelMissing.ctaHidden).toBe(false)
  expect(modelMissing.ctaDisabled).toBe(false)

  // Model ready, nothing embedded yet -> warning + an enabled, visible Start Indexing CTA.
  const needsIndex = await evalStatus(true, 10, 0, 10)
  expect(needsIndex.warning).toBe(true)
  expect(needsIndex.ctaHidden).toBe(false)
  expect(needsIndex.ctaDisabled).toBe(false)

  // Fully embedded -> synced, CTA hidden.
  const ready = await evalStatus(true, 10, 10, 0)
  expect(ready.synced).toBe(true)
  expect(ready.warning).toBe(false)
  expect(ready.ctaHidden).toBe(true)

  // Each state uses a distinct, non-empty badge (locale-agnostic check).
  expect(modelMissing.badge).not.toBe('')
  expect(new Set([modelMissing.badge, needsIndex.badge, ready.badge]).size).toBe(3)
})

// ---------------------------------------------------------------------------
// 13. updateActionAvailability — embedded-count + model gates on the action buttons.
// ---------------------------------------------------------------------------

test('updateActionAvailability gates search on >=1 embedding, duplicates on >=2, and keeps indexing open when the model is missing', async ({ page }) => {
  const evalActions = (available: boolean, embedded: number) =>
    page.evaluate((args) => {
      const S = (window as any).SimilarImages
      S.isEmbedding = false
      S.isCheckingEmbeddingStatus = false
      S.modelStatus = { available: args.available }
      S.stats = { total_images: 100, embedded_count: args.embedded, pending_count: 0, unreadable_count: 0 }
      S.updateActionAvailability()
      const btn = (id: string) => document.getElementById(id) as HTMLButtonElement | HTMLInputElement | null
      return {
        search: btn('btn-similar-search')?.disabled,
        searchText: btn('btn-similar-search-text')?.disabled,
        duplicates: btn('btn-similar-duplicates')?.disabled,
        embed: btn('btn-similar-embed')?.disabled,
      }
    }, { available, embedded })

  // 0 embeddings: search + duplicates disabled, but Generate Embeddings stays enabled.
  const none = await evalActions(true, 0)
  expect(none.search).toBe(true)
  expect(none.searchText).toBe(true)
  expect(none.duplicates).toBe(true)
  expect(none.embed).toBe(false)

  // 1 embedding: search enabled, duplicates still disabled (needs >=2).
  const one = await evalActions(true, 1)
  expect(one.search).toBe(false)
  expect(one.duplicates).toBe(true)

  // 2 embeddings: both search and duplicates enabled.
  const two = await evalActions(true, 2)
  expect(two.search).toBe(false)
  expect(two.duplicates).toBe(false)

  // Model missing: what the index holds is still compared; words need CLIP, and
  // building the index stays available because its first run downloads it.
  const noModel = await evalActions(false, 50)
  expect(noModel.search).toBe(false)
  expect(noModel.duplicates).toBe(false)
  expect(noModel.searchText).toBe(true)
  expect(noModel.embed).toBe(false)
})

test('while more images are being indexed, the indexed ones stay searchable', async ({ page }) => {
  const state = await page.evaluate(() => {
    const S = (window as any).SimilarImages
    S.isEmbedding = true
    S.isCheckingEmbeddingStatus = false
    S.embedProgress = { running: true, total: 100, processed: 40 }
    S.modelStatus = { available: true }
    S.stats = { total_images: 100, embedded_count: 40, pending_count: 60, unreadable_count: 0 }
    S.updateActionAvailability()
    S.refreshWorkflowStatus()
    return {
      search: (document.getElementById('btn-similar-search') as HTMLButtonElement).disabled,
      duplicates: (document.getElementById('btn-similar-duplicates') as HTMLButtonElement).disabled,
      embed: (document.getElementById('btn-similar-embed') as HTMLButtonElement).disabled,
      detail: document.getElementById('similar-workflow-detail')?.textContent ?? '',
    }
  })
  expect(state.search).toBe(false)
  expect(state.duplicates).toBe(false)
  expect(state.embed).toBe(true)
  expect(state.detail).toMatch(/40/)
})

// ---------------------------------------------------------------------------
// 14. bindEvents wiring — the in-view sub-tab click toggles the search/duplicate panels.
// ---------------------------------------------------------------------------

test('after init, clicking the Duplicates sub-tab toggles panels + active state (bindEvents wiring)', async ({ page }) => {
  await initSimilarView(page)

  const searchTab = page.locator('.similar-tab[data-target="panel-similar-search"]')
  const dupTab = page.locator('.similar-tab[data-target="panel-similar-duplicates"]')

  await dupTab.click()
  await expect(dupTab).toHaveClass(/active/)
  await expect(searchTab).not.toHaveClass(/active/)

  const afterDup = await page.evaluate(() => ({
    duplicates: (document.getElementById('panel-similar-duplicates') as HTMLElement).style.display,
    search: (document.getElementById('panel-similar-search') as HTMLElement).style.display,
  }))
  expect(afterDup.duplicates).toBe('block')
  expect(afterDup.search).toBe('none')

  // Switch back.
  await searchTab.click()
  await expect(searchTab).toHaveClass(/active/)
  const afterSearch = await page.evaluate(() => ({
    duplicates: (document.getElementById('panel-similar-duplicates') as HTMLElement).style.display,
    search: (document.getElementById('panel-similar-search') as HTMLElement).style.display,
  }))
  expect(afterSearch.search).toBe('block')
  expect(afterSearch.duplicates).toBe('none')
})

test('a finished snapshot while the job is still committing re-reads the counts once it ends', async ({ page }) => {
  const events: string[] = []
  let progressCalls = 0
  await page.route('**/api/similarity/progress', (route) => {
    progressCalls += 1
    // First answer: every image processed, backend still committing.
    const running = progressCalls <= 2
    events.push(running ? 'progress:running' : 'progress:ended')
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ running, processed: 5, total: 5, embedded: 5, errors: 0 }),
    })
  })
  await page.route('**/api/similarity/stats', (route) => {
    events.push('stats')
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ total_images: 5, embedded_count: 5, pending_count: 0, unreadable_count: 0 }),
    })
  })
  await page.route('**/api/similarity/model-status', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ available: true }) }))

  await page.evaluate(async () => {
    const S = (window as any).SimilarImages
    S.isEmbedding = true
    await S.pollEmbedProgress()
  })
  // The UI treats the finished snapshot as done right away...
  expect(await page.evaluate(() => (window as any).SimilarImages.isEmbedding)).toBe(false)
  // ...and reads the counts again after the backend reports the job ended.
  await expect.poll(() => {
    const ended = events.indexOf('progress:ended')
    return ended >= 0 && events.slice(ended + 1).includes('stats')
  }, { timeout: 10000 }).toBe(true)
})

test('"Find Similar" on a picture brings the answer into sight, also without an index', async ({ page }) => {
  await page.route('**/api/similarity/stats**', (route) => route.fulfill({ json: {
    total_images: 40, embedded_images: 0, embedded_count: 0, pending: 40, pending_count: 40, unreadable_count: 0, coverage: 0, finds_by_looking: true,
  } }))
  await page.route('**/api/similarity/model-status**', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/similarity/progress**', (route) => route.fulfill({ json: { running: false, total: 0, processed: 0 } }))
  await page.route('**/api/similarity/search/**', (route) => route.fulfill({ json: {
    query_image_id: 1, count: 30, total: 30, has_more: false, offset: 0, limit: 60, waiting: 0,
    results: Array.from({ length: 30 }, (_, n) => ({ id: n + 2, path: `/tmp/${n}.png`, filename: `${n}.png`, similarity: 0.9 })),
  } }))
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await page.waitForFunction(() => typeof (window as any).App?.openSimilarFromImage === 'function')
  await page.evaluate(() => (window as any).App.openSimilarFromImage(1))
  await expect(page.locator('#similar-results')).toContainText('90.0%')
  await expect(page.locator('#similar-results img').first()).toBeInViewport({ ratio: 0.9 })
})

test('without the model file, what the index holds is still compared', async ({ page }) => {
  await page.route('**/api/similarity/stats**', (route) => route.fulfill({ json: {
    total_images: 40, embedded_count: 38, pending_count: 2, unreadable_count: 0,
  } }))
  await page.route('**/api/similarity/model-status**', (route) => route.fulfill({ json: { available: false } }))
  await page.route('**/api/similarity/progress**', (route) => route.fulfill({ json: { running: false, total: 0, processed: 0 } }))
  await page.route('**/api/similarity/search/**', (route) => route.fulfill({ json: {
    query_image_id: 1, count: 1, total: 1, has_more: false, offset: 0, limit: 60, waiting: 0,
    results: [{ id: 2, path: '/tmp/2.png', filename: '2.png', similarity: 0.9 }],
  } }))
  await page.addInitScript(() => localStorage.setItem('aurora-entry-skip', '1'))
  await page.goto('/')
  await page.waitForFunction(() => typeof (window as any).App?.openSimilarFromImage === 'function')
  await page.evaluate(() => (window as any).App.openSimilarFromImage(1))
  await expect(page.locator('#similar-results')).toContainText('90.0%')
  await expect(page.locator('#similar-results')).toBeVisible()
  await expect(page.locator('#btn-similar-search')).toBeEnabled()
  // Words and a picture from outside have to be looked at first.
  await expect(page.locator('#similar-search-text')).toBeDisabled()
  await expect(page.locator('#similar-workflow-badge')).toHaveText('Works for the 38 indexed pictures')
  await page.locator('#view-similar .similar-tab[data-target="panel-similar-duplicates"]').click()
  await expect(page.locator('#btn-similar-duplicates')).toBeEnabled()
})
