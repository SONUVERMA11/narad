# Self-host Narad (one VPS, ~₹400/month)

```bash
cd infra/selfhost
cp .env.example .env            # set DOMAIN, PUBLIC_IP, TURN_SECRET (openssl rand -hex 32)
docker compose up -d --build
```
DNS: `A` records for `narad.example.com` and `turn.narad.example.com` → your VPS. One hostname carries everything else.
Open ports 80, 443, 3478/udp+tcp, 5349/tcp, 49160‑49200/udp. Caddy gets TLS certificates automatically.

What runs:
- `narad`: one Node server for the site (`/`), the web app (`/app/`) and signaling (`/ws`, `/ice`, `/push/*`, `/health`). Stores nothing except opt‑in push subscriptions in `/data/push.json`.
- `caddy`: HTTPS for `DOMAIN`, passing every request (WebSocket upgrades included) to `narad:8794`.
- `coturn`: relay for strict NATs; sees only encrypted bytes.

Nothing in the image names a host. The server writes the visitor's own host into canonical URLs, the sitemap and `robots.txt` on each request (Caddy reports it as `X-Forwarded-Host` / `X-Forwarded-Proto`), and the web app talks to `/ws` on whatever host it was opened from. Changing `DOMAIN` later needs no rebuild.

Already running nginx? Leave out the `caddy` service, publish the `narad` port on `127.0.0.1:8794` (see the comment in `docker-compose.yml`) and use `nginx.conf` from this folder.
Without Docker: `pnpm install && pnpm start` on the host builds the same bundle and serves it on port 8794; put the same proxy in front.

Set `AUDIT_LOG=1` for metadata‑only JSON logs (hashed room ids, peer counts, limit hits — never names or content).

Separate hosts for site, app and signaling still work if you need them: the addresses are then given at build time (`SITE_URL`, `APP_URL`, `VITE_SIGNALING_URL`), see [`../DEPLOY.md`](../DEPLOY.md).
