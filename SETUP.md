# Narad — Setup Guide (quick start)

पूरा production walkthrough `GO-LIVE.md` में है। यह file सिर्फ़ वो बातें जो सबसे पहले चाहिए।

## 1. Install और local run

```bash
# ज़रूरी: Node 22, pnpm 9  (corepack enable && corepack prepare pnpm@9.12.0 --activate)
pnpm install
pnpm dev            # signaling ws://localhost:8794/ws  +  web app http://localhost:5173
```
पूरा product एक ही port पर, जैसा production में चलता है (site `/`, web app `/app/`, signaling `/ws`):
```bash
pnpm start          # bundle बनाता है (release/narad-web) और http://localhost:8794 पर serve करता है
pnpm serve          # सिर्फ़ serve, जब bundle पहले से बना हो
```
सिर्फ़ landing site के design पर काम करना हो (Cloudflare Pages जैसा, clean URLs के साथ; host वाला placeholder इसमें नहीं भरता, वह `pnpm start` में भरता है):
```bash
cd apps/signaling && npx wrangler pages dev ../site --port 8098
```

Tests:
```bash
pnpm -r --filter '!./e2e' test        # unit
E2E_SIGNALING_PORT=8796 pnpm e2e      # Playwright (browser में असली WebRTC transfers)
cd e2e && E2E_UNIFIED=1 npx playwright test --grep-invert extension   # वही suite one‑origin bundle पर (port 8797, app /app/ पर)
```

## 2. Developer का नाम बदलना ("Developed by …")

**Website (footer, `<meta name="author">`, HTML comment):** `apps/site/site.config.json`
```json
"developer": { "name": "SONU VERMA", "url": "https://your-site.com" }
```
फिर site दोबारा build करके commit करें:
```bash
pnpm --filter @narad/site build
```
(`url` खाली रखो तो नाम बिना link दिखेगा।)

**Web app (नीचे footer में):** build‑time environment variable
```bash
VITE_DEVELOPER_NAME="SONU VERMA" VITE_DEVELOPER_URL="https://your-site.com" pnpm bundle
```
हमेशा के लिए: यही दो keys `apps/web/.env.production` में रखो (`apps/web/.env.production.example` में उदाहरण है); `pnpm bundle` और `pnpm deploy:cf` उन्हें खुद पढ़ लेते हैं।

Env से भी site का नाम override हो सकता है (CI में): `DEVELOPER_NAME`, `DEVELOPER_URL`।

## 3. Domain / app URL

**कुछ set नहीं करना पड़ता।** Site, web app और signaling एक ही origin से चलते हैं (site `/`, app `/app/`, signaling `/ws`), और build में कोई hostname नहीं होता। `localhost`, `narad.<you>.workers.dev` या अपना domain: जिस नाम पर server चले, वहीं सब चलता है, बिना rebuild के।

Config एक file में है: `apps/site/site.config.json`
```json
{
  "siteUrl": "auto",      ← "auto" = जिस host पर request आए वही (canonical, sitemap, OG, JSON‑LD में server भरता है)
  "appUrl": "auto",       ← "auto" = उसी origin पर /app/
  "email": "auto",        ← "auto" = hello@<host>; अपना domain न हो तो यहाँ असली email लिखें
  "github": "https://github.com/<user>/narad",
  "developer": { "name": "SONU VERMA", "url": "" }
}
```
बदलने के बाद `pnpm --filter @narad/site build` → `index.html`, `sitemap.xml`, `robots.txt`, `llms.txt`, `_redirects` दोबारा बनते हैं। Env override: `SITE_URL`, `APP_URL`, `GITHUB_URL`, `CONTACT_EMAIL`।

**कोई page fail नहीं होता, क्योंकि:**
- Site के links उसी origin के `/app/` पर जाते हैं, और web app उसी host के `/ws` से जुड़ता है। दूसरा कोई host चाहिए ही नहीं।
- Pages में host की जगह एक placeholder होता है जिसे server हर request पर असली host से भर देता है, इसलिए preview या नए domain पर भी canonical और sitemap सही रहते हैं।
- `404.html` + `_redirects` (`/app`, `/share`, `/clipboard`, `/code`, `/privacy`…) पुराने/गलत URLs सँभालते हैं।

**DNS में बस एक नाम चाहिए** (वह भी optional: `*.workers.dev` पर बिना domain के चलता है):

| Host | Cloudflare project | Source |
|---|---|---|
| `example.com` | Worker `narad`: site + `/app/` + `/ws` | `pnpm deploy:cf` (= `pnpm bundle` + `wrangler deploy`) |

**Split setup (optional):** site, app और signaling अलग‑अलग hosts पर भी चल सकते हैं। तब पते build के समय देने होते हैं: site के लिए `SITE_URL` और `APP_URL`, web app के लिए `VITE_SIGNALING_URL` (`GO-LIVE.md` §7a)।

## 4. Brand / रंग / tagline

Website का design system “Taar” है: काला page, सफ़ेद text, और चार रंग जिनका हर जगह एक ही मतलब है।

| रंग | Token (`apps/site/styles.css` के ऊपर) | मतलब |
|---|---|---|
| नीला `#2563FF` | `--blue` | फाइलें; brand का रंग और हर primary button |
| Lime `#C9F73A` | `--lime` | टेक्स्ट और links |
| Violet `#7C4DFF` | `--violet` | क्लिपबोर्ड |
| Pink `#FF3D8E` | `--pink` | चैट |

- रंग बदलना हो तो यही चार tokens बदलें, और hero के ribbon के लिए `apps/site/ribbon.js` में `STRANDS` (वही चार रंग, RGB में)।
- App में नीला: `apps/web/src/index.css` में `--color-accent-*`; extension में `apps/extension/src/popup/popup.css`।
- Tagline: site पर `apps/site/src/layout.mjs` में `TAGLINE`; app में `apps/web/src/i18n.ts` में `tagline` (English और हिंदी दोनों)।
- Hero की दोनों screens का content: `apps/site/src/stage.mjs`।
- Logo/favicon/share card दोबारा: `pnpm --filter @narad/site icons`; extension icons: `pnpm --filter ./apps/extension icons`।

## 5. Chrome extension test करना

```bash
pnpm pack:extension      # → release/narad-extension (folder) + release/narad-extension.zip
```
Developer mode में load करने और हर feature जाँचने के steps: **`EXTENSION-TEST.md`**।

## 6. Research और आगे का plan

लोग किन दिक्कतों से जूझते हैं, Narad क्या हल करता है, क्या बाकी है, और Android/iOS app का plan: **`RESEARCH.md`**।

## 7. Deploy

**Free plan पर, किसी भी device से, `workers.dev` link के साथ live test:** पूरा guide **`FREE-DEPLOY.md`** (सिर्फ़ browser से भी हो जाता है)।

```bash
pnpm deploy:cf      # bundle + Cloudflare Worker: site, web app और signaling एक ही host पर
                    # → https://narad.<you>.workers.dev (अपना domain बाद में जोड़ सकते हैं, rebuild नहीं चाहिए)
```
Self‑host (एक VPS, Docker, एक hostname): `infra/selfhost/README.md`।
Step‑by‑step (accounts, secrets, Worker, TURN, billing, Chrome Web Store, monitoring): **`GO-LIVE.md`**।
हर deploy से पहले:
```bash
SIGNALING_URL=wss://<आपका host>/ws ./scripts/preflight.sh
```
