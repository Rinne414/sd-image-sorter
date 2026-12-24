import { expect, test, type Page } from '../fixtures/click-ledger'
import { resizeAndSettleUiScale } from '../fixtures/ui-scale'

/**
 * v321-ui.js god-file — characterization pins (decomposition step 0).
 *
 * `frontend/js/v321-ui.js` is `const V321Integration = { ...~3150 lines... }`
 * (the gallery.js object-literal model, NOT the app.js top-level-function
 * model) published as `window.V321Integration` with a DOMContentLoaded
 * `init()` boot. It owns three live surfaces of the Tag + Batch-Export flow:
 *   (A) the tagger 3-tab redesign (Smart / Local / Natural-Language /
 *       Aesthetic / Color) inside #tag-modal,
 *   (B) the LoRA training-preset selector + template options in the batch
 *       export modal,
 *   (C) the live export preview / caption editor with per-image edit and the
 *       clipboard/download "combined export" dispatch.
 *
 * These pins lock the load-bearing behaviour that the FUTURE split must keep
 * byte-for-byte identical, and that is NOT already covered by:
 *   - caption-editor-merge.spec.ts (the two-box NL/Both merge + export-batch
 *     image_types/image_nl_overrides payload — real DB fixture),
 *   - tagger-training-filters.spec.ts (P2-19 purpose / P2-18 dedup / P1-17
 *     trait pruner through the real export engine),
 *   - smoke.spec.ts (the native #tag-model-select option catalog + the
 *     batch-export modal open / sidecar output).
 *
 * Determinism: every pin runs on the empty clean-DB e2e server with NO seeded
 * image rows. The tag modal opens with no selection (#btn-tag → showModal),
 * the batch modal is opened via window.showModal to bypass the selection
 * guard, and the tagger-dropdown pins self-seed synthetic <option>s into the
 * static #tag-model-select. Green on two consecutive clean DBs.
 */

const REQUIRED_METHODS = [
  'init',
  'setTaggerTab',
  'applyTaggerTab',
  'renderTaggerModelChoices',
  'syncVisibleTaggerCopy',
  'refreshVLMBannerStatus',
  'bindExportPresetUI',
  'renderPresetGrid',
  'collectTemplateOptions',
  'refreshPreview',
  'openCaptionEditor',
  'closeCaptionEditor',
  'collectEditedCaptionOverrides',
  'collectCaptionTransforms',
  'collectCaptionTypes',
  'collectNlOverrides',
  '_buildCombinedExportPayload',
  '_previewOptionsForContentMode',
  'interceptCombinedExportClick',
  '_getCaptionType',
] as const

/** goto '/', wait for App ready + the V321Integration boot to have run. */
async function openApp(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          Boolean(
            window.App &&
              typeof window.App.loadImages === 'function' &&
              window.App.AppState?.isLoading === false &&
              window.V321Integration &&
              typeof window.V321Integration === 'object',
          ),
      ),
    )
    .toBe(true)
}

/** Replace #tag-model-select options with the 3 archetypes the tab filter keys
 *  off: a local WD model, the cloud VLM sentinel, and a ToriiGate local VLM. */
async function seedTagModelOptions(page: Page): Promise<void> {
  await page.evaluate(() => {
    const select = document.getElementById('tag-model-select') as HTMLSelectElement | null
    if (!select) throw new Error('#tag-model-select missing')
    select.replaceChildren()
    for (const value of ['wd-swinv2-tagger-v3', 'vlm', 'toriigate-0.5']) {
      const option = document.createElement('option')
      option.value = value
      option.textContent = value
      select.appendChild(option)
    }
  })
}

/** Read the [hidden] state of each seeded option (true = visible). */
async function optionVisibility(page: Page): Promise<Record<string, boolean>> {
  return page.evaluate(() => {
    const visible = (value: string) => {
      const opt = document.querySelector(
        `#tag-model-select option[value="${CSS.escape(value)}"]`,
      ) as HTMLOptionElement | null
      return Boolean(opt) && !opt!.hidden
    }
    return {
      wd: visible('wd-swinv2-tagger-v3'),
      vlm: visible('vlm'),
      torii: visible('toriigate-0.5'),
    }
  })
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
})

// (1) Object-literal public surface — the contract the split must preserve.
// The future split reassembles `V321Integration` via Object.assign mixins over
// a shared base object (gallery.js precedent); every consumer name must stay
// attached to the one `window.V321Integration`. v321-ui.js:8, :3164.
test('window.V321Integration exposes the object-literal surface consumers depend on', async ({ page }) => {
  await openApp(page)

  const surface = await page.evaluate((methods) => {
    const V = window.V321Integration
    return {
      isObject: Boolean(V) && typeof V === 'object',
      selfSame: V === window.V321Integration,
      missing: methods.filter((name: string) => typeof V?.[name] !== 'function'),
      editedCaptionsIsMap: V?.editedCaptions instanceof Map,
      nlCacheIsMap: V?.nlCache instanceof Map,
      queueImageIdsIsArray: Array.isArray(V?.queueImageIds),
      activeTaggerTabIsString: typeof V?.activeTaggerTab === 'string',
      captionTransformsIsObject: Boolean(V?.captionTransforms) && typeof V?.captionTransforms === 'object',
    }
  }, REQUIRED_METHODS as unknown as string[])

  expect(surface.isObject).toBe(true)
  expect(surface.selfSame).toBe(true)
  expect(surface.missing).toEqual([])
  expect(surface.editedCaptionsIsMap).toBe(true)
  expect(surface.nlCacheIsMap).toBe(true)
  expect(surface.queueImageIdsIsArray).toBe(true)
  expect(surface.activeTaggerTabIsString).toBe(true)
  expect(surface.captionTransformsIsObject).toBe(true)
})

// (2) Tagger tab default + switch. Init lands on 'local' (the familiar WD14
// config, documented at v321-ui.js:213-216); clicking the NL tab flips the
// active state + toggles the vlmActive flag + swaps the description key.
test('tagger tabs: init defaults to local, NL tab activates and sets vlmActive', async ({ page }) => {
  await openApp(page)

  await page.locator('#btn-tag').click()
  await expect(page.locator('#tag-modal.visible')).toBeVisible()

  // Default open state = local.
  await expect
    .poll(async () => page.evaluate(() => window.V321Integration.activeTaggerTab))
    .toBe('local')
  await expect(page.locator('#tag-modal .tagger-tab[data-tagger-tab="local"]')).toHaveClass(/active/)
  await expect(page.locator('#tag-modal .tagger-tab[data-tagger-tab="local"]')).toHaveAttribute(
    'aria-selected',
    'true',
  )
  expect(await page.evaluate(() => window.V321Integration.vlmActive)).toBe(false)

  // Click Natural Language.
  await page.locator('#tag-modal .tagger-tab[data-tagger-tab="nl"]').click()
  await expect(page.locator('#tag-modal .tagger-tab[data-tagger-tab="nl"]')).toHaveClass(/active/)
  await expect(page.locator('#tag-modal .tagger-tab[data-tagger-tab="nl"]')).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await expect(page.locator('#tag-modal .tagger-tab[data-tagger-tab="local"]')).not.toHaveClass(/active/)
  await expect(page.locator('#tagger-tab-description')).toHaveAttribute('data-i18n', 'tagger.tabNlDesc')
  expect(await page.evaluate(() => window.V321Integration.activeTaggerTab)).toBe('nl')
  expect(await page.evaluate(() => window.V321Integration.vlmActive)).toBe(true)

  // Back to Local clears vlmActive (only NL sets it).
  await page.locator('#tag-modal .tagger-tab[data-tagger-tab="local"]').click()
  expect(await page.evaluate(() => window.V321Integration.vlmActive)).toBe(false)
})

// (3) Unknown tab id normalizes to 'smart' (v321-ui.js:258-261). A real
// runtime decision, not a hardcode — proven by (2) honoring real ids.
test('setTaggerTab normalizes an unknown tab id to smart', async ({ page }) => {
  await openApp(page)

  const result = await page.evaluate(() => {
    window.V321Integration.setTaggerTab('not-a-real-tab')
    const smartBtn = document.querySelector('#tag-modal .tagger-tab[data-tagger-tab="smart"]')
    return {
      activeTab: window.V321Integration.activeTaggerTab,
      vlmActive: window.V321Integration.vlmActive,
      smartSelected: smartBtn?.getAttribute('aria-selected') || null,
    }
  })

  expect(result.activeTab).toBe('smart')
  expect(result.vlmActive).toBe(false)
  expect(result.smartSelected).toBe('true')
})

// (4) applyTaggerTab filters the model dropdown by tab (v321-ui.js:454-489):
// local hides the VLM + ToriiGate rows; NL shows ONLY those two; aesthetic /
// color / smart allow none. This is the tab → native-select contract other
// modules (folder-browser, app.js) read select.value from.
test('applyTaggerTab filters #tag-model-select options per tab', async ({ page }) => {
  await openApp(page)
  await seedTagModelOptions(page)

  await page.evaluate(() => window.V321Integration.applyTaggerTab('local'))
  expect(await optionVisibility(page)).toEqual({ wd: true, vlm: false, torii: false })

  await page.evaluate(() => window.V321Integration.applyTaggerTab('nl'))
  expect(await optionVisibility(page)).toEqual({ wd: false, vlm: true, torii: true })

  await page.evaluate(() => window.V321Integration.applyTaggerTab('aesthetic'))
  expect(await optionVisibility(page)).toEqual({ wd: false, vlm: false, torii: false })
})

// (5) renderTaggerModelChoices mirrors the visible (non-hidden) options as the
// dark in-app cards in #tag-model-choice-list (v321-ui.js:519-559). The native
// select stays the value owner; users click these cards. In NL, exactly the
// VLM + ToriiGate rows render.
test('renderTaggerModelChoices renders one card per visible option in NL', async ({ page }) => {
  await openApp(page)
  await seedTagModelOptions(page)

  await page.evaluate(() => window.V321Integration.setTaggerTab('nl'))

  const cards = page.locator('#tag-model-choice-list .tagger-model-choice')
  await expect.poll(async () => cards.count()).toBe(2)
  const values = await cards.evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-model-value')),
  )
  expect(new Set(values)).toEqual(new Set(['vlm', 'toriigate-0.5']))
})

// (6) _buildCombinedExportPayload shape (v321-ui.js:3121-3158). This builds the
// /api/tags/export-combined body for the clipboard/download destinations; its
// name is contract-pinned in test_frontend_contract.py. With explicit queue
// ids and no filtered selection it takes the image_ids path (not
// selection_token) and always emits output_mode:'folder'.
test('_buildCombinedExportPayload emits the image_ids export-combined body', async ({ page }) => {
  await openApp(page)
  await page.evaluate(() => (window as unknown as { showModal: (id: string) => void }).showModal('batch-export-modal'))
  await page.locator('#batch-export-content-mode').selectOption('tags')

  const payload = await page.evaluate(() => {
    const V = window.V321Integration
    V.queueImageIds = [101, 102]
    V.queueSelectionToken = null
    return V._buildCombinedExportPayload()
  })

  expect(payload.content_mode).toBe('tags')
  expect(payload.image_ids).toEqual([101, 102])
  expect('selection_token' in payload).toBe(false)
  expect(payload.output_mode).toBe('folder')
  expect(typeof payload.overwrite_policy).toBe('string')
  expect(Array.isArray(payload.blacklist)).toBe(true)
  expect(typeof payload.prefix).toBe('string')
})

// (7) Output-destination dispatch (v321-ui.js:3017-3045). The capture-phase
// interceptor on #btn-start-batch-export short-circuits clipboard/download to
// /api/tags/export-combined (stopImmediatePropagation, so app.js's
// executeBatchExport / export-batch is NOT reached). Sidecar modes fall
// through to app.js untouched.
test('clipboard output routes Start to export-combined, not export-batch', async ({ page }) => {
  await openApp(page)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  page.on('dialog', (dialog) => dialog.accept().catch(() => {}))

  let combinedBody: Record<string, unknown> | null = null
  let batchStartCalls = 0
  await page.route('**/api/tags/export-combined', async (route) => {
    combinedBody = route.request().postDataJSON() as Record<string, unknown>
    await route.fulfill({ json: { download_url: '/e2e/v321-combined.txt', filename: 'combined.txt' } })
  })
  await page.route('**/e2e/v321-combined.txt', async (route) => {
    await route.fulfill({ contentType: 'text/plain; charset=utf-8', body: 'alpha, beta' })
  })
  await page.route('**/api/tags/export-batch/**', async (route) => {
    batchStartCalls += 1
    await route.fulfill({ json: { status: 'started' } })
  })

  await page.evaluate(() => (window as unknown as { showModal: (id: string) => void }).showModal('batch-export-modal'))
  await page.locator('#batch-export-content-mode').selectOption('tags')
  await page.locator('input[name="batch-export-output-mode"][value="clipboard"]').check({ force: true })
  await page.evaluate(() => {
    const V = window.V321Integration
    V.queueImageIds = [101, 102]
    V.queueSelectionToken = null
    const start = document.getElementById('btn-start-batch-export') as HTMLButtonElement | null
    if (start) start.disabled = false
  })

  await page.locator('#btn-start-batch-export').click()

  await expect.poll(() => combinedBody !== null).toBe(true)
  const body = combinedBody as unknown as { content_mode?: string; image_ids?: number[] }
  expect(body.content_mode).toBe('tags')
  expect(body.image_ids).toEqual([101, 102])
  expect(batchStartCalls).toBe(0)
  // Success path closes the modal after the combined text lands on the clipboard.
  await expect(page.locator('#batch-export-modal')).toBeHidden()
})

test('a refused combined download says it could not save and why, and Start works again', async ({ page }) => {
  await openApp(page)
  await page.route('**/api/tags/export-combined', (route) => route.fulfill({ status: 507, json: { error: 'Not enough disk space' } }))

  await page.evaluate(() => (window as unknown as { showModal: (id: string) => void }).showModal('batch-export-modal'))
  await page.locator('#batch-export-content-mode').selectOption('tags')
  await page.locator('input[name="batch-export-output-mode"][value="download"]').check({ force: true })
  await page.evaluate(() => {
    const V = window.V321Integration
    V.queueImageIds = [101, 102]
    V.queueSelectionToken = null
    const start = document.getElementById('btn-start-batch-export') as HTMLButtonElement | null
    if (start) start.disabled = false
  })
  await page.locator('#btn-start-batch-export').click()

  // Before: "Could not copy combined export." for a download too, and no reason.
  const toast = page.locator('#toast-container .toast').last()
  await expect(toast).toContainText('Could not save the combined export.')
  await expect(toast).toContainText('Not enough disk space')
  await expect(page.locator('#btn-start-batch-export')).toBeEnabled()
  await expect(page.locator('#batch-export-modal')).toBeVisible()
})

// (8) LoRA preset selector (v321-ui.js:965-1103). bindExportPresetUI fetches
// /api/tags/export-presets at init and renders the chips; collectTemplateOptions
// serializes the LoRA config into the template_options object the export sends.
test('export presets render chips and collectTemplateOptions returns the LoRA shape', async ({ page }) => {
  await openApp(page)

  const chips = page.locator('#lora-preset-grid .lora-preset-chip')
  await expect.poll(async () => chips.count()).toBeGreaterThan(0)

  const opts = await page.evaluate(() => window.V321Integration.collectTemplateOptions())
  expect(typeof opts.preset_id).toBe('string')
  expect(opts.preset_id.length).toBeGreaterThan(0)
  expect(typeof opts.trigger).toBe('string')
  expect(Array.isArray(opts.blacklist)).toBe(true)
  expect(Array.isArray(opts.append)).toBe(true)
  expect(typeof opts.replace_rules).toBe('object')
  expect(typeof opts.max_tags).toBe('number')
  expect('template_override' in opts).toBe(true)
})

// (9) Per-image caption type — the auto-both rule (v321-ui.js:1703-1715),
// unified with the Dataset Maker through window.CaptionCore. An image with a
// stored/edited NL sentence defaults to 'both'; without one, 'booru'; an
// explicit user choice always wins.
test('_getCaptionType applies the CaptionCore auto-both rule', async ({ page }) => {
  await openApp(page)

  const result = await page.evaluate(() => {
    const V = window.V321Integration
    const id = 987654
    V.nlCache.delete(id)
    V.editedNl.delete(id)
    V.captionTypes.delete(id)
    const withoutNl = V._getCaptionType(id)
    V.nlCache.set(id, 'a soft-lit portrait sentence')
    const withNl = V._getCaptionType(id)
    V._setCaptionType(id, 'nl')
    const explicit = V._getCaptionType(id)
    V.captionTypes.delete(id)
    V.nlCache.delete(id)
    return { captionCoreLoaded: Boolean(window.CaptionCore), withoutNl, withNl, explicit }
  })

  expect(result.captionCoreLoaded).toBe(true)
  expect(result.withoutNl).toBe('booru')
  expect(result.withNl).toBe('both')
  expect(result.explicit).toBe('nl')
})

// (10) _previewOptionsForContentMode WYSIWYG seam (v321-ui.js:1486-1526). The
// template branch delegates to collectTemplateOptions (preset-driven, no
// content_mode); every other mode sends the real content_mode so the preview
// renders through the exact backend engine the export writes with.
test('_previewOptionsForContentMode branches template vs real content_mode', async ({ page }) => {
  await openApp(page)

  const nonTemplate = await page.evaluate(() =>
    window.V321Integration._previewOptionsForContentMode('tags'),
  )
  expect(nonTemplate.content_mode).toBe('tags')
  expect(Array.isArray(nonTemplate.blacklist)).toBe(true)
  expect(typeof nonTemplate.normalize_tag_underscores).toBe('boolean')
  expect('preset_id' in nonTemplate).toBe(false)

  const template = await page.evaluate(() =>
    window.V321Integration._previewOptionsForContentMode('template'),
  )
  expect(typeof template.preset_id).toBe('string')
  expect('content_mode' in template).toBe(false)
})

// The NL tab defaulted to a hidden "ToriiGate (local)" choice while the only
// card on screen was VLM API: ToriiGate is not in the tagger list, so the
// select landed on 'vlm' and "Start Tagging" captioned through the remote
// (possibly paid) API. Now the default is what the screen shows, and the
// local ToriiGate is reached through Smart Tag, where it actually runs.
async function openNlTab(page: Page): Promise<void> {
  await openApp(page)
  await page.evaluate(() => {
    const w = window as any
    w.__vlmBatchCalls = 0
    w.VLMCaption.startBatchCaption = () => { w.__vlmBatchCalls += 1 }
    w.showModal('tag-modal')
    w.V321Integration.setTaggerTab('nl')
  })
}

test('NL tab: the default is the VLM API card it shows, and Start says it captions', async ({ page }) => {
  await openNlTab(page)
  await expect(page.locator('input[name="tagger-nl-source"][value="vlm"]')).toBeChecked()
  await expect(page.locator('#tag-model-choice-list .tagger-model-choice.is-selected'))
    .toHaveAttribute('data-model-value', 'vlm')
  await expect(page.locator('#btn-start-tag')).toHaveText('Caption')
  await expect(page.locator('#tagger-tab-description')).not.toContainText('ToriiGate (local) or')

  await page.locator('#btn-start-tag').click()
  await expect.poll(() => page.evaluate(() => (window as any).__vlmBatchCalls)).toBe(1)
  await expect(page.locator('#smart-tag-modal')).not.toHaveClass(/visible/)
})

test('NL tab: "Open Smart Tag with ToriiGate" opens Smart Tag set to ToriiGate and never calls the VLM API', async ({ page }) => {
  await openNlTab(page)
  const route = page.locator('#btn-tagger-nl-torii-smart')
  await expect(route).toBeInViewport()
  await route.click()

  await expect(page.locator('#smart-tag-modal')).toHaveClass(/visible/)
  await expect(page.locator('#tag-modal')).not.toHaveClass(/visible/)
  expect(await page.evaluate(() => (window as any).__vlmBatchCalls)).toBe(0)
  await expect(page.locator('#smart-tag-nl-mode')).toHaveValue('toriigate')
  await expect(page.locator('#smart-tag-enable-vlm')).toBeChecked()
  await expect(page.locator('#smart-tag-enable-wd14')).not.toBeChecked()
})

test('NL tab: a ToriiGate source never falls through to the VLM API', async ({ page }) => {
  await openNlTab(page)
  await page.evaluate(() => {
    const radio = document.querySelector('input[name="tagger-nl-source"][value="toriigate"]') as HTMLInputElement
    radio.checked = true
    radio.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const start = page.locator('#btn-start-tag')
  await expect(start).toHaveText('Run in Smart Tag')
  await start.click()
  await expect(page.locator('#smart-tag-modal')).toHaveClass(/visible/)
  expect(await page.evaluate(() => (window as any).__vlmBatchCalls)).toBe(0)
  await expect(page.locator('#smart-tag-nl-mode')).toHaveValue('toriigate')
})

test('NL tab: the source card, the ToriiGate route and Start fit at desktop sizes', async ({ page }) => {
  await openNlTab(page)
  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
    { width: 2560, height: 1440 },
  ]) {
    await resizeAndSettleUiScale(page, viewport)
    const ids = ['#btn-start-tag', '#btn-tagger-nl-torii-smart']
    for (const id of ids) {
      await expect(page.locator(id)).toBeInViewport()
    }
    const problems = await page.evaluate((buttonIds) => ({
      covered: buttonIds.filter((id) => {
        const button = document.querySelector(id) as HTMLElement
        const box = button.getBoundingClientRect()
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return !(hit && (hit === button || button.contains(hit)))
      }),
      overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
    }), ids)
    expect(problems).toEqual({ covered: [], overflow: 0 })
    await page.screenshot({ path: `../../.tmp/v35-fix/nl-tab-${viewport.width}x${viewport.height}.png` })
  }
})

// The export preview's caption edits lived in memory only: a reload or a
// closed tab dropped them without a word unless the editor window happened
// to be open. They are now kept until they are exported.
test('export caption edits survive a reload until they are exported', async ({ page }) => {
  await openApp(page)
  // Edits are kept only once the app has put back any saved ones (after the
  // export panel's first content-format pass); leaving before that keeps the
  // saved copy as it is. openApp returns only 60-100 ms after that point, and
  // a slower export-presets answer turned the order round: edits dropped.
  await expect.poll(() => page.evaluate(() => (window.V321Integration as any)._captionEditsRestorePending)).toBe(false)
  await page.evaluate(() => {
    const V = window.V321Integration as any
    V._setPreviewCaption(101, 'hand-edited caption')
    V._setNlEdit(101, 'A hand-edited sentence.')
    V._setCaptionType(102, 'nl')
  })

  await page.reload()
  await openApp(page)
  // Restored once the export panel's first content-format pass has run.
  await expect.poll(() => page.evaluate(() => {
    const V = window.V321Integration as any
    return {
      caption: V.editedCaptions.get(101),
      nl: V.editedNl.get(101),
      type: V.captionTypes.get(102),
    }
  })).toEqual({ caption: 'hand-edited caption', nl: 'A hand-edited sentence.', type: 'nl' })
  await expect(page.locator('#toast-container .toast', { hasText: /2 image/ }).first()).toBeVisible()

  // Once exported they are not brought back again.
  await page.evaluate(() => (window.V321Integration as any).markCaptionEditsExported())
  await page.reload()
  await openApp(page)
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => (window.V321Integration as any).editedCaptions.size)).toBe(0)
  expect(await page.evaluate(() => localStorage.getItem('sd-sorter-export-caption-edits'))).toBeNull()
})
