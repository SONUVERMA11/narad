/**
 * Sanjay — presence & signaling client. One WebSocket per room.
 * Rooms: the implicit "sabha" (same public network) and optional code rooms.
 */
import { Emitter } from './emitter'
import type { ClientSignalMsg, PeerInfo, RoomKind, ServerSignalMsg, SignalData } from './protocol'
import { backgroundInterval } from './timers'

/** How long a fresh socket may wait for the server's `joined` ack before reconnecting. */
const JOIN_ACK_TIMEOUT = 5_000
/** Also the server's liveness signal: it drops a device silent for IDLE_LIMIT (25 s), so keep this well under it. */
const PING_EVERY = 10_000
/** After a ping the server must say something within this long, or the socket is treated as dead. */
const PONG_TIMEOUT = 8_000
/** Same check when the network or the tab has just come back: be quicker, the user is looking. */
const WAKE_PONG_TIMEOUT = 4_000
/** Signals written while the socket is reconnecting are kept this long and sent once it is back. */
const OUTBOX_TTL = 12_000
const OUTBOX_MAX = 2_000
/** Our own sending budget, kept safely under the server's per-socket limit so signals are delayed, never refused. */
const SEND_BURST = 120
const SEND_PER_SEC = 40
/** After our own socket drops, keep showing the room's devices this long while we reconnect. */
export const PRESENCE_GRACE = 9_000
const HELD_TTL = 12_000
/**
 * A device that leaves a room stays listed this long. A page reload (same session id, see Narad.start) or a dropped
 * socket comes back within a second or two; showing it vanish and reappear looks like a broken connection.
 */
export const LEAVE_GRACE = 9_000
/**
 * A device reported away (its app was minimised, its tab frozen, its network dropped) stays listed this long,
 * marked as away. It keeps its session id, so when it comes back it simply reappears; chat sent meanwhile waits.
 */
export const AWAY_GRACE = 3 * 60_000
const HELD_MAX = 32

const pageHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

export type RoomStatus = 'connecting' | 'open' | 'closed'

interface RoomEvents extends Record<string, unknown[]> {
  joined: [{ room: string; kind: RoomKind; peers: PeerInfo[] }]
  'peer-joined': [PeerInfo]
  'peer-left': [string, boolean]
  signal: [string, SignalData]
  status: [RoomStatus]
}

export class RoomConnection extends Emitter<RoomEvents> {
  private ws?: WebSocket
  private closed = false
  private attempt = 0
  private stopPing?: () => void
  /** This tab is in the background: told to the server on every (re)join so a later drop reads as "away". */
  private away = pageHidden()
  private joinTimer?: ReturnType<typeof setTimeout>
  private pongTimer?: ReturnType<typeof setTimeout>
  private retryTimer?: ReturnType<typeof setTimeout>
  /** True between the server's `joined` ack and the socket going away: only then may signals be sent. */
  private joined = false
  private outbox: { msg: ClientSignalMsg; at: number }[] = []
  private tokens = SEND_BURST
  private refilledAt = Date.now()
  private drainTimer?: ReturnType<typeof setTimeout>
  status: RoomStatus = 'connecting'

  constructor(
    readonly url: string,
    private readonly me: PeerInfo,
    private readonly license?: string,
  ) {
    super()
  }

  connect(): void {
    if (this.closed) return
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = undefined
    this.setStatus('connecting')
    const ws = new WebSocket(this.url)
    this.ws = ws
    ws.onopen = () => {
      if (this.ws !== ws) return
      this.attempt = 0
      this.raw({ t: 'join', peer: this.me, license: this.license })
      this.setStatus('open')
      // Keeps its pace in a background tab (see timers.ts): a hidden tab must not go quiet and drop out of the room.
      this.stopPing = backgroundInterval(() => this.probe(PONG_TIMEOUT), PING_EVERY)
      // No `joined` ack in time → the server lost our join (restart, room race); reconnect rather than sit in limbo.
      this.joinTimer = setTimeout(() => this.drop(ws), JOIN_ACK_TIMEOUT)
    }
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return
      // Anything from the server proves the socket is alive.
      if (this.pongTimer) clearTimeout(this.pongTimer)
      this.pongTimer = undefined
      let msg: ServerSignalMsg
      try {
        msg = JSON.parse(String(ev.data)) as ServerSignalMsg
      } catch {
        return
      }
      switch (msg.t) {
        case 'joined':
          if (this.joinTimer) clearTimeout(this.joinTimer)
          this.joined = true
          if (this.away) this.raw({ t: 'presence', away: true })
          this.emit('joined', { room: msg.room, kind: msg.kind, peers: msg.peers })
          this.drain()
          break
        case 'peer-joined':
          this.emit('peer-joined', msg.peer)
          break
        case 'peer-left':
          this.emit('peer-left', msg.id, msg.away === true)
          break
        case 'signal':
          this.emit('signal', msg.from, msg.data)
          break
        case 'error':
          console.warn('[narad/signaling]', msg.message)
          break
      }
    }
    ws.onclose = () => this.drop(ws)
    ws.onerror = () => {
      /* onclose follows */
    }
  }

  /**
   * Ask the server to prove the socket is alive. A half-open socket (Wi-Fi switch, laptop lid, phone in
   * the background) accepts writes and never errors; without this the device list just goes stale.
   */
  private probe(timeout: number) {
    const ws = this.ws
    if (!ws || ws.readyState !== WebSocket.OPEN) return
    if (!this.pongTimer)
      this.pongTimer = setTimeout(() => {
        this.pongTimer = undefined
        this.drop(ws)
      }, timeout)
    this.raw({ t: 'ping' })
  }

  /**
   * Tear a socket down and schedule a reconnect. Does not wait for the browser's closing handshake,
   * which can hang for a long time when the other end is simply gone.
   */
  private drop(ws: WebSocket) {
    if (this.ws !== ws) return
    this.ws = undefined
    this.joined = false
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null
    try {
      ws.close()
    } catch {
      /* noop */
    }
    this.clearTimers()
    this.setStatus('closed')
    if (!this.closed) {
      const delay = Math.min(30_000, 500 * 2 ** this.attempt++) + Math.random() * 300
      this.retryTimer = setTimeout(() => this.connect(), delay)
    }
  }

  /** Tell the server whether this tab is in the background (sent now if joined, and again on every rejoin). */
  setAway(away: boolean): void {
    if (this.away === away) return
    this.away = away
    if (this.joined) this.raw({ t: 'presence', away })
  }

  /** The network or the tab just came back: check the socket now and skip any reconnect backoff. */
  kick(): void {
    if (this.closed) return
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.probe(WAKE_PONG_TIMEOUT)
      return
    }
    // No socket, or one stuck closing / still connecting from before the device slept (a phone back from the
    // background often has one whose close event never came): replace it now instead of waiting it out.
    if (this.ws) this.drop(this.ws)
    this.attempt = 0
    this.connect()
  }

  /**
   * Send a signal to a peer in this room. Signals leave in order, at a pace the server accepts. While the
   * socket is reconnecting (or the server has not yet acknowledged our join) they wait instead of being
   * lost: a WebRTC handshake or an ICE restart that straddles a signaling blip then still completes.
   */
  send(msg: ClientSignalMsg): void {
    if (this.closed) return
    this.outbox.push({ msg, at: Date.now() })
    if (this.outbox.length > OUTBOX_MAX) this.outbox.shift()
    this.drain()
  }

  private raw(msg: ClientSignalMsg): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
  }

  private drain() {
    if (!this.joined || this.ws?.readyState !== WebSocket.OPEN) return
    const now = Date.now()
    this.tokens = Math.min(SEND_BURST, this.tokens + ((now - this.refilledAt) / 1000) * SEND_PER_SEC)
    this.refilledAt = now
    while (this.outbox.length) {
      const head = this.outbox[0]!
      if (head.at < now - OUTBOX_TTL) {
        this.outbox.shift() // too old to be useful: the handshake it belonged to has timed out
        continue
      }
      if (this.tokens < 1) {
        this.drainTimer ??= setTimeout(() => {
          this.drainTimer = undefined
          this.drain()
        }, Math.ceil(1000 / SEND_PER_SEC))
        return
      }
      this.tokens -= 1
      this.outbox.shift()
      this.raw(head.msg)
    }
  }

  close(): void {
    this.closed = true
    this.joined = false
    this.outbox = []
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.clearTimers()
    const ws = this.ws
    this.ws = undefined
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null
      try {
        ws.close()
      } catch {
        /* noop */
      }
    }
  }

  private clearTimers() {
    this.stopPing?.()
    if (this.joinTimer) clearTimeout(this.joinTimer)
    if (this.pongTimer) clearTimeout(this.pongTimer)
    if (this.drainTimer) clearTimeout(this.drainTimer)
    this.stopPing = this.joinTimer = this.pongTimer = this.drainTimer = undefined
  }

  private setStatus(s: RoomStatus) {
    this.status = s
    this.emit('status', s)
  }
}

interface SignalingEvents extends Record<string, unknown[]> {
  peers: [PeerInfo[]]
  signal: [string, SignalData]
  room: [{ key: string; status: RoomStatus; name?: string }]
}

export class Signaling extends Emitter<SignalingEvents> {
  private rooms = new Map<string, RoomConnection>()
  private membership = new Map<string, { peer: PeerInfo; rooms: Set<string> }>()
  /** Server-side room id per joined key (e.g. the hashed same-network room for 'sabha'). */
  private roomIds = new Map<string, string>()
  /** Rooms whose socket dropped: their devices stay listed until this timer fires or the room rejoins. */
  private grace = new Map<string, ReturnType<typeof setTimeout>>()
  /** Signals for a peer that is momentarily gone (its own socket is reconnecting); delivered if it returns in time. */
  private held = new Map<string, { data: SignalData; at: number }[]>()
  /** Peers that left a room and may be back in a moment: `${id}|${room}` → removal timer. */
  private leaving = new Map<string, ReturnType<typeof setTimeout>>()
  /** Peers reported away (app minimised, tab frozen, network lost): kept listed for AWAY_GRACE and shown as away. */
  private awayPeers = new Set<string>()

  /** Network back / tab visible again / page restored or unfrozen: verify every room socket right away. */
  private readonly onWake = () => {
    for (const rc of this.rooms.values()) rc.kick()
  }
  private readonly onVisible = () => {
    if (this.unloading) return
    const hidden = pageHidden()
    for (const rc of this.rooms.values()) rc.setAway(hidden)
    if (!hidden) this.onWake()
  }
  /**
   * The page is really going (tab closed, refresh, navigation). A closing tab also turns "hidden" on the way
   * out, which would read as "in the background": say we are not away, so the others drop it promptly.
   * Minimising an app or switching tabs does not fire pagehide.
   */
  private unloading = false
  private readonly onPageHide = (e: Event) => {
    if ((e as PageTransitionEvent).persisted) return // kept in the back/forward cache: it may well come back
    this.unloading = true
    for (const rc of this.rooms.values()) rc.setAway(false)
  }
  /** Back from the back/forward cache: sockets were closed while it sat there. */
  private readonly onPageShow = (e: Event) => {
    this.unloading = false
    if ((e as PageTransitionEvent).persisted) this.onVisible()
  }

  constructor(
    private readonly baseUrl: string,
    private readonly me: PeerInfo,
    public license?: string,
  ) {
    super()
    if (typeof globalThis.addEventListener === 'function') {
      globalThis.addEventListener('online', this.onWake)
      globalThis.addEventListener('pageshow', this.onPageShow)
      globalThis.addEventListener('pagehide', this.onPageHide)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisible)
      document.addEventListener('resume', this.onWake) // Page Lifecycle: a frozen tab (often a phone app in the background) runs again
    }
  }

  /** Public IPv4 of this device's network (from STUN), sent with the same-network join so dual-stack devices meet. */
  networkHint?: string

  /** key: 'sabha' for the implicit same-network room, otherwise a room code. */
  join(key: string): void {
    if (this.rooms.has(key)) return
    const url = new URL(this.baseUrl)
    if (key !== 'sabha') url.searchParams.set('room', key)
    else if (this.networkHint) url.searchParams.set('net', this.networkHint)
    const rc = new RoomConnection(url.toString(), this.me, this.license)
    this.rooms.set(key, rc)
    rc.on('status', (status) => {
      this.emit('room', { key, status })
      // Our socket dropped; the other devices have not gone anywhere. Keep them listed for a moment while
      // we reconnect, so a blip does not empty the screen or deselect the device someone is sending to.
      if (status === 'closed' && !this.grace.has(key))
        this.grace.set(
          key,
          setTimeout(() => {
            this.grace.delete(key)
            this.dropRoom(key)
            this.emitPeers()
          }, PRESENCE_GRACE),
        )
    })
    rc.on('joined', ({ peers, room }) => {
      this.endGrace(key)
      // Peers we were keeping as "away" and that are not in the fresh list stay away until their own timer ends.
      const present = new Set(peers.map((p) => p.id))
      this.clearLeaving((k) => k.endsWith('|' + key) && present.has(k.slice(0, -key.length - 1)))
      this.roomIds.set(key, room)
      const keepAway = [...this.membership.values()].filter((m) => m.rooms.has(key) && !present.has(m.peer.id) && this.leaving.has(`${m.peer.id}|${key}`))
      this.dropRoom(key)
      for (const m of keepAway) this.addPeer(m.peer, key)
      for (const p of peers) {
        this.awayPeers.delete(p.id)
        this.addPeer(p, key)
      }
      this.emitPeers()
      this.emit('room', { key, status: 'open' })
    })
    rc.on('peer-joined', (p) => {
      this.clearLeaving((k) => k === `${p.id}|${key}`)
      this.awayPeers.delete(p.id)
      this.addPeer(p, key)
      this.emitPeers()
    })
    rc.on('peer-left', (id, away) => {
      const k = `${id}|${key}`
      if (away && !this.awayPeers.has(id)) {
        // Away outranks an ordinary "left" that may have come first through another room.
        this.awayPeers.add(id)
        const t = this.leaving.get(k)
        if (t) clearTimeout(t)
        this.leaving.delete(k)
      }
      if (this.leaving.has(k)) return
      this.leaving.set(
        k,
        setTimeout(
          () => {
            this.leaving.delete(k)
            this.removePeer(id, key)
            if (!this.membership.has(id)) this.awayPeers.delete(id)
            this.emitPeers()
          },
          away ? AWAY_GRACE : LEAVE_GRACE,
        ),
      )
      if (away) this.emitPeers()
    })
    rc.on('signal', (from, data) => this.emit('signal', from, data))
    rc.connect()
  }

  leave(key: string): void {
    const rc = this.rooms.get(key)
    if (!rc) return
    rc.close()
    this.endGrace(key)
    this.rooms.delete(key)
    this.roomIds.delete(key)
    this.dropRoom(key)
    this.emitPeers()
    this.emit('room', { key, status: 'closed' })
  }

  joinedRooms(): string[] {
    return [...this.rooms.keys()]
  }

  peer(id: string): PeerInfo | undefined {
    return this.membership.get(id)?.peer
  }

  peers(): PeerInfo[] {
    return [...this.membership.values()].map((m) => m.peer)
  }

  roomsOf(id: string): string[] {
    return [...(this.membership.get(id)?.rooms ?? [])]
  }

  roomStatus(key: string): RoomStatus | undefined {
    return this.rooms.get(key)?.status
  }

  roomId(key: string): string | undefined {
    return this.roomIds.get(key)
  }

  private clearLeaving(match: (k: string) => boolean) {
    for (const [k, t] of this.leaving) {
      if (!match(k)) continue
      clearTimeout(t)
      this.leaving.delete(k)
    }
  }

  /** Reported away (app minimised, tab frozen, network lost) and not back yet: still listed, but cannot answer now. */
  inBackground(id: string): boolean {
    return this.awayPeers.has(id) && this.isAway(id)
  }

  /** True while every room this peer was in has it as "just left": signals to it are held until it is back. */
  private isAway(id: string): boolean {
    const m = this.membership.get(id)
    return !!m && m.rooms.size > 0 && [...m.rooms].every((r) => this.leaving.has(`${id}|${r}`))
  }

  private endGrace(key: string) {
    const t = this.grace.get(key)
    if (t) clearTimeout(t)
    this.grace.delete(key)
  }

  signal(to: string, data: SignalData): void {
    const m = this.membership.get(to)
    // A peer can be reachable through several rooms (same network + contact + space): use one whose socket is up.
    const keys = m ? [...m.rooms] : []
    const key = keys.find((k) => this.rooms.get(k)?.status === 'open') ?? keys[0]
    const rc = key ? this.rooms.get(key) : undefined
    if (!rc || this.isAway(to)) {
      // Session ids survive a socket reconnect, so the peer may be back within a second or two.
      const list = this.held.get(to) ?? []
      list.push({ data, at: Date.now() })
      if (list.length > HELD_MAX) list.shift()
      this.held.set(to, list)
      return
    }
    rc.send({ t: 'signal', to, data })
  }

  close(): void {
    if (typeof globalThis.removeEventListener === 'function') {
      globalThis.removeEventListener('online', this.onWake)
      globalThis.removeEventListener('pageshow', this.onPageShow)
      globalThis.removeEventListener('pagehide', this.onPageHide)
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisible)
      document.removeEventListener('resume', this.onWake)
    }
    this.awayPeers.clear()
    for (const rc of this.rooms.values()) rc.close()
    for (const t of this.grace.values()) clearTimeout(t)
    this.grace.clear()
    this.clearLeaving(() => true)
    this.rooms.clear()
    this.roomIds.clear()
    this.membership.clear()
    this.held.clear()
  }

  /** Re-check all sockets now (exposed for hosts with their own "came back" signal, e.g. a native app resume). */
  wake(): void {
    this.onWake()
  }

  private addPeer(p: PeerInfo, room: string) {
    if (p.id === this.me.id) return
    const m = this.membership.get(p.id)
    if (m) {
      m.peer = p
      m.rooms.add(room)
    } else this.membership.set(p.id, { peer: p, rooms: new Set([room]) })
    const waiting = this.held.get(p.id)
    if (waiting) {
      this.held.delete(p.id)
      const fresh = Date.now() - HELD_TTL
      for (const w of waiting) if (w.at >= fresh) this.signal(p.id, w.data)
    }
    if (this.held.size > 64) {
      const cutoff = Date.now() - HELD_TTL
      for (const [id, list] of this.held) if (list.every((w) => w.at < cutoff)) this.held.delete(id)
    }
  }

  private removePeer(id: string, room: string) {
    const m = this.membership.get(id)
    if (!m) return
    m.rooms.delete(room)
    if (m.rooms.size === 0) this.membership.delete(id)
  }

  private dropRoom(room: string) {
    for (const [id, m] of this.membership) {
      m.rooms.delete(room)
      if (m.rooms.size === 0) this.membership.delete(id)
    }
  }

  private emitPeers() {
    this.emit('peers', this.peers())
  }
}
