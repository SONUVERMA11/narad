// Shared page shell for the static site. `pnpm --filter @narad/site build` renders src/pages/*.mjs → *.html.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Deployment config: apps/site/site.config.json, each key overridable by env
// (SITE_URL, APP_URL, GITHUB_URL, CONTACT_EMAIL, DEVELOPER_NAME, DEVELOPER_URL).
//
// Nothing here needs a domain. With siteUrl "auto" the pages carry a placeholder origin, and the server that
// hosts them (apps/signaling, Node or Worker) swaps in whatever host the request came to. So the same build
// works on localhost, a preview URL or any domain that is pointed at it. Set SITE_URL only for hosting that
// cannot rewrite text (plain static hosting), where the address has to be baked in.
const cfg = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'site.config.json'), 'utf8'))
const pick = (env, value) => String(process.env[env] ?? value ?? 'auto').trim()
const isAuto = (v) => !v || v === 'auto'

export const ORIGIN_TOKEN = 'https://narad.invalid'
export const HOST_TOKEN = 'narad.invalid'

const siteRaw = pick('SITE_URL', cfg.siteUrl)
export const SITE_AUTO = isAuto(siteRaw)
export const SITE = SITE_AUTO ? ORIGIN_TOKEN : siteRaw.replace(/\/+$/, '')
export const HOST = SITE_AUTO ? HOST_TOKEN : new URL(SITE).host.replace(/^www\./, '')

/** "auto" = the app is served from the same origin, under /app/. Any other value is a full URL (split hosting). */
const appRaw = pick('APP_URL', cfg.appUrl)
export const APP = isAuto(appRaw) ? '/app/' : appRaw.replace(/\/*$/, '/')
export const APP_SAME_ORIGIN = APP.startsWith('/')
/** Absolute form for structured data, and a short form for sentences ("open example.com/app"). */
export const APP_ABS = APP_SAME_ORIGIN ? SITE + APP : APP
export const APP_LABEL = APP_SAME_ORIGIN ? `${HOST}/app` : (new URL(APP).host + new URL(APP).pathname).replace(/\/$/, '')

export const GITHUB = pick('GITHUB_URL', cfg.github).replace(/\/+$/, '')
const emailRaw = pick('CONTACT_EMAIL', cfg.email)
export const EMAIL = isAuto(emailRaw) ? `hello@${HOST}` : emailRaw
export const DEVELOPER = { name: process.env.DEVELOPER_NAME || cfg.developer?.name || '', url: process.env.DEVELOPER_URL || cfg.developer?.url || '' }
/** Search-engine ownership checks (Google Search Console, Bing Webmaster Tools): the content value of their meta tag. */
const VERIFY = { google: process.env.GOOGLE_SITE_VERIFICATION || cfg.verify?.google || '', bing: process.env.BING_SITE_VERIFICATION || cfg.verify?.bing || '' }

/** The line under the name. */
export const TAGLINE = ['Here to there. Nothing in between.', 'यहाँ से वहाँ। बीच में कोई नहीं।']

export const ICONS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<linearGradient id="g-flow" x1="16" y1="14" x2="48" y2="50" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#A9C8FF"/><stop offset="1" stop-color="#2563FF"/></linearGradient>
<symbol id="mark" viewBox="0 0 64 64"><g fill="none" stroke-linecap="round" stroke-width="9.5"><path d="M16 14v36M48 14v36" stroke="currentColor"/><path d="M16 14l32 36" stroke="url(#g-flow)"/></g></symbol>
<symbol id="i-lock" viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5"/></symbol>
<symbol id="i-x" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></symbol>
<symbol id="i-eye" viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></symbol>
<symbol id="i-eyeoff" viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 10.6a3 3 0 0 0 4.2 4.2M9.9 5.2A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 4.6-1.1"/></symbol>
<symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></symbol>
<symbol id="i-moon" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></symbol>
<symbol id="i-menu" viewBox="0 0 24 24"><path d="M4 8h16M4 16h16"/></symbol>
<symbol id="i-laptop" viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19.5h20"/></symbol>
<symbol id="i-phone" viewBox="0 0 24 24"><rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18.5h2"/></symbol>
<symbol id="i-file" viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></symbol>
<symbol id="i-text" viewBox="0 0 24 24"><path d="M5 6.5h14M5 12h14M5 17.5h8"/></symbol>
<symbol id="i-clip" viewBox="0 0 24 24"><path d="M9 3.5h6v3.5H9z"/><path d="M9 5.2H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7.2a2 2 0 0 0-2-2h-2"/></symbol>
<symbol id="i-chat" viewBox="0 0 24 24"><path d="M20 11.8a7.6 7.6 0 0 1-11.2 6.7L4 20l1.5-4.6A7.6 7.6 0 1 1 20 11.8z"/></symbol>
<symbol id="i-wifi" viewBox="0 0 24 24"><path d="M2.6 9.2a14 14 0 0 1 18.8 0M5.9 12.7a9 9 0 0 1 12.2 0M9.1 16.1a4.4 4.4 0 0 1 5.8 0"/><path d="M12 19.4h.01"/></symbol>
<symbol id="i-users" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0M16 5.1a3.2 3.2 0 0 1 0 5.8M21 20a6 6 0 0 0-3.6-5.5"/></symbol>
<symbol id="i-link" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/></symbol>
<symbol id="i-hash" viewBox="0 0 24 24"><path d="M5 9h14M5 15h14M10 4L8 20M16 4l-2 16"/></symbol>
<symbol id="i-browser" viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M3 9h18M6.5 6.8h.01M9.2 6.8h.01"/></symbol>
<symbol id="i-install" viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/></symbol>
<symbol id="i-cursor" viewBox="0 0 24 24"><path d="M5 3.5l5.2 15.5 2.4-6.4 6.4-2.4z"/></symbol>
<symbol id="i-copy" viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></symbol>
<symbol id="i-arrow" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></symbol>
<symbol id="i-film" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.4v5.2l4.6-2.6z"/></symbol>
<symbol id="i-folder" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></symbol>
<symbol id="i-share" viewBox="0 0 24 24"><path d="M12 15V4M8 7.5L12 4l4 3.5M6 11H5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-1"/></symbol>
</defs></svg>`

export const i = (name, cls = 'icon') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`
/** An icon on a small square of colour. */
export const ico = (name) => `<span class="ico">${i(name)}</span>`
export const en = (s) => `<span data-en>${s}</span>`
export const hi = (s) => `<span data-hi>${s}</span>`
export const bi = (e, h) => en(e) + hi(h)

const NAV = [
  ['/share-files-with-anyone', 'Send with a code', 'कोड से भेजें'],
  ['/send-large-files', 'Large files', 'बड़ी फाइलें'],
  ['/online-clipboard', 'Clipboard', 'क्लिपबोर्ड'],
  ['/#pricing', 'Pricing', 'कीमत'],
  ['/receive', 'Receive', 'पाएँ'],
]

/** "Have a code?" form; site.js sends the code to the app in the URL fragment. */
let codeSeq = 0
export const codeEntry = () => `<form class="code-entry" data-receive>
  <label for="code-${++codeSeq}">${bi('Have a code?', 'कोड है?')}</label>
  <input id="code-${codeSeq}" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="6 digits" data-ph-hi="6 अंक" autocomplete="one-time-code" aria-label="6-digit code" />
  <button type="submit">${bi('Receive', 'पाएँ')}</button>
</form>`

export const openBtn = (cls = 'btn btn-primary', e = 'Open Narad', h = 'Narad खोलें') => `<a class="${cls}" href="${APP}" data-app-link>${bi(e, h)}</a>`
/** "Download app": the install guide (/install), which hands off to the app's own install sheet. */
export const downloadBtn = (cls = 'btn') => `<a class="${cls}" href="/install">${i('install')}${bi('Download app', 'ऐप डाउनलोड')}</a>`

export function shell({ path, title, description, body, jsonld = [], ogImage = `${SITE}/brand/og.png`, noindex = false, scripts = [], lang = 'en' }, ver = '1') {
  const url = SITE + (path === '/' ? '/' : path)
  const ld = jsonld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n')
  const dev = DEVELOPER.name ? (DEVELOPER.url ? `<a href="${DEVELOPER.url}" rel="author">${DEVELOPER.name}</a>` : DEVELOPER.name) : ''
  const navLinks = (extra = '') => NAV.map(([href, e, h]) => `<a href="${href}"${href === path ? ' aria-current="page"' : ''}${extra}>${bi(e, h)}</a>`)
  return `<!doctype html>
<!-- Narad${DEVELOPER.name ? ` · Developed by ${DEVELOPER.name}` : ''} · ${new Date().toISOString().slice(0, 10)} -->
<html lang="${lang}" data-app="${APP}">
<head>
<meta charset="utf-8" />${DEVELOPER.name ? `\n<meta name="author" content="${DEVELOPER.name}" />` : ''}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />${VERIFY.google ? `\n<meta name="google-site-verification" content="${VERIFY.google}" />` : ''}${VERIFY.bing ? `\n<meta name="msvalidate.01" content="${VERIFY.bing}" />` : ''}
<meta name="robots" content="${noindex ? 'noindex' : 'index, follow, max-image-preview:large, max-snippet:-1'}" />
<title>${title}</title>
<meta name="description" content="${description}" />
<link rel="canonical" href="${url}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Narad" />
<meta property="og:url" content="${url}" />
<meta property="og:title" content="${title}" />
<meta property="og:description" content="${description}" />
<meta property="og:image" content="${ogImage}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="color-scheme" content="dark light" />
<meta name="theme-color" content="#000000" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png" />
<link rel="manifest" href="/site.webmanifest" />
<link rel="preload" href="/fonts/anek-latin-latin-wdth-normal.woff2" as="font" type="font/woff2" crossorigin />
<link rel="stylesheet" href="/styles.css?v=${ver}" />
<script>(function(){var d=document.documentElement;try{if(localStorage.getItem('narad:theme')==='light')d.setAttribute('data-theme','light');}catch(e){}try{d.lang=localStorage.getItem('narad:lang')||(d.lang==='hi'||navigator.language.indexOf('hi')===0?'hi':'en');}catch(e){}})();</script>
${ld}
</head>
<body>
${ICONS}
<header class="site-header">
  <div class="wrap">
    <a class="brand" href="/" aria-label="Narad home"><svg class="mark" aria-hidden="true"><use href="#mark"/></svg>Narad</a>
    <nav class="site-nav" aria-label="Primary">
      ${navLinks().join('\n      ')}
    </nav>
    <div class="right">
      <button class="lang" data-lang-btn onclick="toggleLang()" aria-label="Switch language">हिंदी</button>
      <button class="icon-btn theme" onclick="toggleTheme()" aria-label="Switch between dark and light">${i('sun', 'icon sun')}${i('moon', 'icon moon')}</button>
      ${downloadBtn('btn btn-sm cta dl')}
      ${openBtn('btn btn-primary btn-sm cta')}
      <button class="icon-btn menu-btn" onclick="toggleMenu()" aria-label="Menu" aria-expanded="false" aria-controls="menu"><span class="open">${i('menu')}</span><span class="close">${i('x')}</span></button>
    </div>
  </div>
</header>
<div class="menu" id="menu">
  <nav aria-label="Menu">
    ${navLinks().join('\n    ')}
  </nav>
  <div class="menu-foot">
    ${openBtn()}
    ${downloadBtn()}
    <div class="menu-toggles">
      <button class="lang" data-lang-btn onclick="toggleLang()" aria-label="Switch language">हिंदी</button>
      <button class="icon-btn theme" onclick="toggleTheme()" aria-label="Switch between dark and light">${i('sun', 'icon sun')}${i('moon', 'icon moon')}</button>
    </div>
  </div>
</div>
<main id="top">
${body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <div class="foot-grid">
      <div class="foot-brand">
        <a class="brand" href="/"><svg class="mark" aria-hidden="true"><use href="#mark"/></svg>Narad</a>
        <p class="foot-line">${bi(TAGLINE[0], TAGLINE[1])}</p>
        <p class="foot-note">${bi('Files, text and your clipboard, sent straight from one device to another. Encrypted end to end, never stored. Made in India.', 'फाइल, टेक्स्ट और क्लिपबोर्ड, सीधे एक डिवाइस से दूसरे पर। End‑to‑end encrypted, कहीं store नहीं। भारत में बना।')}</p>
      </div>
      <div><h4>${bi('Use it for', 'किस काम के लिए')}</h4><ul>
        <li><a href="/share-files-with-anyone">${bi('Sharing files with anyone', 'किसी को भी फाइल भेजना')}</a></li>
        <li><a href="/send-large-files">${bi('Sending large files', 'बड़ी फाइलें भेजना')}</a></li>
        <li><a href="/online-clipboard">${bi('An online clipboard', 'ऑनलाइन क्लिपबोर्ड')}</a></li>
        <li><a href="/airdrop-alternative">${bi('AirDrop on Windows and Android', 'Windows और Android पर AirDrop')}</a></li>
        <li><a href="/receive">${bi('Receiving with a code', 'कोड से पाना')}</a></li>
      </ul></div>
      <div><h4>${bi('Guides', 'गाइड')}</h4><ul>
        <li><a href="/file-transfer">${bi('Online file transfer', 'ऑनलाइन फाइल ट्रांसफर')}</a></li>
        <li><a href="/transfer-files-phone-to-pc">${bi('Phone to PC, no cable', 'फ़ोन से PC, बिना केबल')}</a></li>
        <li><a href="/android-to-iphone">${bi('Android ↔ iPhone', 'Android ↔ iPhone')}</a></li>
        <li><a href="/copy-paste-between-devices">${bi('Copy paste between devices', 'डिवाइसों के बीच copy paste')}</a></li>
        <li><a href="/send-text-to-phone">${bi('Send text to your phone', 'फ़ोन पर टेक्स्ट भेजें')}</a></li>
        <li><a href="/peer-to-peer-file-transfer">${bi('Peer‑to‑peer transfer', 'Peer‑to‑peer ट्रांसफर')}</a></li>
        <li><a href="/wetransfer-alternative">${bi('WeTransfer alternative', 'WeTransfer का विकल्प')}</a></li>
        <li><a href="/snapdrop-alternative">${bi('Snapdrop alternative', 'Snapdrop का विकल्प')}</a></li>
        <li><a href="/what-is-narad">${bi('What is Narad?', 'Narad क्या है?')}</a></li>
        <li><a href="/hi">हिंदी में</a></li>
      </ul></div>
      <div><h4>${bi('Product', 'प्रोडक्ट')}</h4><ul>
        <li><a href="${APP}" data-app-link>${bi('Web app', 'Web app')}</a></li>
        <li><a href="/install">${bi('Download the app', 'ऐप डाउनलोड करें')}</a></li>
        <li><a href="/#extension">${bi('Chrome extension', 'Chrome extension')}</a></li>
        <li><a href="/#pricing">${bi('Pricing', 'कीमत')}</a></li>
        <li><a href="${GITHUB}/tree/main/infra/selfhost">${bi('Self‑hosting', 'Self‑hosting')}</a></li>
      </ul></div>
      <div><h4>${bi('Trust', 'भरोसा')}</h4><ul>
        <li><a href="${GITHUB}/blob/main/SECURITY.md">${bi('Security model', 'Security model')}</a></li>
        <li><a href="${GITHUB}/blob/main/PRIVACY.md">${bi('Privacy', 'प्राइवेसी')}</a></li>
        <li><a href="${GITHUB}">${bi('Source code', 'Source code')}</a></li>
        <li><a href="mailto:${EMAIL}">${bi('Write to us', 'हमें लिखें')}</a></li>
      </ul></div>
    </div>
    <div class="foot-bottom">
      <span>© 2026 Narad. ${bi('Made in India.', 'भारत में बना।')}</span>
      ${dev ? `<span class="dev-tag">Developed by ${dev}</span>` : ''}
    </div>
  </div>
</footer>
<div class="dock" data-dock>
  ${openBtn()}
  <a class="btn" href="/receive">${bi('I have a code', 'मेरे पास कोड है')}</a>
</div>
<script src="/site.js?v=${ver}"></script>${scripts.map((src) => `\n<script src="${src}?v=${ver}" defer></script>`).join('')}
</body>
</html>
`
}

/** Shared JSON-LD blocks */
/** The names people (and AI answer engines) use for Narad: one entity, so brand searches resolve to this site. */
export const NAMES = ['Narad', 'Narad app', 'नारद', 'Narad file sharing', 'Narad file transfer', 'Narad online clipboard']
export const ORG = {
  '@context': 'https://schema.org', '@type': 'Organization', '@id': `${SITE}/#org`, name: 'Narad', alternateName: NAMES.slice(1), url: SITE,
  logo: `${SITE}/brand/icon-512.png`, email: EMAIL, sameAs: [GITHUB],
  description: 'Narad makes free, browser-based, peer-to-peer file transfer and an online clipboard: send files of any size, text and clipboard between any devices, end-to-end encrypted, nothing stored on a server.',
  ...(DEVELOPER.name ? { founder: { '@type': 'Person', name: DEVELOPER.name } } : {}),
}
export const WEBSITE = { '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${SITE}/#website`, name: 'Narad', alternateName: NAMES.slice(1), url: SITE, inLanguage: ['en', 'hi'], publisher: { '@id': `${SITE}/#org` } }
export const APP_LD = {
  '@context': 'https://schema.org', '@type': ['SoftwareApplication', 'WebApplication'], '@id': `${SITE}/#app`, name: 'Narad', alternateName: NAMES.slice(1), url: APP_ABS, applicationCategory: 'UtilitiesApplication', applicationSubCategory: 'File transfer', operatingSystem: 'Android, iOS, Windows, macOS, Linux, ChromeOS (any modern browser); Chrome extension', browserRequirements: 'Requires a modern browser with WebRTC', publisher: { '@id': `${SITE}/#org` },
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
  description: 'Free online file sharing: send files of any size, text and your clipboard to any device with a 6-digit code. End-to-end encrypted, peer-to-peer, nothing stored on a server.',
  featureList: ['Send files online with a 6-digit code', 'No account or sign-up', 'No file size limit', 'End-to-end encryption (AES-256-GCM)', 'Online clipboard sync between devices', 'Works on Windows, macOS, Linux, Android, iPhone browsers', 'Resumes after Wi-Fi drops', 'Delivery confirmed by the receiving device'],
}
export const faqLd = (items) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) })
export const crumbs = (list) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: list.map(([name, url], idx) => ({ '@type': 'ListItem', position: idx + 1, name, item: SITE + url })) })
export const howTo = (name, steps, description) => ({ '@context': 'https://schema.org', '@type': 'HowTo', name, description, totalTime: 'PT1M', step: steps.map(([n, t]) => ({ '@type': 'HowToStep', name: n, text: t })) })

/** Markup helpers */
const faqItem = ([q, a, qh, ah]) => `<details><summary>${qh ? bi(q, qh) : q}</summary><p>${ah ? bi(a, ah) : a}</p></details>`
/** `cols: 2` splits the list into two side-by-side columns (home page); article pages keep one. */
export const faqHtml = (items, cols = 1) => {
  if (cols !== 2) return `<div class="faq">${items.map(faqItem).join('')}</div>`
  const half = Math.ceil(items.length / 2)
  return `<div class="faq two"><div>${items.slice(0, half).map(faqItem).join('')}</div><div>${items.slice(half).map(faqItem).join('')}</div></div>`
}
/** Article pages: the two things a reader can do, pinned beside the text on wide screens. */
export const sideCard = () => `<aside class="side" aria-label="Start here"><div class="side-card">
  <b>${bi('Got a code?', 'कोड मिला?')}</b>
  <p>${bi('Type the six digits. The app opens and the transfer starts.', 'छह अंक डालें। App खुलेगा और transfer शुरू होगा।')}</p>
  ${codeEntry()}
  <b class="next">${bi('Sending instead?', 'भेजना है?')}</b>
  <p>${bi('Open Narad on both devices. That is the whole setup.', 'दोनों डिवाइस पर Narad खोलो। बस यही पूरा setup है।')}</p>
  ${openBtn('btn btn-light')}
  <div class="tape" aria-hidden="true"><i></i><i></i><i></i></div>
</div></aside>`
export const receiveBox = () => `<div class="recv">
  <div class="txt"><b>${bi('Got a code?', 'कोड मिला?')}</b><span>${bi('Type the six digits. The app opens and the transfer starts, device to device.', 'छह अंक डालें। App खुलेगा और transfer डिवाइस‑से‑डिवाइस शुरू होगा।')}</span></div>
  ${codeEntry()}
</div>`
export const related = (links) => `<nav class="related" aria-label="Related">${links.map(([href, t, s]) => `<a href="${href}"><span>${t}<small>${s}</small></span>${i('arrow')}</a>`).join('')}</nav>`
/** Closing slab: the one solid block of brand blue on every page, finished with the ribbon's other three colours. */
export const ctaBand = () => `<section class="final"><div class="wrap"><div class="slab">
  <div>
    <h2>${bi('Open it on two devices. That is the whole setup.', 'दो डिवाइस पर खोलो। बस यही पूरा setup है।')}</h2>
    <div class="final-row">${openBtn('btn btn-light')}${codeEntry()}</div>
  </div>
  <ol class="slab-steps">
    <li><b>${bi('Open Narad on both devices', 'दोनों डिवाइस पर Narad खोलो')}</b><span>${bi('Any browser. No sign‑up.', 'कोई भी ब्राउज़र। Sign‑up नहीं।')}</span></li>
    <li><b>${bi('Drop in what you want to send', 'जो भेजना है, डाल दो')}</b><span>${bi('Files, folders, text or your clipboard.', 'फाइल, फ़ोल्डर, टेक्स्ट या क्लिपबोर्ड।')}</span></li>
    <li><b>${bi('Tap the device, or read out the code', 'डिवाइस पर tap करो, या कोड बोल दो')}</b><span>${bi('It goes straight across.', 'सीधा पहुँच जाता है।')}</span></li>
  </ol>
  <div class="tape" aria-hidden="true"><i></i><i></i><i></i></div>
</div></div></section>`
