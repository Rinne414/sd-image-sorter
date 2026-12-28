import { expect, test, type Page } from '../fixtures/click-ledger'

/**
 * The Model Center reads its lists again and again while a model is set up and while the drives are searched.
 * A setup that runs stays on its card with its real name, and what somebody types or is asked stays where it is.
 */

test.use({ viewport: { width: 1366, height: 768 } })

/** The program's answers, made here: one setup at a time, as in the backend. Nothing is downloaded. */
class ModelProgram {
  prepared: string[] = []
  added: string[] = []
  scan = 'done'
  suggestions: unknown[] = []
  wide = ''
  private run: Record<string, unknown> = { active: false, run_id: 0, model_id: '', status: '' }
  private models: Array<{ id: string, status: string }> = []

  async install(page: Page) {
    this.models = (await (await page.request.get('/api/models/status')).json()).models
    const answer = (path: string, make: (body: any, method: string) => { status?: number, json: unknown }) => (
      page.route((url) => url.pathname === `/api/models/${path}`, (route) => {
        const request = route.request()
        return route.fulfill(make(request.postData() ? request.postDataJSON() : null, request.method()) as any)
      })
    )
    await answer('status', () => ({ json: { status: 'ok', models: this.models } }))
    await answer('download-progress', () => ({
      json: { active: this.run.active, filename: 'weights.bin', downloaded: 52428800, total: 104857600, stage: '', prepare_result: this.run },
    }))
    await answer('prepare', (body) => {
      this.prepared.push(`${body.model_id} ${body.variant ?? '-'}`)
      if (!this.run.active) this.run = { active: true, run_id: Number(this.run.run_id) + 1, model_id: body.model_id, variant: body.variant, status: 'downloading' }
      return { json: { status: 'downloading', model_id: this.run.model_id, variant: this.run.variant, run_id: this.run.run_id } }
    })
    await answer('sources/detect', () => ({
      json: { sources: [], matches: [], suggestions: this.scan === 'running' ? [] : this.suggestions, reusable_bytes: 0, suggested_reusable_bytes: 5e9, scan: { status: this.scan } },
    }))
    await answer('trusted-folders', (body, method) => {
      if (method !== 'POST') return { json: { folders: [], program_folders: [] } }
      if (body.path === this.wide && !body.confirm) return { status: 400, json: { detail: 'broad', needs_confirm: true, reason: 'drive_root' } }
      this.added.push(body.path)
      return { json: { path: body.path } }
    })
  }

  finish() {
    this.models.find((model) => model.id === this.run.model_id)!.status = 'ready'
    this.run = { ...this.run, active: false, status: 'done', message: '', manual_steps: [] }
  }
}

async function openCenter(page: Page, program: ModelProgram) {
  await page.addInitScript(() => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', 'en')
  })
  await program.install(page)
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1')
  await reopen(page)
}
async function reopen(page: Page) {
  await page.evaluate(() => { void (window as any).openModelManager('models') })
  await expect(page.locator('#model-manager-modal')).toBeVisible()
  await expect(page.locator('.model-card[data-model-id="wd14"]')).toBeVisible()
}
const close = async (page: Page) => {
  await page.locator('#model-manager-close').click()
  await expect(page.locator('#model-manager-modal.visible')).toHaveCount(0)
}

test('a setup that runs stays on its card after closing and opening, and is called ready by its own name', async ({ page }) => {
  const program = new ModelProgram()
  await openCenter(page, program)
  const card = page.locator('.model-card[data-model-id="wd14"]')
  const [chosen, other] = await card.locator('.model-variant-select option').evaluateAll((all) => (
    all.map((one) => (one as HTMLOptionElement).value).filter(Boolean).slice(-2)
  )) as [string, string]
  await card.locator('.model-variant-select').selectOption(chosen)
  await card.locator('.btn-prepare-model').click()
  await expect(card.locator('.btn-prepare-model')).toContainText('50/100 MB (50%)')

  await close(page)
  await reopen(page)
  await expect(card.locator('.btn-prepare-model')).toContainText('50/100 MB (50%)')
  await expect(card.locator('.btn-prepare-model')).toBeDisabled()
  // The card names the one that is being downloaded, and another one cannot be chosen under it.
  await expect(card.locator('.model-variant-select')).toHaveValue(chosen)
  await expect(card.locator('.model-variant-select')).toBeDisabled()

  program.finish()
  await expect(page.locator('#toast-container')).toContainText(`${chosen} is ready.`)
  await expect(card.locator('.btn-prepare-model')).toBeEnabled()
  await expect(page.locator('#toast-container')).not.toContainText(`${other} is ready.`)
  expect(program.prepared).toEqual([`wd14 ${chosen}`])
})

test('a folder path typed while the drives are searched stays in its field', async ({ page }) => {
  const program = new ModelProgram()
  program.scan = 'running'
  await openCenter(page, program)
  await page.evaluate(() => { (document.getElementById('model-network-settings') as HTMLDetailsElement).open = true })
  await page.locator('[data-ms-action="toggle-add"]').click()
  const field = page.locator('#model-source-path-input')
  await expect(field).toBeFocused()
  const path = 'I:\\Models\\my folder'
  // Slower than the list is read again (every 1.5 s).
  await field.pressSequentially(path, { delay: 170 })
  await expect(field).toHaveValue(path)
  await page.waitForTimeout(1800)
  await expect(field).toHaveValue(path)
  await expect(field).toBeFocused()
})

test('a question that waits for its answer is not replaced when the search of the drives ends', async ({ page }) => {
  const program = new ModelProgram()
  program.scan = 'running'
  program.wide = 'D:\\'
  program.suggestions = [{ root: 'I:\\Comfy', kind: 'comfyui', models: [{}, {}] }]
  await openCenter(page, program)
  await page.evaluate(() => { (document.getElementById('model-network-settings') as HTMLDetailsElement).open = true })
  await page.locator('[data-ms-action="toggle-add"]').click()
  await page.locator('#model-source-path-input').fill(program.wide)
  await page.locator('#model-source-path-input').press('Enter')
  const question = page.locator('#confirm-message')
  await expect(question).toContainText(program.wide)

  const read = page.waitForResponse('**/api/models/sources/detect**')
  program.scan = 'done'
  await read
  await page.waitForTimeout(300)
  await expect(question).toContainText(program.wide)
  await page.locator('#btn-confirm-ok').click()
  await expect.poll(() => program.added).toEqual([program.wide])
})
