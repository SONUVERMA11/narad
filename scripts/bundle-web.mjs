// Builds the one-origin bundle into release/narad-web:
//   /        the site (apps/site, static)
//   /app/    the web app (apps/web, built with base /app/ and signaling at /ws on the same host)
// Serve it with the Node server (`pnpm serve`) or ship it with the Worker (`wrangler deploy` in apps/signaling).
// Nothing in the bundle names a host: the same folder works on localhost, a workers.dev name or any domain.
//
//   node scripts/bundle-web.mjs [--no-site-build]
//
// --no-site-build takes the site pages as they are on disk instead of running `pnpm --filter @narad/site build` first.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const site = join(root, 'apps', 'site')
const web = join(root, 'apps', 'web')
const out = join(root, 'release', 'narad-web')
const next = `${out}.next` // built here, then swapped in: a failed build leaves the last good bundle alone
/** Folder of the web app inside the bundle, and so its URL: /app/ */
const APP = 'app'
/** Parts of apps/site that are sources or tooling, not pages. The two rule files are merged below instead of copied. */
const NOT_SITE = new Set(['src', 'scripts', 'node_modules', 'package.json', 'site.config.json', '_headers', '_redirects'])

const args = process.argv.slice(2)
const unknown = args.filter((a) => a !== '--no-site-build')
if (unknown.length) {
  console.error(`unknown option ${unknown.join(' ')}\nusage: node scripts/bundle-web.mjs [--no-site-build]`)
  process.exit(2)
}
// pnpm is pnpm.cmd on Windows, and Node only starts a .cmd through a shell; there, arguments with spaces need quoting.
const WIN = process.platform === 'win32'
const quoted = (a) => (WIN && /[\s"&|<>^()]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)
const run = (cmd, argv, cwd, env = {}) => execFileSync(cmd, argv.map(quoted), { cwd, stdio: 'inherit', shell: WIN, env: { ...process.env, ...env } })
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '')

// ---- 1. site -------------------------------------------------------------------------------------------
if (!args.includes('--no-site-build')) run('pnpm', ['--filter', '@narad/site', 'build'], root)
if (!existsSync(join(site, 'index.html'))) throw new Error('apps/site/index.html is missing: build the site first')
if (existsSync(join(site, APP))) throw new Error(`apps/site/${APP} exists, but /${APP}/ belongs to the web app in the bundle`)

rmSync(next, { recursive: true, force: true })
mkdirSync(next, { recursive: true })
for (const name of readdirSync(site)) {
  if (NOT_SITE.has(name) || name === '.DS_Store') continue
  cpSync(join(site, name), join(next, name), { recursive: true, filter: (src) => basename(src) !== '.DS_Store' })
}

// ---- 2. web app under /app/ ----------------------------------------------------------------------------
// Straight into the bundle (apps/web/dist is left alone). A relative signaling address is what makes the
// build host-agnostic: "/ws" is resolved against whatever host serves the page.
run('pnpm', ['exec', 'tsc', '--noEmit'], web)
run('pnpm', ['exec', 'vite', 'build', '--outDir', join(next, APP), '--emptyOutDir'], web, { NARAD_BASE: `/${APP}/`, VITE_SIGNALING_URL: '/ws' })
for (const must of ['index.html', `${APP}/index.html`, `${APP}/sw.js`]) if (!existsSync(join(next, must))) throw new Error(`bundle is missing ${must}`)

// ---- 3. _headers: the site's rules for the site, the app's own for /app/* ------------------------------
// Every matching rule applies on Cloudflare (and in apps/signaling/src/static.ts), and a header set twice is
// joined with a comma. The site's "/*" also matches /app/…, where its Content-Security-Policy
// (connect-src 'none') would cut the app off from signaling. So the /app/* rule first drops ("! Name")
// whatever the site would have put there, then sets the app's own policy.
const parseHeaders = (text) => {
  const rules = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (/^(\/|\S+:\/\/)/.test(line)) rules.push({ path: line, lines: [] })
    else if (rules.length) rules.at(-1).lines.push(line)
  }
  return rules
}
const headerName = (line) => (line.startsWith('!') ? undefined : line.slice(0, line.indexOf(':')).trim())
const siteRules = parseHeaders(read(join(site, '_headers')))
const appRules = parseHeaders(read(join(web, 'public', '_headers'))).map((r) => {
  if (!r.path.startsWith('/')) throw new Error(`apps/web/public/_headers: "${r.path}" must be a path, it is mounted under /${APP}`)
  return { path: `/${APP}${r.path}`, lines: r.lines }
})
/** Could this site pattern match something under /app/ ? (its fixed part, up to the first wildcard, leads there) */
const reachesApp = (path) => {
  const fixed = path.split(/[*:]/)[0]
  return fixed.startsWith(`/${APP}/`) || (fixed !== path && `/${APP}/`.startsWith(fixed))
}
const inherited = [...new Set(siteRules.filter((r) => reachesApp(r.path)).flatMap((r) => r.lines.map(headerName).filter(Boolean)))]
let appAll = appRules.find((r) => r.path === `/${APP}/*`)
if (!appAll) appRules.unshift((appAll = { path: `/${APP}/*`, lines: [] }))
appAll.lines.unshift(...inherited.map((name) => `! ${name}`))
const headers = [...siteRules, appAll, ...appRules.filter((r) => r !== appAll)].filter((r) => r.lines.length)
writeFileSync(
  join(next, '_headers'),
  `# Generated by scripts/bundle-web.mjs from apps/site/_headers and apps/web/public/_headers. Edit those, not this.\n` +
    headers.map((r) => `${r.path}\n${r.lines.map((l) => `  ${l}`).join('\n')}\n`).join(''),
)
rmSync(join(next, APP, '_headers'), { force: true }) // Vite copied public/_headers; rule files only count at the root

// ---- 4. _redirects: /app is this bundle's own /app/ ----------------------------------------------------
// The site build points /app (and any alias of it, such as /open) at the app's URL. Here that is always /app/.
const redirects = read(join(site, '_redirects')).split('\n').map((line) => {
  const [from, to, status] = line.trim().split(/\s+/)
  return from?.startsWith('/') && to ? { from, to, status: status ?? '302' } : { line }
})
const appUrl = redirects.find((r) => r.from === `/${APP}`)?.to
for (const r of redirects) if (r.from === `/${APP}` || (appUrl && r.to === appUrl)) r.to = `/${APP}/`
if (!redirects.some((r) => r.from === `/${APP}`)) redirects.unshift({ from: `/${APP}`, to: `/${APP}/`, status: '302' })
writeFileSync(join(next, '_redirects'), redirects.map((r) => (r.from ? `${r.from} ${r.to} ${r.status}` : r.line)).join('\n').replace(/\n*$/, '\n'))

// ---- 5. swap in ----------------------------------------------------------------------------------------
rmSync(out, { recursive: true, force: true })
renameSync(next, out)

const files = readdirSync(out, { recursive: true }).filter((f) => statSync(join(out, f)).isFile())
const bytes = files.reduce((sum, f) => sum + statSync(join(out, f)).size, 0)
console.log(`\nNarad one-origin bundle\n  folder: ${out}\n  files:  ${files.length} (${(bytes / 1024 / 1024).toFixed(1)} MB)\n  site:   /        app: /${APP}/        signaling: /ws (same host)\n  serve:  pnpm serve   → http://localhost:8794\n  deploy: pnpm --filter @narad/signaling deploy:cf   (Cloudflare Worker, one host)\n`)
