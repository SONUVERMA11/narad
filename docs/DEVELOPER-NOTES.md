# Narad: developer notes

> These were the README before the new one; the [README](../README.md) is now the overview.

Instant, end‑to‑end encrypted, **zero‑storage** sharing between devices: files of any size, text, images, clipboard and 1:1 chat.
Same Wi‑Fi → bytes never leave the router. Anywhere else → encrypted peer‑to‑peer over the internet with a room code.
The server only introduces peers; it never sees content.

Everything in one place (Hindi): [HANDBOOK.md](../HANDBOOK.md). Design doc: [NARAD-System-Design.md](../NARAD-System-Design.md)

## Monorepo

| Path | What |
|---|---|
| `packages/core` | Engine (framework‑free TypeScript): **Setu** (WebRTC + perfect negotiation), **Chakra** (ECDH + HKDF + AES‑GCM, SAS emojis), **Pushpak** (chunked, back‑pressured streaming transfer), **Sanjay** (presence/signaling client), `Narad` orchestrator |
| `apps/signaling` | **Akash** signaling server. Same room logic runs on Node (`src/node.ts`) and Cloudflare Durable Objects (`src/worker.ts`) |
| `apps/web` | PWA (Vite + React + Tailwind): sabha, rooms, **share with a 6‑digit code**, **pairing (SPAKE2) + contacts**, **spaces**, chat, transfers |
| `apps/extension` | **Chrome MV3 extension**: engine in an offscreen document, right‑click “Send to Narad ▸ device”, popup (clipboard / page / files), notifications, pairing & spaces |
| `packages/license` | Team licenses: ES256 JWT mint/verify, room capacity rules |
| `packages/icons` | Shared inline-SVG icon set (`<Icon name>`), used by web app and extension popup |
| `apps/billing` | Cloudflare Worker: Razorpay checkout → signed webhook → license token (KV) |
| `apps/site` | Static landing page (Hindi/English, light/dark theme, pricing, FAQ) + brand assets (`brand/`, `favicon.*`) for Cloudflare Pages |
| `infra/selfhost` | docker‑compose: Caddy (TLS) in front of one container that serves the site, the app and signaling; coturn optional |
| `e2e` | Playwright: two browser contexts transfer to each other through real WebRTC |
| `infra/turn` | coturn relay fallback |

## Run locally

```bash
pnpm install
pnpm start          # everything on one address: site http://localhost:8794, app /app/, signaling /ws
pnpm dev            # hot reload while coding: signaling on :8794 (NARAD_PORT), web app on :5173 (or the next free port)
```

`pnpm start` is `pnpm bundle` (builds `release/narad-web`: the site at `/`, the web app at `/app/`) followed by `pnpm serve` (the Node signaling server also serving that folder). Nothing in the bundle names a host, so the same folder runs on localhost, a preview URL or any domain that is pointed at it.

Status (15 Nov 2026): unit 117/117 (core 64, signaling 53), Playwright e2e 19/19 on separate servers and 21/21 on the one-origin bundle (extension included). Covered: MVP transfers, SPAKE2 pairing + contact presence, spaces, the Chrome extension in real Chromium, a 24 MB transfer that survives a dropped connection, folder paths, and clipboard sync between paired devices.

## Phase 3 concepts

- **Resumable transfers** (`transfer.ts` + `narad.ts`): when the WebRTC connection drops mid‑transfer, both sides freeze state (`paused`): the sender keeps its `File` handles, the receiver keeps its open sink and per‑file byte counts. Narad reconnects to the same device (one side initiates: the impolite one, or whoever still holds state if the other reloaded), the new channel runs `resume-offer → resume-request(fromFile, fromOffset) → resume-ack` and streaming continues from that byte. Paused state expires after 10 minutes. A receiver that lost state (page reload) answers `resume-reject` and the sender reports a clean error.
- **Folders**: `FileMeta.path` carries the relative path. Drag a folder (or use 📁); with File System Access the tree is recreated under the chosen directory.
- **Clipboard sync** (per contact, each side opts in): the web app watches the clipboard only while focused and pushes changes to contacts with sync on; the extension reads via `execCommand('paste')` in its offscreen document, so it works in the background. Incoming clips from contacts without sync show as an “Apply” toast.
- **Push nudge (opt‑in)**: the single server‑side record in Narad. With VAPID keys configured, a device files its push subscription under one token per contact pair (`sha256(pairSecret, deviceId)`), so the server cannot tell who is whose contact. A nudge is an **empty** push; the service worker shows “a contact wants to send you something”. Rate‑limited, dropped when the push service says the subscription is gone. Enable with `node apps/signaling/scripts/vapid-keys.mjs` and the printed env vars; the 🔔 appears in the header when the host supports it.
- **TURN credentials** are minted by the signaling host (`GET /ice`, coturn `use-auth-secret`, 1‑hour TTL); the client fetches them at start.
- Deploy: `infra/DEPLOY.md` (Cloudflare Workers/Pages, Docker, coturn), CI in `.github/workflows/ci.yml`.

## Share with code (Phase 5)

`narad.startShare({ files, text })` joins room `share-<6 digits>`; every device that enters the code (`joinShare`, or `/app/#code=…` from the site’s `/receive` page) gets its own encrypted channel and the items, for 15 minutes or until `stop()`. Both sides also run SPAKE2 on the code immediately, so **Add as contact** (either side, control message `contact-add`) adopts a device-bound contact without a second pairing step. e2e: `e2e/tests/share.spec.ts`.

## Phase 4 (“Rajya”: launch & business)

- **Group send**: ☑ Select many (or shift/⌘‑click cards) → one file set / text / clipboard to every selected device, each over its own encrypted channel; 📤 in a space selects all its online members.
- **Signaling hardening**: per‑socket token bucket (40 burst, 10/s), per‑IP and global connection caps, payload cap, room capacity; optional **metadata‑only audit log** (`AUDIT_LOG=1`: hashed room ids, peer counts, limit hits — never names or content); `/health` shows connections and uptime.
- **Team licensing**: `packages/license` mints/verifies ES256 JWTs (`plan`, `seats`, `exp`, `org`). A device stores its token (Spaces dialog → Team) and presents it on every join; a valid token lifts that room’s capacity to `seats × 4` (max 2000). Keys: `node packages/license/scripts-keys.mjs`; set `LICENSE_PUBLIC_KEY` on the signaling host.
- **Billing** (`apps/billing`, Cloudflare Worker): `POST /checkout {seats, org}` creates a Razorpay order; the `payment.captured` webhook is HMAC‑verified and mints a 31‑day license stored in KV; `GET /license/:orderId` hands it to the client. Test‑mode keys only; nothing live yet.
- **Self‑host**: `infra/selfhost` — one `docker compose up` with automatic HTTPS.
- **Docs**: `SECURITY.md` (threat model, crypto, what each component sees), `PRIVACY.md`.
- **Landing page** (“Taar”: a four‑colour ribbon drawn in perspective between two mock screens, true‑black with a light theme; Anek + Geist Mono): `apps/site` — pages live in `src/pages/*.mjs`, `pnpm --filter @narad/site build` renders them (plus `sitemap.xml`, `llms.txt`) into committed static HTML; Cloudflare Pages serves the folder as-is. Deployment config (domain, app URL, GitHub, email, “Developed by” name): `apps/site/site.config.json` or env; see GO-LIVE.md §7a. Keyword pages: `/share-files-with-anyone`, `/online-clipboard`, `/send-large-files`, `/airdrop-alternative`, `/receive`.

Not in this phase: the Tauri desktop app (needs a Rust toolchain on the build machine) and a Firefox build of the extension (Firefox MV3 has no offscreen documents; the engine would move into the background page).

## Phase 2 concepts

- **Pairing** (`packages/core/src/pake.ts`, `pairing.ts`): a 6‑digit code shown on one device, typed/scanned on the other. Both meet in a short‑lived rendezvous room, open the usual encrypted channel, then run **SPAKE2 over ristretto255** with the channel fingerprint as context. A wrong code or a MITM’d channel fails; an eavesdropper gets exactly one online guess, never an offline dictionary attack. The result is a shared `pairSecret`.
- **Contacts** (`contacts.ts`): a contact is just that pair secret. Both devices join the room `p-<hash(deviceIds, pairSecret)>` on every start, so they see each other on any network with no directory and no server‑side friend list. Removing a contact leaves the room. Optional auto‑accept per contact.
- **Spaces** (`spaces.ts`): “office mode”. A name plus a 128‑bit secret that lives in the invite link’s `#fragment` (never sent to the server). Everyone holding the link is in room `s-<hash(name, secret)>`, persistently. Share by link or QR.
- **Narad ID** (`naradId`): `sonu#7k2p`, a recognisable handle derived from your name and device key. It is not a lookup key (there is no directory to look up in); pairing is what connects people.
- `?sabha=0` disables same‑network discovery for a tab (privacy / tests).

### Chrome extension

```bash
pnpm pack:extension      # → release/narad-extension (load unpacked) + release/narad-extension.zip
```
Load `release/narad-extension` as an unpacked extension (chrome://extensions → Developer mode); step‑by‑step testing guide: **EXTENSION-TEST.md**. The engine runs in an **offscreen document** (MV3 service workers die after ~30 s; offscreen documents with the WEB_RTC reason do not), so your devices stay connected. The popup sends the clipboard, the current page or files to a device, hands any of them out under a **6‑digit code**, and receives with a code. The server is `VITE_SIGNALING_URL` at build time (default `ws://localhost:8794/ws`) and can be changed later in the popup (Code and pairing → Server).

Open http://localhost:5173 in two browsers/devices on the same network: they appear in each other's **sabha**.
Over the internet, click **Join room → Create room** and share the link.

## Design system (“Taar”)

One idea carries the site: a ribbon of four coloured strands running straight from one device to another (तार: a string, a wire, a line between two points). The four colours are not decoration. Each is one of the things Narad carries, everywhere it appears.

| Colour | Hex | Means |
|---|---|---|
| Blue | `#2563FF` | files; also the brand colour and every primary action |
| Lime | `#C9F73A` | text and links |
| Violet | `#7C4DFF` | clipboard |
| Pink | `#FF3D8E` | chat |

Everything else is black and white: a true‑black page (`#000`), white text, near‑black surfaces (`#0E0F13`), and solid blocks of colour instead of glows or gradients. The light theme (`data-theme="light"`, toggle persisted in `localStorage`) swaps black and white and keeps the four colours. Site tokens live at the top of `apps/site/styles.css` (`--bg`, `--ink`, `--surface`, `--line`, `--muted`, `--blue`, `--lime`, `--violet`, `--pink`); the app (`apps/web/src/index.css`) and the extension popup use the same black, white and blue.

**Type**: Anek Latin (variable width + weight) with Anek Devanagari for Hindi, one family for both scripts. Headings are heavy and slightly condensed (weight 700–750, width 86–90%); body text is weight 400 at normal width. Geist Mono is used only for the six‑digit code. All self‑hosted (no Google Fonts call).

**Logo**: the Narad mark is two pillars (devices) joined by one direct stroke (the transfer), a two‑tone “N”. Source: `apps/site/brand/mark.svg`; app/favicon tile: `apps/site/favicon.svg` (= `apps/web/public/icon.svg`). Rasters (favicon.ico, app icons, the share card) come from `pnpm --filter @narad/site icons`; extension icons from `node apps/extension/scripts/make-icons.mjs`.

**Site hero** (`apps/site/ribbon.js`, Canvas 2D, no library): the ribbon is drawn in real perspective between the two mock screens (`apps/site/src/stage.mjs`), one full turn on wide screens and a gentle sway on phones. It reaches across once on load; after that only glints move along it, and the same loop plays the small transfer on the screens. Pointing at a row on either screen picks out its strand. It pauses off‑screen and draws one finished frame under `prefers-reduced-motion`. The share card (`brand/og.png`) is the same markup, rendered by `scripts/make-icons.mjs`.

**Rules that came out of review**: nothing sits on top of text (the header and the phone dock are solid); no large empty areas; one moving thing per page; the dark theme is true black with white text; on phones the two main actions stay docked under the thumb and side‑by‑side blocks become a row you swipe.

## Test

```bash
pnpm test           # unit tests (core crypto/chunking, signaling rooms)
pnpm e2e            # Playwright end-to-end (builds web, starts signaling)
E2E_SIGNALING_PORT=8796 pnpm e2e   # isolate from a running dev server / a loaded extension on this machine
pnpm typecheck
```

## Deploy

Free plan, a free `workers.dev` link, from any device (browser only is enough): **[FREE-DEPLOY.md](../FREE-DEPLOY.md)**. Full production walkthrough (domains, secrets, Cloudflare, TURN, billing, Web Store, monitoring): **[GO-LIVE.md](../GO-LIVE.md)**. Gate every deploy with `SIGNALING_URL=wss://… ./scripts/preflight.sh`.

- **One origin (default)**: `pnpm deploy:cf` bundles the site and the app and ships them with the Worker `narad` (Cloudflare Workers + SQLite-backed Durable Objects + static assets, all within the Free plan) in one deploy. Point any domain at the Worker; nothing needs to be told what the domain is. On your own server: `pnpm bundle && pnpm serve` behind any reverse proxy that passes WebSockets (`infra/selfhost`).
- **Split hosting (optional)**: the site, the app and signaling can still live on three hosts. Build the site with `SITE_URL` and `APP_URL`, and the app with `VITE_SIGNALING_URL` (and `VITE_ICE_SERVERS`).
- **TURN**: Cloudflare Realtime TURN with two secrets (`CF_TURN_KEY_ID`, `CF_TURN_API_TOKEN`; first 1,000 GB a month free), or your own coturn (`infra/turn/README.md`).

## Security model (MVP)

- WebRTC DTLS on the wire **plus** app‑layer E2E: P‑256 ECDH → HKDF‑SHA256 → AES‑256‑GCM per session.
- 4‑emoji short authentication string shown on both devices; compare to rule out a MITM signaling server.
- Device identity key (ECDSA P‑256, non‑extractable) lives in IndexedDB. Phase 2 uses it for signed pairing.
- The signaling server validates messages, caps rooms at 50 peers and 64 KB/message, and stores nothing.
- Pairing: SPAKE2 (ristretto255), context‑bound to the channel fingerprint; pair secrets and space secrets live only on devices (IndexedDB).
