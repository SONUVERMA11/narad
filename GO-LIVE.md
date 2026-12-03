# Narad — Go‑Live Guide (production setup, step by step)

यह guide शून्य से live तक ले जाती है। हर step में **क्या**, **क्यों** और **exact command** है।

**अपना domain होना ज़रूरी नहीं।** Site, web app और signaling तीनों **एक ही origin** से चलते हैं, और build में कहीं कोई hostname नहीं लिखा होता। जिस भी नाम पर server चले (`localhost`, `narad.<you>.workers.dev`, या आपका कोई भी domain) तीनों वहीं काम करते हैं: न rebuild, न config में कोई बदलाव। नीचे जहाँ `example.com` लिखा है, वहाँ अपना hostname पढ़ें।

| Path | क्या है | कहाँ से आता है |
|---|---|---|
| `/` | Landing site (`apps/site`) | bundle (static files) |
| `/app/` | Web app (`apps/web`) | bundle (static files) |
| `/ws`, `/ice`, `/push/*`, `/health` | Signaling (`apps/signaling`) | वही Worker / Node server |

| Piece | Host | URL (example) | Cost |
|---|---|---|---|
| Site + web app + signaling | **एक** Cloudflare Worker (Static Assets + Durable Objects), या एक Node server (§13) | `https://narad.<you>.workers.dev` या `https://example.com` | ₹0 → Workers Paid ($5/mo) when traffic grows |
| TURN relay (`infra/turn`) | one small VPS (coturn) | `turn:turn.example.com:3478` | ~₹400/mo (पहले दिन से लगाएँ) |
| Billing (`apps/billing`) | Cloudflare Workers + KV | `https://billing.example.com` | ₹0 (Razorpay fees only) |
| Chrome extension (`apps/extension`) | Chrome Web Store | store listing | $5 one‑time |

Content कभी किसी server से नहीं गुज़रता; सिर्फ़ signaling (introductions) और optional TURN (encrypted bytes) host होते हैं। इसलिए यह पूरा stack लगभग मुफ़्त में चलता है।

---

## 0. आपको क्या चाहिए (accounts + tools)

Accounts:
- **Domain** (optional; Cloudflare Registrar सबसे आसान: DNS automatically वहीं रहता है)। Domain के बिना भी `*.workers.dev` पते पर सब चलता है।
- **Cloudflare** account (Workers, KV, Durable Objects — Durable Objects के लिए Workers Paid plan चाहिए, $5/month; free plan पर `wrangler deploy` DO migration पर रुक जाएगा)
- **GitHub** account (CI + auto‑deploy)
- **Razorpay** account (सिर्फ़ Team plan बेचने के लिए; launch के दिन ज़रूरी नहीं)
- **Chrome Web Store developer** account ($5)

Tools (local machine):
```bash
node -v      # 22.x
pnpm -v      # 9.x  (corepack enable && corepack prepare pnpm@9.12.0 --activate)
gh --version # GitHub CLI, logged in: gh auth status
```
```bash
pnpm install
npx --prefix apps/signaling wrangler login     # browser खुलेगा, Cloudflare से जोड़ें (एक बार)
```

---

## 1. Domain + DNS (optional)

Domain नहीं है तो यह step छोड़ दें: §4 का deploy `https://narad.<you>.workers.dev` पर पूरा product दे देता है (site, app, signaling)।

Domain है तो:

1. Cloudflare dashboard → **Add a site** → `example.com` → nameservers registrar पर बदलें (Cloudflare Registrar से खरीदा हो तो कुछ नहीं करना)।
2. DNS records अभी **मत** बनाएँ; Worker में custom domain जोड़ते समय (§4) Cloudflare खुद बनाता है। **एक ही hostname** काफ़ी है: `app.` या `signaling.` जैसे अलग नाम नहीं चाहिए। सिर्फ़ TURN के लिए बाद में एक `A` record लगेगा (§6)।
3. SSL/TLS → **Full (strict)**; Edge Certificates → **Always Use HTTPS** on, **HSTS** on (हमारे `_headers` भी HSTS भेजते हैं)।

---

## 2. Secrets बनाएँ (एक बार, password manager में रखें)

```bash
# TURN: coturn और signaling दोनों को एक ही secret
openssl rand -hex 32

# Push nudge (optional): VAPID key pair
node apps/signaling/scripts/vapid-keys.mjs

# Team licenses: ES256 key pair
node packages/license/scripts-keys.mjs
```

कहाँ क्या जाता है:

| Value | Narad worker (`apps/signaling`) | Billing worker | coturn VPS |
|---|---|---|---|
| `TURN_SECRET` | secret | — | `--static-auth-secret` |
| `TURN_URLS` | var | — | — |
| `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` | var | — | — |
| `VAPID_PRIVATE_KEY` | secret | — | — |
| `LICENSE_PUBLIC_KEY` | var | var | — |
| `LICENSE_PRIVATE_KEY` | — | secret | — |
| `RAZORPAY_KEY_ID` | — | var | — |
| `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | — | secret | — |

**var** = `wrangler.toml` `[vars]` में (git में जा सकता है)। **secret** = `wrangler secret put NAME` (कभी git में नहीं)। `.gitignore` पहले से `.env*` रोकता है; `scripts/preflight.sh` committed private keys पकड़ता है।

---

## 3. GitHub repo + CI

```bash
cd /path/to/NARAD
gh repo create narad --private --source=. --remote=origin --push     # या --public (open core)
```
Push के बाद **Actions** tab में `CI` चलेगा: typecheck, unit tests, builds, Playwright e2e (extension सहित)। हरा होने तक आगे न बढ़ें।

Landing page में placeholder links बदलें (एक बार):
```bash
sed -i '' 's#github.com/narad-app/narad#github.com/<your-user>/narad#g' apps/site/index.html
```
Repo private है तो footer/FAQ के GitHub links हटा दें या `SECURITY.md`/`PRIVACY.md` को `apps/site/` में HTML pages बना कर वहाँ link करें।

---

## 4. Deploy → Cloudflare Worker (site + web app + signaling एक साथ)

एक ही Worker तीनों काम करता है: signaling (`/ws`, `/ice`, `/push/*`, `/health`) खुद सँभालता है, और site (`/`) व web app (`/app/`) **Workers Static Assets** से देता है (`wrangler.toml` का `[assets]` → `release/narad-web`)। `apps/signaling/wrangler.toml` पहले से production‑ready है। बस values भरें:

```bash
cd apps/signaling
npx wrangler secret put TURN_SECRET            # §2 वाला hex (TURN न हो तो यह step छोड़ें)
npx wrangler secret put VAPID_PRIVATE_KEY      # optional
```
बाकी settings (`TURN_URLS`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `LICENSE_PUBLIC_KEY`, या Cloudflare relay के `CF_TURN_KEY_ID` / `CF_TURN_API_TOKEN`) dashboard में Worker → Settings → **Variables and Secrets** से डालें, या `wrangler.toml` में `[vars]` table बनाकर। `keep_vars = true` होने से dashboard वाली values अगले deploy पर नहीं मिटतीं।

> सिर्फ़ free plan और `workers.dev` link पर, किसी भी device से live test करना हो तो छोटा रास्ता: **`FREE-DEPLOY.md`**।

Push nudge चाहिए तो KV बनाएँ और toml में uncomment करें:
```bash
npx wrangler kv namespace create PUSH          # id print होगा → [[kv_namespaces]] block
```

Deploy (repo root से):
```bash
pnpm deploy:cf        # = pnpm bundle && pnpm --filter @narad/signaling deploy:cf
                      # → https://narad.<you>.workers.dev
```
`pnpm bundle` पहले `release/narad-web` बनाता है: site root पर, web app `app/` में, और दोनों के `_headers` व `_redirects` मिलाकर। फिर `wrangler deploy` उसी folder को Worker के साथ upload करता है। एक command, एक host।

Verify (अपना hostname लगाएँ):
```bash
H=https://narad.<you>.workers.dev
curl $H/health            # {"ok":true}
curl $H/ice               # STUN (+TURN with short-lived creds)
curl -I $H/app/           # 200: web app
curl $H/robots.txt        # Sitemap: वाली line में यही host दिखना चाहिए
```

**Custom domain (optional):** Dashboard → Workers & Pages → `narad` → Settings → **Domains & Routes** → Add → Custom domain `example.com` (DNS खुद बनेगा)। चाहें तो toml में `routes = [...]` uncomment करके दोबारा deploy करें; सिर्फ़ अपना domain जवाब दे, इसके लिए `workers_dev = false`। **Rebuild नहीं चाहिए:** वही upload नए domain पर canonical URLs, sitemap, OG tags और app के links उसी domain के बना देता है।

---

## 5. Local में वही चीज़, और यह कैसे काम करता है

```bash
pnpm start            # bundle बनाता है, फिर सब कुछ http://localhost:8794 पर: site /, app /app/, signaling /ws
pnpm serve            # सिर्फ़ serve (bundle पहले से बना हो)
```
Port 8794 जानबूझकर है: packed Chrome extension का default server `ws://localhost:8794/ws` है, इसलिए extension और web app बिना किसी setting के इसी server पर मिलते हैं।

एक ही build हर host पर कैसे चलता है:
- **Web app** base path `/app/` पर बनता है और signaling का पता relative है (`VITE_SIGNALING_URL=/ws`)। Browser उसे उसी host पर `ws://` या `wss://` बना लेता है जहाँ से page आया; `/ice` और `/push/*` भी वहीं से आते हैं। App जो links देता है (`…/app/#code=…`, invite, pairing QR) वे भी उसी host के होते हैं।
- **Site** के pages, `sitemap.xml` और `robots.txt` में असली पते की जगह एक placeholder होता है (`https://narad.invalid`)। Server हर request पर उसे उसी host से बदल देता है जिस पर request आई, इसलिए canonical, Open Graph और sitemap हर domain पर सही रहते हैं।
- **Headers:** site की सख़्त CSP (`connect-src 'none'`) सिर्फ़ site पर लगती है; `/app/*` को app की अपनी policy मिलती है (`apps/web/public/_headers`: HSTS, nosniff, frame‑deny)। Hashed assets एक साल cache होते हैं; `sw.js` no‑cache है ताकि updates तुरंत पहुँचें।

Verify (दो devices, एक ही Wi‑Fi): `https://example.com/app/` दोनों पर खोलें → एक‑दूसरे को sabha में दिखें → एक file भेजें → दोनों पर वही 4 emoji (SAS)। फिर mobile data पर एक device: Pair (6‑digit code) → contact दिखे → transfer चले।

---

## 6. TURN relay (coturn) — strict office firewalls के लिए

**बिना server का रास्ता:** Cloudflare Realtime TURN (पहले 1,000 GB हर महीने free) सिर्फ़ दो secrets से लग जाता है: `CF_TURN_KEY_ID` और `CF_TURN_API_TOKEN`। Steps: `FREE-DEPLOY.md` §6। नीचे अपना coturn चलाने का तरीका है; दोनों में से एक ही चाहिए।

**इसे पहले दिन से लगाएँ।** LAN और ज़्यादातर home networks बिना TURN चलते हैं, पर office, college और कुछ mobile networks सीधा connection रोक देते हैं (मोटे तौर पर हर पाँच में से एक connection को relay चाहिए)। उन users को Narad "चलता ही नहीं" दिखेगा, और वे दोबारा नहीं आएँगे। Relay सिर्फ़ encrypted bytes आगे बढ़ाता है; उन्हें पढ़ नहीं सकता। एक छोटा VPS (Hetzner CX22 / Contabo, public IPv4):

```bash
# VPS पर
apt install -y docker.io docker-compose-plugin
git clone https://github.com/<your-user>/narad && cd narad/infra/turn
TURN_SECRET=<§2 hex> TURN_REALM=turn.example.com TURN_PUBLIC_IP=<VPS IP> docker compose up -d
```
Firewall: UDP+TCP 3478, TCP 5349, UDP 49160–49200 खोलें। DNS: `A turn.example.com → <VPS IP>` (proxy **off**, grey cloud)।
`turns:` (TLS, port 5349) के लिए cert चाहिए: `certbot certonly --standalone -d turn.example.com` और coturn को `--cert`/`--pkey` दें (`infra/turn/README.md`)।

Worker को बताएँ: `apps/signaling/wrangler.toml` में
```toml
TURN_URLS = "turn:turn.example.com:3478?transport=udp,turn:turn.example.com:3478?transport=tcp,turns:turn.example.com:5349"
```
और redeploy (`pnpm deploy:cf`)। Domain न हो तो hostname की जगह सीधे VPS का IP लिखें (`turn:<VPS IP>:3478?transport=udp`, …); सिर्फ़ `turns:` (TLS) के लिए hostname और certificate चाहिए। Test: https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/ में `/ice` से मिले username/credential डालें → `relay` candidate दिखे।

---

## 7. Landing site (content + SEO)

Site का अलग deploy नहीं है: वह bundle का हिस्सा है और §4 के उसी Worker से `/` पर आती है।

Go‑live से पहले देख लें: contact email (config में `"email": "auto"` का मतलब `hello@<आपका host>` है; वह mailbox सच में बनाएँ, जैसे Cloudflare Email Routing जो मुफ़्त है और आपके Gmail पर forward करता है; अपना domain न हो तो config में असली email लिखें, §7a) और prices। `robots.txt`, `sitemap.xml`, canonical और OG image (`brand/og.png`) हर domain पर अपने‑आप सही रहते हैं (§5); domain बदलने पर इनमें कुछ बदलना नहीं पड़ता। OG preview check: https://www.opengraph.xyz/ ।

Brand assets दोबारा बनाने हों: `pnpm --filter @narad/site icons`। Page content `apps/site/src/pages/*.mjs` में है; बदलने के बाद `pnpm --filter @narad/site build` चलाएँ और generated HTML commit करें (sitemap + llms.txt भी बनते हैं)। `pnpm bundle` यही build पहले खुद चला लेता है।

SEO/AI‑search setup जो पहले से है: हर page पर unique title/description/canonical, JSON‑LD (Organization, SoftwareApplication, FAQPage, HowTo, BreadcrumbList), `robots.txt`, `sitemap.xml`, `llms.txt`, OG image, HSTS + CSP headers। Launch के बाद: Google Search Console में sitemap submit, Bing Webmaster में भी (Copilot इसी index से citations लेता है), और हर keyword page को 1–2 asli backlinks (Product Hunt, Reddit r/selfhosted, Hacker News) दिलाएँ।

---

## 7a. Domain, links और "Developed by" नाम set करना

Site और app **domain‑agnostic** हैं: कहीं कोई domain लिखना नहीं पड़ता, और जिस भी host पर deploy करो, links अपने‑आप सही बनते हैं।

**एक जगह config** — `apps/site/site.config.json`:
```json
{
  "siteUrl": "auto",        ← "auto" = जिस host पर request आए वही (server भरता है)। पूरा URL सिर्फ़ split setup में
  "appUrl": "auto",         ← "auto" = उसी origin पर /app/। पूरा URL सिर्फ़ split setup में
  "email": "auto",          ← "auto" = hello@<host>; अपना domain न हो (workers.dev) तो यहाँ असली email लिखें
  "github": "https://github.com/<user>/narad",
  "developer": { "name": "SONU VERMA", "url": "https://..." }   ← footer में “Developed by SONU VERMA”, HTML comment और <meta name=author>
}
```
बदलने के बाद:
```bash
pnpm --filter @narad/site build     # HTML, sitemap.xml, robots.txt, llms.txt, _redirects दोबारा बनते हैं
git commit -am "site: config" && git push
```
Env variables से भी override हो सकता है (CI में): `SITE_URL`, `APP_URL`, `GITHUB_URL`, `CONTACT_EMAIL`, `DEVELOPER_NAME`, `DEVELOPER_URL`।

**"Page fail नहीं होता" कैसे:**
- Site का "Open Narad" button उसी origin के `/app/` पर जाता है; कोई दूसरा host चाहिए ही नहीं, इसलिए workers.dev, preview या नया domain सब बिना rebuild चलते हैं।
- Web app उसी host के `/ws` से जुड़ता है (§5)। कोई env नहीं चाहिए।
- `404.html`: गलत URL पर branded page (home + receive box), `noindex`, status 404।
- `_redirects`: `/app`, `/open` → `/app/`; `/share`, `/clipboard`, `/large-files`, `/airdrop`, `/code` → सही page; `/privacy`, `/security` → docs; `/index.html`, `/home` → `/`।
- App के अंदर copy ("open example.com/receive") और app के दिए links (`https://example.com/app/#code=…`) runtime पर उसी host से बनते हैं जिस पर user है।

**Split setup (optional):** site, app और signaling को अलग‑अलग hosts पर रखना अब भी चलता है। तब पते request से नहीं, build के समय तय होते हैं:
```bash
SITE_URL=https://example.com APP_URL=https://app.example.com pnpm --filter @narad/site build   # site → apps/site, कोई भी static host
VITE_SIGNALING_URL=wss://signaling.example.com/ws pnpm --filter @narad/web build               # app  → apps/web/dist, कोई भी static host
```
और signaling बिना bundle के चलता है (Node: `NARAD_STATIC` मत दो; Worker: `wrangler.toml` से `[assets]` block हटा दो)। `VITE_SIGNALING_URL` न दो तो app `wss://signaling.<domain>/ws` मान लेता है (`app.X` → `signaling.X`)।

**App में Developed by:** build‑time env `VITE_DEVELOPER_NAME="SONU VERMA"` (optional `VITE_DEVELOPER_URL`) — `apps/web/.env.production` में रखो, या `pnpm bundle` / `pnpm deploy:cf` चलाते समय env में दो (auto‑deploy में: GitHub के repo Variables, §8)। App footer में “Developed by SONU VERMA” दिखेगा।

**Theme:** app में header पर sun/moon button light (paper & ink, site जैसा) और high‑contrast dark (pure black) के बीच switch करता है; चुनाव `localStorage` में रहता है, default dark।

---

## 8. Auto‑deploy (GitHub Actions → Cloudflare)

`.github/workflows/deploy.yml` हर `main` push पर bundle बनाकर Narad worker (site + app + signaling) और billing worker deploy करता है। चालू करने के लिए:

1. Cloudflare → My Profile → API Tokens → Create → template **Edit Cloudflare Workers** + permission **Workers KV Storage: Edit**।
2. GitHub repo → Settings → Secrets and variables → Actions:
   - Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (dashboard URL / Workers overview में)
   - Variables: `CF_DEPLOY = true` (optional: `VITE_DEVELOPER_NAME`, `VITE_DEVELOPER_URL`, §7a)
3. Host का नाम कहीं नहीं देना पड़ता: bundle हर host पर चलता है, इसलिए `VITE_SIGNALING_URL` जैसा कोई variable नहीं चाहिए।

Rollback: Cloudflare → Workers & Pages → `narad` → Deployments → previous version → **Rollback** (site, app और signaling साथ में वापस जाते हैं)। Git में `git revert <sha> && git push` भी नया deploy बना देता है।

---

## 9. Billing (Razorpay) — Team plan बेचने के लिए

पहले **test mode**:
```bash
cd apps/billing
npx wrangler kv namespace create LICENSES          # id → wrangler.toml [[kv_namespaces]]
npx wrangler secret put RAZORPAY_KEY_SECRET
npx wrangler secret put RAZORPAY_WEBHOOK_SECRET    # Razorpay → Webhooks में आप जो secret रखेंगे
npx wrangler secret put LICENSE_PRIVATE_KEY        # §2
# wrangler.toml [vars]: RAZORPAY_KEY_ID=rzp_test_…, LICENSE_PUBLIC_KEY, ALLOWED_ORIGIN=https://example.com (web app का origin = आपका वही एक host)
pnpm --filter @narad/billing deploy:cf
```
Razorpay dashboard → Settings → Webhooks → URL `https://billing.example.com/webhook`, event `payment.captured`, वही secret। Custom domain (optional) `billing.example.com` §4 की तरह; `narad-billing.<you>.workers.dev` वाला पता भी चलेगा।

Flow test: `POST /checkout {seats, org}` → Razorpay test card से pay → webhook license mint करता है → `GET /license/:orderId` → token को app में Spaces → Team में paste → उस room की capacity `seats × 4` हो जाती है। चलने के बाद `rzp_live_…` keys और live webhook लगाएँ। **KYC/activation** Razorpay पर पहले पूरा कर लें (2–5 दिन)।

Narad worker (`apps/signaling/wrangler.toml`) में भी `LICENSE_PUBLIC_KEY` भरा होना चाहिए, वरना token verify नहीं होगा।

---

## 10. Chrome extension → Web Store

```bash
VITE_SIGNALING_URL=wss://example.com/ws pnpm pack:extension      # वही एक host, path /ws (extension आपके host से serve नहीं होता, इसलिए उसे पूरा पता चाहिए)
# → release/narad-extension.zip (Web Store पर यही upload करें) और release/narad-extension (unpacked test के लिए)
```
Developer dashboard (https://chrome.google.com/webstore/devconsole): New item → zip upload।
Listing के लिए चाहिए: 128px icon (है), **1280×800 screenshots** (3–5; popup, right‑click menu, transfer), short + detailed description, category *Productivity*, **privacy policy URL** (`https://example.com/privacy` — `PRIVACY.md` को page बनाकर host करें या GitHub link), permissions justification (clipboardRead: "clipboard sync, opt‑in per contact", tabs: "send current page", downloads: "save received files")। Review 1–7 दिन। हर release पर `public/manifest.json` में `version` बढ़ाएँ।

---

## 11. Launch checklist

```bash
SIGNALING_URL=wss://example.com/ws ./scripts/preflight.sh
```
यह script typecheck, unit tests, production builds (bundle + extension), placeholder scan, committed‑secret scan और उसी host पर `/health` + `/ice` smoke test करता है; `READY` आए तभी आगे।

Manual smoke test (10 मिनट):
- [ ] `https://example.com` desktop + phone पर खुले, dark/light दोनों, हिंदी toggle, OG preview सही
- [ ] Page source, `/sitemap.xml` और `/robots.txt` में आपका अपना host दिखे; `narad.invalid` कहीं नहीं
- [ ] `https://example.com/app/` PWA install prompt (Chrome: address bar में install icon), icon सही
- [ ] LAN transfer 2 devices: file + folder + text + clipboard; SAS emoji match
- [ ] Internet transfer (एक device mobile data पर) via Pair → contact; via room link
- [ ] 1 GB file: progress, speed; Wi‑Fi बीच में off/on → resume
- [ ] Office network (या hotspot + VPN) पर transfer → TURN relay काम करे (§6)
- [ ] Extension unpacked load: right‑click → Send to Narad; Ctrl+Shift+Y clipboard
- [ ] Push nudge (अगर enabled): offline contact को nudge → notification
- [ ] Cloudflare → Workers & Pages → `narad` → Logs में errors नहीं
- [ ] `curl -I https://example.com/app/` में `strict-transport-security` header
- [ ] Lighthouse (Chrome DevTools) landing page ≥ 95 performance, 100 accessibility

---

## 12. Monitoring + ops (launch के बाद)

- **Uptime**: UptimeRobot / Better Stack (free) → `https://example.com/health` हर 1 min, alert email/Telegram।
- **Logs/metrics**: Cloudflare → Workers & Pages → `narad` → Observability (requests, errors, CPU)। Site और app के pages भी इसी Worker से जाते हैं, तो उनकी requests यहीं दिखती हैं।
- **Signaling audit** (optional, metadata‑only): Node self‑host में `AUDIT_LOG=1`; Workers पर observability logs काफ़ी हैं।
- **Backups**: user content है ही नहीं। सिर्फ़ KV (push subscriptions, licenses) — licenses दोबारा mint हो सकते हैं (Razorpay order id से)। KV export: `wrangler kv key list/get`।
- **Secret rotation**: `TURN_SECRET` बदलें → coturn + signaling दोनों पर एक साथ (1‑hour creds expire हो जाएँगे)। VAPID बदलने पर सारे push subscriptions invalid, users दोबारा opt‑in करेंगे।
- **Limits** (`apps/signaling/src/node.ts` / DO): 40 conn/IP, 5000 total (Node), 40 msg burst 10/s, 64 KB/msg, 50 peers/room (Team: seats×4)। Workers पर DO per‑room scale करता है।
- **Costs to watch**: Workers requests (free 100k/day, paid 10M/mo included; site और app की हर file भी Worker से होकर जाती है, इसलिए गिनी जाती है), DO duration, TURN VPS bandwidth (20 TB पर्याप्त)।
- **Updates**: `main` पर merge → auto‑deploy; app का service worker `autoUpdate` है, users को अगली load पर नया version।

---

## 13. Self‑host customers (₹14,999/yr plan)

`infra/selfhost/README.md`: एक VPS, `cp .env.example .env` (DOMAIN, PUBLIC_IP, TURN_SECRET), `docker compose up -d --build` → Caddy खुद TLS लेता है। एक ही container site, web app और signaling तीनों देता है (वही bundle, Node server पर), इसलिए DNS में एक hostname (+ `turn.`) काफ़ी है। Docker के बिना: `pnpm install && pnpm start` (port 8794), आगे Caddy या nginx (`infra/selfhost/nginx.conf`)। Air‑gapped offices: वही compose बिना TURN/push, internal DNS।

---

## 14. Post‑launch

- Product Hunt / Hacker News ("Show HN: zero‑storage P2P sharing for offices, India‑first"), demo GIF landing page से।
- Google Search Console में अपना host verify करें, sitemap submit।
- Support: `hello@example.com` (Email Routing) + GitHub Issues।
- Roadmap जो अभी नहीं है: admin console UI, SSO, Tauri desktop (Rust toolchain), Firefox extension।

---

## Appendix A — Environment variable reference

| Name | Where | Meaning |
|---|---|---|
| `VITE_SIGNALING_URL` | web + extension build | `wss://…/ws`, या relative `/ws` = "वही host जहाँ से page आया" (bundle यही लेता है); app `/ice`, `/push/*` इसी origin से लेता है |
| `NARAD_BASE` | web build | app किस path पर serve होगा: default `/`, bundle में `/app/` |
| `VITE_ICE_SERVERS` | web build (optional) | JSON `RTCIceServer[]` override |
| `NARAD_STATIC` | signaling (Node) | bundle का folder (`release/narad-web`); set हो तो वही server site और `/app/` भी देता है (`pnpm serve`) |
| `NARAD_PORT` / `PORT` | signaling (Node) | listen port (default 8794) |
| `SITE_URL`, `APP_URL` | site build | सिर्फ़ split setup में (§7a); वरना config का `auto` |
| `TURN_SECRET`, `TURN_URLS`, `TURN_TTL`, `STUN_URLS` | signaling | `/ice` credential minting |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | signaling | push nudge |
| `PUSH_STORE_FILE` | signaling (Node) | push subscriptions file; Workers: KV binding `PUSH` |
| `LICENSE_PUBLIC_KEY` | signaling + billing | verify Team tokens |
| `LICENSE_PRIVATE_KEY` | billing | mint tokens |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `PRICE_PER_SEAT_PAISE`, `ALLOWED_ORIGIN` | billing | checkout + webhook |
| `MAX_CONN_PER_IP`, `MAX_CONN_TOTAL`, `ROOM_CAPACITY`, `AUDIT_LOG` | signaling (Node) | limits + metadata log |
| `E2E_SIGNALING_PORT` | tests | isolated e2e signaling port |
| `E2E_UNIFIED` | tests | `1` = वही e2e suite bundle पर चलता है (Node server port 8797, app `/app/` पर) |

## Appendix B — Troubleshooting

| Symptom | Cause → fix |
|---|---|
| Devices एक‑दूसरे को नहीं दिखते (same Wi‑Fi) | अलग public IP (guest VLAN / VPN) → Pair या room link use करें; `?sabha=0` तो नहीं लगा |
| "Connecting…" पर अटका, कभी secure नहीं | UDP blocked → TURN (§6) configure, `/ice` में relay URLs हों |
| Reload के बाद contact offline दिखे | signaling version पुराना; `143f5a2` वाला orphan‑room fix deployed हो |
| `wrangler deploy` DO error "requires paid plan" | Workers Paid ($5) लें या Node/Docker पर चलाएँ (`apps/signaling/Dockerfile`, §13) |
| `wrangler deploy`: assets directory नहीं मिली | bundle नहीं बना → `pnpm bundle` (या सीधे `pnpm deploy:cf`, जो दोनों करता है) |
| Page या sitemap में `narad.invalid` दिख रहा है | pages किसी ऐसे static host से आ रहे हैं जो placeholder नहीं भरता → Narad के Worker / Node server से serve करें, या `SITE_URL` देकर site build करें (§7a, split setup) |
| App खुलता है पर "reconnecting" पर रहता है | `/ws` तक WebSocket नहीं पहुँच रहा → proxy में upgrade headers (`infra/selfhost/nginx.conf`); `curl https://example.com/health` चले |
| Push "disabled" | KV binding `PUSH` + दोनों VAPID keys; browser को HTTPS चाहिए |
| Extension popup में devices नहीं | Popup → Code and pairing → **Server** में वही address डालें जो web app इस्तेमाल करता है, यानी `wss://<आपका host>/ws` (या build‑time `VITE_SIGNALING_URL` ठीक करें); `chrome://extensions` → service worker console देखें |
| License paste के बाद भी room full | signaling में `LICENSE_PUBLIC_KEY` खाली / billing से अलग key pair |
