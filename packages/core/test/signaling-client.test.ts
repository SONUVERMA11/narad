import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AWAY_GRACE, LEAVE_GRACE, PRESENCE_GRACE, RoomConnection, Signaling } from '../src/signaling'
import type { PeerInfo } from '../src/protocol'

class FakeWS {
  static OPEN = 1
  static instances: FakeWS[] = []
  readyState = 0
  sent: { t: string }[] = []
  closedByClient = false
  onopen: ((ev: unknown) => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  onclose: ((ev: unknown) => void) | null = null
  onerror: ((ev: unknown) => void) | null = null
  constructor(readonly url: string) {
    FakeWS.instances.push(this)
  }
  autoPong = false
  send(data: string) {
    const msg = JSON.parse(data) as { t: string }
    this.sent.push(msg)
    if (this.autoPong && msg.t === 'ping') this.fromServer({ t: 'pong' })
  }
  close() {
    this.closedByClient = true
    this.readyState = 3
  }
  /** test helpers */
  open() {
    this.readyState = 1
    this.onopen?.({})
  }
  fromServer(msg: unknown) {
    this.onmessage?.({ data: JSON.stringify(msg) })
  }
}
const me: PeerInfo = { id: 'dev:abcd', deviceId: 'dev', name: 'Test', device: { os: 'x', browser: 'y', type: 'desktop' } }
const last = () => FakeWS.instances[FakeWS.instances.length - 1]!
const joined = { t: 'joined', room: 'code:x', kind: 'code', you: me.id, peers: [] }

describe('signaling client liveness', () => {
  beforeEach(() => {
    FakeWS.instances = []
    vi.useFakeTimers()
    vi.stubGlobal('WebSocket', FakeWS)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('replaces a socket that stops answering pings (half-open connection)', () => {
    const rc = new RoomConnection('ws://x/ws', me)
    rc.connect()
    const first = last()
    first.open()
    first.fromServer(joined)
    expect(first.sent[0]!.t).toBe('join')
    vi.advanceTimersByTime(10_000) // PING_EVERY
    expect(first.sent.some((m) => m.t === 'ping')).toBe(true)
    expect(rc.status).toBe('open')
    vi.advanceTimersByTime(8_000) // no pong
    expect(rc.status).toBe('closed')
    expect(first.closedByClient).toBe(true)
    vi.advanceTimersByTime(1_000) // first backoff step
    expect(FakeWS.instances.length).toBe(2)
    rc.close()
  })

  it('keeps a socket whose pings are answered', () => {
    const rc = new RoomConnection('ws://x/ws', me)
    rc.connect()
    const ws = last()
    ws.open()
    ws.fromServer(joined)
    ws.autoPong = true
    vi.advanceTimersByTime(5 * 60_000)
    expect(ws.sent.filter((m) => m.t === 'ping').length).toBeGreaterThanOrEqual(10)
    expect(rc.status).toBe('open')
    expect(FakeWS.instances.length).toBe(1)
    rc.close()
  })

  it('kick() reconnects immediately instead of waiting out the backoff', () => {
    const rc = new RoomConnection('ws://x/ws', me)
    rc.connect()
    const ws = last()
    ws.open()
    ws.fromServer(joined)
    ws.onclose?.({}) // network went away
    expect(rc.status).toBe('closed')
    expect(FakeWS.instances.length).toBe(1)
    rc.kick() // "online" / tab visible again
    expect(FakeWS.instances.length).toBe(2)
    rc.close()
  })

  it('kick() replaces a socket stuck closing (a phone back from the background) at once', () => {
    const rc = new RoomConnection('ws://x/ws', me)
    rc.connect()
    const ws = last()
    ws.open()
    ws.fromServer(joined)
    ws.readyState = 2 // CLOSING, and its close event never arrives
    rc.kick()
    expect(FakeWS.instances.length).toBe(2)
    expect(rc.status).toBe('connecting')
    rc.close()
  })

  it('kick() on an open socket probes it and drops it after 4 s of silence', () => {
    const rc = new RoomConnection('ws://x/ws', me)
    rc.connect()
    const ws = last()
    ws.open()
    ws.fromServer(joined)
    rc.kick()
    expect(ws.sent.filter((m) => m.t === 'ping').length).toBe(1)
    vi.advanceTimersByTime(4_000)
    expect(rc.status).toBe('closed')
    rc.close()
  })

  it('reconnects when the server never acknowledges the join', () => {
    const rc = new RoomConnection('ws://x/ws', me)
    rc.connect()
    last().open()
    vi.advanceTimersByTime(5_000)
    expect(rc.status).toBe('closed')
    vi.advanceTimersByTime(1_000)
    expect(FakeWS.instances.length).toBe(2)
    rc.close()
  })

  it('close() stops everything: no reconnect, no late status', () => {
    const rc = new RoomConnection('ws://x/ws', me)
    const statuses: string[] = []
    rc.on('status', (s) => statuses.push(s))
    rc.connect()
    last().open()
    rc.close()
    vi.advanceTimersByTime(120_000)
    expect(FakeWS.instances.length).toBe(1)
    expect(statuses).toEqual(['connecting', 'open'])
  })
})

describe('signaling blips do not lose devices or signals', () => {
  const peer: PeerInfo = { id: 'other:1111', deviceId: 'other', name: 'Other', device: { os: 'x', browser: 'y', type: 'mobile' } }
  const withPeer = { t: 'joined', room: 'sabha:abc', kind: 'sabha', you: me.id, peers: [peer] }
  const offer = { kind: 'description' as const, description: { type: 'offer', sdp: 'v=0' }, a: 'att1' }

  beforeEach(() => {
    FakeWS.instances = []
    vi.useFakeTimers()
    vi.stubGlobal('WebSocket', FakeWS)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('holds signals until the server has acknowledged the join', () => {
    const s = new Signaling('ws://x/ws', me)
    s.join('code-1')
    const ws = last()
    ws.open()
    // membership is not known yet, so nothing can be addressed; once joined, signals flow
    ws.fromServer(withPeer)
    s.signal(peer.id, offer)
    expect(ws.sent.map((m) => m.t)).toEqual(['join', 'signal'])
    s.close()
  })

  it('keeps devices listed and queues signals while the socket reconnects, then delivers them in order', () => {
    const s = new Signaling('ws://x/ws', me)
    const lists: number[] = []
    s.on('peers', (p) => lists.push(p.length))
    s.join('sabha')
    const first = last()
    first.open()
    first.fromServer(withPeer)
    expect(s.peers().map((p) => p.id)).toEqual([peer.id])

    first.onclose?.({}) // Wi-Fi blip
    expect(s.peers().map((p) => p.id)).toEqual([peer.id]) // still listed
    s.signal(peer.id, offer)
    s.signal(peer.id, { kind: 'candidate', candidate: null, a: 'att1' })
    expect(first.sent.filter((m) => m.t === 'signal').length).toBe(0)

    vi.advanceTimersByTime(1_000) // reconnect backoff
    const second = last()
    expect(second).not.toBe(first)
    second.open()
    expect(second.sent.map((m) => m.t)).toEqual(['join']) // nothing before the ack
    second.fromServer(withPeer)
    expect(second.sent.map((m) => m.t)).toEqual(['join', 'signal', 'signal'])
    expect((second.sent[1] as unknown as { data: { kind: string } }).data.kind).toBe('description')
    expect(lists.every((n) => n === 1)).toBe(true) // the list never went empty
    vi.advanceTimersByTime(PRESENCE_GRACE + 1_000)
    expect(s.peers().length).toBe(1) // grace was cancelled by the rejoin
    s.close()
  })

  it('drops the devices of a room that does not come back within the grace period', () => {
    const s = new Signaling('ws://x/ws', me)
    let lastCount = -1
    s.on('peers', (p) => (lastCount = p.length))
    s.join('sabha')
    const ws = last()
    ws.open()
    ws.fromServer(withPeer)
    ws.onclose?.({})
    vi.advanceTimersByTime(PRESENCE_GRACE - 100)
    expect(s.peers().length).toBe(1)
    vi.advanceTimersByTime(200) // new sockets were created but never opened
    expect(s.peers().length).toBe(0)
    expect(lastCount).toBe(0)
    s.close()
  })

  it('does not deliver signals that waited too long', () => {
    const s = new Signaling('ws://x/ws', me)
    s.join('sabha')
    const first = last()
    first.open()
    first.fromServer(withPeer)
    first.onclose?.({})
    s.signal(peer.id, offer)
    vi.advanceTimersByTime(7_000) // still inside the presence grace, so the peer is addressable
    s.signal(peer.id, { kind: 'candidate', candidate: null, a: 'att1' })
    vi.advanceTimersByTime(6_000) // the first signal is now 13 s old
    const ws = last()
    ws.open()
    ws.fromServer(withPeer)
    expect(ws.sent.filter((m) => m.t === 'signal').length).toBe(1)
    s.close()
  })

  it('paces a large burst instead of tripping the server limit, and keeps the order', () => {
    const s = new Signaling('ws://x/ws', me)
    s.join('sabha')
    const ws = last()
    ws.open()
    ws.fromServer(withPeer)
    for (let i = 0; i < 300; i++) s.signal(peer.id, { kind: 'candidate', candidate: { candidate: String(i) }, a: 'att1' })
    const sentNow = ws.sent.filter((m) => m.t === 'signal').length
    expect(sentNow).toBe(120) // the burst allowance; the rest waits
    vi.advanceTimersByTime(1_000)
    const afterOneSecond = ws.sent.filter((m) => m.t === 'signal').length
    expect(afterOneSecond).toBeGreaterThanOrEqual(155)
    expect(afterOneSecond).toBeLessThanOrEqual(165) // about 40 a second
    vi.advanceTimersByTime(5_000)
    const all = ws.sent.filter((m) => m.t === 'signal') as unknown as { data: { candidate: { candidate: string } } }[]
    expect(all.length).toBe(300)
    expect(all.map((m) => Number(m.data.candidate.candidate))).toEqual(Array.from({ length: 300 }, (_, i) => i))
    s.close()
  })

  it('holds signals for a device whose own socket is reconnecting and delivers them when it is back', () => {
    const s = new Signaling('ws://x/ws', me)
    s.join('sabha')
    const ws = last()
    ws.open()
    ws.fromServer(withPeer)
    ws.fromServer({ t: 'peer-left', id: peer.id }) // their socket dropped (or the page is reloading)
    expect(s.peers().length).toBe(1) // still listed for LEAVE_GRACE: it is usually back in a moment
    s.signal(peer.id, offer)
    expect(ws.sent.filter((m) => m.t === 'signal').length).toBe(0)
    vi.advanceTimersByTime(1_500)
    ws.fromServer({ t: 'peer-joined', peer }) // same session id: it reconnected
    expect(ws.sent.filter((m) => m.t === 'signal').length).toBe(1)
    // but not if it stays away too long
    ws.fromServer({ t: 'peer-left', id: peer.id })
    s.signal(peer.id, offer)
    vi.advanceTimersByTime(13_000)
    ws.fromServer({ t: 'pong' })
    ws.fromServer({ t: 'peer-joined', peer })
    expect(ws.sent.filter((m) => m.t === 'signal').length).toBe(1)
    s.close()
  })

  it('a device that does not come back is removed after LEAVE_GRACE', () => {
    const s = new Signaling('ws://x/ws', me)
    s.join('sabha')
    const ws = last()
    ws.open()
    ws.fromServer(withPeer)
    ws.fromServer({ t: 'peer-left', id: peer.id })
    vi.advanceTimersByTime(LEAVE_GRACE - 1_000)
    ws.fromServer({ t: 'pong' })
    expect(s.peers().length).toBe(1)
    vi.advanceTimersByTime(1_500)
    expect(s.peers().length).toBe(0)
    s.close()
  })
})

describe('a device in the background stays listed as away', () => {
  const peer: PeerInfo = { id: 'phone:1111', deviceId: 'phone', name: 'Phone', device: { os: 'Android', browser: 'Chrome', type: 'mobile' } }
  const withPeer = { t: 'joined', room: 'sabha:abc', kind: 'sabha', you: me.id, peers: [peer] }

  beforeEach(() => {
    FakeWS.instances = []
    vi.useFakeTimers()
    vi.stubGlobal('WebSocket', FakeWS)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('keeps an away device for AWAY_GRACE instead of LEAVE_GRACE, then it simply reappears', () => {
    const s = new Signaling('ws://x/ws', me)
    s.join('sabha')
    const ws = last()
    ws.open()
    ws.fromServer(withPeer)
    ws.autoPong = true
    ws.fromServer({ t: 'peer-left', id: peer.id, away: true }) // its app was minimised
    expect(s.inBackground(peer.id)).toBe(true)
    vi.advanceTimersByTime(LEAVE_GRACE * 5)
    expect(s.peers().map((p) => p.id)).toEqual([peer.id]) // still listed, well past an ordinary leave
    ws.fromServer({ t: 'peer-joined', peer }) // back, same session id
    expect(s.inBackground(peer.id)).toBe(false)
    expect(s.peers().length).toBe(1)
    s.close()
  })

  it('removes an away device that never comes back', () => {
    const s = new Signaling('ws://x/ws', me)
    s.join('sabha')
    const ws = last()
    ws.open()
    ws.fromServer(withPeer)
    ws.autoPong = true
    ws.fromServer({ t: 'peer-left', id: peer.id, away: true })
    vi.advanceTimersByTime(AWAY_GRACE + 1_000)
    expect(s.peers().length).toBe(0)
    expect(s.inBackground(peer.id)).toBe(false)
    s.close()
  })

  it('keeps an away device through our own reconnect', () => {
    const s = new Signaling('ws://x/ws', me)
    s.join('sabha')
    const first = last()
    first.open()
    first.fromServer(withPeer)
    first.fromServer({ t: 'peer-left', id: peer.id, away: true })
    first.onclose?.({}) // our own socket blips
    vi.advanceTimersByTime(1_000)
    const second = last()
    second.open()
    second.autoPong = true
    second.fromServer({ ...withPeer, peers: [] }) // the phone is not in the fresh list: still away
    expect(s.peers().map((p) => p.id)).toEqual([peer.id])
    expect(s.inBackground(peer.id)).toBe(true)
    s.close()
  })

  it('tells the server when this tab goes to the background, and again after a reconnect', () => {
    const rc = new RoomConnection('ws://x/ws', me)
    rc.connect()
    const first = last()
    first.open()
    first.fromServer({ t: 'joined', room: 'code:x', kind: 'code', you: me.id, peers: [] })
    rc.setAway(true)
    expect(first.sent.at(-1)).toEqual({ t: 'presence', away: true })
    first.onclose?.({})
    vi.advanceTimersByTime(1_000)
    const second = last()
    second.open()
    second.fromServer({ t: 'joined', room: 'code:x', kind: 'code', you: me.id, peers: [] })
    expect(second.sent.map((m) => m.t)).toEqual(['join', 'presence'])
    rc.setAway(false)
    expect(second.sent.at(-1)).toEqual({ t: 'presence', away: false })
    rc.close()
  })
})