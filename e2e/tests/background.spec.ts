import { expect, test, type Page } from '@playwright/test'

/**
 * Background guards (phones): while a code is open or a transfer is moving, Narad holds a Web Lock and plays an
 * inaudible loop so the phone keeps it running when another app is opened; all of it stops when nothing needs it.
 * `?phone` makes desktop Chromium act as a phone for this.
 */
type Guards = { media: boolean; webAudio: boolean; lock: boolean }
const guards = (p: Page) => p.evaluate(() => (window as unknown as { __keepAlive: { guards: () => Guards } }).__keepAlive.guards())

test('a code that is open keeps the page awake, and it all stops with the share', async ({ browser }) => {
  const ctx = await browser.newContext()
  const a = await ctx.newPage()
  await a.goto('./?sabha=0&phone')
  await a.waitForFunction(() => '__keepAlive' in window)
  expect(await guards(a)).toEqual({ media: false, webAudio: false, lock: false })

  await a.getByTestId('open-share').click() // the tap that unlocks sound
  await a.getByTestId('share-text').fill('hello')
  await a.getByTestId('share-start').click()
  await expect(a.getByTestId('share-code')).toBeVisible()
  await expect.poll(async () => { const g = await guards(a); return g.lock && (g.media || g.webAudio) }, { timeout: 10_000 }).toBe(true)

  // The OS or another app pauses the sound: it comes back on its own while still needed.
  const usesMedia = (await guards(a)).media
  if (usesMedia) {
    await a.evaluate(() => (window as unknown as { __keepAlive: { element: () => HTMLAudioElement | undefined } }).__keepAlive.element()?.pause())
    expect((await guards(a)).media).toBe(false)
    await expect.poll(async () => (await guards(a)).media, { timeout: 10_000 }).toBe(true)
  }

  await a.getByTestId('share-stop').click()
  await expect.poll(() => guards(a), { timeout: 10_000 }).toEqual({ media: false, webAudio: false, lock: false })
  await ctx.close()
})

test('a live share survives the sender stepping away briefly, and ends when it is gone for good', async ({ browser }) => {
  const ca = await browser.newContext()
  const cb = await browser.newContext()
  const a = await ca.newPage()
  const b = await cb.newPage()
  await a.goto('./?sabha=0')
  await b.goto('./?sabha=0&liveGrace=4000')
  await a.getByTestId('open-share').click()
  await a.getByTestId('share-text').fill('only while I share')
  await a.getByTestId('share-mode-live').click()
  await a.getByTestId('share-start').click()
  const code = (await a.getByTestId('share-code').textContent())!.trim()
  await b.getByTestId('open-receive').click()
  await b.getByTestId('receive-input').fill(code)
  await b.getByTestId('receive-join').click()
  await expect(b.getByTestId('view-file')).toBeVisible({ timeout: 30_000 })

  // The sender's page goes away (phone killed it, tab closed) without pressing stop.
  await ca.close()
  // Not deleted at once: it may be a phone that is coming straight back.
  await b.waitForTimeout(1500)
  await expect(b.getByTestId('view-file')).toBeVisible()
  // Gone for good (the sender's 9 s leave grace, then the live grace): deleted, bytes dropped.
  const held = () =>
    b.evaluate(() => {
      const s = (window as unknown as { __naradStore: { getState: () => { received: Record<string, { wiped?: string; blob?: Blob }[]> } } }).__naradStore.getState()
      return Object.values(s.received).flat().map((f) => `${f.wiped ?? 'kept'}:${f.blob ? 'bytes' : 'none'}`)
    })
  expect(await held()).toEqual(['kept:bytes'])
  await expect.poll(held, { timeout: 40_000 }).toEqual(['ended:none'])
  await cb.close()
})
