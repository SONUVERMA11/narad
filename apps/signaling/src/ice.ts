/**
 * ICE config for clients. TURN credentials are minted here, so no long-lived secret ever ships in a client bundle.
 * Relays supported; set one of them (checked in this order):
 *   - your own coturn (`use-auth-secret`): TURN_SECRET + TURN_URLS. Credentials are HMAC-SHA1 over "<expiry>:<user>".
 *   - a hosted relay with a fixed username and password (ExpressTURN and similar free tiers): TURN_URLS + TURN_USERNAME +
 *     TURN_CREDENTIAL. Clients see that password, so use it for testing or with a provider that limits its use.
 *   - a hosted relay with a credentials API (Metered / Open Relay): TURN_API_URL, the full URL incl. its API key, answering
 *     with a list of ICE servers. Fetched here and shared between clients for a few minutes.
 *   - Cloudflare Realtime TURN (nothing to host, first 1,000 GB a month free): CF_TURN_KEY_ID + CF_TURN_API_TOKEN.
 *     Short-lived credentials come from Cloudflare's API and are shared between clients for a few minutes.
 * Runs on Node and Cloudflare Workers (WebCrypto and fetch only).
 */
export interface IceEnv {
  TURN_SECRET?: string
  /** comma-separated, e.g. "turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349" */
  TURN_URLS?: string
  /** Seconds a credential stays valid. Default: 3600 for coturn, 86400 for Cloudflare (it must outlast the longest transfer). */
  TURN_TTL?: string
  STUN_URLS?: string
  /** Fixed relay login (with TURN_URLS), e.g. from a free ExpressTURN account. */
  TURN_USERNAME?: string
  TURN_CREDENTIAL?: string
  /** Credentials API returning `[{urls, username, credential}]` or `{iceServers: [...]}`, e.g. https://<app>.metered.live/api/v1/turn/credentials?apiKey=… */
  TURN_API_URL?: string
  /** Cloudflare Realtime TURN: the key's id (dashboard → Realtime → TURN)… */
  CF_TURN_KEY_ID?: string
  /** …and that key's API token. A secret: `wrangler secret put CF_TURN_API_TOKEN`, never in [vars]. */
  CF_TURN_API_TOKEN?: string
}

export async function iceServersFor(env: IceEnv, fetchImpl: typeof fetch = fetch): Promise<RTCIceServerLike[]> {
  const stun = (env.STUN_URLS ?? 'stun:stun.l.google.com:19302,stun:stun.cloudflare.com:3478').split(',').map((s) => s.trim()).filter(Boolean)
  const servers: RTCIceServerLike[] = [{ urls: stun }]
  if (env.TURN_SECRET && env.TURN_URLS) {
    const ttl = Number(env.TURN_TTL ?? 3600)
    const username = `${Math.floor(Date.now() / 1000) + ttl}:narad`
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.TURN_SECRET), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(username)))
    servers.push({ urls: env.TURN_URLS.split(',').map((s) => s.trim()).filter(Boolean), username, credential: b64(mac) })
  } else if (env.TURN_URLS && env.TURN_USERNAME && env.TURN_CREDENTIAL) {
    servers.push({ urls: env.TURN_URLS.split(',').map((s) => s.trim()).filter(Boolean), username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL })
  } else if (env.TURN_API_URL) {
    const relays = await apiTurn(env.TURN_API_URL, fetchImpl)
    servers.push(...relays)
  } else if (env.CF_TURN_KEY_ID && env.CF_TURN_API_TOKEN) {
    const turn = await cloudflareTurn(env.CF_TURN_KEY_ID, env.CF_TURN_API_TOKEN, Number(env.TURN_TTL ?? 86400), fetchImpl)
    if (turn) servers.push(turn)
  }
  return servers
}

/** A relay's credentials API (Metered and similar). Empty when it cannot be reached: clients then get STUN only. */
const apiCache = new Map<string, { until: number; servers: RTCIceServerLike[] }>()
async function apiTurn(url: string, fetchImpl: typeof fetch): Promise<RTCIceServerLike[]> {
  const hit = apiCache.get(url)
  if (hit && hit.until > Date.now()) return hit.servers
  try {
    const res = await fetchImpl(url)
    if (!res.ok) throw new Error(`relay API answered ${res.status}`)
    const body = (await res.json()) as unknown
    const list = (Array.isArray(body) ? body : (body as { iceServers?: unknown }).iceServers) as { urls?: string | string[]; username?: string; credential?: string }[] | undefined
    const servers = (Array.isArray(list) ? list : [])
      .filter((s) => s.username && s.credential)
      .map((s) => ({ urls: [s.urls ?? []].flat().filter((u) => /^turns?:/.test(u) && !/:53(\?|$)/.test(u)), username: s.username, credential: s.credential }))
      .filter((s) => s.urls.length)
    if (!servers.length) throw new Error('relay API returned no relay')
    apiCache.set(url, { until: Date.now() + CF_REUSE_MS, servers })
    return servers
  } catch (err) {
    console.warn('[narad/akash] TURN relay unavailable, serving STUN only:', err instanceof Error ? err.message : err)
    return []
  }
}

/** One Cloudflare credential serves every client that asks within this window, instead of one API call per page load. */
const CF_REUSE_MS = 5 * 60_000
const cfCache = new Map<string, { until: number; server: RTCIceServerLike }>()

/**
 * Short-lived Cloudflare TURN credentials. Undefined when Cloudflare cannot be reached or refuses the key:
 * clients then get STUN only, which still connects most home networks, rather than a broken /ice.
 */
async function cloudflareTurn(keyId: string, token: string, ttl: number, fetchImpl: typeof fetch): Promise<RTCIceServerLike | undefined> {
  const id = `${keyId}:${token}`
  const hit = cfCache.get(id)
  if (hit && hit.until > Date.now()) return hit.server
  try {
    const res = await fetchImpl(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl }),
    })
    if (!res.ok) throw new Error(`Cloudflare TURN answered ${res.status}`)
    const body = (await res.json()) as { iceServers?: { urls?: string | string[]; username?: string; credential?: string }[] }
    const turn = (Array.isArray(body.iceServers) ? body.iceServers : []).find((s) => s.username && s.credential)
    // port 53 is blocked by browsers: such a URL only costs every connection a timeout
    const urls = [turn?.urls ?? []].flat().filter((u) => /^turns?:/.test(u) && !/:53(\?|$)/.test(u))
    if (!turn || !urls.length) throw new Error('Cloudflare TURN returned no relay')
    const server: RTCIceServerLike = { urls, username: turn.username, credential: turn.credential }
    cfCache.set(id, { until: Date.now() + Math.min(CF_REUSE_MS, (ttl * 1000) / 2), server })
    return server
  } catch (err) {
    console.warn('[narad/akash] TURN relay unavailable, serving STUN only:', err instanceof Error ? err.message : err)
    return undefined
  }
}

export interface RTCIceServerLike {
  urls: string[]
  username?: string
  credential?: string
}

function b64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

export const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type' }
