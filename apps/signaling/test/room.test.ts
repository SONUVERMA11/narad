import { describe, expect, it, vi } from 'vitest'
import { normalizeIp, Room, roomIdFor, type SocketLike } from '../src/room'
import { generateLicenseKeys, mintLicense } from '@narad/license'

function sock() {
  const out: unknown[] = []
  const s: SocketLike & { out: unknown[]; closed: boolean } = {
    out,
    closed: false,
    send: (d) => out.push(JSON.parse(d)),
    close: () => void (s.closed = true),
  }
  return s
}
const peer = (id: string) => ({ id, deviceId: id.split(':')[0]!, name: 'Neela Garud', device: { os: 'macOS', browser: 'Chrome', type: 'desktop' as const } })

describe('Room', () => {
  it('announces joins, relays signals, announces leaves', () => {
    const room = new Room('code:test', 'code')
    const a = sock()
    const b = sock()
    expect(room.handle(a, JSON.stringify({ t: 'join', peer: peer('a:1') }))).toBe(true)
    expect(a.out[0]).toMatchObject({ t: 'joined', you: 'a:1', peers: [] })
    room.handle(b, JSON.stringify({ t: 'join', peer: peer('b:1') }))
    expect(b.out[0]).toMatchObject({ t: 'joined', peers: [{ id: 'a:1' }] })
    expect(a.out[1]).toMatchObject({ t: 'peer-joined', peer: { id: 'b:1' } })
    room.handle(a, JSON.stringify({ t: 'signal', to: 'b:1', data: { kind: 'candidate', candidate: null } }))
    expect(b.out[1]).toMatchObject({ t: 'signal', from: 'a:1' })
    room.leave(a)
    expect(b.out[2]).toMatchObject({ t: 'peer-left', id: 'a:1' })
    expect(room.size).toBe(1)
  })

  it('rejects invalid peers and signals before join', () => {
    const room = new Room('code:test', 'code')
    const a = sock()
    expect(room.handle(a, JSON.stringify({ t: 'join', peer: { id: 'x' } }))).toBe(false)
    expect(room.handle(a, JSON.stringify({ t: 'signal', to: 'b', data: {} }))).toBe(false)
    expect(room.handle(a, 'not json')).toBe(false)
  })

  it('replaces a stale socket with the same session id', () => {
    const room = new Room('code:test', 'code')
    const a1 = sock()
    const a2 = sock()
    room.handle(a1, JSON.stringify({ t: 'join', peer: peer('a:1') }))
    room.handle(a2, JSON.stringify({ t: 'join', peer: peer('a:1') }))
    expect(a1.closed).toBe(true)
    expect(room.size).toBe(1)
  })
})

describe('roomIdFor', () => {
  it('groups by normalized public ip into a sabha', async () => {
    const a = await roomIdFor(new URL('http://x/ws'), '::ffff:203.0.113.5')
    const b = await roomIdFor(new URL('http://x/ws'), '203.0.113.5')
    expect(a).toEqual(b)
    expect(a.kind).toBe('sabha')
  })
  it('uses the code when given and validates it', async () => {
    expect(await roomIdFor(new URL('http://x/ws?room=Pink-Mango-42'), '1.1.1.1')).toEqual({ id: 'code:pink-mango-42', kind: 'code' })
    await expect(roomIdFor(new URL('http://x/ws?room=bad code!'), '1.1.1.1')).rejects.toThrow()
  })
  it('groups ipv6 by /64', () => {
    expect(normalizeIp('2401:4900:1c2e:abcd:1:2:3:4')).toBe('2401:4900:1c2e:abcd')
  })
})

describe('hardening', () => {
  it('absorbs a real burst, drops what exceeds the budget without disconnecting, and only cuts off a flood', () => {
    const events: { ev: string; what?: string }[] = []
    const room = new Room('code:test', 'code', { audit: (e) => events.push(e) })
    const a = sock()
    const b = sock()
    room.handle(a, JSON.stringify({ t: 'join', peer: peer('a:1') }))
    room.handle(b, JSON.stringify({ t: 'join', peer: peer('b:1') }))
    const signal = JSON.stringify({ t: 'signal', to: 'b:1', data: { kind: 'candidate', candidate: null } })
    // 200 signals at once (a "send to all" in a busy space) all go through
    for (let i = 0; i < 200; i++) expect(room.handle(a, signal)).toBe(true)
    expect(b.out.filter((m) => (m as { t: string }).t === 'signal').length).toBe(200)
    // past the budget: dropped, the socket stays, the client is told once
    let kept = true
    for (let i = 0; i < 150; i++) kept = room.handle(a, signal) && kept
    expect(kept).toBe(true)
    const delivered = b.out.filter((m) => (m as { t: string }).t === 'signal').length
    expect(delivered).toBeGreaterThanOrEqual(239)
    expect(delivered).toBeLessThan(260)
    expect(a.out.filter((m) => (m as { t: string; message?: string }).message === 'slow down').length).toBe(1)
    expect(events.filter((e) => e.ev === 'limit' && e.what === 'rate').length).toBe(1)
    expect(events[0]).toMatchObject({ ev: 'join', kind: 'code', peers: 1 })
    expect(JSON.stringify(events)).not.toContain('Neela') // audit events never carry names
    // a client that keeps hammering is disconnected
    let verdict = true
    for (let i = 0; i < 400 && verdict; i++) verdict = room.handle(a, signal)
    expect(verdict).toBe(false)
  })

  it('limits bytes as well as message count', () => {
    const room = new Room('code:test', 'code')
    const a = sock()
    const b = sock()
    room.handle(a, JSON.stringify({ t: 'join', peer: peer('a:1') }))
    room.handle(b, JSON.stringify({ t: 'join', peer: peer('b:1') }))
    const big = JSON.stringify({ t: 'signal', to: 'b:1', data: { kind: 'description', description: { type: 'offer', sdp: 'x'.repeat(60_000) } } })
    for (let i = 0; i < 40; i++) room.handle(a, big) // 2.4 MB in one go: far past the 1 MB burst
    const delivered = b.out.filter((m) => (m as { t: string }).t === 'signal').length
    expect(delivered).toBeGreaterThanOrEqual(16)
    expect(delivered).toBeLessThanOrEqual(18)
  })

  it('honours a custom capacity', () => {
    const room = new Room('code:cap', 'code', { capacity: 1 })
    room.handle(sock(), JSON.stringify({ t: 'join', peer: peer('a:1') }))
    const b = sock()
    expect(room.handle(b, JSON.stringify({ t: 'join', peer: peer('b:1') }))).toBe(false)
    expect(b.out[0]).toMatchObject({ t: 'error', message: 'room full' })
  })
})

describe('team license', () => {
  it('lifts the room capacity when a member presents a valid license', async () => {
    const keys = await generateLicenseKeys()
    const room = new Room('code:team', 'code', { capacity: 1, licensePublicKey: keys.publicKey })
    const tok = await mintLicense({ sub: 'order_1', plan: 'team', seats: 10, exp: Math.floor(Date.now() / 1000) + 60 }, keys)
    expect(await room.applyLicense(tok)).toBe(true)
    expect(room.capacity).toBe(40)
    expect(await room.applyLicense('bogus')).toBe(false)
    expect(await new Room('x', 'code', { capacity: 1 }).applyLicense(tok)).toBe(false) // no key configured
  })
})

describe('same-network room on dual-stack Wi-Fi', () => {
  it('a device that reached the server over IPv6 meets the IPv4 devices of its router through the STUN hint', async () => {
    const overV4 = await roomIdFor(new URL('http://x/ws'), '203.0.113.5')
    const overV6 = await roomIdFor(new URL('http://x/ws?net=203.0.113.5'), '2001:db8:1:2:aaaa::1')
    expect(overV6).toEqual(overV4)
  })
  it('ignores a hint that is not a public IPv4', async () => {
    const plain = await roomIdFor(new URL('http://x/ws'), '198.51.100.7')
    for (const bad of ['192.168.1.4', '10.0.0.2', '100.64.1.1', '127.0.0.1', 'evil', '999.1.1.1', '::1'])
      expect(await roomIdFor(new URL(`http://x/ws?net=${encodeURIComponent(bad)}`), '198.51.100.7')).toEqual(plain)
  })
})

describe('room liveness', () => {
  it('takes out a device that went silent and tells the others at once', () => {
    const room = new Room('r', 'sabha')
    const mk = () => {
      const s = { sent: [] as string[], closed: 0, send(d: string) { this.sent.push(d) }, close() { this.closed++ } }
      return s as SocketLike & { sent: string[]; closed: number }
    }
    const a = mk(), b = mk()
    const peer = (id: string) => ({ id, deviceId: id, name: id, device: { os: 'macOS', browser: 'Chrome', type: 'desktop' as const } })
    room.handle(a, JSON.stringify({ t: 'join', peer: peer('a') }))
    room.handle(b, JSON.stringify({ t: 'join', peer: peer('b') }))
    const t0 = Date.now()
    expect(room.sweep(t0 + 10_000)).toBe(0) // both quiet for 10 s: fine
    vi.useFakeTimers()
    vi.setSystemTime(t0 + 20_000)
    room.handle(a, JSON.stringify({ t: 'ping' })) // a pings, b has gone quiet
    vi.useRealTimers()
    expect(room.sweep(t0 + 30_000)).toBe(1) // only b: silent for 30 s
    expect(room.size).toBe(1)
    expect(b.closed).toBe(1)
    expect(a.sent.some((m) => m.includes('"peer-left"') && m.includes('"b"'))).toBe(true)
  })
})

describe('away: a device in the background is reported away, not gone', () => {
  const two = () => {
    const room = new Room('r', 'sabha')
    const a = sock()
    const b = sock()
    room.handle(a, JSON.stringify({ t: 'join', peer: peer('a:1') }))
    room.handle(b, JSON.stringify({ t: 'join', peer: peer('b:1') }))
    return { room, a, b }
  }
  const lastLeft = (s: { out: unknown[] }) => s.out.filter((m) => (m as { t: string }).t === 'peer-left').at(-1)

  it('a clean leave is an ordinary leave', () => {
    const { room, a, b } = two()
    room.leave(a)
    expect(lastLeft(b)).toEqual({ t: 'peer-left', id: 'a:1' })
  })

  it('a tab on screen that goes quiet is gone (closed, crashed, cut off), not away', () => {
    const { room, b } = two()
    room.sweep(Date.now() + 60_000)
    expect(lastLeft(b)).toEqual({ t: 'peer-left', id: 'a:1' })
  })

  it('a backgrounded tab that goes quiet (a phone app minimised) is away', () => {
    const { room, a, b } = two()
    room.handle(a, JSON.stringify({ t: 'presence', away: true }))
    room.handle(b, JSON.stringify({ t: 'ping' }))
    vi.useFakeTimers()
    vi.setSystemTime(Date.now() + 60_000)
    room.handle(b, JSON.stringify({ t: 'ping' })) // b is still around
    vi.useRealTimers()
    room.sweep(Date.now() + 60_000)
    expect(lastLeft(b)).toEqual({ t: 'peer-left', id: 'a:1', away: true })
  })

  it('a tab that said it went to the background is reported away however its socket ends', () => {
    const { room, a, b } = two()
    expect(room.handle(a, JSON.stringify({ t: 'presence', away: true }))).toBe(true)
    room.leave(a)
    expect(lastLeft(b)).toEqual({ t: 'peer-left', id: 'a:1', away: true })
  })

  it('coming back to the foreground clears it', () => {
    const { room, a, b } = two()
    room.handle(a, JSON.stringify({ t: 'presence', away: true }))
    room.handle(a, JSON.stringify({ t: 'presence', away: false }))
    room.leave(a)
    expect(lastLeft(b)).toEqual({ t: 'peer-left', id: 'a:1' })
  })
})