import { describe, expect, it } from 'vitest'
import { iceServersFor } from '../src/ice'

describe('ice config', () => {
  it('returns STUN only without a TURN secret', async () => {
    const s = await iceServersFor({})
    expect(s).toHaveLength(1)
    expect(s[0]!.urls[0]).toMatch(/^stun:/)
  })
  it('mints coturn use-auth-secret credentials', async () => {
    const s = await iceServersFor({ TURN_SECRET: 'abc', TURN_URLS: 'turn:t:3478,turns:t:5349', TURN_TTL: '60' })
    const turn = s[1]!
    expect(turn.urls).toEqual(['turn:t:3478', 'turns:t:5349'])
    expect(turn.username).toMatch(/^\d+:narad$/)
    const expiry = Number(turn.username!.split(':')[0])
    expect(expiry).toBeGreaterThan(Date.now() / 1000 + 30)
    expect(turn.credential).toMatch(/^[A-Za-z0-9+/]+=*$/)
  })

  // Cloudflare Realtime TURN: what its API returns for POST …/credentials/generate-ice-servers (201)
  const cloudflare = (calls: { url: string; init?: RequestInit }[], status = 201) =>
    (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init })
      return new Response(
        JSON.stringify({
          iceServers: [
            { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'] },
            {
              urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:53?transport=udp', 'turn:turn.cloudflare.com:80?transport=tcp', 'turns:turn.cloudflare.com:443?transport=tcp'],
              username: 'user-1',
              credential: 'pass-1',
            },
          ],
        }),
        { status, headers: { 'content-type': 'application/json' } },
      )
    }) as typeof fetch

  it('gets short-lived credentials from Cloudflare TURN, drops the port browsers block, and reuses them for a while', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const env = { CF_TURN_KEY_ID: 'key-a', CF_TURN_API_TOKEN: 'secret-a' }
    const s = await iceServersFor(env, cloudflare(calls))
    expect(s).toHaveLength(2)
    expect(s[1]).toEqual({ urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:80?transport=tcp', 'turns:turn.cloudflare.com:443?transport=tcp'], username: 'user-1', credential: 'pass-1' })
    expect(calls[0]!.url).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/key-a/credentials/generate-ice-servers')
    expect(calls[0]!.init!.method).toBe('POST')
    expect((calls[0]!.init!.headers as Record<string, string>).authorization).toBe('Bearer secret-a')
    expect(JSON.parse(String(calls[0]!.init!.body))).toEqual({ ttl: 86400 })
    await iceServersFor(env, cloudflare(calls))
    expect(calls).toHaveLength(1) // the second client was served from the short cache
  })

  it('falls back to STUN only when Cloudflare refuses the key or cannot be reached', async () => {
    expect(await iceServersFor({ CF_TURN_KEY_ID: 'key-b', CF_TURN_API_TOKEN: 'wrong' }, cloudflare([], 401))).toHaveLength(1)
    const down = (async () => {
      throw new Error('network down')
    }) as unknown as typeof fetch
    expect(await iceServersFor({ CF_TURN_KEY_ID: 'key-c', CF_TURN_API_TOKEN: 'x' }, down)).toHaveLength(1)
  })

  it('hands out a fixed relay login (free hosted relays)', async () => {
    const s = await iceServersFor({ TURN_URLS: 'turn:free.example:3478, turns:free.example:443', TURN_USERNAME: 'u', TURN_CREDENTIAL: 'p' })
    expect(s[1]).toEqual({ urls: ['turn:free.example:3478', 'turns:free.example:443'], username: 'u', credential: 'p' })
  })

  it('reads a relay credentials API (Metered style: a plain list)', async () => {
    const calls: string[] = []
    const api = (async (url: string | URL | Request) => {
      calls.push(String(url))
      return new Response(JSON.stringify([{ urls: 'stun:stun.relay.example:80' }, { urls: 'turn:global.relay.example:80', username: 'x', credential: 'y' }, { urls: 'turns:global.relay.example:443?transport=tcp', username: 'x', credential: 'y' }]), { status: 200 })
    }) as typeof fetch
    const s = await iceServersFor({ TURN_API_URL: 'https://app.example/api/v1/turn/credentials?apiKey=k' }, api)
    expect(s.slice(1)).toEqual([
      { urls: ['turn:global.relay.example:80'], username: 'x', credential: 'y' },
      { urls: ['turns:global.relay.example:443?transport=tcp'], username: 'x', credential: 'y' },
    ])
    await iceServersFor({ TURN_API_URL: 'https://app.example/api/v1/turn/credentials?apiKey=k' }, api)
    expect(calls).toHaveLength(1)
  })

  it('prefers your own coturn when both relays are configured', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const s = await iceServersFor({ TURN_SECRET: 'abc', TURN_URLS: 'turn:t:3478', CF_TURN_KEY_ID: 'key-d', CF_TURN_API_TOKEN: 'x' }, cloudflare(calls))
    expect(s[1]!.urls).toEqual(['turn:t:3478'])
    expect(calls).toHaveLength(0)
  })
})
