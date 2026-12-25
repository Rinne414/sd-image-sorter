import { expect, test } from '../fixtures/click-ledger'

/**
 * Privacy obfuscation queue (V3.5 #22).
 *
 * - Pressing Protect twice scrambled the first result a second time. Protect
 *   now always starts from the original file, so the second result equals
 *   the first; Restore undoes this queue's own Protect (twice is still one
 *   undo), else restores the file as loaded.
 * - The ZIP download set no UTF-8 flag, so Chinese file names showed up
 *   garbled in Windows Explorer; both headers now carry general purpose
 *   bit 11.
 */

test.describe.configure({ mode: 'serial' })

async function openApp(page: import('@playwright/test').Page) {
  await page.addInitScript(() => localStorage.setItem('sd-image-sorter-lang', 'en'))
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.dataset.appReady === '1'
    && Boolean((window as any).ImageObfuscator && (window as any).ObfuscateEngine))
}

test('protecting twice gives the same result as protecting once', async ({ page }) => {
  await openApp(page)

  const same = await page.evaluate(async () => {
    const obfuscator = (window as any).ImageObfuscator
    const canvas = document.createElement('canvas')
    canvas.width = 48
    canvas.height = 32
    const ctx = canvas.getContext('2d')!
    for (let x = 0; x < 48; x += 1) {
      ctx.fillStyle = `rgb(${x * 5}, ${(x * 11) % 255}, ${255 - x * 5})`
      ctx.fillRect(x, 0, 1, 32)
    }
    const blob: Blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'))
    const password = document.getElementById('obfuscate-password') as HTMLInputElement | null
    if (password) password.value = 'twice'
    const preserve = document.getElementById('obfuscate-preserve-metadata') as HTMLInputElement | null
    if (preserve) preserve.checked = false
    obfuscator._clearQueue()
    obfuscator._addFiles([new File([blob], 'twice.png', { type: 'image/png' })])

    const pixels = async (result: Blob) => {
      const bitmap = await createImageBitmap(result)
      const probe = document.createElement('canvas')
      probe.width = bitmap.width
      probe.height = bitmap.height
      const probeCtx = probe.getContext('2d')!
      probeCtx.drawImage(bitmap, 0, 0)
      return Array.from(probeCtx.getImageData(0, 0, bitmap.width, bitmap.height).data).join(',')
    }
    await obfuscator._processAll('encode')
    const first = await pixels(obfuscator._queue[0].resultBlob)
    await obfuscator._processAll('encode')
    const second = await pixels(obfuscator._queue[0].resultBlob)
    return { same: first === second, status: obfuscator._queue[0].status }
  })

  expect(same.status).toBe('done')
  expect(same.same).toBe(true)
})

test('the ZIP marks its file names as UTF-8', async ({ page }) => {
  await openApp(page)

  const flags = await page.evaluate(async () => {
    const zip: Blob = (window as any).ImageObfuscator._createZipBlob([
      { name: '混淆_图片.png', data: new Uint8Array([1, 2, 3]) },
    ])
    const bytes = new DataView(await zip.arrayBuffer())
    const nameLength = bytes.getUint16(26, true)
    const centralOffset = 30 + nameLength + 3
    return {
      local: bytes.getUint16(6, true),
      centralSignature: bytes.getUint32(centralOffset, true),
      central: bytes.getUint16(centralOffset + 8, true),
    }
  })

  expect(flags.centralSignature).toBe(0x02014b50)
  expect(flags.local & 0x0800).toBe(0x0800)
  expect(flags.central & 0x0800).toBe(0x0800)
})

test('restoring twice after protecting still gives back the original', async ({ page }) => {
  await openApp(page)

  const result = await page.evaluate(async () => {
    const obfuscator = (window as any).ImageObfuscator
    const canvas = document.createElement('canvas')
    canvas.width = 40
    canvas.height = 24
    const ctx = canvas.getContext('2d')!
    for (let y = 0; y < 24; y += 1) {
      ctx.fillStyle = `rgb(${y * 9}, 90, ${255 - y * 9})`
      ctx.fillRect(0, y, 40, 1)
    }
    const blob: Blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'))
    const password = document.getElementById('obfuscate-password') as HTMLInputElement | null
    if (password) password.value = 'round-trip'
    const preserve = document.getElementById('obfuscate-preserve-metadata') as HTMLInputElement | null
    if (preserve) preserve.checked = false
    obfuscator._clearQueue()
    obfuscator._addFiles([new File([blob], 'round.png', { type: 'image/png' })])

    const pixels = async (source: Blob) => {
      const bitmap = await createImageBitmap(source)
      const probe = document.createElement('canvas')
      probe.width = bitmap.width
      probe.height = bitmap.height
      const probeCtx = probe.getContext('2d')!
      probeCtx.drawImage(bitmap, 0, 0)
      return Array.from(probeCtx.getImageData(0, 0, bitmap.width, bitmap.height).data).join(',')
    }
    const original = await pixels(blob)
    await obfuscator._processAll('encode')
    await obfuscator._processAll('decode')
    const once = await pixels(obfuscator._queue[0].resultBlob)
    await obfuscator._processAll('decode')
    const twice = await pixels(obfuscator._queue[0].resultBlob)
    return { onceMatches: once === original, twiceMatches: twice === original }
  })

  expect(result).toEqual({ onceMatches: true, twiceMatches: true })
})

/** A picture with large shapes, scrambled with one password and restored with another; what the row says then. */
async function restoreWith(page: import('@playwright/test').Page, passwords: [string, string]) {
  return page.evaluate(async ([first, second]) => {
    const obfuscator = (window as any).ImageObfuscator
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 240
    const ctx = canvas.getContext('2d')!
    for (let n = 0; n < 12; n += 1) {
      ctx.fillStyle = `hsl(${n * 30}, 60%, ${30 + n * 4}%)`
      ctx.beginPath()
      ctx.arc((n % 4) * 90 + 30, Math.floor(n / 4) * 80 + 40, 60, 0, 7)
      ctx.fill()
    }
    const blob: Blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'))
    const engine = (window as any).ObfuscateEngine
    const sent = await engine.encode(blob, first, { compatMode: 'big_tomato' })
    obfuscator._clearQueue()
    obfuscator._addFiles([new File([sent.blob], 'sent.png', { type: 'image/png' })])
    ;(document.getElementById('obfuscate-password') as HTMLInputElement).value = second
    await obfuscator._processAll('decode')
    return document.querySelector('#obfuscate-queue .obfuscate-item-status')!.textContent
  }, passwords)
}

test('restoring with a wrong password says that the picture still looks scrambled', async ({ page }) => {
  await openApp(page)

  expect(await restoreWith(page, ['0512', '0512'])).toContain('Restored')
  expect(await restoreWith(page, ['0512', ''])).toContain('Still looks scrambled')
  expect(await restoreWith(page, ['', '0923'])).toContain('Still looks scrambled')
  expect(await restoreWith(page, ['', ''])).toContain('Restored')
})

test('restoring a picture that was never scrambled says so, not that the password is wrong', async ({ page }) => {
  await openApp(page)
  const says = await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 192 })
    const paint = canvas.getContext('2d')!
    const sky = paint.createLinearGradient(0, 0, 256, 192)
    sky.addColorStop(0, '#204060')
    sky.addColorStop(1, '#f0d0a0')
    paint.fillStyle = sky
    paint.fillRect(0, 0, 256, 192)
    const blob: Blob = await new Promise((done) => canvas.toBlob((made) => done(made!), 'image/png'))
    const queue = (window as any).ImageObfuscator
    queue._addFiles([new File([blob], 'plain.png', { type: 'image/png' })])
    await queue._processAll('decode')
    return document.querySelector('#obfuscate-queue .obfuscate-item-status')!.textContent
  })
  expect(says).toContain('was not scrambled here')
  await expect(page.locator('#toast-container .toast').last()).toContainText('Not scrambled here in the first place: 1 of 1.')
})

test('a password that does nothing is said where it is typed', async ({ page }) => {
  await openApp(page)
  await page.evaluate(() => (window as any).App.switchView('reader'))
  await page.evaluate(() => document.getElementById('reader-tool-tab-obfuscation')!.click())
  const field = page.locator('#obfuscate-password')
  const says = page.locator('#obfuscate-password-says')
  await expect(says).toBeHidden()

  await field.fill('pass123')
  await expect(says).toContainText('works like no password')
  await field.fill('12ab')
  await expect(says).toContainText('Only digits among the first 4 characters count')
  await field.fill('0512')
  await expect(says).toBeHidden()

  await field.fill('hello')
  await expect(says).toBeVisible()
  await page.locator('#obfuscate-compat-mode').selectOption('small_tomato')
  await expect(says).toBeHidden()
})

test('an emptied queue offers no download', async ({ page }) => {
  await openApp(page)
  await restoreWith(page, ['', ''])
  const bar = page.locator('#obfuscate-batch-bar')
  await expect(bar).toHaveCSS('display', 'flex')
  await page.evaluate(() => (window as any).ImageObfuscator._clearQueue())
  await expect(bar).toHaveCSS('display', 'none')
})

test('a picture scrambled twice and restored once still looks scrambled', async ({ page }) => {
  await openApp(page)
  const says = await page.evaluate(async () => {
    const engine = (window as any).ObfuscateEngine
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 240
    const ctx = canvas.getContext('2d')!
    const colours = ctx.createLinearGradient(0, 0, 320, 240)
    for (let n = 0; n <= 8; n += 1) colours.addColorStop(n / 8, `hsl(${n * 70}, 60%, ${20 + (n % 4) * 20}%)`)
    ctx.fillStyle = colours
    ctx.fillRect(0, 0, 320, 240)
    const picture: Blob = await new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'))
    // The last two digits make the picture 3 pixels wider and 4 higher.
    const once = await engine.encode(picture, '1234', {})
    const twice = await engine.encode(once.blob, '', {})
    const halfway = await engine.decode(twice.blob, '', {})
    const whole = await engine.decode(halfway.blob, '1234', {})
    return { width: once.width, halfway: halfway.isStillScrambled, whole: whole.isStillScrambled }
  })

  expect(says).toEqual({ width: 323, halfway: true, whole: false })
})

test('a restored picture of grain, dots or hatching is not taken for a scrambled one', async ({ page }) => {
  await openApp(page)
  const says = await page.evaluate(() => {
    const { __internals: engine, parsePassword } = (window as any).ObfuscateEngine
    let seed = 7
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    const [width, height] = [300, 220]
    const kinds: Record<string, (x: number, y: number) => number> = {
      grain: (x) => 60 + x / 5 + random() * 60,
      dots: (x, y) => (x < 150 && Math.hypot((x % 7) - 3, (y % 7) - 3) < 2 ? 40 : 235),
      hatching: (x, y) => ((x + y * 2) % 7 < 2 ? 30 : 245),
      ink: (x, y) => (Math.abs(Math.sin(x / 31 + y / 77)) < 0.08 || Math.abs(Math.sin(x / 57 - y / 23)) < 0.06 ? 10 : 250),
      shapes: (x, y) => (Math.floor(x / 60) + Math.floor(y / 50)) * 25,
    }
    const restored = (data: Uint8ClampedArray, password: string) => (
      engine.isStillScrambled({ data: engine.decryptPixels(data, width, height, parsePassword(password)), width, height })
    )
    return Object.fromEntries(Object.entries(kinds).map(([name, value]) => {
      const data = new Uint8ClampedArray(width * height * 4)
      for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.fill(value(x, y), (y * width + x) * 4, (y * width + x) * 4 + 4)
      const sent = engine.encryptPixels(data, width, height, parsePassword('12'))
      return [name, [restored(sent, '12'), restored(sent, '13')]]
    }))
  })

  for (const [name, [right]] of Object.entries(says)) expect(right, name).toBe(false)
  expect(says.ink![1]).toBe(true)
  expect(says.shapes![1]).toBe(true)
})
