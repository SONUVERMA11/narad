import { chromium, expect, test as base, type BrowserContext, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The extension under test: the dev build by default, or any unpacked folder (E2E_EXTENSION_DIR, e.g. the release pack). */
const EXT = process.env.E2E_EXTENSION_DIR ? resolve(process.env.E2E_EXTENSION_DIR) : resolve(fileURLToPath(new URL('.', import.meta.url)), '../../apps/extension/dist')

/** Chromium with the built extension loaded; its offscreen engine joins the loopback sabha like any other device. */
const test = base.extend<{ ext: BrowserContext; extensionId: string }>({
  ext: async ({}, use) => {
    const ctx = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
      permissions: ['clipboard-read', 'clipboard-write'],
    })
    await use(ctx)
    await ctx.close()
    await new Promise((r) => setTimeout(r, 500))
  },
  extensionId: async ({ ext }, use) => {
    let [sw] = ext.serviceWorkers()
    if (!sw) sw = await ext.waitForEvent('serviceworker')
    await use(sw.url().split('/')[2]!)
  },
})

test('extension popup sends the current page link to a nearby web-app device', async ({ ext, extensionId }) => {
  const web: Page = await ext.newPage()
  await web.goto('./')
  // the extension's offscreen engine shows up as a device
  await expect(web.getByTestId('peer-card')).toHaveCount(1, { timeout: 20_000 })
  await expect(web.getByTestId('peer-card')).toContainText('Chrome')

  const popup = await ext.newPage()
  await popup.goto(`chrome-extension://${extensionId}/popup.html`)
  await expect(popup.getByText('Devices (1)')).toBeVisible({ timeout: 20_000 })
  // make the web page the "active tab" the popup will share
  await web.bringToFront()
  await popup.bringToFront()
  await popup.getByRole('button', { name: /Page/ }).click()
  await expect(popup.getByText('Sent ✓')).toBeVisible({ timeout: 20_000 })

  await web.bringToFront()
  await web.getByTestId('peer-card').click()
  await expect(web.getByTestId('chat-message').first()).toContainText('http', { timeout: 20_000 })
})

test('web app → extension: text lands in the popup inbox', async ({ ext, extensionId }) => {
  const web = await ext.newPage()
  await web.goto('./')
  await expect(web.getByTestId('peer-card')).toHaveCount(1, { timeout: 20_000 })
  await web.getByTestId('peer-card').click()
  await web.getByTestId('composer').fill('hello extension')
  await web.getByTestId('send').click()
  const popup = await ext.newPage()
  await popup.goto(`chrome-extension://${extensionId}/popup.html`)
  await popup.getByRole('button', { name: /Inbox/ }).click()
  await expect(popup.getByText('hello extension')).toBeVisible({ timeout: 20_000 })
})

test('extension: a code from the popup reaches a device that is not nearby, and a typed code receives', async ({ ext, extensionId }) => {
  // ?sabha=0 keeps the web app out of same-network discovery, so the code is the only way to meet
  const web = await ext.newPage()
  await web.goto('./?sabha=0')
  await expect(web.getByTestId('peer-card')).toHaveCount(0)

  const popup = await ext.newPage()
  await popup.goto(`chrome-extension://${extensionId}/popup.html`)
  await popup.getByRole('button', { name: 'Code and pairing' }).click()
  await expect(popup.getByTestId('server-url')).toHaveValue(/^ws:\/\//, { timeout: 20_000 })

  // extension → web: a code for "this page"
  await web.bringToFront()
  await popup.bringToFront()
  await popup.getByTestId('code-card').getByRole('button', { name: /Page/ }).click()
  const code = (await popup.getByTestId('share-code').textContent())!.replace(/\D/g, '')
  expect(code).toMatch(/^\d{6}$/)
  await web.bringToFront()
  await web.getByTestId('open-receive').click()
  await web.getByTestId('receive-input').fill(code)
  await web.getByTestId('receive-join').click()
  await expect(web.getByTestId('chat-message').first()).toContainText('http', { timeout: 30_000 })
  await popup.bringToFront()
  await expect(popup.getByTestId('code-card')).toContainText('Delivered to 1', { timeout: 15_000 })
  await popup.getByRole('button', { name: 'Stop sharing' }).click()

  // web → extension: another device makes a code, the popup types it
  const other = await ext.browser()?.newContext() ?? ext
  const sender = await other.newPage()
  await sender.goto('./?sabha=0')
  await sender.getByTestId('open-share').click()
  await sender.getByTestId('share-text').fill('from the web app, by code')
  await sender.getByTestId('share-start').click()
  const theirs = (await sender.getByTestId('share-code').textContent())!.trim()
  await popup.bringToFront()
  await popup.getByTestId('join-code').fill(theirs)
  await popup.getByRole('button', { name: 'Receive' }).click()
  await expect(popup.getByTestId('code-card')).toContainText('Connected to', { timeout: 30_000 })
  await popup.getByRole('button', { name: /Inbox/ }).click()
  await expect(popup.getByText('from the web app, by code')).toBeVisible({ timeout: 20_000 })
  await sender.close()
})
