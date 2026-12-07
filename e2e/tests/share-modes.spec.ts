import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * Live share and view once. A shares with a code in one of the two modes; B types the code and gets the items with
 * no prompt, viewable in the app, never saved by itself. Live: gone from B when A stops sharing. View once: gone
 * after one look, and A sees "Seen".
 */
async function twoDevices(browser: Browser): Promise<[Page, Page, () => Promise<void>]> {
  const ca = await browser.newContext()
  const cb = await browser.newContext({ acceptDownloads: true })
  const a = await ca.newPage()
  const b = await cb.newPage()
  await b.addInitScript(() => {
    // @ts-expect-error force the in-memory path deterministically
    delete window.showSaveFilePicker
  })
  await a.goto('./?sabha=0')
  await b.goto('./?sabha=0')
  return [a, b, async () => { await ca.close(); await cb.close(); await new Promise((r) => setTimeout(r, 400)) }]
}

// a 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

async function share(a: Page, mode: 'live' | 'once', items: { text?: string; file?: { name: string; mimeType: string; buffer: Buffer } }, allowDownload = false) {
  await a.getByTestId('open-share').click()
  if (items.text) await a.getByTestId('share-text').fill(items.text)
  if (items.file) await a.getByTestId('share-files').setInputFiles(items.file)
  await a.getByTestId(`share-mode-${mode}`).click()
  if (allowDownload) await a.getByTestId('share-allow-download').check()
  await a.getByTestId('share-start').click()
  return (await a.getByTestId('share-code').textContent())!.trim()
}

async function receive(b: Page, code: string) {
  await b.getByTestId('open-receive').click()
  await b.getByTestId('receive-input').fill(code)
  await b.getByTestId('receive-join').click()
}

test('live share: viewable while shared, no download, gone when the sender stops', async ({ browser }) => {
  const [a, b, done] = await twoDevices(browser)
  let downloads = 0
  b.on('download', () => downloads++)
  const code = await share(a, 'live', { file: { name: 'plan.png', mimeType: 'image/png', buffer: PNG } })
  await receive(b, code)

  // arrives with no prompt, marked live, viewable, not downloadable
  await expect(b.getByTestId('mode-badge')).toContainText('Live', { timeout: 30_000 })
  await expect(b.getByTestId('incoming')).toHaveCount(0)
  await expect(b.getByTestId('view-file')).toBeVisible({ timeout: 20_000 })
  await expect(b.getByTestId('live-download')).toHaveCount(0)
  await b.getByTestId('view-file').click()
  await expect(b.getByTestId('viewer')).toBeVisible()
  await expect(b.getByTestId('viewer-image')).toBeVisible()
  await expect(b.getByTestId('viewer-download')).toHaveCount(0)
  await b.getByTestId('viewer-close').click()
  // live items can be opened again while the share is on
  await b.getByTestId('view-file').click()
  await expect(b.getByTestId('viewer')).toBeVisible()

  // A stops sharing: B's viewer closes and the file is gone
  await a.getByTestId('share-stop').click()
  await expect(b.getByTestId('viewer')).toHaveCount(0, { timeout: 15_000 })
  await expect(b.getByTestId('wiped')).toHaveAttribute('data-reason', 'revoked')
  await expect(b.getByTestId('view-file')).toHaveCount(0)
  expect(downloads).toBe(0)
  await done()
})

test('live share with downloads allowed offers a download', async ({ browser }) => {
  const [a, b, done] = await twoDevices(browser)
  const code = await share(a, 'live', { file: { name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(20_000, 1) } }, true)
  await receive(b, code)
  await expect(b.getByTestId('live-download')).toBeVisible({ timeout: 30_000 })
  const download = b.waitForEvent('download')
  await b.getByTestId('live-download').click()
  expect((await download).suggestedFilename()).toBe('notes.pdf')
  await a.getByTestId('share-stop').click()
  await expect(b.getByTestId('wiped')).toBeVisible({ timeout: 15_000 })
  await done()
})

test('view once: opens one time, then it is deleted and the sender sees it was seen', async ({ browser }) => {
  const [a, b, done] = await twoDevices(browser)
  const code = await share(a, 'once', { text: 'the safe code is 4 9 1 7' })
  await receive(b, code)

  await expect(b.getByTestId('mode-badge')).toContainText('View once', { timeout: 30_000 })
  // text sent view-once never lands in the chat thread
  await expect(b.getByTestId('chat-message')).toHaveCount(0)
  await b.getByTestId('view-file').click()
  await expect(b.getByTestId('viewer-text')).toHaveText('the safe code is 4 9 1 7')
  await b.getByTestId('viewer-close').click()

  await expect(b.getByTestId('wiped')).toHaveAttribute('data-reason', 'viewed')
  await expect(b.getByTestId('view-file')).toHaveCount(0)
  await expect(a.getByTestId('share-seen')).toBeVisible({ timeout: 15_000 })
  await done()
})
