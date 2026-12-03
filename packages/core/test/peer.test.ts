import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PeerConnection, RECOVERY_LIMIT, RESTART_AT, type PeerState } from '../src/peer'
import { FRAME, type ControlMsg, type PeerInfo, type SignalData } from '../src/protocol'

/** Minimal stand-ins for RTCDataChannel / RTCPeerConnection: enough to drive the handshake and failure paths. */
class FakeDC {
  binaryType = 'arraybuffer'
  bufferedAmount = 0
  bufferedAmountLowThreshold = 0
  readyState: 'connecting' | 'open' | 'closed' = 'connecting'
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: ArrayBuffer }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  other!: FakeDC
  /** Silently lose this many outgoing messages (what a browser can do in the first instants of a channel). */
  loseNext = 0
  sent: Uint8Array[] = []
  send(data: Uint8Array) {
    if (this.readyState !== 'open') throw new Error('InvalidStateError')
    const copy = data.slice()
    this.sent.push(copy)
    if (this.loseNext > 0) {
      this.loseNext--
      return
    }
    const o = this.other
    setTimeout(() => o.readyState === 'open' && o.onmessage?.({ data: copy.buffer as ArrayBuffer }), 0)
  }
  close() {
    for (const d of [this, this.other]) {
      if (!d || d.readyState === 'closed') continue
      d.readyState = 'closed'
      const cb = d.onclose
      setTimeout(() => cb?.(), 0)
    }
  }
  addEventListener() {}
  removeEventListener() {}
  hellos() {
    return this.sent.filter((f) => f[0] === FRAME.PLAIN_JSON).length
  }
}

class FakePC {
  connectionState = 'new'
  signalingState = 'stable'
  localDescription: { type: string; sdp: string; toJSON(): { type: string; sdp: string } } | null = null
  onnegotiationneeded: (() => void) | null = null
  onicecandidate: ((ev: { candidate: null }) => void) | null = null
  onconnectionstatechange: (() => void) | null = null
  ondatachannel: ((ev: { channel: FakeDC }) => void) | null = null
  restarts = 0
  dc?: FakeDC
  private gotOffer = false
  createDataChannel() {
    this.dc = new FakeDC()
    setTimeout(() => this.onnegotiationneeded?.(), 0)
    return this.dc
  }
  async setLocalDescription() {
    const type = this.gotOffer ? 'answer' : 'offer'
    this.gotOffer = false
    this.localDescription = { type, sdp: 'v=0', toJSON: () => ({ type, sdp: 'v=0' }) }
  }
  async setRemoteDescription(d: { type: string }) {
    if (d.type === 'offer') this.gotOffer = true
  }
  async addIceCandidate() {}
  restartIce() {
    this.restarts++
  }
  async getStats() {
    return new Map()
  }
  close() {
    this.connectionState = 'closed'
  }
  /** test helper */
  transport(state: string) {
    this.connectionState = state
    this.onconnectionstatechange?.()
  }
}

const info = (id: string): PeerInfo => ({ id, deviceId: id.split(':')[0]!, name: id, device: { os: 'x', browser: 'y', type: 'desktop' } })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Two PeerConnections wired back to back; returns once offer/answer are exchanged and the channel exists on both sides. */
async function pair(opts: { loseFromResponder?: number; loseFromInitiator?: number; fireOpenOnResponder?: boolean } = {}) {
  const a = new PeerConnection({ me: info('b-dev:1'), remote: info('a-dev:1'), iceServers: [], initiator: true, sendSignal: (d: SignalData) => void setTimeout(() => void b.handleSignal(d), 0) })
  const b: PeerConnection = new PeerConnection({ me: info('a-dev:1'), remote: info('b-dev:1'), iceServers: [], attempt: a.attempt, sendSignal: (d: SignalData) => void setTimeout(() => void a.handleSignal(d), 0) })
  const pa = a.pc as unknown as FakePC
  const pb = b.pc as unknown as FakePC
  a.initiate()
  await sleep(20) // offer → answer
  expect(pa.localDescription?.type).toBe('offer')
  expect(pb.localDescription?.type).toBe('answer')
  // transport comes up: the initiator's channel opens, the responder is handed the remote channel
  const da = pa.dc!
  const db = new FakeDC()
  da.other = db
  db.other = da
  da.loseNext = opts.loseFromInitiator ?? 0
  db.loseNext = opts.loseFromResponder ?? 0
  pa.transport('connected')
  pb.transport('connected')
  da.readyState = 'open'
  db.readyState = 'open' // as browsers do: already "open" inside ondatachannel
  pb.ondatachannel?.({ channel: db })
  da.onopen?.()
  if (opts.fireOpenOnResponder !== false) db.onopen?.()
  return { a, b, pa, pb, da, db }
}
const secure = (p: PeerConnection, ms = 3000) =>
  new Promise<void>((resolve, reject) => {
    if (p.state === 'secure') return resolve()
    const t = setTimeout(() => reject(new Error(`not secure after ${ms} ms (state ${p.state})`)), ms)
    p.on('secure', () => {
      clearTimeout(t)
      resolve()
    })
  })

describe('peer handshake', () => {
  beforeEach(() => vi.stubGlobal('RTCPeerConnection', FakePC))
  afterEach(() => vi.unstubAllGlobals())

  it('agrees on a key, the same four emojis and one fingerprint', async () => {
    const { a, b, da, db } = await pair()
    await Promise.all([secure(a), secure(b)])
    expect(a.sas).toEqual(b.sas)
    expect(a.sas).toHaveLength(4)
    expect(a.fingerprint).toBe(b.fingerprint)
    await sleep(400) // past the first repeat delay: nothing was repeated, both saw the other's encrypted "ready"
    expect(da.hellos()).toBe(1)
    expect(db.hellos()).toBe(1)
    a.close()
  })

  it('recovers when the responder’s first hello is lost (browser race in the first instants of a channel)', async () => {
    const { a, b, db } = await pair({ loseFromResponder: 1 })
    await Promise.all([secure(a), secure(b)])
    expect(a.sas).toEqual(b.sas)
    expect(db.hellos()).toBe(2) // sent again after 250 ms
    // and the channel works in both directions afterwards
    const got: ControlMsg[] = []
    a.on('control', (m) => got.push(m))
    await b.sendControl({ t: 'text', id: '1', body: 'hi', ts: 1 })
    await sleep(30)
    expect(got).toEqual([{ t: 'text', id: '1', body: 'hi', ts: 1 }])
    a.close()
  })

  it('recovers when the initiator’s first hello is lost', async () => {
    const { a, b, da } = await pair({ loseFromInitiator: 1 })
    await Promise.all([secure(a), secure(b)])
    expect(da.hellos()).toBe(2)
    a.close()
  })

  it('still says hello when the remote channel never fires an open event', async () => {
    const { a, b } = await pair({ fireOpenOnResponder: false })
    await Promise.all([secure(a), secure(b)])
    a.close()
  })

  it('delivers frames in the order they were sent, whatever their size', async () => {
    const { a, b } = await pair()
    await Promise.all([secure(a), secure(b)])
    const seen: string[] = []
    b.on('chunk', (c) => seen.push(`chunk:${c.length}`))
    b.on('control', (m) => seen.push(`control:${(m as { id?: string }).id}`))
    const expected: string[] = []
    for (let i = 0; i < 40; i++) {
      // a big chunk followed by a tiny control frame: the small one decrypts faster and must not overtake
      const size = i % 2 ? 60_000 : 17
      await a.sendChunk(new Uint8Array(size))
      expected.push(`chunk:${size}`)
      await a.sendControl({ t: 'file-end', id: String(i), index: 0 })
      expected.push(`control:${i}`)
    }
    await sleep(300)
    expect(seen).toEqual(expected)
    a.close()
  })

  it('sends ICE candidates in batches and applies a received batch in order', async () => {
    const signals: SignalData[] = []
    const a = new PeerConnection({ me: info('b-dev:1'), remote: info('a-dev:1'), iceServers: [], initiator: true, sendSignal: (d) => signals.push(d) })
    const pa = a.pc as unknown as FakePC & { onicecandidate: (ev: { candidate: { toJSON(): unknown } | null }) => void }
    for (let i = 0; i < 6; i++) pa.onicecandidate({ candidate: { toJSON: () => ({ candidate: `c${i}` }) } })
    pa.onicecandidate({ candidate: null })
    expect(signals.length).toBe(0)
    await sleep(60)
    expect(signals.length).toBe(1)
    const batch = signals[0] as Extract<SignalData, { kind: 'candidates' }>
    expect(batch.kind).toBe('candidates')
    expect(batch.a).toBe(a.attempt)
    expect(batch.candidates.map((c) => c?.candidate ?? null)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c5', null])

    const applied: unknown[] = []
    ;(a.pc as unknown as { addIceCandidate: (c: unknown) => Promise<void> }).addIceCandidate = async (c) => void applied.push(c)
    await a.handleSignal({ kind: 'candidates', candidates: [{ candidate: 'x' }, { candidate: 'y' }, null] })
    await a.handleSignal({ kind: 'candidate', candidate: { candidate: 'z' } }) // single form still accepted
    expect(applied).toEqual([{ candidate: 'x' }, { candidate: 'y' }, undefined, { candidate: 'z' }])
    a.close()
  })

  it('a frame that fails authentication closes the channel instead of being skipped', async () => {
    const { a, b, da } = await pair()
    await Promise.all([secure(a), secure(b)])
    let closed = false
    b.on('closed', () => (closed = true))
    const forged = new Uint8Array(60)
    forged[0] = FRAME.ENC_CHUNK
    da.send(forged)
    await sleep(50)
    expect(closed).toBe(true)
    expect(b.state).toBe('closed')
  })
})

describe('connection recovery', () => {
  beforeEach(() => vi.stubGlobal('RTCPeerConnection', FakePC))
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('restarts ICE after a drop and returns to "secure" when the path is back', async () => {
    const { a, b, pa, pb } = await pair()
    await Promise.all([secure(a), secure(b)])
    const states: PeerState[] = []
    a.on('state', (s) => states.push(s))
    vi.useFakeTimers()
    pa.transport('disconnected')
    pb.transport('disconnected')
    expect(a.state).toBe('disconnected')
    vi.advanceTimersByTime(RESTART_AT.initiator[0]! - 1)
    expect(pa.restarts).toBe(0)
    vi.advanceTimersByTime(1)
    expect(pa.restarts).toBe(1) // the side that started the connection goes first
    expect(pb.restarts).toBe(0) // the other one waits, so they do not collide
    vi.advanceTimersByTime(RESTART_AT.responder[0]! - RESTART_AT.initiator[0]!)
    expect(pb.restarts).toBe(1)
    pa.transport('connected')
    pb.transport('connected')
    expect(a.state).toBe('secure')
    expect(b.state).toBe('secure')
    vi.advanceTimersByTime(RECOVERY_LIMIT * 2) // recovery timers are gone: nothing closes it now
    expect(a.state).toBe('secure')
    expect(pa.restarts).toBe(1)
    expect(states).toEqual(['disconnected', 'secure'])
    vi.useRealTimers()
    a.close()
  })

  it('gives up after the recovery window so the transfer layer can resume on a fresh connection', async () => {
    const { a, b, pa } = await pair()
    await Promise.all([secure(a), secure(b)])
    let closed = false
    a.on('closed', () => (closed = true))
    vi.useFakeTimers()
    pa.transport('disconnected')
    vi.advanceTimersByTime(RECOVERY_LIMIT - 1)
    expect(closed).toBe(false)
    expect(pa.restarts).toBe(RESTART_AT.initiator.length)
    vi.advanceTimersByTime(1)
    expect(closed).toBe(true)
    expect(a.state).toBe('closed')
  })

  it('restarts at once when ICE itself reports failure', async () => {
    const { a, b, pa } = await pair()
    await Promise.all([secure(a), secure(b)])
    pa.transport('failed')
    expect(pa.restarts).toBe(1)
    expect(a.state).toBe('disconnected') // not closed: still recoverable
    a.close()
  })

  it('a first connection that fails closes immediately', async () => {
    const a = new PeerConnection({ me: info('b-dev:1'), remote: info('a-dev:1'), iceServers: [], initiator: true, sendSignal: () => {} })
    let closed = false
    a.on('closed', () => (closed = true))
    a.initiate()
    ;(a.pc as unknown as FakePC).transport('failed')
    expect(closed).toBe(true)
    expect((a.pc as unknown as FakePC).restarts).toBe(0)
  })
})
