// Renders src/pages/*.mjs through src/layout.mjs into static HTML (committed; Cloudflare Pages serves apps/site as-is).
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { APP, APP_LABEL, APP_SAME_ORIGIN, GITHUB, SITE, shell } from '../src/layout.mjs'

const site = join(dirname(fileURLToPath(import.meta.url)), '..')
const cfgIndexNow = JSON.parse(readFileSync(join(site, 'site.config.json'), 'utf8')).indexnow || ''
const pagesDir = join(site, 'src', 'pages')
const ver = createHash('sha1').update(readFileSync(join(site, 'styles.css'))).update(readFileSync(join(site, 'site.js'))).update(readFileSync(join(site, 'ribbon.js'))).digest('hex').slice(0, 8)
const pages = []
const indexable = () => pages.filter((p) => !p.noindex)
for (const f of readdirSync(pagesDir).filter((f) => f.endsWith('.mjs')).sort()) {
  const mod = await import(pathToFileURL(join(pagesDir, f)).href)
  // A page module exports one page, or a list of them (src/pages/guides.mjs).
  for (const page of [mod.default].flat()) {
    const out = page.path === '/' ? 'index.html' : `${page.path.slice(1)}.html`
    const html = shell(page, ver)
    // A config placeholder that reaches the output un-interpolated (it sat in a plain quoted string) is a bug.
    const stray = html.match(/\$\{[A-Za-z_]+\}/)
    if (stray) throw new Error(`${f}: un-interpolated placeholder ${stray[0]} in the generated page`)
    if (page.description.length > 160) console.warn(`  note: ${page.path} description is ${page.description.length} chars (search shows ~155)`)
    writeFileSync(join(site, out), html)
    pages.push(page)
    console.log('wrote', out)
  }
}
const today = new Date().toISOString().slice(0, 10)
writeFileSync(join(site, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${indexable()
  .map((p) => `  <url><loc>${SITE}${p.path === '/' ? '/' : p.path}</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>${p.path === '/' ? '1.0' : '0.8'}</priority></url>`)
  .join('\n')}\n</urlset>\n`)
writeFileSync(join(site, 'llms.txt'), `# Narad

> Narad (नारद) is a free online file sharing tool: send files of any size, text and your clipboard from any device to any device with a 6-digit code or over the same Wi-Fi. Peer-to-peer (WebRTC), end-to-end encrypted (AES-256-GCM), no account, nothing stored on any server. Works in every modern browser on Windows, macOS, Linux, Android and iPhone; Chrome extension for right-click sharing. Made in India; open-source core.

Key facts
- Share with anyone: the sender gets a 6-digit code; the receiver types it at ${SITE}/receive (or opens ${APP_LABEL}/#code=…). Items go device to device over an encrypted channel. Either side can keep the other as a contact afterwards.
- No size limit: files stream straight to disk; transfers resume after a Wi-Fi drop.
- Online clipboard: copy on one device, paste on another (opt-in per contact).
- Same Wi-Fi: devices discover each other automatically; bytes never leave the router.
- Server sees only IP, a random session id, device name and a room hash — never file names, sizes or content.
- Free for personal use; Team plan ₹149/user/month; self-host ₹14,999/year.

Pages
${indexable().map((p) => `- [${p.llmTitle ?? p.title}](${SITE}${p.path === '/' ? '/' : p.path}): ${p.description}`).join('\n')}
- [Security model](${GITHUB}/blob/main/SECURITY.md)
- [Privacy](${GITHUB}/blob/main/PRIVACY.md)
`)
// Redirects (Cloudflare _redirects format; the Node server reads the same file): old and short paths never 404.
// With the app on the same origin, /app/ is a real folder; with a separate APP_URL, /app sends people there.
writeFileSync(join(site, '_redirects'), `/index.html / 301
/home / 301
${APP_SAME_ORIGIN ? `/open ${APP} 302` : `/app ${APP} 302\n/open ${APP} 302`}
/share /share-files-with-anyone 301
/code /receive 301
/clipboard /online-clipboard 301
/large-files /send-large-files 301
/airdrop /airdrop-alternative 301
/privacy ${GITHUB}/blob/main/PRIVACY.md 302
/security ${GITHUB}/blob/main/SECURITY.md 302
`)
// Search and AI crawlers are all welcome: the site is public marketing and help pages. Named explicitly because
// several AI crawlers look for their own entry, and so nobody later mistakes "Allow" for an oversight.
const AI_BOTS = ['Googlebot', 'Bingbot', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Google-Extended', 'Applebot', 'Applebot-Extended', 'CCBot', 'DuckDuckBot', 'YandexBot']
writeFileSync(join(site, 'robots.txt'), `User-agent: *\nAllow: /\n\n${AI_BOTS.map((b) => `User-agent: ${b}\nAllow: /`).join('\n\n')}\n\nSitemap: ${SITE}/sitemap.xml\n`)

// llms-full.txt: every indexable page as plain facts (title, summary, questions and answers), for AI answer engines.
const ldOf = (p, type) => (p.jsonld ?? []).flat().filter((o) => o && o['@type'] === type)
writeFileSync(join(site, 'llms-full.txt'), `# Narad — full reference\n\n> Narad (नारद) is a free, browser-based, peer-to-peer way to send files of any size, text, links, clipboard and chat between any two devices (Android, iPhone, Windows, Mac, Linux), with a 6-digit code or over the same Wi-Fi. End-to-end encrypted; nothing is stored on a server; no account. App: ${APP_LABEL}. Developed by SONU VERMA.\n\n${indexable()
  .map((p) => {
    const faq = ldOf(p, 'FAQPage').flatMap((f) => f.mainEntity.map((q) => `Q: ${q.name}\nA: ${q.acceptedAnswer.text}`))
    const steps = ldOf(p, 'HowTo').flatMap((h) => h.step.map((s, n) => `${n + 1}. ${s.name}: ${s.text}`))
    return `## ${p.llmTitle ?? p.title}\nURL: ${SITE}${p.path === '/' ? '/' : p.path}\n${p.description}\n${steps.length ? `\nSteps:\n${steps.join('\n')}\n` : ''}${faq.length ? `\n${faq.join('\n\n')}\n` : ''}`
  })
  .join('\n')}`)

// IndexNow (Bing, Yandex, Seznam, Naver; Bing also feeds ChatGPT search and Copilot): the key file proves the site is ours.
if (cfgIndexNow) writeFileSync(join(site, `${cfgIndexNow}.txt`), cfgIndexNow)
console.log('sitemap.xml, llms.txt, llms-full.txt, _redirects, robots.txt' + (cfgIndexNow ? ', IndexNow key' : ''))
