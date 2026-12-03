import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { applyHeaderRules, createStatic, parseHeaderRules, parseRedirects, type StaticResponse } from '../src/static'

/** A small bundle shaped like release/narad-web: site at the root, web app under app/, rule files at the root. */
const FILES: Record<string, string | Buffer> = {
  'index.html': '<link rel="canonical" href="https://narad.invalid/"><a href="mailto:hello@narad.invalid">narad.invalid</a>',
  'receive.html': '<link rel="canonical" href="https://narad.invalid/receive">receive',
  '404.html': '<title>Not here</title><a href="https://narad.invalid/">home</a>',
  'sitemap.xml': '<urlset><url><loc>https://narad.invalid/receive</loc></url></urlset>',
  'robots.txt': 'User-agent: *\nSitemap: https://narad.invalid/sitemap.xml\n',
  'site.webmanifest': '{"name":"Narad","start_url":"https://narad.invalid/"}',
  'data.json': '{"site":"https://narad.invalid"}',
  'site.js': 'var where = "https://narad.invalid"',
  'styles.css': '/* https://narad.invalid */ body{}',
  'favicon.ico': Buffer.from([0, 0, 1, 0]),
  'icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
  'mod.mjs': 'export {}',
  'lib.wasm': Buffer.from([0, 0x61, 0x73, 0x6d]),
  'unknown.bin': Buffer.from([1, 2, 3]),
  'brand/og.png': Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from('https://narad.invalid')]),
  'fonts/body.woff2': Buffer.from('wOF2'),
  'docs/index.html': 'docs home',
  'docs/404.html': 'no such doc',
  'app/index.html': '<div id="root"></div>',
  'app/sw.js': 'self.skipWaiting()',
  'app/registerSW.js': 'navigator.serviceWorker.register("/app/sw.js")',
  'app/manifest.webmanifest': '{"start_url":"/app/"}',
  'app/assets/index-D7Vgxndu.js': 'console.log(1)',
  'app/assets/plain-name.js': 'console.log(2)',
  '.env': 'SECRET=1',
  '.well-known/security.txt': 'Contact: mailto:hello@narad.invalid',
  _redirects: ['/app /app/ 302', '/index.html / 301', '/open /app/', '/share /receive 301', '/privacy https://github.com/x/narad/blob/main/PRIVACY.md 302', '/find /receive?from=find 302', '/old/* /docs/:splat 301', '/old/pinned /receive 302', '/rewrite /receive 200', '# a comment', ''].join('\n'),
  // what scripts/bundle-web.mjs writes: the site's rules, then the app's own for /app/* after dropping the site's
  _headers: [
    '# generated',
    '/*',
    '  X-Frame-Options: DENY',
    '  Permissions-Policy: camera=()',
    "  Content-Security-Policy: default-src 'self'; connect-src 'none'; form-action 'none'",
    '/fonts/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '/app/*',
    '  ! X-Frame-Options',
    '  ! Permissions-Policy',
    '  ! Content-Security-Policy',
    '  X-Frame-Options: DENY',
    '  Permissions-Policy: camera=(self)',
    '/app/sw.js',
    '  Cache-Control: no-cache',
    '/app/assets/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
  ].join('\n'),
}

let outer: string
let root: string
let serve: ReturnType<typeof createStatic>
const get = (url: string, headers: Record<string, string> = {}, method = 'GET') => serve({ method, url, headers: { host: 'localhost:8794', ...headers } })
const text = (r: StaticResponse) => (r.body === undefined ? undefined : r.body.toString())

beforeAll(() => {
  outer = realpathSync(mkdtempSync(join(tmpdir(), 'narad-static-')))
  root = join(outer, 'bundle')
  for (const [name, content] of Object.entries(FILES)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), content)
  }
  writeFileSync(join(outer, 'secret.txt'), 'TOP SECRET')
  symlinkSync(join(outer, 'secret.txt'), join(root, 'leak.txt')) // a link that points out of the bundle
  serve = createStatic(root)
})
afterAll(() => rmSync(outer, { recursive: true, force: true }))

describe('clean URLs, like Cloudflare Pages', () => {
  it('serves the site at the root and the web app under /app/', async () => {
    expect(text(await get('/'))).toContain('rel="canonical"')
    expect((await get('/receive')).status).toBe(200)
    expect(text(await get('/receive'))).toContain('receive')
    expect(text(await get('/receive.html'))).toContain('receive')
    expect(text(await get('/app/'))).toBe('<div id="root"></div>')
    expect(text(await get('/app/?room=pink-mango-42'))).toBe('<div id="root"></div>')
    expect(text(await get('/app/index.html'))).toBe('<div id="root"></div>') // the service worker precaches this URL
    expect(text(await get('/docs/'))).toBe('docs home')
  })

  it('sends a folder without its slash, or a page with one, to the right address', async () => {
    const folder = await get('/docs?x=1')
    expect([folder.status, folder.headers.location]).toEqual([307, '/docs/?x=1'])
    const page = await get('/receive/?x=1')
    expect([page.status, page.headers.location]).toEqual([307, '/receive?x=1'])
  })

  it('answers an unknown path with the nearest 404.html and status 404', async () => {
    const miss = await get('/no-such-page')
    expect(miss.status).toBe(404)
    expect(miss.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(text(miss)).toBe('<title>Not here</title><a href="http://localhost:8794/">home</a>')
    expect(text(await get('/app/no-such-thing'))).toContain('Not here')
    expect(text(await get('/a/b/c/d'))).toContain('Not here')
    expect(text(await get('/docs/missing'))).toBe('no such doc')
    expect((await get('/docs/missing')).status).toBe(404)
  })

  it('never lets a miss be cached, even where a rule would cache a hit for a year', async () => {
    const miss = await get('/app/assets/gone-AbCd1234.js')
    expect(miss.status).toBe(404)
    expect(miss.headers['cache-control']).toBe('no-cache')
  })

  it('only answers GET and HEAD', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const r = await get('/app/share-target', {}, method)
      expect([r.status, r.headers.allow]).toEqual([405, 'GET, HEAD'])
    }
    const head = await get('/receive', {}, 'HEAD')
    expect(head.status).toBe(200)
    expect(head.body).toBeUndefined()
    expect(head.headers['content-length']).toBe(String(Buffer.byteLength(text(await get('/receive'))!)))
  })
})

describe('content types and caching', () => {
  it('labels every kind of file in the bundle', async () => {
    const types: Record<string, string> = {
      '/': 'text/html; charset=utf-8',
      '/site.js': 'text/javascript; charset=utf-8',
      '/mod.mjs': 'text/javascript; charset=utf-8',
      '/styles.css': 'text/css; charset=utf-8',
      '/icon.svg': 'image/svg+xml',
      '/brand/og.png': 'image/png',
      '/favicon.ico': 'image/x-icon',
      '/fonts/body.woff2': 'font/woff2',
      '/site.webmanifest': 'application/manifest+json',
      '/app/manifest.webmanifest': 'application/manifest+json',
      '/data.json': 'application/json',
      '/sitemap.xml': 'application/xml',
      '/robots.txt': 'text/plain; charset=utf-8',
      '/lib.wasm': 'application/wasm',
      '/unknown.bin': 'application/octet-stream',
    }
    for (const [url, type] of Object.entries(types)) expect((await get(url)).headers['content-type'], url).toBe(type)
    expect((await get('/')).headers['x-content-type-options']).toBe('nosniff')
  })

  it('re-checks pages, the service worker and the manifest; keeps fingerprinted assets and fonts', async () => {
    const cache = async (url: string) => (await get(url)).headers['cache-control']
    for (const url of ['/', '/receive', '/app/', '/app/sw.js', '/app/manifest.webmanifest', '/site.webmanifest']) expect(await cache(url), url).toBe('no-cache')
    for (const url of ['/app/assets/index-D7Vgxndu.js', '/fonts/body.woff2']) expect(await cache(url), url).toBe('public, max-age=31536000, immutable')
    for (const url of ['/site.js', '/styles.css', '/brand/og.png', '/app/registerSW.js', '/robots.txt']) expect(await cache(url), url).toBe('public, max-age=0, must-revalidate')
  })

  it('has built-in caching for a bundle without a _headers file', async () => {
    const bare = join(outer, 'bare')
    for (const name of ['index.html', 'app/sw.js', 'app/assets/index-D7Vgxndu.js', 'app/assets/plain-name.js', 'fonts/body.woff']) {
      mkdirSync(dirname(join(bare, name)), { recursive: true })
      writeFileSync(join(bare, name), 'x')
    }
    const plain = createStatic(bare)
    const cache = async (url: string) => (await plain({ method: 'GET', url, headers: {} })).headers['cache-control']
    expect(await cache('/')).toBe('no-cache')
    expect(await cache('/app/sw.js')).toBe('no-cache')
    expect(await cache('/app/assets/index-D7Vgxndu.js')).toBe('public, max-age=31536000, immutable')
    expect(await cache('/fonts/body.woff')).toBe('public, max-age=31536000, immutable')
    expect(await cache('/app/assets/plain-name.js')).toBe('public, max-age=0, must-revalidate') // no fingerprint in the name
    expect((await plain({ method: 'GET', url: '/missing', headers: {} })).status).toBe(404) // and no 404.html: plain text
  })

  it('answers 304 when the browser already has the file', async () => {
    const first = await get('/styles.css')
    expect(first.headers.etag).toMatch(/^W\/".+"$/)
    const again = await get('/styles.css', { 'if-none-match': first.headers.etag! })
    expect(again.status).toBe(304)
    expect(again.body).toBeUndefined()
    expect((await get('/styles.css', { 'if-none-match': 'W/"something-else"' })).status).toBe(200)
  })
})

describe('origin stand-in is filled per request', () => {
  it('uses the host the request came in on', async () => {
    expect(text(await get('/'))).toBe('<link rel="canonical" href="http://localhost:8794/"><a href="mailto:hello@localhost:8794">localhost:8794</a>')
    expect(text(await get('/sitemap.xml'))).toBe('<urlset><url><loc>http://localhost:8794/receive</loc></url></urlset>')
    expect(text(await get('/robots.txt'))).toBe('User-agent: *\nSitemap: http://localhost:8794/sitemap.xml\n')
    expect(text(await get('/site.webmanifest'))).toBe('{"name":"Narad","start_url":"http://localhost:8794/"}')
    expect(text(await get('/data.json'))).toBe('{"site":"http://localhost:8794"}')
    expect(text(await get('/.well-known/security.txt'))).toBe('Contact: mailto:hello@localhost:8794')
    expect(text(await get('/receive', { host: '127.0.0.1:8799' }))).toContain('href="http://127.0.0.1:8799/receive"')
  })

  it('uses what a reverse proxy reports, and drops www only from the bare host', async () => {
    const proxied = { host: '127.0.0.1:8794', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'www.example.com' }
    expect(text(await get('/', proxied))).toBe('<link rel="canonical" href="https://www.example.com/"><a href="mailto:hello@example.com">example.com</a>')
    expect(text(await get('/robots.txt', proxied))).toContain('Sitemap: https://www.example.com/sitemap.xml')
    expect(text(await serve({ method: 'GET', url: '/robots.txt', headers: { host: 'narad.example.org' }, encrypted: true }))).toContain('https://narad.example.org/sitemap.xml')
  })

  it('reports the length of what it actually sends', async () => {
    const r = await get('/', { host: 'a-much-longer-host-name.example.com' })
    expect(r.headers['content-length']).toBe(String(Buffer.byteLength(text(r)!)))
  })

  it('leaves scripts, styles and binary files byte for byte', async () => {
    expect(text(await get('/site.js'))).toBe(FILES['site.js'])
    expect(text(await get('/styles.css'))).toBe(FILES['styles.css'])
    expect(Buffer.compare((await get('/brand/og.png')).body as Buffer, FILES['brand/og.png'] as Buffer)).toBe(0)
  })

  it('leaves the stand-in alone when the Host header is not a host', async () => {
    const r = await get('/robots.txt', { host: 'evil.example"><script>alert(1)</script>' })
    expect(r.status).toBe(200)
    expect(text(r)).toBe(FILES['robots.txt'])
  })
})

describe('stays inside the bundle', () => {
  it('refuses every way of climbing out of the folder', async () => {
    const attempts = [
      '/../secret.txt',
      '/../../../../etc/passwd',
      '/%2e%2e/secret.txt',
      '/..%2fsecret.txt',
      '/%2e%2e%2fsecret.txt',
      '/..%2F..%2F..%2Fetc%2Fpasswd',
      '/app/..%2f..%2fsecret.txt',
      '/app/%2e%2e/%2e%2e/secret.txt',
      '/brand/../../secret.txt',
      '/%252e%252e/secret.txt',
      '/....//secret.txt',
      '//secret.txt',
      '/..%5csecret.txt',
      '/..\\secret.txt',
      '/app/..%5c..%5csecret.txt',
      '/receive%00.html',
      '/%00',
      `/${outer}/secret.txt`,
      `/${encodeURIComponent(join(outer, 'secret.txt'))}`,
    ]
    for (const url of attempts) {
      const r = await get(url)
      expect([400, 404], url).toContain(r.status)
      expect(text(r) ?? '', url).not.toContain('TOP SECRET')
    }
  })

  it('does not follow a symlink that leaves the folder', async () => {
    const r = await get('/leak.txt')
    expect(r.status).toBe(404)
    expect(text(r)).not.toContain('TOP SECRET')
  })

  it('answers 400 to a path that cannot be decoded', async () => {
    expect((await get('/%E0%A4%A')).status).toBe(400)
    expect((await get('/%zz')).status).toBe(400)
  })

  it('keeps rule files and dotfiles private, but serves /.well-known/', async () => {
    for (const url of ['/_headers', '/_redirects', '/_HEADERS', '/.env', '/.ENV', '/app/../.env', '/.git/config', '/docs/.hidden']) {
      const r = await get(url)
      expect(r.status, url).toBe(404)
      expect(text(r), url).not.toContain('SECRET=1')
      expect(text(r), url).not.toContain('/app /app/')
    }
    expect((await get('/.well-known/security.txt')).status).toBe(200)
  })
})

describe('_redirects', () => {
  it('parses "from to [status]" and skips what it cannot serve', () => {
    const rules = parseRedirects(FILES._redirects as string)
    expect(rules.map((r) => [r.to, r.status, r.exact])).toEqual([
      ['/app/', 302, true],
      ['/', 301, true],
      ['/app/', 302, true], // no status given
      ['/receive', 301, true],
      ['https://github.com/x/narad/blob/main/PRIVACY.md', 302, true],
      ['/receive?from=find', 302, true],
      ['/docs/:splat', 301, false],
      ['/receive', 302, true],
    ]) // "/rewrite … 200" is a rewrite, not a redirect: left out
  })

  it('redirects /app to /app/ and never loops on /app/ itself', async () => {
    const r = await get('/app')
    expect([r.status, r.headers.location]).toEqual([302, '/app/'])
    expect((await get('/app/')).status).toBe(200)
  })

  it('carries the query string along unless the target has its own', async () => {
    expect((await get('/app?room=pink-mango-42')).headers.location).toBe('/app/?room=pink-mango-42')
    expect((await get('/open?sabha=0')).headers.location).toBe('/app/?sabha=0')
    expect((await get('/find?x=1')).headers.location).toBe('/receive?from=find')
  })

  it('handles permanent, external and wildcard rules', async () => {
    const home = await get('/index.html')
    expect([home.status, home.headers.location]).toEqual([301, '/'])
    const ext = await get('/privacy')
    expect([ext.status, ext.headers.location]).toEqual([302, 'https://github.com/x/narad/blob/main/PRIVACY.md'])
    const splat = await get('/old/guides/setup')
    expect([splat.status, splat.headers.location]).toEqual([301, '/docs/guides/setup'])
    // an exact rule wins over a wildcard that also matches, whatever their order in the file
    expect((await get('/old/pinned')).headers.location).toBe('/receive')
    // a "200" rule is ignored, so the path is simply looked up (and is not there)
    expect((await get('/rewrite')).status).toBe(404)
  })

  it('never turns a doubled slash into a redirect to another host', async () => {
    for (const url of ['//docs', '/.//docs', '///docs', '/old//evil.example/x']) {
      const r = await get(url)
      if (r.headers.location !== undefined) expect(r.headers.location, url).toMatch(/^\/(?!\/)/)
    }
    expect((await get('/.//docs')).headers.location).toBe('/docs/')
  })
})

describe('_headers', () => {
  it('parses paths, headers and "! Name" removals', () => {
    const rules = parseHeaderRules('# c\n/*\n  X-A: 1\n  X-B: a: b\n\n/app/*\n  ! X-A\n  X-C: 3\nhttps://other.example/*\n  X-D: 4\n/last\n  broken line\n  X-E:\n')
    expect(rules.map((r) => [r.path.source, r.set, r.unset])).toEqual([
      ['^\\/(?<splat>.*)$', [['x-a', '1'], ['x-b', 'a: b']], []],
      ['^\\/app\\/(?<splat>.*)$', [['x-c', '3']], ['x-a']],
      ['^\\/last$', [], []],
    ])
  })

  it('applies every matching rule in order: removals first, repeats joined with a comma', () => {
    const rules = parseHeaderRules('/*\n  X-A: one\n  X-B: site\n/app/*\n  ! X-B\n  X-A: two\n  X-B: app\n/app/x\n  Cache-Control: no-cache\n')
    expect(applyHeaderRules(rules, '/receive', { 'cache-control': 'max-age=1' })).toEqual({ 'cache-control': 'max-age=1', 'x-a': 'one', 'x-b': 'site' })
    expect(applyHeaderRules(rules, '/app/x', { 'cache-control': 'max-age=1' })).toEqual({ 'cache-control': 'no-cache', 'x-a': 'one, two', 'x-b': 'app' })
    expect(applyHeaderRules(rules, '/application', {})).toEqual({ 'x-a': 'one', 'x-b': 'site' })
  })

  it("keeps the site's strict policy off /app/*, which gets the app's own", async () => {
    const page = (await get('/receive')).headers
    expect(page['content-security-policy']).toContain("connect-src 'none'")
    expect(page['permissions-policy']).toBe('camera=()')
    expect(page['x-frame-options']).toBe('DENY')

    for (const url of ['/app/', '/app/sw.js', '/app/assets/index-D7Vgxndu.js', '/app/no-such-thing']) {
      const app = (await get(url)).headers
      expect(app['content-security-policy'], url).toBeUndefined() // connect-src 'none' would cut the app off from /ws
      expect(app['permissions-policy'], url).toBe('camera=(self)')
      expect(app['x-frame-options'], url).toBe('DENY') // replaced, not doubled into "DENY, DENY"
    }
  })

  it('puts headers on redirects too', async () => {
    expect((await get('/app')).headers['x-frame-options']).toBe('DENY')
  })
})

describe('a rebuilt bundle', () => {
  it('is picked up without a restart: files at once, rule files when they change', async () => {
    const live = join(outer, 'live')
    const put = (name: string, content: string, at: number) => {
      mkdirSync(dirname(join(live, name)), { recursive: true })
      writeFileSync(join(live, name), content)
      utimesSync(join(live, name), at, at)
    }
    put('index.html', 'one', 1_700_000_000)
    put('new.html', 'new page', 1_700_000_000)
    const site = createStatic(live)
    const at = (url: string) => site({ method: 'GET', url, headers: { host: 'localhost' } })
    expect((await at('/short')).status).toBe(404)
    expect((await at('/')).headers['x-test']).toBeUndefined()

    put('index.html', 'two', 1_700_000_100)
    put('_redirects', '/short /new 301\n', 1_700_000_100)
    put('_headers', '/*\n  X-Test: yes\n', 1_700_000_100)
    expect((await at('/')).body?.toString()).toBe('two')
    expect((await at('/')).headers['x-test']).toBe('yes')
    expect([(await at('/short')).status, (await at('/short')).headers.location]).toEqual([301, '/new'])

    put('_redirects', '/short /elsewhere 302\n', 1_700_000_200)
    expect((await at('/short')).headers.location).toBe('/elsewhere')
    rmSync(join(live, '_headers'))
    expect((await at('/')).headers['x-test']).toBeUndefined()
  })
})
