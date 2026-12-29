import fs from 'node:fs'
import fsPromises from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process'
import type { Page, Request, Response } from '@playwright/test'

import { expect, test } from '../fixtures/click-ledger'
import { resizeAndSettleUiScale } from '../fixtures/ui-scale'
import { isIntentionalAbort } from '../fixtures/request-noise'

const repoRoot = path.resolve(__dirname, '..', '..', '..')
const backendMain = path.join(repoRoot, 'backend', 'main.py')
const backendPythonCandidates = process.platform === 'win32'
  ? [
      path.join(repoRoot, 'backend', 'venv', 'Scripts', 'python.exe'),
      path.join(repoRoot, 'backend', 'venv', 'bin', 'python'),
      'python',
    ]
  : [
      path.join(repoRoot, 'backend', 'venv', 'bin', 'python'),
      'python3',
      'python',
      path.join(repoRoot, 'backend', 'venv', 'Scripts', 'python.exe'),
    ]

interface EntrySummary {
  library_total: number
  added_today: number
  unviewed: number | null
  streak_days: number
  today_touched: number
}

interface IsolatedBackend {
  baseURL: string
  dataRoot: string
  port: number
  process: ChildProcess
  spawnError: Error | null
  output: string[]
}

function commandExists(candidate: string): boolean {
  if (candidate.includes(path.sep) || candidate.includes('/')) {
    return fs.existsSync(candidate)
  }
  try {
    const lookupCommand = process.platform === 'win32' ? 'where' : 'which'
    return execFileSync(lookupCommand, [candidate], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim().length > 0
  } catch {
    return false
  }
}

const backendPython = process.env.PW_BACKEND_PYTHON
  || backendPythonCandidates.find((candidate) => commandExists(candidate))
  || backendPythonCandidates[0]

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function waitForProcessExit(child: ChildProcess, timeoutMilliseconds: number): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true)
  return new Promise((resolve) => {
    let timeout: ReturnType<typeof setTimeout> | null = null
    const onExit = () => {
      if (timeout !== null) clearTimeout(timeout)
      resolve(true)
    }
    child.once('exit', onExit)
    if (child.exitCode !== null || child.signalCode !== null) {
      child.removeListener('exit', onExit)
      resolve(true)
      return
    }
    timeout = setTimeout(() => {
      child.removeListener('exit', onExit)
      resolve(false)
    }, timeoutMilliseconds)
  })
}

function canBindLoopbackPort(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.unref()
    server.once('error', () => resolve(false))
    server.listen({ host: '127.0.0.1', port }, () => {
      server.close((error) => resolve(error === undefined))
    })
  })
}

async function waitForLoopbackPortRelease(port: number, timeoutMilliseconds: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMilliseconds
  while (Date.now() < deadline) {
    if (await canBindLoopbackPort(port)) return true
    await wait(100)
  }
  return canBindLoopbackPort(port)
}

function reserveLoopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.once('error', reject)
    server.listen({ host: '127.0.0.1', port: 0 }, () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Could not reserve an isolated entry-page test port.')))
        return
      }
      server.close((error) => {
        if (error) reject(error)
        else resolve(address.port)
      })
    })
  })
}

async function waitForEntrySummary(
  backend: IsolatedBackend,
  timeoutMilliseconds: number,
): Promise<EntrySummary> {
  const deadline = Date.now() + timeoutMilliseconds
  let lastError = 'server did not accept a request'
  while (Date.now() < deadline) {
    if (backend.spawnError !== null) {
      throw new Error(
        `Isolated entry backend failed to spawn: ${backend.spawnError.message}. Output: ${backend.output.join('')}`,
      )
    }
    if (backend.process.exitCode !== null) {
      throw new Error(
        `Isolated entry backend exited with code ${backend.process.exitCode}. Output: ${backend.output.join('')}`,
      )
    }
    try {
      const response = await fetch(`${backend.baseURL}/api/entry/summary`)
      if (response.ok) return await response.json() as EntrySummary
      lastError = `HTTP ${response.status}: ${await response.text()}`
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    await wait(100)
  }
  throw new Error(
    `Isolated entry backend did not become ready at ${backend.baseURL}: ${lastError}. Output: ${backend.output.join('')}`,
  )
}

async function startIsolatedBackend(): Promise<IsolatedBackend> {
  const port = await reserveLoopbackPort()
  const dataRoot = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'sd-image-sorter-entry-'))
  const output: string[] = []
  const child = spawn(backendPython, [backendMain, '--host', '127.0.0.1', '--port', String(port)], {
    cwd: repoRoot,
    env: {
      ...process.env,
      SD_IMAGE_SORTER_DATA_DIR: dataRoot,
      SD_IMAGE_SORTER_DB_PATH: path.join(dataRoot, 'images.db'),
      SD_IMAGE_SORTER_CONFIG_DIR: path.join(dataRoot, 'config'),
      SD_IMAGE_SORTER_STATE_DIR: path.join(dataRoot, 'state'),
      SD_IMAGE_SORTER_TMP_DIR: path.join(dataRoot, 'tmp'),
      SD_IMAGE_SORTER_UPDATE_DIR: path.join(dataRoot, 'update'),
      SD_IMAGE_SORTER_THUMBNAIL_DIR: path.join(dataRoot, 'thumbnails'),
      SD_IMAGE_SORTER_CACHE_DIR: path.join(dataRoot, 'cache'),
      SD_IMAGE_SORTER_DISABLE_ENV_FILES: '1',
      SD_IMAGE_SORTER_DISABLE_LEGACY_MODEL_COPY: '1',
      SD_IMAGE_SORTER_LOG_LEVEL: 'WARNING',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const backend: IsolatedBackend = {
    baseURL: `http://127.0.0.1:${port}`,
    dataRoot,
    port,
    process: child,
    spawnError: null,
    output,
  }
  child.once('error', (error) => {
    backend.spawnError = error
  })
  child.stdout.on('data', (chunk) => output.push(String(chunk)))
  child.stderr.on('data', (chunk) => output.push(String(chunk)))
  try {
    await waitForEntrySummary(backend, 30_000)
    return backend
  } catch (error) {
    const startError = error instanceof Error ? error : new Error(String(error))
    try {
      await stopIsolatedBackend(backend, 5_000)
    } catch (cleanupError) {
      const cleanupMessage = cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
      throw new Error(
        `Isolated entry backend startup failed: ${startError.message}; cleanup also failed: ${cleanupMessage}`,
      )
    }
    throw startError
  }
}

async function stopIsolatedBackend(
  backend: IsolatedBackend,
  terminationTimeoutMilliseconds: number,
): Promise<void> {
  let taskkillDiagnostic: string | null = null
  try {
    if (
      backend.process.exitCode === null
      && backend.process.signalCode === null
      && !(backend.spawnError !== null && backend.process.pid === undefined)
    ) {
      if (process.platform === 'win32' && backend.process.pid) {
        const taskkill = spawnSync('taskkill', ['/pid', String(backend.process.pid), '/T', '/F'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        })
        if (taskkill.error) {
          taskkillDiagnostic = `taskkill could not start: ${taskkill.error.message}`
        } else if (taskkill.status !== 0) {
          const output = `${taskkill.stdout || ''}${taskkill.stderr || ''}`.trim()
          taskkillDiagnostic = `taskkill exited with code ${String(taskkill.status)}${output ? `: ${output}` : ''}`
        }
      } else {
        backend.process.kill()
      }
      const stopped = await waitForProcessExit(backend.process, terminationTimeoutMilliseconds)
      if (!stopped) {
        if (process.platform === 'win32') {
          const detail = taskkillDiagnostic === null ? '' : ` ${taskkillDiagnostic}`
          throw new Error(`Isolated entry backend process tree on port ${backend.port} did not terminate.${detail}`)
        }
        backend.process.kill('SIGKILL')
        if (!await waitForProcessExit(backend.process, terminationTimeoutMilliseconds)) {
          throw new Error(`Isolated entry backend on port ${backend.port} did not terminate.`)
        }
      }
    }
    if (!await waitForLoopbackPortRelease(backend.port, terminationTimeoutMilliseconds)) {
      const detail = taskkillDiagnostic === null ? '' : ` ${taskkillDiagnostic}`
      throw new Error(
        `Isolated entry backend port ${backend.port} was not released after `
        + `${terminationTimeoutMilliseconds}ms.${detail}`,
      )
    }
  } catch (error) {
    throw error instanceof Error ? error : new Error(String(error))
  }
  try {
    await fsPromises.rm(backend.dataRoot, { recursive: true, force: true })
  } catch (error) {
    const cleanupError = error instanceof Error ? error : new Error(String(error))
    throw new Error(`Isolated entry backend cleanup failed for ${backend.dataRoot}: ${cleanupError.message}`)
  }
}

test('isolated backend cleanup preserves its data root when the port remains occupied', async () => {
  const dataRoot = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'sd-image-sorter-entry-cleanup-'))
  const server = net.createServer()
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    cwd: repoRoot,
    stdio: 'ignore',
  })
  try {
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve)
      child.once('error', reject)
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen({ host: '127.0.0.1', port: 0 }, resolve)
    })
    const address = server.address()
    if (!address || typeof address === 'string') {
      throw new Error('Could not determine the occupied cleanup-test port.')
    }
    const backend: IsolatedBackend = {
      baseURL: `http://127.0.0.1:${address.port}`,
      dataRoot,
      port: address.port,
      process: child,
      spawnError: null,
      output: [],
    }

    await expect(stopIsolatedBackend(backend, 100)).rejects.toThrow(
      `Isolated entry backend port ${address.port} was not released after 100ms.`,
    )
    expect(fs.existsSync(dataRoot)).toBe(true)
  } finally {
    if (server.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error)
          else resolve()
        })
      })
    }
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL')
      if (!await waitForProcessExit(child, 5_000)) {
        throw new Error('Cleanup-test child process did not terminate.')
      }
    }
    await fsPromises.rm(dataRoot, { recursive: true, force: true })
  }
})

/**
 * v4.0 Aurora shell — mission entry page (canvas #11a, Phase 2).
 *
 * The suite-wide storageState sets aurora-entry-skip=1 so every other spec
 * lands straight in the gallery; the opt-in tests here remove that key via an
 * init script BEFORE the app boots on each navigation.
 *
 * Covered behaviors:
 * - entry shows at launch by default and every mosaic tile is present;
 * - tiles navigate into the real views (missions are shortcuts, never cages);
 * - top-level ESC returns to the entry overlay without losing view state;
 * - the 跳过入口页 setting suppresses the entry at the next launch;
 * - the suite-default skip flag keeps the entry hidden (regression guard for
 *   the other 150 specs' boot expectations).
 */

test.describe.configure({ mode: 'serial' })

/**
 * Into the gallery of a library that has pictures, whichever spec ran before.
 * On an empty one the same button opens the import window, and that window
 * owns ESC.
 */
async function enterLibraryWithPictures(page: Page) {
  const summary = await (await page.request.get('/api/entry/summary')).json()
  await page.route('**/api/entry/summary**', (route) => route.fulfill({ json: { ...summary, library_total: 12 } }))
  await page.reload()
  await expect(page.locator('#entry-fn-gallery')).toHaveText('Enter library')
  await page.click('#entry-fn-gallery')
}

test.describe('Entry page (opted in)', () => {
  test.beforeEach(async ({ page }) => {
    // One-shot opt-in: clear the suite-wide skip flag on the FIRST load only
    // (sessionStorage survives same-tab navigations), so tests that write
    // their own preference and reload see it respected.
    await page.addInitScript(() => {
      if (!window.sessionStorage.getItem('entry-spec-booted')) {
        window.sessionStorage.setItem('entry-spec-booted', '1')
        window.localStorage.removeItem('aurora-entry-skip')
      }
    })
    await page.goto('/')
    await expect(page.locator('#entry-page')).toBeVisible()
  })

  test('shows the mission mosaic at launch', async ({ page }) => {
    await expect(page.locator('#entry-mission-lora')).toBeVisible()
    await expect(page.locator('#entry-mission-pixiv')).toBeVisible()
    await expect(page.locator('#entry-fn-gallery')).toBeVisible()
    // Owner 2026-07-07: 自由模式 removed (redundant with the Library tile);
    // 隐私处理 surfaced; 全部工具 became the function catalog; language +
    // update check live in the entry corner now.
    await expect(page.locator('#entry-free-mode')).toHaveCount(0)
    await expect(page.locator('#entry-fn-privacy')).toBeVisible()
    await expect(page.locator('#entry-all-tools')).toBeVisible()
    await expect(page.locator('#entry-lang-btn')).toBeVisible()
    await expect(page.locator('#entry-update-btn')).toBeVisible()
    // No saved manual-sort session in the e2e fixture DB → the continue slab
    // stays hidden and its mission tile stays visible.
    await expect(page.locator('#entry-anchor')).toBeHidden()
    await expect(page.locator('#entry-mission-organize')).toBeVisible()
    // Library tile carries the live total from /api/entry/summary.
    await expect(page.locator('#entry-count-gallery')).not.toHaveText('')
  })

  test('a function tile with no number keeps its title in line with its subtitle', async ({ page }) => {
    // No saved manual-sort session, so the Manual Sort count is empty. The
    // empty slot used to keep its flex gap and push the title ~10px right.
    const tile = page.locator('#entry-fn-sort')
    await expect(tile.locator('.fn-count')).toHaveText('')
    const titleBox = await tile.locator('.fn-title').boundingBox()
    const subBox = await tile.locator('.fn-sub').boundingBox()
    expect(titleBox).not.toBeNull()
    expect(subBox).not.toBeNull()
    expect(Math.abs(titleBox!.x - subBox!.x)).toBeLessThanOrEqual(1)
  })

  test('empty library stats settle at zero and all generators stay localized', async ({ page }) => {
    const backend = await startIsolatedBackend()
    const consoleProblems: string[] = []
    const requestProblems: string[] = []
    const pageProblems: string[] = []
    const summaryRequests: Request[] = []
    const summaryResponses: Response[] = []
    page.on('console', (message) => {
      if (
        ['warning', 'error'].includes(message.type())
        && message.location().url.startsWith(backend.baseURL)
      ) {
        consoleProblems.push(`${message.type()}: ${message.text()}`)
      }
    })
    page.on('pageerror', (error) => pageProblems.push(error.message))
    page.on('request', (request) => {
      if (!request.url().startsWith(backend.baseURL)) return
      if (new URL(request.url()).pathname === '/api/entry/summary') summaryRequests.push(request)
    })
    page.on('requestfailed', (request) => {
      if (isIntentionalAbort(request)) return
      if (request.url().startsWith(backend.baseURL)) {
        requestProblems.push(`${request.method()} ${request.url()}: ${request.failure()?.errorText || 'failed'}`)
      }
    })
    page.on('response', (response) => {
      if (!response.url().startsWith(backend.baseURL)) return
      const url = new URL(response.url())
      if (url.pathname === '/api/entry/summary') summaryResponses.push(response)
      if (response.status() >= 400) {
        requestProblems.push(`${response.request().method()} ${response.url()}: HTTP ${response.status()}`)
      }
    })

    try {
      await page.addInitScript(() => {
        window.localStorage.removeItem('aurora-entry-skip')
        window.localStorage.setItem('sd-image-sorter-lang', 'en')
      })
      await page.setViewportSize({ width: 1366, height: 768 })
      await page.goto(backend.baseURL, { waitUntil: 'domcontentloaded' })
      await expect.poll(() => summaryRequests.length).toBeGreaterThan(0)
      await expect.poll(() => summaryResponses.length).toBeGreaterThan(0)
      expect(summaryRequests).toHaveLength(1)
      expect(summaryResponses).toHaveLength(1)
      const summaryResponse = summaryResponses[0]
      expect(summaryResponse.status()).toBe(200)
      expect(await summaryResponse.json()).toMatchObject({
        library_total: 0,
        added_today: 0,
        unviewed: null,
        streak_days: 0,
        today_touched: 0,
      })
      await expect(page.locator('#entry-page')).toBeVisible()

      const statIds = [
        '#entry-stat-total',
        '#entry-stat-added',
        '#entry-stat-touched',
        '#entry-streak-num',
      ]
      for (const statId of statIds) {
        await expect(page.locator(statId)).toHaveText('0')
      }

      for (const viewport of [
        { width: 1366, height: 768 },
        { width: 1920, height: 1080 },
        { width: 2560, height: 1440 },
      ]) {
        await resizeAndSettleUiScale(page, viewport)
        const geometry = await page.locator('.identity-stats').evaluate((stats) => {
          const box = stats.getBoundingClientRect()
          return {
            horizontalOverflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
            insideViewport: box.left >= 0 && box.right <= window.innerWidth + 1
              && box.top >= 0 && box.bottom <= window.innerHeight + 1,
          }
        })
        expect(geometry).toEqual({ horizontalOverflow: 0, insideViewport: true })
      }

      // An empty library's main button says Import Images and opens the import
      // dialog in the gallery (walkthrough 2026-11-09); close it to read the page.
      await expect(page.locator('#entry-fn-gallery')).toHaveText('Import Images')
      await page.locator('#entry-fn-gallery').click()
      await expect(page.locator('#entry-page')).toBeHidden()
      await expect(page.locator('#scan-modal')).toHaveClass(/visible/)
      await page.keyboard.press('Escape')
      await expect(page.locator('#scan-modal')).not.toHaveClass(/visible/)
      // The Filters sidebar section starts collapsed (5aa2a55); open it so the
      // summary it holds can be read and measured.
      const filtersToggle = page.locator('.sidebar-section-toggle[aria-controls="sidebar-body-filters"]')
      if ((await filtersToggle.getAttribute('aria-expanded')) === 'false') {
        await filtersToggle.click()
      }
      await expect(filtersToggle).toHaveAttribute('aria-expanded', 'true')
      const generatorSummary = page.locator('#summary-generators')
      await expect(generatorSummary).toHaveText('All')
      expect(await page.evaluate(() => (window as any).FilterStore.DEFAULT_FILTER_GENERATORS.length)).toBe(14)

      await page.locator('#btn-language-toggle').click()
      await expect(generatorSummary).toHaveText('全部')
      await page.locator('#btn-language-toggle').click()
      await expect(generatorSummary).toHaveText('All')

      for (const viewport of [
        { width: 1366, height: 768 },
        { width: 1920, height: 1080 },
        { width: 2560, height: 1440 },
      ]) {
        await resizeAndSettleUiScale(page, viewport)
        const geometry = await generatorSummary.evaluate((summary) => {
          const box = summary.getBoundingClientRect()
          const row = summary.closest('.summary-row')?.getBoundingClientRect()
          return {
            horizontalOverflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
            visible: box.width > 0 && box.height > 0,
            insideRow: Boolean(row && box.left >= row.left - 1 && box.right <= row.right + 1),
          }
        })
        expect(geometry).toEqual({ horizontalOverflow: 0, visible: true, insideRow: true })
      }

      expect(consoleProblems).toEqual([])
      expect(pageProblems).toEqual([])
      expect(requestProblems).toEqual([])
    } finally {
      await stopIsolatedBackend(backend, 5_000)
    }
  })

  test('library tile enters the gallery view', async ({ page }) => {
    await page.click('#entry-fn-gallery')
    await expect(page.locator('#entry-page')).toBeHidden()
    await expect(page.locator('#view-gallery')).toBeVisible()
  })

  test('mission tile enters its host view and scopes the nav bar (LoRA → dataset)', async ({ page }) => {
    await page.click('#entry-mission-lora')
    await expect(page.locator('#entry-page')).toBeHidden()
    await expect(page.locator('#view-dataset')).toBeVisible()
    // Owner 2026-07-07: missions scope the top bar to their pipeline tabs.
    await expect(page.locator('#nav-mission-chip')).toBeVisible()
    await expect(page.locator('#nav-tab-dataset')).toBeVisible()
    await expect(page.locator('#nav-tab-reader')).toBeHidden()
    // The chip's ✕ restores the user's own tab set.
    await page.click('#nav-mission-exit')
    await expect(page.locator('#nav-mission-chip')).toBeHidden()
    await expect(page.locator('#nav-tab-reader')).toBeVisible()
  })

  test('Pixiv tile never skips censoring: a selection goes to Censor Edit, none stays in the Gallery', async ({ page }) => {
    // Nothing selected: land in the Gallery to pick, with a hint, and never
    // in the publish set.
    await page.click('#entry-mission-pixiv')
    await expect(page.locator('#entry-page')).toBeHidden()
    await expect(page.locator('#view-gallery')).toBeVisible()
    await expect(page.locator('#publish-set-modal.visible')).toHaveCount(0)
    await expect(page.locator('#toast-container .toast', { hasText: /Censor Edit|打码编辑/ }).first()).toBeVisible()

    // A selection is queued for Censor Edit, which is step 2 of the mission.
    await page.click('#nav-brand')
    await expect(page.locator('#entry-page')).toBeVisible()
    await page.evaluate(() => {
      const w = window as any
      w.__queuedForCensor = null
      w.addToCensorQueue = (payload: unknown) => {
        w.__queuedForCensor = payload
        w.App.switchView('censor')
      }
      w.setSelectionState({
        selectionMode: true,
        selectedIds: new Set([41, 42]),
        scope: 'visible',
        filterKey: null,
        selectionToken: null,
        selectionTotal: 0,
      })
    })
    await page.click('#entry-mission-pixiv')
    await expect.poll(() => page.evaluate(() => (window as any).__queuedForCensor)).toEqual([41, 42])
    await expect(page.locator('#view-censor')).toHaveClass(/active/)
    await expect(page.locator('#publish-set-modal.visible')).toHaveCount(0)
  })

  test('top-level ESC returns to the entry overlay', async ({ page }) => {
    await enterLibraryWithPictures(page)
    await expect(page.locator('#entry-page')).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(page.locator('#entry-page')).toBeVisible()
    // The app underneath stays mounted (overlay, not a view switch).
    await page.click('#entry-fn-gallery')
    await expect(page.locator('#view-gallery')).toBeVisible()
  })

  test('ESC with a modal open closes the modal, not the view', async ({ page }) => {
    await enterLibraryWithPictures(page)
    await page.click('#btn-scan')
    await expect(page.locator('#scan-modal')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('#entry-page')).toBeHidden()
  })

  test('ESC with a menu open closes the menu, not the view', async ({ page }) => {
    await enterLibraryWithPictures(page)
    await page.evaluate(() => (window as any).CollectionsUI.openAddToCollectionPicker([1]))
    const menu = page.locator('.collections-picker-menu')
    await expect(menu).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(page.locator('#entry-page')).toBeHidden()
    // With nothing open any more the next one leaves.
    await page.keyboard.press('Escape')
    await expect(page.locator('#entry-page')).toBeVisible()
  })

  test('cover display-mode switch persists and keeps the legacy flag in sync', async ({ page }) => {
    const switcher = page.locator('#entry-hero-mode-switch')
    await expect(switcher).toBeVisible()
    // Default mode is single (no stored preference in the fixture profile).
    await expect(switcher.locator('[data-mode="single"]')).toHaveClass(/active/)

    await switcher.locator('[data-mode="film"]').click()
    await expect(switcher.locator('[data-mode="film"]')).toHaveClass(/active/)
    expect(await page.evaluate(() => window.localStorage.getItem('aurora-entry-hero-mode'))).toBe('film')

    // "off" replaces the removed one-way 不想展示 link and keeps the legacy
    // flag in sync so the settings toggle agrees.
    await switcher.locator('[data-mode="off"]').click()
    await expect(switcher.locator('[data-mode="off"]')).toHaveClass(/active/)
    expect(await page.evaluate(() => window.localStorage.getItem('aurora-entry-hero-off'))).toBe('1')
  })

  // The local-processing note shares a row with the cover-mode switch. The
  // English note is wider than its column at every desktop width, and a
  // non-stretched grid item keeps its full text width, so it ran back over
  // the switch and the two blurred into one line.
  for (const lang of ['en', 'zh-CN'] as const) {
    for (const [width, height] of [[1280, 720], [1366, 768], [1920, 1080], [2560, 1440]] as const) {
      test(`the local-processing note never runs over the cover-mode switch (${lang}, ${width}x${height})`, async ({ page }) => {
        await resizeAndSettleUiScale(page, { width, height })
        await page.evaluate((code) => (window as any).I18n.setLang(code), lang)
        const switcher = page.locator('#entry-hero-mode-switch')
        const note = page.locator('.identity-hero-line .hero-local-note')
        await expect(switcher).toBeVisible()
        await expect(note).toBeVisible()

        const boxes = await page.evaluate(() => {
          const rect = (selector: string) => {
            const box = document.querySelector(selector)!.getBoundingClientRect()
            return { left: box.left, right: box.right, top: box.top, bottom: box.bottom }
          }
          return { switcher: rect('#entry-hero-mode-switch'), note: rect('.identity-hero-line .hero-local-note') }
        })
        const overlapX = Math.min(boxes.switcher.right, boxes.note.right) - Math.max(boxes.switcher.left, boxes.note.left)
        const overlapY = Math.min(boxes.switcher.bottom, boxes.note.bottom) - Math.max(boxes.switcher.top, boxes.note.top)
        expect(overlapX <= 0 || overlapY <= 0, `switch ${JSON.stringify(boxes.switcher)} vs note ${JSON.stringify(boxes.note)}`).toBe(true)
        expect(boxes.note.right).toBeLessThanOrEqual(width)
        expect(boxes.note.bottom).toBeLessThanOrEqual(height)
        // Wrapped, never clipped: the second half of the note is the privacy point.
        const clipped = await note.evaluate((el) => el.scrollWidth > el.clientWidth)
        expect(clipped).toBe(false)
        // Where there is room (1920 and up) the note stays on the switch's line
        // instead of breaking into two ragged lines beside empty space.
        if (width >= 1920) {
          const noteHeight = boxes.note.bottom - boxes.note.top
          const switchHeight = boxes.switcher.bottom - boxes.switcher.top
          expect(noteHeight, `note ${JSON.stringify(boxes.note)} vs switch ${JSON.stringify(boxes.switcher)}`).toBeLessThanOrEqual(switchHeight)
        }
      })
    }
  }

  test('model-center tile shows readiness and lands on the AI Models tab', async ({ page }) => {
    const tile = page.locator('#entry-fn-models')
    await expect(tile).toBeVisible()
    // Live ready/total count from /api/models/status.
    await expect(page.locator('#entry-count-models')).toHaveText(/\d+\/\d+/)
    await tile.click()
    // Owner 2026-07-07: deep-links to the Models tab of the combined
    // Settings & Models modal, not its default Settings tab — and the modal
    // title follows the active tab so the room matches the door.
    await expect(page.locator('[data-settings-tab="models"]')).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('#model-manager-title')).toHaveText(/Model Center|模型中心/)
  })

  test('all-features tile opens the function catalog', async ({ page }) => {
    await page.click('#entry-all-tools')
    await expect(page.locator('#entry-catalog-modal.visible')).toBeVisible()
    // Rows render for every group; 隐私处理 is finally discoverable here.
    await expect(page.locator('#entry-catalog-body .catalog-item').first()).toBeVisible()
    await page.click('#entry-catalog-close')
    await expect(page.locator('#entry-catalog-modal.visible')).toHaveCount(0)
  })

  test('privacy tile reaches the Reader obfuscation tool', async ({ page }) => {
    await page.click('#entry-fn-privacy')
    await expect(page.locator('#entry-page')).toBeHidden()
    await expect(page.locator('#view-reader')).toBeVisible()
    await expect(page.locator('#reader-tool-panel-obfuscation')).toBeVisible()
  })

  test('跳过入口页 setting suppresses the entry at next launch', async ({ page }) => {
    await page.click('#entry-settings-btn')
    const toggle = page.locator('#btn-settings-entry-toggle')
    await expect(toggle).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')

    // The toggle wrote aurora-entry-skip=1; drop the opt-in init script by
    // reloading — localStorage now carries the user's own preference.
    await page.goto('/')
    await expect(page.locator('#entry-page')).toBeHidden()
    await expect(page.locator('#view-gallery')).toBeVisible()
  })
})

test.describe('Entry page (suite default)', () => {
  test('stays hidden when the skip flag is set', async ({ page }) => {
    const entrySummaryRequests: Request[] = []
    const currentSortRequests: Request[] = []
    page.on('request', (request) => {
      const pathname = new URL(request.url()).pathname
      if (pathname === '/api/entry/summary') entrySummaryRequests.push(request)
      if (pathname === '/api/sort/current') currentSortRequests.push(request)
    })
    await page.goto('/')
    await expect(page.locator('#entry-page')).toBeHidden()
    await expect(page.locator('#view-gallery')).toBeVisible()
    expect(entrySummaryRequests).toEqual([])
    expect(currentSortRequests).toHaveLength(1)
  })
})
