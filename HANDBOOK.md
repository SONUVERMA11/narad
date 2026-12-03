# Narad (नारद) — पूरी Handbook

यह एक file में पूरा project है: क्या है, कैसे बना है, नए device पर कैसे चलाएँ, live कैसे करें, free में deploy कैसे करें, क्या जाँचा जा चुका है और क्या बाकी है। बाकी docs की list सबसे नीचे है; यह file उन सबको जोड़ती है।

_आख़िरी update: 2 Dec 2026. Status: unit tests 65 (core) + 58 (signaling) + 3 (license, billing) pass; 24 browser tests pass; कुछ भी production पर deploy नहीं हुआ है; GitHub पर पुराना code है (local बदलाव commit नहीं हुए)._

---

## 1. Narad क्या है

**Here to there. Nothing in between.** / यहाँ से वहाँ। बीच में कोई नहीं।

किसी भी साइज़ की file, folder, text और clipboard एक device से दूसरे device पर सीधे भेजना, बिना किसी server पर store हुए, end‑to‑end encrypted। कोई account नहीं। Browser में चलता है (iPhone, Android, Windows, Mac, Linux); Chrome extension भी है।

**मिलने के चार तरीके:** एक ही Wi‑Fi (अपने‑आप दिखते हैं), 6 अंकों का code (किसी के लिए भी, कहीं भी), pair किए हुए contacts (किसी भी network पर बिना code), और spaces / rooms (एक link या नाम से पूरी team)।

**Server सिर्फ़ परिचय कराता है.** उसे दिखता है: IP, एक random session id, device का नाम, room का hash। कभी नहीं दिखता: file के नाम, size, content, text, clipboard।

### Features (जो बन चुके हैं)
| Feature | क्या करता है |
|---|---|
| Same Wi‑Fi discovery | एक router के सब devices एक‑दूसरे को देखते हैं (IPv4/IPv6 mix में भी, STUN से मिले public IP से) |
| 6‑digit code | Share with code → दूसरी तरफ़ Receive में code या QR scan |
| QR scanner | Receive → Scan QR (camera); Pair में भी |
| Contacts | Pair device से या code के बाद “Add as contact”; Contacts list में Online/Offline live |
| Spaces | Invite link से persistent group, किसी भी network पर |
| Rooms | अपना नाम रखकर room, नाम जानने वाला कोई भी जुड़े |
| Files/folders | किसी भी साइज़; phone पर भी disk पर stream (OPFS); Wi‑Fi टूटे तो वहीं से resume; “Done” तभी जब receiver हर byte की पुष्टि करे |
| Chat | ✓ sent, ✓✓ delivered; न जाए तो अपने‑आप retry + Retry बटन |
| Clipboard sync | Contact के साथ दोनों तरफ़ से चालू करने पर copy‑paste devices के बीच |
| Group send | कई devices चुनकर एक साथ भेजना |
| Push nudge (optional) | Offline contact को notification (VAPID keys चाहिए) |
| Chrome extension | Right‑click → Send to Narad; popup से code से भेजना/पाना; server बदलने का विकल्प |
| Install (PWA) | Home screen पर; share sheet में Narad |
| Hindi/English, dark/light | Site और app दोनों में |

---

## 2. Project की बनावट

```
apps/site        website (static; src/pages/*.mjs → html via scripts/build.mjs; design "Taar": apps/site/styles.css, ribbon.js)
apps/web         web app (Vite + React + Tailwind, PWA)          → bundle में /app/
apps/signaling   server (Node या Cloudflare Worker): /ws signaling, /ice relay creds, /push, /health; site+app serve करता है
apps/extension   Chrome extension (MV3)
apps/billing     Razorpay billing Worker (Team plan; optional)
packages/core    engine: WebRTC (peer.ts), crypto, transfer, signaling client, contacts, spaces
packages/license Team license tokens
packages/icons   icon set
e2e              Playwright browser tests (असली WebRTC)
infra            self‑host (Caddy/nginx/Docker), TURN (coturn)
scripts          bundle-web.mjs (site+app → release/narad-web), pack-extension.mjs
docs/chat-history इस project की पूरी chat (Claude Code sessions), तारीख़ के क्रम में
release/         build output (git में नहीं): narad-web, narad-extension(.zip)
```

एक ही address पर सब कुछ चलता है: website `/`, app `/app/`, server `/ws`। Build में कहीं domain नहीं लिखा होता; जिस host पर request आती है वही host pages में भर दिया जाता है। इसलिए localhost, tunnel link और कोई भी domain, सब बिना rebuild चलते हैं।

---

## 3. नए device पर setup (Mac / Windows / Linux)

1. **Node.js 22 LTS** install करें: https://nodejs.org
2. **pnpm:** terminal में `corepack enable` (Windows पर PowerShell “Run as administrator”)। न चले तो `npm install -g pnpm@9`।
3. Project folder में जाएँ (zip खोलकर, या `git clone https://github.com/<user>/narad.git`), फिर:
   ```bash
   pnpm install
   pnpm start
   ```
4. Browser में खोलें: **http://localhost:8794** (website), **http://localhost:8794/app/** (app)।

`pnpm start` = build (`pnpm bundle`) + serve। Build हो चुका हो तो सिर्फ़ `pnpm serve`। Code पर काम करते समय hot‑reload के लिए `pnpm dev` (app का URL terminal में दिखता है; port 5173 व्यस्त हो तो अगला)।

**Windows note:** build scripts को Windows के लिए ठीक किया गया है (`.npmrc` में `shell-emulator=true`), पर असली Windows machine पर चलाकर नहीं देखा गया। कहीं अटके तो `FREE-DEPLOY.md` का browser‑only रास्ता लें।

### Tests
```bash
pnpm -r --filter '!./e2e' test            # unit tests
pnpm -r typecheck
cd e2e && E2E_UNIFIED=1 npx playwright test  # browser tests, एक-address bundle पर (पहली बार: npx playwright install chromium)
```

---

## 4. Live link (दूसरे networks से test)

अपने computer से ही दुनिया को link देने के लिए Cloudflare quick tunnel (free, बिना account):

```bash
brew install cloudflared        # Mac; Windows/Linux: https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/install-and-setup/installation/
pnpm start                      # एक terminal में
cloudflared tunnel --url http://localhost:8794   # दूसरे terminal में
```
दूसरे command के output में `https://….trycloudflare.com` link छपेगा। वही link सबको दें।

**ध्यान:** link तभी तक चलेगा जब तक computer और यह command चालू हैं। हर बार नया link बनता है, और **नया link = नई site**: पुराने link पर बने contacts, spaces और device की पहचान नए पर नहीं मिलते। लंबे समय के लिए §5 वाला free deploy करें।

### Free relay (office / mobile networks के लिए)
कुछ networks सीधा connection रोकते हैं; relay (TURN) से जुड़ते हैं। बिना card का रास्ता:
1. https://www.expressturn.com पर free account → dashboard में server, username, password।
2. Project folder में `.env.local.example` की copy `.env.local` बनाएँ और भरें:
   ```
   TURN_URLS=turn:free.expressturn.com:3478,turn:free.expressturn.com:3478?transport=tcp
   TURN_USERNAME=<username>
   TURN_CREDENTIAL=<password>
   ```
3. `pnpm serve` दोबारा चलाएँ। जाँच: `http://localhost:8794/ice` में `turn:` दिखना चाहिए।

`.env.local` कभी commit नहीं होती। Testing के बाद ExpressTURN का password बदल लें (यह password chat में भी आया था)। दूसरे विकल्प: Metered Open Relay (`TURN_API_URL=`), अपना coturn (`infra/turn`), Cloudflare TURN (card चाहिए)।

Test के लिए app को `?relay=1` के साथ खोलने पर हर connection ज़बरदस्ती relay से जाता है (सबसे धीमा रास्ता)।

---

## 5. Free में deploy (Cloudflare Workers, free plan)

पूरा step‑by‑step: **`FREE-DEPLOY.md`** (browser‑only रास्ता A, terminal रास्ता B)। छोटे में:

- Cloudflare free account → API token (template “Edit Cloudflare Workers”) → GitHub repo में Secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` और Variable `CF_DEPLOY=true` → Actions → **Deploy** चलाएँ → link `https://narad.<आपका-subdomain>.workers.dev`।
- Terminal से: `cd apps/signaling && npx wrangler login && cd ../.. && pnpm deploy:cf`।
- Free plan के हिसाब से settings पहले से हैं (SQLite Durable Objects, `keep_vars`)। Relay की keys dashboard में Secrets की तरह जोड़ें: `CF_TURN_KEY_ID`/`CF_TURN_API_TOKEN` (Cloudflare) या `TURN_URLS`/`TURN_USERNAME`/`TURN_CREDENTIAL` (ExpressTURN)।
- अपना domain बाद में: Worker → Settings → Domains & Routes → Custom domain। कोई rebuild नहीं।

Production checklist (secrets, TURN, billing, Web Store, monitoring): **`GO-LIVE.md`**। Self‑host (एक VPS, Docker, Caddy): `infra/selfhost/README.md`।

---

## 6. Chrome extension

```bash
pnpm pack:extension      # → release/narad-extension (folder) + release/narad-extension.zip
```
`chrome://extensions` → Developer mode → Load unpacked → `release/narad-extension`। पूरी test list: **`EXTENSION-TEST.md`**। Popup → Code and pairing → Server में अपना link (`wss://<host>/ws`) डालकर यही pack production में चलता है।

---

## 7. Design system (“Taar”)

काला page, सफ़ेद text, चार रंग जिनका हर जगह एक मतलब: नीला `#2563FF` = files (brand भी), lime `#C9F73A` = text/links, violet `#7C4DFF` = clipboard, pink `#FF3D8E` = chat। Font: Anek (Latin + Devanagari), Geist Mono सिर्फ़ codes के लिए। Hero में दो असली screens के बीच चार रंगों का 3D ribbon (`apps/site/ribbon.js`, Canvas 2D)। Tokens और बदलने की जगहें: `SETUP.md` §4, `README.md` “Design system”।

---

## 8. Android / iOS apps

Plan `RESEARCH.md` §5 में: पहले Capacitor (वही web app + native plugins), फिर share sheet, background transfer, hotspot+QR offline mode। इस Mac पर Xcode और Java नहीं थे, इसलिए native build शुरू नहीं हुआ। Website के “Runs on what you already have” में apps “Being built now” लिखा है।

---

## 9. क्या जाँचा जा चुका है, क्या नहीं

**जाँचा (automated, इसी machine पर):** 24 browser tests (transfer, resume after drop, folders, codes, pairing, spaces, group send, clipboard, extension, refresh के दौरान device टिके रहना, chat delivery, contacts list, site→app, host‑agnostic pages); unit tests; एक‑address bundle Node server और Cloudflare के local runtime (`wrangler dev`) दोनों पर; tunnel link पर relay से होकर text और 2 MB file; QR scan (नकली camera से); phone widths 320–390px; Hindi और light theme।

**नहीं जाँचा / नहीं हो सका:** असली Cloudflare deploy और GitHub Actions run (आपके account से होगा); असली phones पर बड़ी file और camera; Windows build; iOS Safari; TURN पर 1 GB+ file; Chrome Web Store submission; Razorpay live।

**जानी‑पहचानी सीमाएँ:** web app background में (tab बंद / phone lock) receive नहीं कर सकता (native app का काम); बिना internet का mode नहीं; free relay Paris में है (relay वाले रास्ते पर ~0.3 s की देर)।

---

## 10. Secrets और सफ़ाई
- `.env.local` (relay login) और `.env` git में नहीं जाते। ExpressTURN password rotate करें।
- `release/` git में नहीं जाता; `pnpm bundle` / `pnpm pack:extension` से दोबारा बनता है।
- GitHub पर push करने से पहले: `git status` देखें; इस zip का सारा काम local है।

---

## 11. Docs की list
| File | किस बारे में |
|---|---|
| `HANDBOOK.md` | यह file |
| `README.md` | overview, monorepo, design system, test/deploy commands (English) |
| `SETUP.md` | quick start, developer name, domain, रंग, extension, deploy |
| `FREE-DEPLOY.md` | free server + free link पर live test, step‑by‑step |
| `GO-LIVE.md` | production checklist |
| `EXTENSION-TEST.md` | extension का developer‑mode test |
| `RESEARCH.md` | market research, क्या हल हुआ, roadmap, mobile app plan |
| `SECURITY.md`, `PRIVACY.md` | threat model, server क्या देखता है |
| `NARAD-System-Design.md` | शुरुआती system design |
| `infra/DEPLOY.md`, `infra/selfhost/README.md`, `infra/turn/README.md` | self‑host, relay |
| `docs/chat-history/` | पूरी chat history, session‑wise |
