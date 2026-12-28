import type { APIRequestContext, Page } from '@playwright/test'

import { expect } from './click-ledger'
import { cleanupImages, dbPath, runBackendScript, seedImages } from './seed-images'

/**
 * A library of its own whose pictures are told apart by their tags and by what
 * their prompts say, and the Gallery's search by everyday words on it
 * (gallery-closest*.spec.ts).
 */
export interface WordLibrary {
  id: string
  prefix: string
  dir: string
}

interface WordLibrarySpec {
  name: string
  prefix: string
  dir: string
  count: number
  /** Tag -> the numbers of the pictures that have it. Every prompt says "1girl", "smile" and "frame <number>". */
  tags: Record<string, number[]>
  /** What stands in the prompts besides that -> the numbers of the pictures. */
  prompts?: Record<string, number[]>
  /** The first this many are from NovelAI, the others from ComfyUI. */
  fromNovelAI?: number
}

export const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index)

export async function makeWordLibrary(request: APIRequestContext, spec: WordLibrarySpec): Promise<WordLibrary> {
  const made = await request.post('/api/libraries', { data: { name: spec.name } })
  expect(made.ok()).toBe(true)
  const id: string = (await made.json()).library.id
  seedImages({ prefix: spec.prefix, token: `${spec.prefix}token`, count: spec.count, dir: spec.dir, library: id })
  runBackendScript(`
import json, sqlite3
tags = json.loads(${JSON.stringify(JSON.stringify(spec.tags))})
prompts = json.loads(${JSON.stringify(JSON.stringify(spec.prompts ?? {}))})
with sqlite3.connect(${JSON.stringify(dbPath)}) as conn:
    rows = conn.execute("SELECT id, filename FROM images WHERE library_id = ?", (${JSON.stringify(id)},)).fetchall()
    for image_id, filename in rows:
        n = int(filename[len(${JSON.stringify(spec.prefix)}):-4])
        conn.executemany("INSERT INTO tags (image_id, tag, confidence) VALUES (?, ?, 0.9)", [(image_id, tag) for tag, has in tags.items() if n in has])
        conn.execute("INSERT OR IGNORE INTO image_prompt_tokens (image_id, token) VALUES (?, ?)", (image_id, f"frame {n}"))
        for said in (words for words, has in prompts.items() if n in has):
            conn.execute("UPDATE images SET prompt = prompt || ', ' || ? WHERE id = ?", (said, image_id))
            conn.executemany("INSERT OR IGNORE INTO image_prompt_tokens (image_id, token) VALUES (?, ?)", [(image_id, word.strip()) for word in said.split(",")])
        conn.execute("UPDATE images SET generator = ? WHERE id = ?", ("nai" if n < ${spec.fromNovelAI ?? spec.count} else "comfyui", image_id))
    conn.commit()
print("ok")
`)
  // A server that was just started loads its word lists for some seconds. People have clicked into the
  // search field and typed by then; a test searches at once.
  expect((await request.get('/api/tags/words')).ok()).toBe(true)
  return { id, prefix: spec.prefix, dir: spec.dir }
}

export async function removeWordLibrary(request: APIRequestContext, library: WordLibrary | undefined): Promise<void> {
  if (!library) return
  cleanupImages(library.prefix, [library.dir])
  await request.delete(`/api/libraries/${encodeURIComponent(library.id)}`)
}

/** The Gallery with that library. What the page saved for itself stays through a reload. */
export async function openWordLibrary(page: Page, library: WordLibrary, lang: 'en' | 'zh-CN' = 'en'): Promise<void> {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(({ lang, id }) => {
    localStorage.setItem('aurora-entry-skip', '1')
    localStorage.setItem('sd-image-sorter-lang', lang)
    localStorage.setItem('sd-library-workspace-v1', JSON.stringify({ v: 2, currentId: id }))
  }, { lang, id: library.id })
  await page.goto('/')
  await expect(page.locator('#gallery-grid .gallery-item').first()).toBeVisible()
}

export async function searchFor(page: Page, words: string): Promise<void> {
  await page.locator('#gallery-search-input').fill(words)
  await page.locator('#gallery-search-input').press('Enter')
}

export const closestTitle = (page: Page) => page.locator('#gallery-closest-title')
export const closestReading = (page: Page) => page.locator('#gallery-closest-reading')
export const closestCards = (page: Page) => page.locator('#gallery-closest .gallery-item')
export const closestFiles = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as any).GalleryClosest.pictures().map((p: { filename: string }) => p.filename))
export const selectedIds = (page: Page): Promise<number[]> =>
  page.evaluate(() => [...(window as any).App.AppState.selectedIds].map(Number))
export const isSelecting = (page: Page): Promise<boolean> =>
  page.evaluate(() => (window as any).App.AppState.selectionMode)
