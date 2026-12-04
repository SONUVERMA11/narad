<p align="center">
  <img src=".github/assets/banner.png" alt="Narad: Here to there. Nothing in between. Files, text, clipboard and chat sent device to device." width="100%">
</p>

<h1 align="center">Narad (नारद)</h1>

<p align="center">
  <b>Instant, end‑to‑end encrypted, zero‑storage sharing between your devices.</b><br>
  Files of any size, text, clipboard and chat: straight from one device to another, with nothing stored in between.
</p>

<p align="center">
  <a href="https://github.com/SONUVERMA11/narad/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/SONUVERMA11/narad/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-2563FF?logo=typescript&logoColor=white">
  <img alt="WebRTC" src="https://img.shields.io/badge/WebRTC-peer--to--peer-7C4DFF">
  <img alt="Encryption" src="https://img.shields.io/badge/E2E-AES--256--GCM-FF3D8E">
  <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers%20Free-F38020?logo=cloudflare&logoColor=white">
  <img alt="PWA" src="https://img.shields.io/badge/PWA-installable-C9F73A?labelColor=333">
</p>

<p align="center">
  <a href="https://narad.naradapp.workers.dev/"><b>▶ Try Narad live: narad.naradapp.workers.dev</b></a><br>
  <a href="https://narad.naradapp.workers.dev/file-transfer">Online file transfer</a> ·
  <a href="https://narad.naradapp.workers.dev/online-clipboard">Online clipboard</a> ·
  <a href="https://narad.naradapp.workers.dev/send-large-files">Send large files</a> ·
  <a href="https://narad.naradapp.workers.dev/airdrop-alternative">AirDrop for Windows &amp; Android</a> ·
  <a href="https://narad.naradapp.workers.dev/install">Download the app</a>
</p>

<p align="center">
  <a href="#-quick-start">Quick start</a> ·
  <a href="#-features">Features</a> ·
  <a href="#-how-it-works">How it works</a> ·
  <a href="#-deploy-for-free">Deploy free</a> ·
  <a href="#-security">Security</a> ·
  <a href="./HANDBOOK.md">Handbook (हिंदी)</a>
</p>

---

## ✨ Why Narad

Sending a file to the phone on your own desk shouldn't mean uploading it to someone else's server first.

- **Same Wi‑Fi?** The bytes never leave your router.
- **Anywhere else?** An encrypted peer‑to‑peer connection over the internet, opened with a **6‑digit code**.
- **The server only introduces devices.** It never sees, stores or forwards your content.
- **No account, no app store, no size limit.** Open it in a browser, or install it as an app.

## 🎨 Features

Narad carries four things, and each one has its own colour everywhere in the product:

| | What | How it works |
|---|---|---|
| 🟦 | **Files** | Any size, whole folders included. Chunked, back‑pressured streaming that **resumes from the same byte** if the connection drops. |
| 🟩 | **Text & links** | Send a note or a link to any nearby or paired device. |
| 🟪 | **Clipboard** | Copy on one device, paste on another. Optional automatic sync between paired devices. |
| 🟥 | **Chat** | 1:1 messages over the same encrypted channel. |

And around them:

- **Share with a code**: hand anything out under a 6‑digit code for 15 minutes. It works across networks, and the receiver doesn't need to install anything.
- **Nearby devices** (*sabha*): devices on the same network find each other automatically.
- **Pairing & contacts**: pair once with a code (SPAKE2), and your devices see each other on any network from then on. There is no server‑side friend list.
- **Spaces**: an "office mode" room shared by invite link, with the secret kept in the link's `#fragment`.
- **Group send**: send one file set to many devices at once, each over its own encrypted channel.
- **Chrome extension**: right‑click → *Send to Narad ▸ device*, plus a popup for the clipboard, the current page and files.
- **Installable PWA**: on Android, share from any app straight into Narad.
- **Hindi & English, light & dark**.

## 🚀 Quick start

Requires **Node.js 22+** and **pnpm 9** (`corepack enable`, or `npm i -g pnpm@9`).

```bash
git clone https://github.com/SONUVERMA11/narad.git
cd narad
pnpm install
pnpm start      # site → http://localhost:8794 · app → /app/ · signaling → /ws
```

Open `http://localhost:8794/app/` on two devices on the same Wi‑Fi and they appear in each other's list. For hot reload while coding:

```bash
pnpm dev        # signaling on :8794, web app on :5173
```

> **Windows tip:** keep the project in a short path (for example `C:\dev\narad`). Very long paths stop some build tools from installing correctly.

## 🧭 How it works

```mermaid
flowchart LR
    A["📱 Device A"] -- "1 · hello (room, public key)" --> S["☁️ Signaling<br/>Cloudflare Worker + Durable Objects"]
    B["💻 Device B"] -- "1 · hello (room, public key)" --> S
    S -. "2 · introduces peers<br/>(never sees content)" .-> A
    S -. "2" .-> B
    A <== "3 · WebRTC data channel<br/>DTLS + AES‑256‑GCM, direct" ==> B
```

1. Both devices connect to the small **signaling server** (*Akash*) and join a room: the local network, a 6‑digit code, a paired contact or a space.
2. The server passes connection offers between them. That is all it ever does.
3. The devices open a **direct WebRTC channel** and agree on a fresh key (P‑256 ECDH → HKDF → AES‑256‑GCM). Everything after that flows device to device.
4. If a strict network blocks direct connections, an optional **TURN relay** forwards the traffic, and it stays encrypted end to end.

## 🗂️ Project structure

A pnpm monorepo, written in TypeScript throughout.

| Path | What it is |
|---|---|
| [`packages/core`](./packages/core) | The engine, framework‑free: **Setu** (WebRTC), **Chakra** (crypto + emoji verification), **Pushpak** (streaming transfers), **Sanjay** (presence), pairing, contacts, spaces |
| [`apps/web`](./apps/web) | The PWA: Vite + React + Tailwind |
| [`apps/signaling`](./apps/signaling) | **Akash** signaling server. The same room logic runs on Node and on Cloudflare Durable Objects |
| [`apps/site`](./apps/site) | The landing site (Hindi/English, light/dark) and brand assets |
| [`apps/extension`](./apps/extension) | Chrome MV3 extension (engine in an offscreen document) |
| [`apps/billing`](./apps/billing) | Team‑plan billing Worker (Razorpay, test mode) |
| [`packages/license`](./packages/license) | Team licenses (ES256 JWT) |
| [`packages/icons`](./packages/icons) | Shared SVG icon set |
| [`infra`](./infra) | Self‑hosting with Docker + Caddy, and a coturn relay |
| [`e2e`](./e2e) | Playwright tests: real browsers transferring over real WebRTC |

## ☁️ Deploy for free

The whole product (website, web app and signaling) runs from **one Cloudflare Worker** on the Free plan, on a free `https://narad.<you>.workers.dev` link with HTTPS included. No card needed.

**From a terminal**

```bash
cd apps/signaling && npx wrangler login && cd ../..
pnpm deploy:cf
```

**From GitHub only (no install)**: add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as repo **Secrets** and `CF_DEPLOY=true` as a repo **Variable**, then run the **Deploy** workflow. After that, every push to `main` deploys on its own.

| Piece | Runs on | Free limit |
|---|---|---|
| Site + app | Workers Static Assets | 20,000 files |
| Signaling | Durable Objects (SQLite) | 100,000 requests/day |
| Relay (optional) | Cloudflare Realtime TURN | 1,000 GB/month |
| **Your files** | **Device to device** | **No limit** |

Step‑by‑step guide: **[FREE-DEPLOY.md](./FREE-DEPLOY.md)**. Production checklist (custom domain, TURN, push, billing, Web Store): **[GO-LIVE.md](./GO-LIVE.md)**. To self‑host instead, run `docker compose up` in [`infra/selfhost`](./infra/selfhost).

## 🔐 Security

- **Two layers of encryption**: WebRTC DTLS on the wire, **plus** app‑layer AES‑256‑GCM with a fresh P‑256 ECDH key for every session.
- **Emoji verification**: both screens show the same four emojis. Compare them to rule out a tampering server.
- **Pairing with SPAKE2** (ristretto255), bound to the channel. A wrong code fails, and an eavesdropper gets one online guess, never an offline attack.
- **Keys never leave the device**: device keys are non‑extractable, and pair and space secrets live only in IndexedDB.
- **A server that stores nothing**: it validates and rate‑limits messages, caps room sizes, and keeps no content or contact lists.

The full threat model, and what each component can see, is in **[SECURITY.md](./SECURITY.md)**. See also **[PRIVACY.md](./PRIVACY.md)**.

## 🧪 Testing

```bash
pnpm test        # unit: crypto, chunking, resume, pairing, signaling rooms, billing, licenses
pnpm e2e         # Playwright end-to-end (run `npx playwright install chromium` once)
pnpm typecheck
```

## 📚 Docs

| Doc | For |
|---|---|
| [HANDBOOK.md](./HANDBOOK.md) | Everything in one place (Hindi) |
| [docs/DEVELOPER-NOTES.md](./docs/DEVELOPER-NOTES.md) | Engineering notes: resume protocol, pairing, spaces, push, licensing, design system |
| [NARAD-System-Design.md](./NARAD-System-Design.md) | Architecture, roadmap and scope (Hindi) |
| [FREE-DEPLOY.md](./FREE-DEPLOY.md) | Going live on the Cloudflare Free plan (Hindi) |
| [GO-LIVE.md](./GO-LIVE.md) | Full production setup |
| [SETUP.md](./SETUP.md) | Quick setup guide (Hindi) |
| [EXTENSION-TEST.md](./EXTENSION-TEST.md) | Testing the Chrome extension |
| [SECURITY.md](./SECURITY.md) · [PRIVACY.md](./PRIVACY.md) | Threat model and privacy |

## 🎨 Design: *Taar* (तार)

The visual idea is a ribbon of four coloured strands running straight from one device to another (*taar*: a wire, a line between two points). Blue <code>#2563FF</code> is files, lime <code>#C9F73A</code> is text, violet <code>#7C4DFF</code> is the clipboard and pink <code>#FF3D8E</code> is chat. Everything else is true black and white. The type is Anek Latin and Anek Devanagari, self‑hosted.

The banner above is rendered from the site's own hero by [`apps/site/scripts/make-banner.mjs`](./apps/site/scripts/make-banner.mjs).

---

<p align="center">
  <sub>Developed by <b>SONU VERMA</b> · Here to there. Nothing in between.</sub>
</p>
