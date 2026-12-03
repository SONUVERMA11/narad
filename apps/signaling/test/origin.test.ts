import { describe, expect, it } from 'vitest'
import { fillOrigin, hasOriginTokens, isOriginType, requestSite, siteFor } from '../src/origin'

describe('origin stand-in', () => {
  it('writes the origin first, then the bare host into what is left', () => {
    const page = '<link rel="canonical" href="https://narad.invalid/receive"> <a href="mailto:hello@narad.invalid">open narad.invalid/receive</a>'
    expect(fillOrigin(page, { origin: 'https://www.example.com', host: 'example.com' })).toBe(
      '<link rel="canonical" href="https://www.example.com/receive"> <a href="mailto:hello@example.com">open example.com/receive</a>',
    )
    // an http origin does not leave "https://" behind
    expect(fillOrigin('Sitemap: https://narad.invalid/sitemap.xml', { origin: 'http://127.0.0.1:8799', host: '127.0.0.1:8799' })).toBe('Sitemap: http://127.0.0.1:8799/sitemap.xml')
  })

  it('replaces every occurrence and treats the replacement literally', () => {
    const out = fillOrigin('https://narad.invalid/a https://narad.invalid/b narad.invalid narad.invalid', { origin: 'http://localhost:8794', host: 'localhost:8794' })
    expect(out).toBe('http://localhost:8794/a http://localhost:8794/b localhost:8794 localhost:8794')
    expect(fillOrigin('narad.invalid', { origin: 'x', host: '$&$1' })).toBe('$&$1')
  })

  it('knows which files and content types carry it', () => {
    for (const f of ['index.html', 'sitemap.xml', 'robots.txt', 'data.json', 'site.webmanifest', '/x/404.HTML']) expect(hasOriginTokens(f)).toBe(true)
    for (const f of ['site.js', 'styles.css', 'og.png', 'a.woff2', 'icon.svg', 'html', 'x.htmlx']) expect(hasOriginTokens(f)).toBe(false)
    for (const t of ['text/html; charset=utf-8', 'text/html', 'application/xml', 'text/xml', 'text/plain; charset=utf-8', 'application/json', 'application/manifest+json']) expect(isOriginType(t)).toBe(true)
    for (const t of ['text/javascript', 'text/css; charset=utf-8', 'image/png', 'image/svg+xml', 'font/woff2', 'application/jsonp', 'text/htmlx', '', null, undefined]) expect(isOriginType(t)).toBe(false)
  })
})

describe('which site a request was for', () => {
  it('uses the Host header and the socket when nothing is in front', () => {
    expect(requestSite({ host: 'localhost:8794' }, false)).toEqual({ origin: 'http://localhost:8794', host: 'localhost:8794' })
    expect(requestSite({ host: 'Example.COM' }, true)).toEqual({ origin: 'https://example.com', host: 'example.com' })
    expect(requestSite({ host: '[::1]:8794' }, false)).toEqual({ origin: 'http://[::1]:8794', host: '[::1]:8794' })
  })

  it('believes a reverse proxy about scheme and host', () => {
    expect(requestSite({ host: '127.0.0.1:8794', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'narad.example.org' }, false)).toEqual({ origin: 'https://narad.example.org', host: 'narad.example.org' })
    // a chain of proxies: the first entry is the one the browser used
    expect(requestSite({ host: 'app:8794', 'x-forwarded-proto': 'https, http', 'x-forwarded-host': 'a.example, internal' }, false)?.origin).toBe('https://a.example')
    // only the scheme is forwarded (some proxies pass Host through untouched)
    expect(requestSite({ host: 'example.com', 'x-forwarded-proto': 'https' }, false)?.origin).toBe('https://example.com')
    // a made-up scheme is ignored, not echoed
    expect(requestSite({ host: 'example.com', 'x-forwarded-proto': 'javascript' }, false)?.origin).toBe('http://example.com')
  })

  it('keeps www in the origin but not in the bare host', () => {
    expect(requestSite({ host: 'www.example.com' }, true)).toEqual({ origin: 'https://www.example.com', host: 'example.com' })
    expect(siteFor('https', 'wwwx.example.com')?.host).toBe('wwwx.example.com')
  })

  it('refuses anything that is not a plain host[:port]', () => {
    for (const host of ['', ' ', 'evil.com"><script>alert(1)</script>', 'a b', 'example.com/path', 'user@example.com', 'example.com:port', 'example.com:123456', '-bad.example', "x'onload=1", 'a\tb', 'exa$mple.com', 'x'.repeat(300)])
      expect(requestSite({ host }, false), JSON.stringify(host)).toBeUndefined()
    expect(requestSite({}, false)).toBeUndefined()
    expect(requestSite({ host: 'good.example', 'x-forwarded-host': '<bad>' }, false)).toBeUndefined()
    expect(siteFor('ftp', 'example.com')).toBeUndefined()
  })
})
