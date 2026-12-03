/**
 * Setu — one WebRTC connection to one peer, with perfect negotiation,
 * LAN-first ICE and the Chakra E2E layer on top of the DataChannel.
 */
import { compareBytes, decryptBytes, decryptJson, deriveSharedKey, encryptBytes, encryptJson, fromBase64, generateSessionKeys, sasEmojis, sha256Hex, toBase64, type SessionKeys } from './crypto'
import { Emitter } from './emitter'
import { randomId } from './names'
import { FRAME, type ControlMsg, type PeerInfo, type SignalData } from './protocol'

export type PeerState = 'new' | 'connecting' | 'connected' | 'secure' | 'disconnected' | 'failed' | 'closed'

interface PeerEvents extends Record<string, unknown[]> {
  state: [PeerState]
  secure: [string[]]
  control: [ControlMsg]
  chunk: [Uint8Array]
  closed: []
}

export interface PeerConnectionOptions {
  me: PeerInfo
  remote: PeerInfo
  iceServers: RTCIceServer[]
  iceTransportPolicy?: RTCIceTransportPolicy
  sendSignal: (data: SignalData) => void
  /** Connection-attempt id shared by both ends. Signals carry it so a new attempt is never mistaken for an old one. */
  attempt?: string
  /** True on the side that started this attempt. */
  initiator?: boolean
}

const HIGH_WATER = 4 * 1024 * 1024
const LOW_WATER = 1 * 1024 * 1024
/** Our hello is re-sent after these delays until the peer shows it holds the session key. */
export const HELLO_RETRY = [250, 750, 2000, 5000]
/** A channel opened by the other side can report "open" a moment before sends are safe: wait this long for its open event. */
const OPEN_SETTLE = 30
/** After connectivity is lost: restart ICE at these offsets (the two sides are staggered), give up at RECOVERY_LIMIT. */
export const RESTART_AT = { initiator: [2000, 7000], responder: [4500, 9500] }
export const RECOVERY_LIMIT = 14_000
/** ICE candidates found within this window travel in one signaling message instead of one each. */
const CANDIDATE_BATCH_MS = 30

export class PeerConnection extends Emitter<PeerEvents> {
  readonly pc: RTCPeerConnection
  readonly attempt: string
  readonly initiator: boolean
  readonly polite: boolean
  /** True once the transport came up at least once: a later loss is a drop to recover from, not a failed first connect. */
  everConnected = false
  private dc?: RTCDataChannel
  private keys?: SessionKeys
  private key?: CryptoKey
  private theirPub?: Uint8Array
  private makingOffer = false
  private ignoreOffer = false
  private closedFlag = false
  private helloStarted = false
  private helloFrame?: Uint8Array<ArrayBuffer>
  private helloTimer?: ReturnType<typeof setTimeout>
  /** Set by the first encrypted frame from the peer: it has our hello, so we can stop repeating it. */
  private peerHasKey = false
  private deriving?: Promise<void>
  /** Encrypted frames are decrypted and dispatched strictly in arrival order (see enqueueFrame). */
  private inbound: Promise<void> = Promise.resolve()
  private keyReady: Promise<void>
  private keyResolved!: () => void
  private recovery: ReturnType<typeof setTimeout>[] = []
  private candidates: (RTCIceCandidateInit | null)[] = []
  private candidateTimer?: ReturnType<typeof setTimeout>
  state: PeerState = 'new'
  sas?: string[]
  /** sha256 over both session public keys (sorted). Binds PAKE runs to this exact channel. */
  fingerprint?: string
  remoteName: string
  /** Set once the ICE pair is known; 'host' means LAN-direct. */
  route?: 'lan' | 'direct' | 'relay' | 'unknown'

  constructor(private readonly opts: PeerConnectionOptions) {
    super()
    this.remoteName = opts.remote.name
    this.attempt = opts.attempt ?? randomId(8)
    this.initiator = !!opts.initiator
    this.keyReady = new Promise((resolve) => (this.keyResolved = resolve))
    this.polite = opts.me.id < opts.remote.id
    this.pc = new RTCPeerConnection({ iceServers: opts.iceServers, iceTransportPolicy: opts.iceTransportPolicy ?? 'all' })
    this.pc.onnegotiationneeded = () => void this.negotiate()
    this.pc.onicecandidate = ({ candidate }) => {
      // Candidates arrive in a burst: batch them, so a connection costs two or three signaling messages
      // instead of ten (it matters when one device connects to a whole room at once).
      this.candidates.push(candidate ? candidate.toJSON() : null)
      this.candidateTimer ??= setTimeout(() => this.flushCandidates(), CANDIDATE_BATCH_MS)
    }
    this.pc.onconnectionstatechange = () => {
      const s = this.pc.connectionState
      if (s === 'connected') {
        this.everConnected = true
        this.endRecovery()
        void this.detectRoute()
        this.setState(this.key ? 'secure' : 'connected')
      } else if (s === 'disconnected' || s === 'failed') {
        if (!this.everConnected) {
          // The first connection never came up: fail fast so the caller can retry or report.
          if (s === 'failed') {
            this.setState('failed')
            this.close()
          }
          return
        }
        // A working connection lost its path (Wi-Fi blip, network switch, sleep). The session itself is
        // still valid: try to find a new path before giving up on it.
        this.setState('disconnected')
        this.beginRecovery(s === 'failed')
      } else if (s === 'closed') this.close()
    }
    this.pc.ondatachannel = ({ channel }) => this.attachChannel(channel)
  }

  /** Call once from the initiating side. The other side waits for `ondatachannel`. */
  initiate(): void {
    if (this.dc) return
    this.setState('connecting')
    this.attachChannel(this.pc.createDataChannel('narad', { ordered: true }))
  }

  private signal(data: SignalData) {
    this.opts.sendSignal({ ...data, a: this.attempt })
  }

  private flushCandidates() {
    this.candidateTimer = undefined
    const batch = this.candidates.splice(0)
    if (batch.length && !this.closedFlag) this.signal({ kind: 'candidates', candidates: batch })
  }

  async handleSignal(data: SignalData): Promise<void> {
    if (this.closedFlag) return
    try {
      if (data.kind === 'description') {
        const description = data.description as RTCSessionDescriptionInit
        const offerCollision = description.type === 'offer' && (this.makingOffer || this.pc.signalingState !== 'stable')
        this.ignoreOffer = !this.polite && offerCollision
        if (this.ignoreOffer) return
        await this.pc.setRemoteDescription(description)
        if (description.type === 'offer') {
          await this.pc.setLocalDescription()
          this.signal({ kind: 'description', description: this.pc.localDescription!.toJSON() })
        }
      } else {
        const list = data.kind === 'candidates' ? data.candidates : [data.candidate]
        for (const c of list) {
          try {
            await this.pc.addIceCandidate((c as RTCIceCandidateInit | null) ?? undefined)
          } catch (err) {
            if (!this.ignoreOffer) throw err
          }
        }
      }
    } catch (err) {
      console.error('[narad/peer] signal error', err)
    }
  }

  private async negotiate() {
    try {
      this.makingOffer = true
      await this.pc.setLocalDescription()
      this.signal({ kind: 'description', description: this.pc.localDescription!.toJSON() })
    } catch (err) {
      console.error('[narad/peer] negotiate error', err)
    } finally {
      this.makingOffer = false
    }
  }

  /**
   * Keep a dropped connection alive: ICE restarts find a new network path under the same encrypted
   * session, so a transfer carries on without even pausing. If nothing works within RECOVERY_LIMIT the
   * connection closes and the transfer layer resumes on a fresh one.
   */
  private beginRecovery(iceGaveUp: boolean) {
    if (this.closedFlag) return
    const restart = () => {
      if (this.closedFlag || this.pc.connectionState === 'connected') return
      try {
        this.pc.restartIce()
      } catch {
        /* not supported here: the limit below closes the connection */
      }
    }
    if (!this.recovery.length) {
      const at = this.initiator ? RESTART_AT.initiator : RESTART_AT.responder
      this.recovery = [...at.map((ms) => setTimeout(restart, ms)), setTimeout(() => this.close(), RECOVERY_LIMIT)]
    }
    if (iceGaveUp) restart() // ICE stopped trying on its own: a restart is the only way back
  }

  private endRecovery() {
    for (const t of this.recovery) clearTimeout(t)
    this.recovery = []
  }

  private attachChannel(dc: RTCDataChannel) {
    this.dc = dc
    dc.binaryType = 'arraybuffer'
    dc.bufferedAmountLowThreshold = LOW_WATER
    dc.onopen = () => void this.startHello()
    dc.onmessage = (ev) => {
      const frame = new Uint8Array(ev.data as ArrayBuffer)
      // Hellos are plaintext and idempotent: handle them at once, outside the ordered queue (which may be
      // waiting for the very key a hello delivers). Everything else is encrypted and strictly ordered.
      if (frame[0] === FRAME.PLAIN_JSON) void this.handleHello(frame.subarray(1))
      else this.enqueueFrame(frame)
    }
    dc.onclose = () => this.close()
    dc.onerror = (ev) => {
      // The other side closing its connection surfaces here as an "abort": that is normal, not an error.
      const err = (ev as RTCErrorEvent).error
      if (err?.sctpCauseCode !== 12) console.warn('[narad/peer] channel error', err?.message ?? ev)
    }
    // A channel opened by the other side may already report "open" here, an instant before its open
    // event. A message sent in that gap can be dropped by the browser, so prefer the event and only fall
    // back to a short timer. (The hello is repeated until acknowledged in any case.)
    if (dc.readyState === 'open') setTimeout(() => void this.startHello(), OPEN_SETTLE)
  }

  private async startHello() {
    if (this.helloStarted || this.closedFlag) return
    this.helloStarted = true
    this.keys = await generateSessionKeys()
    if (this.closedFlag) return
    const hello: ControlMsg = { t: 'hello', pub: toBase64(this.keys.publicRaw), name: this.opts.me.name, deviceId: this.opts.me.deviceId }
    const body = new TextEncoder().encode(JSON.stringify(hello))
    const frame = new Uint8Array(1 + body.length)
    frame[0] = FRAME.PLAIN_JSON
    frame.set(body, 1)
    this.helloFrame = frame
    this.pushHello(0)
    await this.maybeDeriveKey()
  }

  /**
   * Send (or re-send) our hello. It repeats until the peer proves it holds the session key, so a hello
   * lost in the first instants of a channel costs a fraction of a second instead of the whole connection.
   */
  private pushHello(n: number) {
    if (this.closedFlag || this.peerHasKey || !this.helloFrame) return
    try {
      if (this.dc?.readyState === 'open') this.dc.send(this.helloFrame)
    } catch {
      /* channel is going away; close() follows */
    }
    const delay = HELLO_RETRY[n]
    if (delay !== undefined) this.helloTimer = setTimeout(() => this.pushHello(n + 1), delay)
  }

  private async handleHello(payload: Uint8Array) {
    try {
      const msg = JSON.parse(new TextDecoder().decode(payload)) as ControlMsg
      if (msg.t !== 'hello' || this.theirPub) return // repeats are expected and ignored
      this.theirPub = fromBase64(msg.pub)
      this.remoteName = msg.name
      await this.maybeDeriveKey()
    } catch (err) {
      console.warn('[narad/peer] bad hello', err)
    }
  }

  /**
   * WebCrypto promises are not guaranteed to settle in call order (a small control frame can finish
   * decrypting before the 64 KiB chunk that preceded it), so every encrypted frame goes through one
   * serial queue. Without this a `file-end` could overtake its last chunk, or two chunks could swap.
   */
  private enqueueFrame(frame: Uint8Array) {
    this.inbound = this.inbound
      .then(() => this.handleFrame(frame))
      .catch((err) => console.warn('[narad/peer] frame handler error', err))
  }

  private async handleFrame(frame: Uint8Array) {
    // The peer may hold the key before we do (it got our hello first, or ours to it is being repeated):
    // the queue simply waits, which keeps the order intact.
    if (!this.key) await this.keyReady
    if (this.closedFlag || !this.key) return
    const type = frame[0]
    const payload = frame.subarray(1)
    let control: ControlMsg | undefined
    let chunk: Uint8Array | undefined
    try {
      if (type === FRAME.ENC_JSON) control = await decryptJson<ControlMsg>(this.key, payload)
      else if (type === FRAME.ENC_CHUNK) chunk = await decryptBytes(this.key, payload)
    } catch (err) {
      // Authentication failed: corruption or tampering. Drop the channel; transfers pause and resume
      // from the last verified byte on a fresh connection instead of carrying on with a hole.
      console.warn('[narad/peer] undecryptable frame, closing channel', err)
      this.close()
      return
    }
    if (!this.peerHasKey) {
      this.peerHasKey = true
      clearTimeout(this.helloTimer)
    }
    if (control) {
      if (control.t !== 'ready') this.emit('control', control)
    } else if (chunk) this.emit('chunk', chunk)
  }

  private maybeDeriveKey(): Promise<void> {
    if (this.key || !this.keys || !this.theirPub) return Promise.resolve()
    return (this.deriving ??= this.deriveKey(this.keys, this.theirPub))
  }

  private async deriveKey(keys: SessionKeys, theirPub: Uint8Array) {
    const salt = [this.opts.me.id, this.opts.remote.id].sort().join('|')
    const key = await deriveSharedKey(keys, theirPub, salt)
    const sas = await sasEmojis(keys.publicRaw, theirPub)
    const [p, q] = compareBytes(keys.publicRaw, theirPub) <= 0 ? [keys.publicRaw, theirPub] : [theirPub, keys.publicRaw]
    const both = new Uint8Array(p.length + q.length)
    both.set(p, 0)
    both.set(q, p.length)
    const fingerprint = await sha256Hex(both)
    if (this.closedFlag) return
    this.key = key
    this.sas = sas
    this.fingerprint = fingerprint
    this.setState('secure')
    this.emit('secure', sas)
    this.keyResolved()
    // Tell the peer we hold the key: until it sees an encrypted frame from us it keeps repeating its hello.
    void this.sendControl({ t: 'ready' }).catch(() => {})
  }

  get isSecure(): boolean {
    return !!this.key && this.dc?.readyState === 'open'
  }

  async sendControl(msg: ControlMsg): Promise<void> {
    if (!this.key || !this.dc || this.dc.readyState !== 'open') throw new Error('channel not secure')
    const ct = await encryptJson(this.key, msg)
    const frame = new Uint8Array(1 + ct.length)
    frame[0] = FRAME.ENC_JSON
    frame.set(ct, 1)
    this.dc.send(frame)
  }

  async sendChunk(plain: Uint8Array): Promise<void> {
    if (!this.key || !this.dc || this.dc.readyState !== 'open') throw new Error('channel not secure')
    const ct = await encryptBytes(this.key, plain)
    const frame = new Uint8Array(1 + ct.length)
    frame[0] = FRAME.ENC_CHUNK
    frame.set(ct, 1)
    this.dc.send(frame)
  }

  /** Backpressure: resolve when the channel's send buffer has drained below the low-water mark. */
  waitForDrain(): Promise<void> {
    const dc = this.dc
    if (!dc || dc.bufferedAmount < HIGH_WATER) return Promise.resolve()
    return new Promise((resolve, reject) => {
      const onLow = () => {
        dc.removeEventListener('bufferedamountlow', onLow)
        dc.removeEventListener('close', onClose)
        resolve()
      }
      const onClose = () => {
        dc.removeEventListener('bufferedamountlow', onLow)
        reject(new Error('channel closed'))
      }
      dc.addEventListener('bufferedamountlow', onLow)
      dc.addEventListener('close', onClose)
    })
  }

  private async detectRoute() {
    try {
      const stats = await this.pc.getStats()
      let selected: RTCIceCandidatePairStats | undefined
      stats.forEach((s) => {
        if (s.type === 'candidate-pair' && (s as RTCIceCandidatePairStats).state === 'succeeded' && (s as RTCIceCandidatePairStats).nominated)
          selected = s as RTCIceCandidatePairStats
      })
      if (!selected) return
      const local = stats.get(selected.localCandidateId) as { candidateType?: string } | undefined
      const remote = stats.get(selected.remoteCandidateId) as { candidateType?: string } | undefined
      const lt = local?.candidateType
      const rt = remote?.candidateType
      if (lt === 'relay' || rt === 'relay') this.route = 'relay'
      else if (lt === 'host' && rt === 'host') this.route = 'lan'
      else if (lt || rt) this.route = 'direct'
      else this.route = 'unknown'
      this.emit('state', this.state)
    } catch {
      this.route = 'unknown'
    }
  }

  private setState(s: PeerState) {
    if (this.state === s) return
    this.state = s
    this.emit('state', s)
  }

  close(): void {
    if (this.closedFlag) return
    this.closedFlag = true
    clearTimeout(this.helloTimer)
    clearTimeout(this.candidateTimer)
    this.endRecovery()
    this.keyResolved() // release any frame still waiting for a key that will never come
    try {
      this.dc?.close()
    } catch {
      /* noop */
    }
    try {
      this.pc.close()
    } catch {
      /* noop */
    }
    this.setState('closed')
    this.emit('closed')
    this.removeAll()
  }
}
