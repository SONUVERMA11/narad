import { expect, test } from '@playwright/test'

// The site and the app only share an origin in the one-origin bundle (E2E_UNIFIED=1): site at "/", app at "/app/".
test.skip(process.env.E2E_UNIFIED !== '1', 'needs the one-origin bundle (E2E_UNIFIED=1)')

test('site → app on one origin: "Open Narad" opens the app, and a code typed on the site delivers the text', async ({ browser, baseURL }) => {
  const site = new URL('/', baseURL).href
  const host = new URL(site).host

  // device A: the home page carries this host everywhere (no placeholder left), and its main button opens the app
  const a = await (await browser.newContext()).newPage()
  await a.goto(site)
  await expect(a.locator('link[rel="canonical"]')).toHaveAttribute('href', site)
  await expect(a.locator('meta[property="og:image"]')).toHaveAttribute('content', `${site}brand/og.png`)
  expect(await a.content()).not.toContain('narad.invalid')
  await a.locator('.hero-actions a[data-app-link]').click()
  await expect(a).toHaveURL(new URL('/app/', site).href)
  await a.getByTestId('open-share').click()
  await a.getByTestId('share-text').fill('sent from the site button')
  await a.getByTestId('share-start').click()
  const code = (await a.getByTestId('share-code').textContent())!.replace(/\D/g, '')
  expect(code).toMatch(/^\d{6}$/)
  // the app tells people to go to this host, whatever it is
  await expect(a.getByTestId('share-dialog')).toContainText(`${host}/receive`)

  // device B: types the code into the site's own box and ends up in the app with the text
  const b = await (await browser.newContext()).newPage()
  await b.goto(new URL('/receive', site).href)
  const box = b.locator('form[data-receive]:visible').first()
  await box.locator('input').fill(code)
  await box.locator('button[type="submit"]').click()
  await expect(b).toHaveURL(new RegExp(`/app/#code=${code}$`))
  await expect(b.getByTestId('chat-message').first()).toContainText('sent from the site button', { timeout: 30_000 })
  await a.context().close()
  await b.context().close()
})

test('site answers for whatever host it is reached on: sitemap, robots and short links', async ({ request, baseURL }) => {
  const origin = new URL('/', baseURL).origin
  const robots = await (await request.get(`${origin}/robots.txt`)).text()
  expect(robots).toContain(`Sitemap: ${origin}/sitemap.xml`)
  const sitemap = await (await request.get(`${origin}/sitemap.xml`)).text()
  expect(sitemap).toContain(`<loc>${origin}/</loc>`)
  expect(sitemap).not.toContain('narad.invalid')
  // The Node server sits behind a reverse proxy in production, so it answers as the host the proxy reports.
  // (The Cloudflare Worker takes the host from the request itself and ignores these headers, as it should.)
  const health = (await (await request.get(`${origin}/health`)).json()) as { uptimeSec?: number }
  if (health.uptimeSec !== undefined) {
    const other = await request.get(`${origin}/`, { headers: { 'x-forwarded-host': 'files.example.org', 'x-forwarded-proto': 'https' } })
    expect(await other.text()).toContain('<link rel="canonical" href="https://files.example.org/" />')
  }
  // old and short paths
  for (const [from, to] of [['/app', '/app/'], ['/open', '/app/'], ['/code', '/receive']] as const) {
    const res = await request.get(origin + from, { maxRedirects: 0 })
    expect(res.status(), from).toBeGreaterThanOrEqual(301)
    expect(res.headers().location, from).toBe(to)
  }
  expect((await request.get(`${origin}/no-such-page`)).status()).toBe(404)
})
