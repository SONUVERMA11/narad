import { expect, test, type BrowserContext } from '@playwright/test'

/** Two devices on the shared loopback network. */
async function pair(browser: import('@playwright/test').Browser) {
  const contexts: BrowserContext[] = [await browser.newContext(), await browser.newContext()]
  const [a, b] = [await contexts[0]!.newPage(), await contexts[1]!.newPage()]
  await a.goto('./')
  await b.goto('./')
  await expect(a.getByTestId('peer-card')).toHaveCount(1, { timeout: 15_000 })
  await expect(b.getByTestId('peer-card')).toHaveCount(1, { timeout: 15_000 })
  return { a, b, close: async () => (await Promise.all(contexts.map((c) => c.close())), await new Promise((r) => setTimeout(r, 500))) }
}

test('chat shows sending → delivered, and a refreshed device never vanishes and keeps its thread', async ({ browser }) => {
  const { a, b, close } = await pair(browser)
  await a.getByTestId('peer-card').click()
  await a.getByTestId('composer').fill('before refresh')
  await a.getByTestId('send').click()
  await expect(a.locator('[data-testid=chat-status][data-status=delivered]')).toHaveCount(1, { timeout: 15_000 })
  const name = await a.getByTestId('peer-card').getAttribute('data-peer-name')

  // B refreshes; A samples its device list the whole time
  let fewest = Infinity
  const sampler = setInterval(() => void a.getByTestId('peer-card').count().then((n) => (fewest = Math.min(fewest, n)), () => {}), 100)
  const reloading = b.reload()
  await a.waitForTimeout(150)
  await a.getByTestId('composer').fill('sent during the refresh')
  await a.getByTestId('send').click()
  await reloading
  await expect(b.getByTestId('peer-card')).toHaveCount(1, { timeout: 15_000 })
  await a.waitForTimeout(1500)
  clearInterval(sampler)
  expect(fewest).toBe(1)
  await expect(a.getByTestId('peer-card')).toHaveAttribute('data-peer-name', name!) // the same device, not a new one

  // the message written while B was away arrives, both are confirmed, and A's thread is still the same one
  await b.getByTestId('peer-card').click()
  await expect(b.getByText('sent during the refresh')).toBeVisible({ timeout: 30_000 })
  await expect(a.locator('[data-testid=chat-status][data-status=delivered]')).toHaveCount(2, { timeout: 15_000 })
  await expect(a.getByText('before refresh')).toBeVisible()
  await close()
})

test('a device that really leaves disappears within a few seconds', async ({ browser }) => {
  const { a, b, close } = await pair(browser)
  await b.context().close()
  await expect(a.getByTestId('peer-card')).toHaveCount(0, { timeout: 10_000 })
  await close().catch(() => {})
})
