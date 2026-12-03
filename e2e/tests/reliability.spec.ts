import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { createHash, randomBytes } from 'node:crypto'

type B = Parameters<Parameters<typeof test>[2]>[0]['browser']

/** Two devices on the same (loopback) network. `bUrl` lets the receiver opt into a mode via query string. */
async function nearby(browser: B, bUrl = './', init?: (a: Page, b: Page) => Promise<void>): Promise<[Page, Page, BrowserContext[]]> {
  const ctxs = [await browser.newContext(), await browser.newContext()]
  const a = await ctxs[0]!.newPage()
  const b = await ctxs[1]!.newPage()
  await b.addInitScript(() => {
    // @ts-expect-error no save picker: behave like Safari / Firefox / most phones
    delete window.showSaveFilePicker
  })
  await init?.(a, b)
  await a.goto('./')
  await b.goto(bUrl)
  await expect(a.getByTestId('peer-card')).toHaveCount(1, { timeout: 15_000 })
  await expect(b.getByTestId('peer-card')).toHaveCount(1, { timeout: 15_000 })
  return [a, b, ctxs]
}
const closeAll = async (ctxs: BrowserContext[]) => {
  await Promise.all(ctxs.map((c) => c.close()))
  await new Promise((r) => setTimeout(r, 400))
}

test('without a save picker, files stream to the private disk area (not RAM) and download intact; screen stays awake meanwhile', async ({ browser }) => {
  const [a, b, ctxs] = await nearby(browser, './?opfs=1', async (a) => {
    await a.addInitScript(() => {
      const w = window as unknown as { __wl: { req: number; rel: number } }
      w.__wl = { req: 0, rel: 0 }
      Object.defineProperty(navigator, 'wakeLock', {
        configurable: true,
        value: {
          request: async () => {
            w.__wl.req++
            return { release: async () => void w.__wl.rel++, addEventListener() {} }
          },
        },
      })
    })
  })
  const bytes = randomBytes(6 * 1024 * 1024)
  const sha = createHash('sha256').update(bytes).digest('hex')
  await a.getByTestId('peer-card').click()
  await a.getByTestId('file-input').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: bytes })
  await expect(b.getByTestId('incoming')).toBeVisible({ timeout: 20_000 })
  const download = b.waitForEvent('download', { timeout: 60_000 })
  await b.getByTestId('accept').click()
  const dl = await download
  expect(dl.suggestedFilename()).toBe('clip.mp4')
  const hash = createHash('sha256')
  for await (const chunk of await dl.createReadStream()) hash.update(chunk as Buffer)
  expect(hash.digest('hex')).toBe(sha)

  // receiver wrote through OPFS, and the temp file really exists on disk
  await b.getByTestId('peer-card').click()
  await expect(b.getByTestId('transfer').first()).toHaveAttribute('data-sink', 'opfs')
  const entries = await b.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('narad-incoming')
    const out: { name: string; size: number }[] = []
    // @ts-expect-error async iterator
    for await (const [name, h] of dir.entries()) out.push({ name, size: (await h.getFile()).size })
    return out
  })
  expect(entries.length).toBe(1)
  expect(entries[0]!.size).toBe(bytes.length)

  // the sender only reports "done" after the receiver's receipt, and held a wake lock while sending
  await expect(a.getByTestId('transfer').first()).toHaveAttribute('data-status', 'done', { timeout: 20_000 })
  const wl = await a.evaluate(() => (window as unknown as { __wl: { req: number; rel: number } }).__wl)
  expect(wl.req).toBeGreaterThanOrEqual(1)
  await expect.poll(() => a.evaluate(() => (window as unknown as { __wl: { rel: number } }).__wl.rel)).toBeGreaterThanOrEqual(1)
  await closeAll(ctxs)
})

test('tray: drop or paste first, choose the destination after', async ({ browser }) => {
  const [a, b, ctxs] = await nearby(browser)
  // drop a file on the page with no device open → it waits in the tray
  await a.evaluate(() => {
    const dt = new DataTransfer()
    dt.items.add(new File(['hello from the tray'], 'note.txt', { type: 'text/plain' }))
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  })
  await expect(a.getByTestId('tray')).toContainText('1 file ready')
  // tapping a device sends what is staged
  await a.getByTestId('peer-card').click()
  await expect(a.getByTestId('tray')).toHaveCount(0)
  await expect(b.getByTestId('incoming')).toBeVisible({ timeout: 20_000 })
  const download = b.waitForEvent('download', { timeout: 30_000 })
  await b.getByTestId('accept').click()
  expect((await download).suggestedFilename()).toBe('note.txt')

  await closeAll(ctxs)
})

test('pasted text is staged and travels with a share code; an empty code just connects the two devices', async ({ browser }) => {
  const ca = await browser.newContext()
  const cb = await browser.newContext()
  const a = await ca.newPage()
  const b = await cb.newPage()
  await a.goto('./?sabha=0')
  await b.goto('./?sabha=0')
  await expect(a.getByTestId('peer-card')).toHaveCount(0)

  await a.evaluate(() => {
    const dt = new DataTransfer()
    dt.setData('text/plain', 'wifi: guest / pass: 12345678')
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
  await expect(a.getByTestId('tray')).toContainText('Text ready')
  await a.getByTestId('tray-code').click()
  await expect(a.getByTestId('share-text')).toHaveValue('wifi: guest / pass: 12345678')
  await a.getByTestId('share-start').click()
  const code = (await a.getByTestId('share-code').textContent())!.trim()
  await b.goto(`./?sabha=0#code=${code}`)
  await expect(b.getByTestId('chat-message').first()).toHaveText('wifi: guest / pass: 12345678', { timeout: 30_000 })
  await a.getByTestId('share-stop').click()
  await a.keyboard.press('Escape')

  // "connect only": B asks for files by showing an empty code; A enters it and sends
  await b.getByTestId('open-share').click()
  await b.getByTestId('share-start').click()
  const code2 = (await b.getByTestId('share-code').textContent())!.trim()
  expect(code2).toMatch(/^\d{6}$/)
  expect(code2).not.toBe(code)
  await a.getByTestId('open-receive').click()
  await a.getByTestId('receive-input').fill(code2)
  await a.getByTestId('receive-join').click()
  await expect(a.getByTestId('peer-panel')).toBeVisible({ timeout: 30_000 })
  await a.getByTestId('composer').fill('here is what you asked for')
  await a.getByTestId('send').click()
  await b.keyboard.press('Escape')
  await b.getByTestId('peer-card').first().click()
  await expect(b.getByTestId('chat-message').last()).toHaveText('here is what you asked for', { timeout: 20_000 })
  await ca.close()
  await cb.close()
  await new Promise((r) => setTimeout(r, 400))
})

test('network tag explains discovery: same network → same tag', async ({ browser }) => {
  const ca = await browser.newContext()
  const a = await ca.newPage()
  await a.goto('./')
  await expect(a.getByTestId('network-tag')).toContainText(/[0-9A-F]{4}/, { timeout: 15_000 })
  const tagA = await a.evaluate(() => (window as unknown as { __narad: { networkTag(): string } }).__narad.networkTag())
  const cb = await browser.newContext()
  const b = await cb.newPage()
  await b.goto('./')
  await expect(b.getByTestId('peer-card')).toHaveCount(1, { timeout: 15_000 })
  const tagB = await b.evaluate(() => (window as unknown as { __narad: { networkTag(): string } }).__narad.networkTag())
  expect(tagB).toBe(tagA)
  await ca.close()
  await cb.close()
  await new Promise((r) => setTimeout(r, 400))
})

test('share sheet hand-off: files posted to /share-target are staged when the app opens', async ({ browser }) => {
  const ctx = await browser.newContext()
  const a = await ctx.newPage()
  await a.goto('./?sabha=0')
  await a.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 30_000 })
  // Posted the way the OS share sheet does it: to share-target under the app's own path, wherever the app is served.
  const landed = await a.evaluate(async () => {
    const fd = new FormData()
    fd.append('files', new File(['from the gallery'], 'IMG_0042.txt', { type: 'text/plain' }))
    fd.append('text', 'holiday pics')
    return (await fetch('share-target', { method: 'POST', body: fd })).url
  })
  // The service worker sends the browser back into the app (not to the host root), flagged to pick the items up.
  expect(landed).toBe(new URL('./?share-target=1', a.url()).href)
  await a.goto('./?sabha=0&share-target=1')
  await expect(a.getByTestId('tray')).toContainText('1 file + text ready', { timeout: 15_000 })
  await a.getByTestId('tray-code').click()
  await expect(a.getByTestId('share-list')).toContainText('IMG_0042.txt')
  await expect(a.getByTestId('share-text')).toHaveValue('holiday pics')
  expect(new URL(a.url()).searchParams.has('share-target')).toBe(false)
  await ctx.close()
})
