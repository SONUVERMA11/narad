import { expect, test, type BrowserContext, type Page } from '@playwright/test'

type N = {
  peers(): { info: { id: string } }[]
  connections: Map<string, { state: string }>
  sendTextToMany(ids: string[], body: string): Promise<PromiseSettledResult<unknown>[]>
  disconnect(id: string): void
}

/**
 * Regression for two handshake stalls that used to cost a 30 s timeout a few percent of the time:
 *  - a hello dropped by the browser in the first instants of a data channel (now repeated until acknowledged);
 *  - a reconnect whose offer reached the other side while it still held the previous, dying connection
 *    (signals now carry an attempt id and a new attempt replaces the stale connection).
 * One device connects to two others 40 times in a row, tearing the connections down in between and
 * reconnecting without giving the other side time to notice.
 */
test('40 consecutive handshakes to two devices, with immediate reconnects, never stall', async ({ browser }) => {
  test.setTimeout(180_000)
  const ctxs: BrowserContext[] = []
  const pages: Page[] = []
  for (let i = 0; i < 3; i++) {
    const c = await browser.newContext()
    ctxs.push(c)
    const p = await c.newPage()
    await p.goto('./')
    pages.push(p)
  }
  const [a] = pages as [Page, Page, Page]
  for (const p of pages) await expect(p.getByTestId('peer-card')).toHaveCount(2, { timeout: 20_000 })

  const slow: string[] = []
  for (let iter = 0; iter < 40; iter++) {
    const res = await a.evaluate(async (iter) => {
      const n = (window as unknown as { __narad: N }).__narad
      const ids = n.peers().map((p) => p.info.id)
      const t0 = performance.now()
      const outcome = await Promise.race([
        n.sendTextToMany(ids, 'ping ' + iter).then((r) => r.map((x) => x.status).join(',')),
        new Promise<string>((r) => setTimeout(() => r('TIMEOUT'), 8000)),
      ])
      const ms = Math.round(performance.now() - t0)
      // Tear down from this side only. Every third round the next handshake starts at once, while the
      // other devices are still holding the old connection.
      for (const id of [...n.connections.keys()]) n.disconnect(id)
      return { outcome, ms, peers: ids.length }
    }, iter)
    expect(res.peers).toBe(2)
    if (res.outcome !== 'fulfilled,fulfilled') slow.push(`iter ${iter}: ${res.outcome} after ${res.ms} ms`)
    if (iter % 3) await a.waitForTimeout(iter % 3 === 1 ? 120 : 400)
  }
  expect(slow).toEqual([])
  await Promise.all(ctxs.map((x) => x.close()))
  await new Promise((r) => setTimeout(r, 400))
})
