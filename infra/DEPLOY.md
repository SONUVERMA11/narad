# Deploying Narad

> Step-by-step production guide with accounts, DNS, secrets and checklists: [../GO-LIVE.md](../GO-LIVE.md). This file is the short reference.

Everything is served from **one origin**, so no part of the build names a host:

| Path | What | Source |
|---|---|---|
| `/` | landing site | `apps/site` (static) |
| `/app/` | web app | `apps/web` (built with base `/app/`) |
| `/ws`, `/ice`, `/push/*`, `/health` | signaling (Akash) | `apps/signaling` |

Point any hostname at it (localhost, a `workers.dev` name, a custom domain) and all three work, with no rebuild and no config edit. You do not need to own a domain. The only other piece is the optional TURN relay. Nothing stores user content.

## 1. Build and try it

```bash
pnpm bundle     # → release/narad-web: the site at the root, the web app in app/, merged _headers and _redirects
pnpm start      # bundle, then serve everything on http://localhost:8794 (Node)
pnpm serve      # serve only, when the bundle is already built
```
Port 8794 is also the packed Chrome extension's default server (`ws://localhost:8794/ws`), so the extension and the web app meet on this server out of the box.

How one build fits every host:
- **Web app**: built with a relative signaling address (`VITE_SIGNALING_URL=/ws`). The browser resolves it against the page, `ws` or `wss` to match; `/ice` and `/push/*` come from the same host. The links it hands out (`…/app/#code=…`, invites, pairing QR) start from wherever it is open.
- **Site**: pages, `sitemap.xml` and `robots.txt` carry a stand-in origin (`https://narad.invalid`). The server replaces it per request with the host the request came in on, so canonical URLs and Open Graph tags are right on every domain.
- **Headers**: the site's strict CSP (`connect-src 'none'`) stays on the site; `/app/*` gets the app's own policy from `apps/web/public/_headers`. `pnpm bundle` merges the two files.

## 2. Host it

**Cloudflare Worker** (₹0 to start; one deploy ships site + app + signaling):
```bash
cd apps/signaling
npx wrangler secret put TURN_SECRET          # optional, see TURN below
cd ../..
pnpm deploy:cf                               # = pnpm bundle && wrangler deploy → https://narad.<you>.workers.dev
```
The Worker answers the signaling routes (Durable Objects) and serves the bundle through Workers Static Assets (`[assets]` in `wrangler.toml`). Set `TURN_URLS` (and optional `TURN_TTL`, `STUN_URLS`) as plain vars in `wrangler.toml` `[vars]`.
A custom domain is optional: Workers & Pages → `narad` → Domains & Routes, or `routes` in `wrangler.toml`. No rebuild either way.

**Node (Docker)** anywhere:
```bash
docker build -f apps/signaling/Dockerfile -t narad .
docker run -d -p 8794:8794 -e TURN_SECRET=… -e TURN_URLS=turn:turn.example.com:3478,turns:turn.example.com:5349 narad
```
Put Caddy or nginx with TLS in front of port 8794, one hostname for everything (`infra/selfhost` has both). The proxy must pass WebSocket upgrades on `/ws` and report the visitor's host and scheme (`X-Forwarded-Host`, `X-Forwarded-Proto`); Caddy does both by default.

**Node without Docker**: `pnpm install && pnpm start`. `pnpm serve` is `NARAD_STATIC=release/narad-web NARAD_PORT=8794 pnpm --filter @narad/signaling start`; without `NARAD_STATIC` the same server is signaling only.

### Push nudge (optional)
```bash
node apps/signaling/scripts/vapid-keys.mjs      # prints VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT
```
Node: set those env vars (+ `PUSH_STORE_FILE=/data/push.json` to survive restarts). Workers: `wrangler secret put VAPID_PRIVATE_KEY`, vars for the public key/subject, and a KV binding named `PUSH`. Without keys the feature is simply absent in the UI.

### Split hosting (optional)
Site, app and signaling on separate hosts still works. The addresses are then fixed at build time instead of read from the request:
```bash
SITE_URL=https://example.com APP_URL=https://app.example.com pnpm --filter @narad/site build   # → apps/site, any static host
VITE_SIGNALING_URL=wss://signaling.example.com/ws pnpm --filter @narad/web build               # → apps/web/dist, any static host
```
Run signaling without the bundle: no `NARAD_STATIC` on Node, or remove the `[assets]` block from `wrangler.toml` for the Worker. Without `VITE_SIGNALING_URL` the web app assumes `wss://signaling.<its domain>/ws`. `VITE_ICE_SERVERS` still works as an override.

## 3. TURN (coturn)

See `infra/turn/README.md`. Generate a secret (`openssl rand -hex 32`), give the same value to coturn (`--static-auth-secret`) and to the signaling server (`TURN_SECRET`). Credentials are minted per client with a 1‑hour TTL; the app fetches them from `/ice` at start, so they are never baked in.

## 4. Chrome extension

```bash
VITE_SIGNALING_URL=wss://example.com/ws pnpm pack:extension     # → release/narad-extension.zip
```
The extension is not served from your host, so it needs the full address (your one hostname, path `/ws`). It can also be changed later in the popup. Upload the zip to the Chrome Web Store dashboard (one-time $5 developer fee).

## 5. CI
`.github/workflows/ci.yml` runs typecheck, unit tests, builds and the Playwright e2e (incl. the extension in Chromium) on every push.
The same e2e specs also run against the one-origin bundle (Node server on :8797, web app under `/app/`):
```bash
cd e2e && E2E_UNIFIED=1 npx playwright test --grep-invert extension
```
`--grep-invert extension` because the extension build has its own server address baked in; drop it after building the extension with `VITE_SIGNALING_URL=ws://127.0.0.1:8797/ws`.

## 6. Billing, licenses, self-host
- `node packages/license/scripts-keys.mjs` → `LICENSE_PUBLIC_KEY` on the signaling host (Team rooms), `LICENSE_PRIVATE_KEY` as a billing‑worker secret.
- `apps/billing`: `wrangler deploy` with Razorpay test keys, a webhook pointing at `/webhook` (event `payment.captured`), and a KV binding `LICENSES`. `ALLOWED_ORIGIN` is the origin people open the web app on (your one hostname). The web app pastes the token from `GET /license/:orderId` into Spaces → Team.
- Self‑host customers: `infra/selfhost/README.md`.
