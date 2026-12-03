// Renders the brand SVGs to the raster assets browsers still need:
// favicon.ico (16/32/48), apple-touch-icon.png, icon-192/512.png, icon-maskable-512.png, og.png (1200x630).
import { chromium } from 'playwright'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const site = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(site, 'brand')
mkdirSync(out, { recursive: true })
const svg = readFileSync(join(site, 'favicon.svg'), 'utf8')
const mark = readFileSync(join(site, 'brand', 'mark.svg'), 'utf8')

const browser = await chromium.launch()
const page = await browser.newPage({ deviceScaleFactor: 1 })

async function png(size, { pad = 0, bg = 'transparent' } = {}) {
  await page.setViewportSize({ width: size, height: size })
  const inner = size - pad * 2
  await page.setContent(`<html><body style="margin:0;background:${bg};width:${size}px;height:${size}px;display:grid;place-items:center">
    <div style="width:${inner}px;height:${inner}px">${svg.replace('<svg ', `<svg style="width:${inner}px;height:${inner}px;display:block" `)}</div></body></html>`)
  return page.screenshot({ type: 'png', omitBackground: bg === 'transparent', clip: { x: 0, y: 0, width: size, height: size } })
}

const sizes = { 16: null, 32: null, 48: null }
for (const s of Object.keys(sizes)) sizes[s] = await png(Number(s))
writeFileSync(join(site, 'favicon.ico'), ico(Object.entries(sizes).map(([s, b]) => [Number(s), b])))
writeFileSync(join(out, 'apple-touch-icon.png'), await png(180))
writeFileSync(join(out, 'icon-192.png'), await png(192))
writeFileSync(join(out, 'icon-512.png'), await png(512))
// Maskable: safe zone is the inner 80%, so inset the tile on a solid night background.
writeFileSync(join(out, 'icon-maskable-512.png'), await png(512, { pad: 64, bg: '#000000' }))

// Open Graph card: the headline over the hero's own picture (same markup, styles and ribbon as the home page).
// The page is served from disk under a made-up origin, so /styles.css, /fonts/… and /ribbon.js load as they do live.
const { ICONS, TAGLINE } = await import('../src/layout.mjs')
const { stageHtml } = await import('../src/stage.mjs')
const [line1, line2] = TAGLINE[0].split('. ').map((l, n) => (n ? l : l + '.'))
const og = `<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><style>
  html,body{width:1200px;height:630px;overflow:hidden}
  .og{width:1200px;height:630px;padding:42px 56px 0;container-type:inline-size}
  .og .top{display:flex;align-items:center;justify-content:space-between}
  .og .brand{font-size:32px}.og .brand .mark{width:34px;height:34px}
  .og .what{font-size:23px;font-weight:500;color:var(--muted)}
  .og h1{margin-top:20px;font-size:98px;font-weight:750;font-stretch:86%;letter-spacing:-.032em;word-spacing:.05em;line-height:.92}
  .og h1 span{display:block;white-space:nowrap}.og h1 span + span{text-align:right}
  .og .stage{margin-top:24px}.og .phone{width:238px}.og .laptop{width:424px}
</style></head><body>${ICONS}<div class="og">
  <div class="top"><span class="brand"><svg class="mark"><use href="#mark"/></svg>Narad</span><span class="what">Files, text and clipboard. Device to device.</span></div>
  <h1><span>${line1}</span><span>${line2}</span></h1>
  ${stageHtml({ still: true })}
</div><script src="/site.js"></script><script src="/ribbon.js"></script></body></html>`
await page.setViewportSize({ width: 1200, height: 630 })
await page.route('http://og.local/**', (route) => {
  const file = join(site, decodeURIComponent(new URL(route.request().url()).pathname))
  return existsSync(file) && statSync(file).isFile() ? route.fulfill({ path: file }) : route.fulfill({ status: 404, body: '' })
})
await page.route('http://og.local/card', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: og }))
await page.goto('http://og.local/card', { waitUntil: 'networkidle' })
await page.evaluate(() => document.fonts.ready)
await page.waitForTimeout(400)
writeFileSync(join(out, 'og.png'), await page.screenshot({ type: 'png' }))
await browser.close()
console.log('icons written to', site)

// ICO container with PNG-compressed entries (supported by every current browser and Windows ≥ Vista).
function ico(entries) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(entries.length, 4)
  const dir = []
  const blobs = []
  let offset = 6 + 16 * entries.length
  for (const [size, buf] of entries) {
    const e = Buffer.alloc(16)
    e.writeUInt8(size >= 256 ? 0 : size, 0); e.writeUInt8(size >= 256 ? 0 : size, 1)
    e.writeUInt8(0, 2); e.writeUInt8(0, 3); e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6)
    e.writeUInt32LE(buf.length, 8); e.writeUInt32LE(offset, 12)
    dir.push(e); blobs.push(buf); offset += buf.length
  }
  return Buffer.concat([header, ...dir, ...blobs])
}
