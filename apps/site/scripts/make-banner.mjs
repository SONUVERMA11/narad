// Renders the README banner (.github/assets/banner.png, 1280x600 at 2x) from the site's own hero markup,
// styles, fonts and ribbon, the same way scripts/make-icons.mjs renders the share card.
//   node apps/site/scripts/make-banner.mjs            (Playwright's Chromium)
//   BROWSER_CHANNEL=msedge node apps/site/scripts/make-banner.mjs   (or chrome: use an installed browser)
import { chromium } from 'playwright'
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const site = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(site, '..', '..', '.github', 'assets')
mkdirSync(out, { recursive: true })

const { ICONS, TAGLINE } = await import('../src/layout.mjs')
const { stageHtml } = await import('../src/stage.mjs')
const [line1, line2] = TAGLINE[0].split('. ').map((l, n) => (n ? l : l + '.'))

const W = 1280
const H = 600
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><style>
  html,body{width:${W}px;height:${H}px;overflow:hidden;background:#000}
  .bn{position:relative;width:${W}px;height:${H}px;padding:40px 60px 0;container-type:inline-size}
  .bn .top{display:flex;align-items:center;justify-content:space-between}
  .bn .brand{font-size:34px}.bn .brand .mark{width:36px;height:36px}
  .bn .chips{display:flex;gap:10px}
  .bn .chip{display:inline-flex;align-items:center;gap:8px;padding:7px 14px 7px 11px;border-radius:99px;
    background:#0E0F13;border:1px solid rgba(255,255,255,.14);font-size:17px;font-weight:600;color:#fff}
  .bn .chip i{width:10px;height:10px;border-radius:50%;background:var(--c)}
  .bn h1{margin-top:22px;font-size:104px;font-weight:750;font-stretch:86%;letter-spacing:-.032em;word-spacing:.05em;line-height:.92}
  .bn h1 span{display:block;white-space:nowrap}.bn h1 span + span{text-align:right}
  .bn .sub{position:absolute;z-index:2;left:336px;top:326px;width:400px;text-align:center;font-size:18px;line-height:1.42;color:var(--muted)}
  .bn .sub b{color:#fff;font-weight:600}
  .bn .stage{margin-top:22px}.bn .phone{width:246px}.bn .laptop{width:452px}
</style></head><body>${ICONS}<div class="bn">
  <div class="top">
    <span class="brand"><svg class="mark"><use href="#mark"/></svg>Narad</span>
    <span class="chips">
      <span class="chip" style="--c:#2563FF"><i></i>Files</span>
      <span class="chip" style="--c:#C9F73A"><i></i>Text</span>
      <span class="chip" style="--c:#7C4DFF"><i></i>Clipboard</span>
      <span class="chip" style="--c:#FF3D8E"><i></i>Chat</span>
    </span>
  </div>
  <h1><span>${line1}</span><span>${line2}</span></h1>
  <p class="sub"><b>End-to-end encrypted, peer-to-peer.</b> Any size, any device, no account. The server only introduces; it never sees a byte.</p>
  ${stageHtml({ still: true })}
</div><script src="/site.js"></script><script src="/ribbon.js"></script></body></html>`

const channel = process.env.BROWSER_CHANNEL
const browser = await chromium.launch(channel ? { channel } : {})
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })
await page.route('http://banner.local/**', (route) => {
  const file = join(site, decodeURIComponent(new URL(route.request().url()).pathname))
  return existsSync(file) && statSync(file).isFile() ? route.fulfill({ path: file }) : route.fulfill({ status: 404, body: '' })
})
await page.route('http://banner.local/card', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }))
await page.goto('http://banner.local/card', { waitUntil: 'networkidle' })
await page.evaluate(() => document.fonts.ready)
await page.waitForTimeout(500)
const file = join(out, 'banner.png')
writeFileSync(file, await page.screenshot({ type: 'png' }))
await browser.close()
console.log('banner written to', file)
