/**
 * Serves the one-origin bundle (release/narad-web: the site at "/", the web app at "/app/") from the Node
 * signaling server when NARAD_STATIC points at it. It answers the way Cloudflare Pages / Workers Static
 * Assets do, so the same folder runs on both: clean URLs, 404.html, _redirects and _headers.
 * Text files get the origin of the request written in (origin.ts), which is what makes one build work on any host.
 */
import { readFileSync, realpathSync, statSync } from 'node:fs'
import { readFile, realpath, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fillOrigin, hasOriginTokens, requestSite } from './origin'

export interface StaticRequest {
  method: string
  /** Request target as received: path plus optional query. */
  url: string
  headers: Record<string, string | string[] | undefined>
  /** True when the socket itself is TLS (a reverse proxy says so with X-Forwarded-Proto instead). */
  encrypted?: boolean
}
export interface StaticResponse {
  status: number
  headers: Record<string, string>
  body?: Buffer | string
}

const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json',
  map: 'application/json',
  webmanifest: 'application/manifest+json',
  xml: 'application/xml',
  txt: 'text/plain; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  ico: 'image/x-icon',
  woff2: 'font/woff2',
  woff: 'font/woff',
  wasm: 'application/wasm',
}

/** Pages, the service worker and the manifest are always re-checked; fingerprinted assets (name-1a2B3c4d.js) and fonts never change. */
const cacheFor = (file: string) =>
  /\.(html|webmanifest)$|[\\/]sw\.js$/.test(file)
    ? 'no-cache'
    : /\.woff2?$|[\\/]assets[\\/][^\\/]+-[\w-]{8}\.\w+$/.test(file)
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=0, must-revalidate'

/** `/fonts/*` style pattern → RegExp; `*` is the only wildcard and is captured as "splat". */
const pattern = (p: string) => new RegExp('^' + p.split('*').map((s) => s.replace(/[-/\\^$+?.()|[\]{}]/g, '\\$&')).join('(?<splat>.*)') + '$')

export interface Redirect {
  from: RegExp
  /** No wildcard: matched before any wildcard rule, like Cloudflare does. */
  exact: boolean
  to: string
  status: number
}

/** `_redirects`: one "from to [status]" per line (default 302). `*` in `from` is available as `:splat` in `to`. */
export function parseRedirects(text: string): Redirect[] {
  const rules: Redirect[] = []
  for (const raw of text.split('\n')) {
    const [from, to, code] = raw.trim().split(/\s+/)
    if (!from?.startsWith('/') || !to) continue // blank, comment, or host-qualified rule
    const status = code ? Number(code) : 302
    if (![301, 302, 303, 307, 308].includes(status)) continue // 200 (rewrite) is not supported here
    rules.push({ from: pattern(from), exact: !from.includes('*'), to, status })
  }
  return rules
}

export interface HeaderRule {
  path: RegExp
  set: [name: string, value: string][]
  unset: string[]
}

/** `_headers`: a path line, then indented "Name: value" lines; "! Name" drops a header set by an earlier rule. */
export function parseHeaderRules(text: string): HeaderRule[] {
  const rules: HeaderRule[] = []
  let rule: HeaderRule | undefined
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('/')) rules.push((rule = { path: pattern(line), set: [], unset: [] }))
    else if (/^\S+:\/\//.test(line)) rule = undefined // host-qualified rule: not supported, skip its headers too
    else if (!rule) continue
    else if (line.startsWith('! ')) rule.unset.push(line.slice(2).trim().toLowerCase())
    else {
      const colon = line.indexOf(':')
      if (colon > 0 && colon < line.length - 1) rule.set.push([line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()])
    }
  }
  return rules
}

/**
 * Every matching rule applies, in file order: its "! Name" lines first, then its headers. A header that an
 * earlier rule already set is appended to (comma-joined); anything else is replaced. Same as Cloudflare.
 */
export function applyHeaderRules(rules: HeaderRule[], pathname: string, headers: Record<string, string>): Record<string, string> {
  const seen = new Set<string>()
  for (const rule of rules) {
    if (!rule.path.test(pathname)) continue
    for (const name of rule.unset) delete headers[name]
    for (const [name, value] of rule.set) {
      headers[name] = seen.has(name) && headers[name] !== undefined ? `${headers[name]}, ${value}` : value
      seen.add(name)
    }
  }
  return headers
}

/** Never served: the two rule files, and dotfiles (except /.well-known/). */
const PRIVATE = /^\/_(headers|redirects)$|(^|\/)\.(?!well-known(\/|$))/i
/** A relative redirect target stays on this host: a path that begins with "//" would be read as another origin. */
const sameHost = (to: string) => (/^[a-z][\w+.-]*:\/\//i.test(to) ? to : to.replace(/^[^?#]*/, (path) => path.replace(/\/{2,}/g, '/')))

export function createStatic(dir: string): (req: StaticRequest) => Promise<StaticResponse> {
  const root = realpathSync(dir)
  /** A rule file, parsed; read again whenever it changes on disk, so a rebuilt bundle needs no restart. */
  const rules = <T>(name: string, parse: (text: string) => T): (() => T) => {
    let parsed = parse('')
    let seen = 0
    return () => {
      try {
        const changed = statSync(resolve(root, name)).mtimeMs
        if (changed !== seen) [parsed, seen] = [parse(readFileSync(resolve(root, name), 'utf8')), changed]
      } catch {
        if (seen) [parsed, seen] = [parse(''), 0] // the file is gone
      }
      return parsed
    }
  }
  const redirectRules = rules('_redirects', parseRedirects)
  const headerRulesNow = rules('_headers', parseHeaderRules)

  /** Absolute path of a servable file, or undefined: outside the folder (also through a symlink), private, or not a file. */
  const fileAt = async (path: string): Promise<string | undefined> => {
    if (PRIVATE.test(path)) return undefined
    const wanted = resolve(root, '.' + path)
    if (!wanted.startsWith(root + sep)) return undefined
    try {
      const real = await realpath(wanted)
      return real.startsWith(root + sep) && (await stat(real)).isFile() ? real : undefined
    } catch {
      return undefined
    }
  }

  /** The closest 404.html, walking up from the requested folder to the root. */
  const notFoundPage = async (path: string): Promise<string | undefined> => {
    for (let folder = path.slice(0, path.lastIndexOf('/')); ; folder = folder.slice(0, folder.lastIndexOf('/'))) {
      const page = await fileAt(`${folder}/404.html`)
      if (page || !folder) return page
    }
  }

  return async function serve(req: StaticRequest): Promise<StaticResponse> {
    const plain = (status: number, text: string, extra: Record<string, string> = {}): StaticResponse => ({ status, headers: { 'content-type': 'text/plain; charset=utf-8', ...extra }, body: text })
    if (req.method !== 'GET' && req.method !== 'HEAD') return plain(405, 'Method not allowed\n', { allow: 'GET, HEAD' })

    let pathname: string // as sent (still percent-encoded): rules match on this
    let search: string
    let path: string // decoded: files are looked up by this
    try {
      // The target is a path ("/x", also "//x": never a host), or a full URL when a proxy passes one through.
      ;({ pathname, search } = new URL(req.url.startsWith('/') ? `http://localhost${req.url}` : req.url))
      path = decodeURIComponent(pathname)
    } catch {
      return plain(400, 'Bad request\n')
    }
    if (path.includes('\0') || path.includes('\\')) return plain(400, 'Bad request\n')
    const redirects = redirectRules()
    const headerRules = headerRulesNow()
    const redirect = (status: number, to: string): StaticResponse => ({ status, headers: applyHeaderRules(headerRules, pathname, { location: sameHost(to) }) })

    // 1. _redirects (an exact rule wins over a wildcard one; the query string travels along unless the target has its own)
    const rule = redirects.find((r) => r.exact && r.from.test(pathname)) ?? redirects.find((r) => !r.exact && r.from.test(pathname))
    if (rule) {
      const to = rule.to.replaceAll(':splat', () => rule.from.exec(pathname)?.groups?.splat ?? '')
      return redirect(rule.status, to.includes('?') ? to : to + search)
    }

    // 2. clean URLs: /receive → receive.html, /app/ → app/index.html, /app → /app/
    let file: string | undefined
    let status = 200
    if (path.endsWith('/')) {
      file = await fileAt(`${path}index.html`)
      if (!file && path !== '/' && (await fileAt(`${path.slice(0, -1)}.html`))) return redirect(307, pathname.slice(0, -1) + search)
    } else {
      file = (await fileAt(path)) ?? (await fileAt(`${path}.html`))
      if (!file && (await fileAt(`${path}/index.html`))) return redirect(307, `${pathname}/${search}`)
    }

    // 3. nothing there: the nearest 404.html, with the status that says so
    if (!file) {
      file = await notFoundPage(path)
      status = 404
      if (!file) return plain(404, 'Not found\n')
    }

    const info = await stat(file)
    const headers = applyHeaderRules(headerRules, pathname, {
      'content-type': MIME[extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': cacheFor(file),
      etag: `W/"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`,
      'x-content-type-options': 'nosniff',
    })
    if (status === 404) headers['cache-control'] = 'no-cache' // whatever a rule says about this path, a miss must not be remembered
    const tag = req.headers['if-none-match']
    if (status === 200 && headers.etag && typeof tag === 'string' && tag.split(',').some((t) => t.trim() === headers.etag)) return { status: 304, headers }

    const site = hasOriginTokens(file) ? requestSite(req.headers, !!req.encrypted) : undefined
    const body = site ? Buffer.from(fillOrigin(await readFile(file, 'utf8'), site)) : await readFile(file)
    headers['content-length'] = String(body.length)
    return { status, headers, body: req.method === 'HEAD' ? undefined : body }
  }
}
