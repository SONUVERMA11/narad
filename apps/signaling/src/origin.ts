/**
 * One build, any domain. The site is built with a stand-in for "wherever this ends up being served":
 * `https://narad.invalid` for the origin and bare `narad.invalid` for the host. Whoever answers the
 * request writes the real one in, so canonical URLs, Open Graph tags, sitemap.xml and robots.txt are
 * right on localhost, on a workers.dev name and on a custom domain, with no rebuild and no config.
 * Runtime-agnostic: used by the Node server (static.ts) and the Cloudflare Worker.
 */
export const ORIGIN_TOKEN = 'https://narad.invalid'
export const HOST_TOKEN = 'narad.invalid'

/** Where a request was addressed, as its sender sees it. */
export interface Site {
  /** scheme://host[:port], e.g. https://www.example.com */
  origin: string
  /** host[:port] without a leading "www.", e.g. example.com */
  host: string
}

/** Only these text files carry the stand-in; scripts, styles, images and fonts are served byte for byte. */
export const hasOriginTokens = (file: string) => /\.(html|xml|txt|json|webmanifest)$/i.test(file)
/** The same set, told by Content-Type (clean URLs such as /receive have no extension to go by). */
export const isOriginType = (contentType: string | null | undefined) => /^(text\/(html|plain|xml)|application\/(xml|json|manifest\+json))\s*(;|$)/i.test(contentType ?? '')

/** First the full origin, then whatever bare host is left (e.g. in "hello@narad.invalid" or visible text). */
export function fillOrigin(text: string, site: Site): string {
  return text.replaceAll(ORIGIN_TOKEN, () => site.origin).replaceAll(HOST_TOKEN, () => site.host)
}

/** A host[:port] and nothing else. The value ends up inside HTML, so anything unusual is refused, not escaped. */
const HOST = /^(?:[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?|\[[0-9a-f:.]+\])(?::\d{1,5})?$/

export function siteFor(scheme: string, host: string): Site | undefined {
  host = host.trim().toLowerCase()
  if ((scheme !== 'http' && scheme !== 'https') || host.length > 255 || !HOST.test(host)) return undefined
  return { origin: `${scheme}://${host}`, host: host.replace(/^www\./, '') }
}

/**
 * The site a Node request was addressed to. Behind a reverse proxy that is what the proxy reports
 * (X-Forwarded-Proto / X-Forwarded-Host); otherwise the socket and the Host header.
 * Undefined when the host is missing or malformed: the stand-in is then left as it is.
 */
export function requestSite(headers: Record<string, string | string[] | undefined>, encrypted: boolean): Site | undefined {
  const first = (name: string) => {
    const v = headers[name]
    return (Array.isArray(v) ? v[0] : v)?.split(',')[0]?.trim().toLowerCase()
  }
  const proto = first('x-forwarded-proto')
  return siteFor(proto === 'http' || proto === 'https' ? proto : encrypted ? 'https' : 'http', first('x-forwarded-host') || first('host') || '')
}
