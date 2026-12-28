import { expect, test, type Page } from '../fixtures/click-ledger'

// A request may still be on its way when a test ends.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

/**
 * The page has some 2,000 texts with a key of their own. They are written once,
 * when the program opens, and again when the language changes; an element that a
 * script adds later gets its words when it is added. Until 2026-12 every change
 * on the page wrote all of them again: scrolling the Gallery stuttered, and what
 * a script had said about the state of things ("12 scored") went back to the
 * general words ("unavailable").
 */

test.use({ viewport: { width: 1366, height: 768 } })

const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#789"/></svg>'

async function open(page: Page, lang: 'en' | 'zh-CN' = 'en') {
  await page.addInitScript((value) => {
    localStorage.setItem('aurora-entry-skip', '1')
    if (!localStorage.getItem('sd-image-sorter-lang')) localStorage.setItem('sd-image-sorter-lang', value)
  }, lang)
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
}

const setLanguage = (page: Page, lang: string) => page.evaluate((value) => (window as any).I18n.setLang(value), lang)

const changeSomething = async (page: Page) => {
  await page.evaluate(() => document.getElementById('app')!.appendChild(document.createElement('div')))
  await page.waitForTimeout(400)
}

test('scrolling the Gallery writes nothing outside the Gallery', async ({ page }) => {
  const images = Array.from({ length: 400 }, (_, index) => ({
    id: 7001 + index, filename: `scroll-${index + 1}.png`, path: `/mock/scroll-${index + 1}.png`, width: 64, height: 64,
  }))
  await page.route(/\/api\/image-(thumbnail|file)\/\d+/, (route) => route.fulfill({ contentType: 'image/svg+xml', body: PICTURE }))
  await page.route(/\/api\/images(\?|$)/, (route) => route.fulfill({ json: { images, total: images.length, has_more: false, next_cursor: null } }))
  await open(page)
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
  await page.waitForTimeout(800)

  await page.evaluate(() => {
    const w = window as any
    w.__written = []
    const observer = new MutationObserver((records) => {
      for (const { target } of records) if ((target as Element).matches('[data-i18n]')) w.__written.push((target as Element).getAttribute('data-i18n'))
    })
    for (const place of document.querySelectorAll('.nav-bar, .modal, .view:not(#view-gallery)')) observer.observe(place, { childList: true, subtree: true })
  })
  const firstBefore = await page.locator('#gallery-grid .gallery-item').first().getAttribute('data-id')
  await page.locator('#gallery-grid').hover()
  for (let turn = 0; turn < 20; turn += 1) {
    await page.mouse.wheel(0, 900)
    await page.waitForTimeout(40)
  }
  await page.waitForTimeout(700)

  expect(await page.locator('#gallery-grid .gallery-item').first().getAttribute('data-id')).not.toBe(firstBefore)
  expect(await page.evaluate(() => (window as any).__written)).toEqual([])
})

test('what the page says about scores and about a finished run stays, in both languages', async ({ page }) => {
  await page.route('**/api/aesthetic/status', (route) => route.fulfill({
    json: { available: true, message: '', scored_count: 12, outdated_count: 0, missing_extra_count: 0, to_score_count: 0 },
  }))
  await page.route('**/api/artists/stats', (route) => route.fulfill({
    json: { total_images: 20, identified_images: 20, confident_count: 0, low_confidence_count: 5, undefined_count: 15, artist_counts: {}, low_confidence_artist_counts: {} },
  }))
  await open(page)
  await page.evaluate(() => (window as any).App.switchView('artist'))
  const order = page.locator('#gallery-sort option[value="aesthetic"]')
  const chip = page.locator('#aesthetic-status-chip')
  const artists = page.locator('#artist-results-grid')

  await expect(artists).toContainText('The run finished, but nothing reached a confident match.')
  await changeSomething(page)
  await expect(order).toHaveText('Aesthetic Score (12 scored)')
  await expect(chip).toHaveText('Aesthetic ready')
  await expect(artists).toContainText('The run finished, but nothing reached a confident match.')

  await setLanguage(page, 'zh-CN')
  await expect(order).toHaveText('美学评分（已评 12 张）')
  await expect(chip).toHaveText('美学评分可用')
  await expect(artists).toContainText('识别跑完了，但没有任何结果达到高置信度。')
  await changeSomething(page)
  await expect(order).toHaveText('美学评分（已评 12 张）')
  await expect(artists).toContainText('识别跑完了，但没有任何结果达到高置信度。')
})

test('the orders of the Gallery keep their names when the language changes and comes back', async ({ page }) => {
  await open(page)
  const order = page.locator('#gallery-sort')
  const names = () => order.locator('option').evaluateAll((all) => all.map((each) => each.textContent!.replace(/ \(.*/, '')))
  await expect(order.locator('option[value="newest"]')).toHaveText('Date')
  const before = await names()
  await setLanguage(page, 'zh-CN')
  await expect(order.locator('option[value="newest"]')).toHaveText('日期')
  await changeSomething(page)
  await expect(order.locator('option[value="tag_count"]')).toHaveText('标签数')
  await setLanguage(page, 'en')
  await expect(order.locator('option[value="newest"]')).toHaveText('Date')
  expect(await names()).toEqual(before)
})

const openDetection = (page: Page) => page.evaluate(() => {
  const w = window as any
  w.App.switchView('censor')
  w.showModal('detect-modal')
})

test('what the detection dialog says about SAM3 is about this computer, and stays', async ({ page }) => {
  await page.route('**/api/censor/models', (route) => route.fulfill({
    json: {
      recommended_backend: 'nudenet',
      models: [
        { id: 'legacy', name: 'Local YOLO', available: false, files: [] },
        { id: 'nudenet', name: 'NudeNet', available: true, recommended: true },
        { id: 'sam3', name: 'SAM3', available: false },
      ],
    },
  }))
  await open(page)
  await openDetection(page)
  const help = page.locator('#censor-text-prompt-help')
  const cards = page.locator('#censor-capability-panel')
  await expect(help).toHaveText("You can type now, but SAM3 isn't set up on this computer yet. Prepare it in Model Center (needs an NVIDIA card).")
  await expect(cards).toContainText('Not set up')
  await changeSomething(page)
  await expect(help).toContainText("SAM3 isn't set up on this computer yet")
  await setLanguage(page, 'zh-CN')
  await expect(help).toHaveText('可以先写描述，但这台电脑还没装好 SAM3。请到模型中心准备（需要 NVIDIA 显卡）。')
  await expect(cards).toContainText('还没准备好')
})

test('a check of the models that failed says so, instead of checking for ever', async ({ page }) => {
  await page.route('**/api/censor/models', (route) => route.fulfill({ status: 500, json: { detail: 'The list of models could not be read' } }))
  await open(page)
  await openDetection(page)
  const cards = page.locator('#censor-capability-panel')
  await expect(cards).toContainText('Unavailable')
  await expect(cards).toContainText('Reopen this dialog once the app has finished loading.')
  await expect(cards).not.toContainText('Loading')
  await expect(page.locator('#censor-text-prompt-help')).toHaveText('Model readiness is unavailable right now.')
  await changeSomething(page)
  await expect(cards).toContainText('Unavailable')
})

test('an element added later gets its words, wherever it is added', async ({ page }) => {
  await open(page, 'zh-CN')
  await page.evaluate(() => {
    const box = document.createElement('div')
    box.id = 'added-later'
    box.innerHTML = '<p><b data-i18n="common.cancel">Cancel</b></p><input data-i18n-placeholder="note.placeholder" data-i18n-aria="modal.note">'
    document.body.appendChild(box)
  })
  await expect(page.locator('#added-later b')).toHaveText('取消')
  await expect(page.locator('#added-later input')).toHaveAttribute('placeholder', '为什么留下它、要修哪里、给谁用…')
  await expect(page.locator('#added-later input')).toHaveAttribute('aria-label', '备注')
})

test('the lists of the training page speak the language of the page', async ({ page }) => {
  // They copied the words of the list behind them before the page was translated:
  // in Chinese all fourteen stood there in English.
  await open(page, 'zh-CN')
  const differing = () => page.evaluate(() => [...document.querySelectorAll<HTMLSelectElement>('#view-dataset select[data-custom-dropdown]')]
    .map((list) => ({
      id: list.id,
      meant: list.options[list.selectedIndex]?.textContent?.trim() ?? '',
      shown: document.querySelector(`.dataset-custom-dropdown[data-select-id="${list.id}"] button`)?.textContent?.trim(),
    }))
    .filter(({ meant, shown }) => meant !== shown))
  const loraType = page.locator('.dataset-custom-dropdown[data-select-id="dataset-lora-type"] button')
  await expect(loraType).toHaveText('角色 LoRA')
  await expect.poll(differing).toEqual([])
  expect(await page.locator('#view-dataset select[data-custom-dropdown]').count()).toBeGreaterThan(10)
  await setLanguage(page, 'en')
  await expect(loraType).toHaveText('Character LoRA')
  await expect.poll(differing).toEqual([])
})

test('after a change of language no page keeps the old one', async ({ page }) => {
  test.setTimeout(120_000)
  const lookAtEveryPage = async () => {
    await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
    const views = await page.evaluate(() => [...document.querySelectorAll('.view[id]')].map((view) => view.id.slice('view-'.length)))
    for (const view of views) {
      await page.evaluate((name) => (window as any).App.switchView(name), view)
      await page.waitForTimeout(700)
    }
  }
  const chineseTexts = () => page.evaluate(() => {
    const found = new Set<string>()
    const chinese = /[\u3400-\u9fff]/
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent!.trim()
      if (chinese.test(text) && !walker.currentNode.parentElement!.closest('script, style, textarea')) found.add(text)
    }
    for (const element of document.querySelectorAll('[title], [aria-label], [placeholder]')) {
      for (const name of ['title', 'aria-label', 'placeholder']) {
        const text = element.getAttribute(name) || ''
        if (chinese.test(text)) found.add(`[${name}] ${text}`)
      }
    }
    return [...found]
  })

  // The list of favorites is there once a picture was a favorite; its name is the program's own.
  await page.route('**/api/collections', async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const reply = await route.fetch()
    const body = await reply.json()
    const isThere = body.collections.some(({ slug }: { slug: string }) => slug === 'favorites')
    if (!isThere) body.collections.push({ id: 987654, name: 'Favorites', slug: 'favorites', parent_id: null, item_count: 1 })
    await route.fulfill({ response: reply, json: body })
  })

  // Names the user gave (libraries, collections) are Chinese in either language.
  await open(page)
  await lookAtEveryPage()
  const names = await chineseTexts()

  await setLanguage(page, 'zh-CN')
  await page.reload()
  await lookAtEveryPage()
  expect((await chineseTexts()).length).toBeGreaterThan(1000)
  await setLanguage(page, 'en')
  await page.waitForTimeout(1500)
  expect((await chineseTexts()).filter((text) => !names.includes(text))).toEqual([])
})

test('the first words of the Similar page follow the language after a script has written them again', async ({ page }) => {
  // An index that is complete: with an empty one the page says what is missing, and says it anew by itself.
  await page.route('**/api/similarity/model-status', (route) => route.fulfill({ json: { available: true } }))
  await page.route('**/api/similarity/stats', (route) => route.fulfill({ json: { total_images: 10, embedded_count: 10, pending_count: 0, unreadable_count: 0 } }))
  await page.route('**/api/similarity/progress', (route) => route.fulfill({ json: { running: false } }))
  await open(page, 'zh-CN')
  await page.evaluate(() => (window as any).App.switchView('similar'))
  await expect(page.locator('#view-similar')).toBeVisible()
  // Another library: what was found is taken away, and both lists begin again.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('library-workspace-changed')))
  const first = page.locator('#similar-results .empty-state, #similar-duplicates .empty-state')
  await expect(first).toHaveText([/^写几个词/, /^点击/])
  await setLanguage(page, 'en')
  await expect.poll(async () => (await first.allTextContents()).filter((text) => /[\u3400-\u9fff]/.test(text))).toEqual([])
})
