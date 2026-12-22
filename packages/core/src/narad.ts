/**
 * Narad — the orchestrator the UI (web app, extension, desktop) talks to.
 * Owns identity, signaling rooms (sabha / codes / contacts / spaces), one
 * PeerConnection + TransferManager per peer, pairing and space membership.
 */
import { contacts as contactStore, nudgeToken, pairRoomId, type Contact } from './contacts'
import { Emitter } from './emitter'
import { getSetting, loadOrCreateIdentity, setSetting, type Identity } from './identity'
import { nameFor, randomId } from './names'
import { publicIPv4 } from './network'
import { randomPairCode } from './pake'
import { runPairing } from './pairing'
import { PeerConnection, type PeerState } from './peer'
import type { DeviceInfo, PeerInfo, ShareOpts, SignalData } from './protocol'
import { routeSignal } from './route'
import { Signaling, type RoomStatus } from './signaling'
import { newSpace, spaceRoomId, spaces as spaceStore, type Space } from './spaces'
import { TransferManager, type ChatMessage, type IncomingDecision, type PausedEntry, type SendOptions, type Transfer } from './transfer'

export interface NaradOptions {
  /** `wss://host/ws`, or a relative address such as `/ws` for "the host this page came from" (see resolveSignalingUrl). */
  signalingUrl: string
  iceServers?: RTCIceServer[]
  /** HTTP(S) endpoint returning { iceServers } with server-minted TURN credentials. Default: derived from signalingUrl (/ice). */
  iceUrl?: string | false
  displayName?: string
  /** Join the same-network "sabha" room. Default true. */
  sabha?: boolean
  /** Team license token (ES256 JWT) presented to the signaling server on every join. */
  license?: string
  /** 'relay' sends every connection through the TURN relay (for testing the slowest path). Default 'all'. */
  iceTransportPolicy?: RTCIceTransportPolicy
}

export type RoomMeta =
  | { kind: 'sabha' }
  | { kind: 'code'; code: string }
  | { kind: 'contact'; deviceId: string }
  | { kind: 'space'; space: Space }
  | { kind: 'pair'; code: string }
  | { kind: 'share'; code: string }

export interface PeerVia {
  sabha: boolean
  codes: string[]
  /** Share code this peer came through (either side). */
  share?: string
  contact?: Contact
  spaces: Space[]
}

export interface PeerView {
  info: PeerInfo
  state: PeerState
  sas?: string[]
  route?: PeerConnection['route']
  emoji: string
  via: PeerVia
  /** Its app is minimised / tab frozen / network gone: still listed, and anything sent waits until it is back. */
  away?: boolean
}

export interface ContactView extends Contact {
  /** Session ids of this contact's devices that are online right now. */
  online: string[]
  emoji: string
}

export interface SpaceView extends Space {
  roomKey: string
  status?: RoomStatus
  members: PeerInfo[]
}

export interface PairingHandle {
  code: string
  done: Promise<Contact>
  cancel: () => void
}

export interface ShareItems {
  files?: File[]
  paths?: (string | undefined)[]
  text?: string
  /** Live or view-once share (default: an ordinary download). Live shares are taken back from everyone on stop(). */
  opts?: ShareOpts
}
export interface ShareHandle {
  code: string
  /** Stop handing out the items and leave the share room. Existing connections stay; a live share is taken back. */
  stop: () => void
}
/** How long a share code keeps serving new receivers. */
export const SHARE_TTL = 15 * 60_000

interface NaradEvents extends Record<string, unknown[]> {
  ready: [PeerInfo]
  peers: [PeerView[]]
  contacts: [ContactView[]]
  spaces: [SpaceView[]]
  room: [{ key: string; status: RoomStatus; meta?: RoomMeta }]
  transfer: [Transfer]
  incoming: [Transfer, IncomingDecision]
  message: [ChatMessage]
  /** An outgoing chat message changed state (sent, delivered, failed). */
  'message-status': [{ peerId: string; id: string; status: NonNullable<ChatMessage['status']> }]
  /** Clipboard payload from a peer; `contact` is set when the sender is a known contact. */
  clip: [{ peerId: string; body: string; ts: number; contact?: Contact }]
  complete: [Transfer]
  'peer-secure': [string]
  /** A connection object to this peer closed (it may already have been replaced by a newer attempt). */
  'peer-closed': [string]
  error: [string]
  /** Share-by-code progress: a receiver joined and got the items, or the code expired/stopped. */
  share: [{ code: string; event: 'sent' | 'failed' | 'stopped'; peerId?: string; name?: string; reason?: string }]
}

export const DEFAULT_ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }]
const CONNECT_TIMEOUT = 20_000
/** Chat messages that could not be sent wait this long for the device to come back, then show as failed for good. */
const CHAT_RETRY_WINDOW = 5 * 60_000
/** Automatic re-sends of a chat message that could not go out, while the device is still listed. */
const CHAT_RETRY_DELAYS = [2_000, 5_000, 10_000, 20_000]
/** Least time between two connection attempts made just to deliver waiting chat to a device that is back. */
const CHAT_RETRY_GAP = 5_000
/** How many connections "send to many" opens at the same time; the rest wait their turn. */
const FANOUT = 12
const PAIR_PREFIX = 'pair-'
const SHARE_PREFIX = 'share-'
/** How long a paused transfer waits for the other device to come back. */
export const RESUME_WINDOW = 10 * 60_000

export class Narad extends Emitter<NaradEvents> {
  me!: PeerInfo
  identity!: Identity
  private signaling!: Signaling
  private connections = new Map<string, PeerConnection>()
  private managers = new Map<string, TransferManager>()
  private roomMeta = new Map<string, RoomMeta>()
  private contactList: Contact[] = []
  private spaceList: Space[] = []
  private pushSubscription?: PushSubscriptionJSON
  private pushKey?: string | null
  /** Transfers frozen by a dropped connection, keyed by the remote deviceId, waiting for a reconnect. */
  private paused = new Map<string, { entries: PausedEntry[]; lastPeerId: string; timer: ReturnType<typeof setTimeout> }>()
  private iceServers: RTCIceServer[]
  private started = false
  private networkProbe: Promise<string | undefined> = Promise.resolve(undefined)
  /** Contacts negotiated (SPAKE2 on the share code) but not yet adopted; adopted when the receiver sends `contact-add`. */
  private shareCandidates = new Map<string, Promise<Contact>>()
  /** Outgoing chat messages per peer that are not confirmed yet: re-sent when the connection comes back. */
  private chatOutbox = new Map<string, Map<string, { msg: ChatMessage; until: number }>>()
  /** Last time retryWaitingChat opened a connection for a peer's waiting chat. */
  private chatRetryAt = new Map<string, number>()
  /** Ids of chat messages already shown, per peer: a repeat (lost confirmation, re-send) is confirmed again but not shown twice. */
  private chatSeen = new Map<string, Set<string>>()

  private readonly opts: NaradOptions

  constructor(opts: NaradOptions) {
    super()
    this.opts = { ...opts, signalingUrl: resolveSignalingUrl(opts.signalingUrl) }
    this.iceServers = opts.iceServers ?? DEFAULT_ICE
  }

  async start(): Promise<PeerInfo> {
    if (this.started) return this.me
    this.started = true
    const identity = loadOrCreateIdentity()
    await this.loadIceConfig()
    // the STUN probe runs alongside the rest of start-up instead of adding its time to it
    this.networkProbe = this.opts.sabha === false ? Promise.resolve(undefined) : publicIPv4(this.iceServers, 1200)
    this.identity = await identity
    const auto = nameFor(this.identity.deviceId)
    this.me = {
      id: `${this.identity.deviceId}:${sessionTag()}`,
      deviceId: this.identity.deviceId,
      name: this.opts.displayName || auto.name,
      device: detectDevice(),
    }
    this.signaling = new Signaling(this.opts.signalingUrl, this.me, this.opts.license ?? (await getSetting<string>('license')))
    this.signaling.on('peers', () => {
      this.emitPeers()
      this.emitContacts()
      this.emitSpaces()
      for (const deviceId of this.paused.keys()) this.tryReconnect(deviceId)
      this.retryWaitingChat()
    })
    this.signaling.on('room', (r) => {
      this.emit('room', { ...r, meta: this.roomMeta.get(r.key) })
      this.emitSpaces()
    })
    this.signaling.on('signal', (from, data) => void this.onSignal(from, data))
    // Contacts and spaces first: their rooms need nothing but the stored secrets, and the sooner this device is back
    // in them after a reload, the sooner its contacts stop wondering where it went.
    this.contactList = await contactStore.list()
    for (const c of this.contactList) this.joinMeta(await pairRoomId(this.me.deviceId, c.deviceId, c.pairSecret), { kind: 'contact', deviceId: c.deviceId })
    this.spaceList = await spaceStore.list()
    for (const s of this.spaceList) this.joinMeta(await spaceRoomId(s), { kind: 'space', space: s })
    if (this.opts.sabha !== false) {
      // The same-network room is keyed by this device's public IPv4 (a STUN probe, started while the identity loaded).
      this.signaling.networkHint = await this.networkProbe
      this.joinMeta('sabha', { kind: 'sabha' })
      // A phone that moves between Wi-Fi and mobile data lands on another network: follow it.
      const recheck = () => void this.refreshNetwork()
      if (typeof globalThis.addEventListener === 'function') globalThis.addEventListener('online', recheck)
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && recheck())
        document.addEventListener('resume', recheck) // a frozen tab (phone app in the background) runs again
      }
      if (typeof globalThis.addEventListener === 'function') globalThis.addEventListener('pageshow', (e) => (e as PageTransitionEvent).persisted && recheck())
    }
    // Back from the background (phone app switch, screen on): pick paused transfers up at once rather than at the
    // next device-list update. (Signaling re-checks its own sockets on the same events.)
    const wake = () => {
      for (const deviceId of this.paused.keys()) this.tryReconnect(deviceId)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && wake())
      document.addEventListener('resume', wake)
    }
    if (typeof globalThis.addEventListener === 'function') {
      globalThis.addEventListener('online', wake)
      globalThis.addEventListener('pageshow', wake)
    }
    this.pushSubscription = await getSetting<PushSubscriptionJSON>('pushSubscription')
    this.emit('ready', this.me)
    this.emitContacts()
    this.emitSpaces()
    return this.me
  }

  /** Fetch ICE servers (STUN + short-lived TURN creds) from the signaling host; keep defaults on failure. */
  private async loadIceConfig() {
    if (this.opts.iceUrl === false || this.opts.iceServers) return
    const url = this.opts.iceUrl ?? iceUrlFromSignaling(this.opts.signalingUrl)
    try {
      const res = await fetch(url, { cache: 'no-store' })
      if (!res.ok) return
      const body = (await res.json()) as { iceServers?: RTCIceServer[] }
      if (Array.isArray(body.iceServers) && body.iceServers.length) this.iceServers = body.iceServers
    } catch {
      /* offline signaling host: STUN defaults */
    }
  }

  // ---- rooms ----

  joinRoom(code: string): void {
    const c = normalizeCode(code)
    this.joinMeta(c, { kind: 'code', code: c })
  }
  leaveRoom(code: string): void {
    this.leaveMeta(normalizeCode(code))
  }
  /**
   * Short tag of the same-network room this device landed in (derived from the hash of its public IP).
   * Two devices on one Wi-Fi show the same tag; different tags explain why they cannot see each other
   * (VPN, mobile data, guest network, IPv4 vs IPv6) without revealing the address itself.
   */
  networkTag(): string | undefined {
    const id = this.signaling?.roomId('sabha')
    return id?.startsWith('sabha:') ? id.slice(6, 10).toUpperCase() : undefined
  }

  private checkingNetwork = false
  /** Re-learn the public IPv4; if the device has moved to another network, move it to that network's room. */
  private async refreshNetwork() {
    if (this.checkingNetwork || !this.signaling || this.opts.sabha === false) return
    this.checkingNetwork = true
    try {
      const ip = await publicIPv4(this.iceServers)
      if (ip && ip !== this.signaling.networkHint) {
        this.signaling.networkHint = ip
        this.leaveMeta('sabha')
        this.joinMeta('sabha', { kind: 'sabha' })
      }
    } finally {
      this.checkingNetwork = false
    }
  }

  /** The app came back to the foreground / the network returned: re-verify signaling sockets now. */
  wake(): void {
    this.signaling?.wake()
  }

  rooms(): { key: string; meta?: RoomMeta; status?: RoomStatus }[] {
    return this.signaling.joinedRooms().map((key) => ({ key, meta: this.roomMeta.get(key), status: this.signaling.roomStatus(key) }))
  }

  private joinMeta(key: string, meta: RoomMeta) {
    this.roomMeta.set(key, meta)
    this.signaling.join(key)
  }
  private leaveMeta(key: string) {
    this.signaling.leave(key)
    this.roomMeta.delete(key)
  }

  // ---- peers ----

  peers(): PeerView[] {
    return this.signaling.peers().map((info) => {
      const c = this.connections.get(info.id)
      const away = this.signaling.inBackground(info.id)
      return { info, state: c?.state ?? 'new', sas: c?.sas, route: c?.route, emoji: nameFor(info.deviceId).emoji, via: this.viaFor(info.id), ...(away ? { away } : {}) }
    })
  }

  private viaFor(peerId: string): PeerVia {
    const via: PeerVia = { sabha: false, codes: [], spaces: [] }
    for (const key of this.signaling.roomsOf(peerId)) {
      const meta = this.roomMeta.get(key)
      if (!meta) continue
      if (meta.kind === 'sabha') via.sabha = true
      else if (meta.kind === 'code') via.codes.push(meta.code)
      else if (meta.kind === 'share') via.share = meta.code
      else if (meta.kind === 'space') via.spaces.push(meta.space)
      else if (meta.kind === 'contact') via.contact = this.contactList.find((c) => c.deviceId === meta.deviceId)
    }
    return via
  }

  /** Ensure a secure channel to a peer; resolves once E2E keys are derived. */
  async connect(peerId: string): Promise<TransferManager> {
    const existing = this.connections.get(peerId)
    const live = existing && existing.state !== 'closed' && existing.state !== 'failed'
    if (live && existing.isSecure) return this.managers.get(peerId)!
    if (!live) {
      const remote = this.signaling.peer(peerId)
      if (!remote) throw new Error('peer not online')
      this.createConnection(remote, undefined, true).initiate()
    }
    return this.awaitSecure(peerId, CONNECT_TIMEOUT)
  }

  /**
   * Resolve when the channel to this peer is secure. Bound to the peer, not to one connection object:
   * if both devices start connecting at once, or the other side restarts, the attempt that wins may not
   * be the one this call created.
   */
  private awaitSecure(peerId: string, timeoutMs: number): Promise<TransferManager> {
    return new Promise((resolve, reject) => {
      const settle = (fn: () => void) => {
        clearTimeout(timer)
        offSecure()
        offClosed()
        fn()
      }
      const timer = setTimeout(() => settle(() => reject(new Error('connection timeout'))), timeoutMs)
      const offSecure = this.on('peer-secure', (id) => {
        if (id === peerId) settle(() => resolve(this.managers.get(peerId)!))
      })
      const offClosed = this.on('peer-closed', (id) => {
        if (id !== peerId) return
        const cur = this.connections.get(peerId)
        if (cur && cur.state !== 'closed' && cur.state !== 'failed') return // a newer attempt took over
        settle(() => reject(new Error('connection closed')))
      })
    })
  }

  async sendFiles(peerId: string, files: File[], paths?: (string | undefined)[], opts?: SendOptions): Promise<Transfer> {
    return (await this.connect(peerId)).sendFiles(files, paths, opts)
  }
  /**
   * Send a chat message. It is shown at once ('sending'), then marked 'sent' and 'delivered' as the other device
   * confirms. If the connection cannot be made it is marked 'failed' but kept: it goes out by itself as soon as
   * the connection to this device is back (within CHAT_RETRY_WINDOW), or with resendText().
   */
  async sendText(peerId: string, body: string): Promise<ChatMessage> {
    const msg: ChatMessage = { id: randomId(8), peerId, direction: 'out', body, ts: Date.now(), status: 'sending' }
    const box = this.chatOutbox.get(peerId) ?? new Map()
    this.chatOutbox.set(peerId, box)
    box.set(msg.id, { msg, until: Date.now() + CHAT_RETRY_WINDOW })
    this.emit('message', { ...msg })
    await this.deliverText(peerId, msg)
    if (msg.status === 'failed') throw new Error('not sent yet: will retry when the device is back')
    return msg
  }

  /** Try a pending chat message again now (the "Retry" button). False if this session has no such pending message. */
  async resendText(peerId: string, id: string): Promise<boolean> {
    const entry = this.chatOutbox.get(peerId)?.get(id)
    if (!entry) return false
    entry.until = Date.now() + CHAT_RETRY_WINDOW
    this.setChatStatus(entry.msg, 'sending')
    await this.deliverText(peerId, entry.msg)
    return true
  }

  private async deliverText(peerId: string, msg: ChatMessage, attempt = 0) {
    if (this.signaling.inBackground(peerId)) {
      // Its app is minimised: it cannot answer now. Keep the message; retryWaitingChat sends it when it is back.
      if (msg.status !== 'delivered') this.setChatStatus(msg, 'failed')
      return
    }
    try {
      const tm = await this.connect(peerId)
      await tm.sendText(msg.body, { id: msg.id, ts: msg.ts })
      if (msg.status !== 'delivered') this.setChatStatus(msg, 'sent')
    } catch {
      if (msg.status === 'delivered') return
      this.setChatStatus(msg, 'failed')
      // Keep trying on our own while the device is still listed: a phone switching networks or a slow relay
      // usually works on the next attempt. A reconnect from either side also flushes it (flushChat).
      const delay = CHAT_RETRY_DELAYS[attempt]
      const entry = this.chatOutbox.get(peerId)?.get(msg.id)
      if (delay !== undefined && entry && entry.until > Date.now())
        setTimeout(() => {
          if (msg.status === 'failed' && this.signaling.peer(peerId)) void this.deliverText(peerId, msg, attempt + 1)
        }, delay)
    }
  }

  private setChatStatus(msg: ChatMessage, status: NonNullable<ChatMessage['status']>) {
    if (msg.status === status) return
    msg.status = status
    if (status === 'delivered') this.chatOutbox.get(msg.peerId)?.delete(msg.id)
    this.emit('message-status', { peerId: msg.peerId, id: msg.id, status })
  }

  /**
   * A device with chat still waiting for it is listed again and answering (its app came back from the background,
   * its network returned): open the connection; flushChat then sends the waiting messages. At most every few
   * seconds per device, and never while a connection to it is already up or being made.
   */
  private retryWaitingChat() {
    const now = Date.now()
    for (const [peerId, box] of this.chatOutbox) {
      if ((this.chatRetryAt.get(peerId) ?? 0) > now - CHAT_RETRY_GAP) continue
      if (!this.signaling.peer(peerId) || this.signaling.inBackground(peerId)) continue
      if (![...box.values()].some((e) => e.msg.status === 'failed' && e.until > now)) continue
      const c = this.connections.get(peerId)
      if (c && c.state !== 'closed' && c.state !== 'failed') continue
      this.chatRetryAt.set(peerId, now)
      this.connect(peerId).catch(() => {})
    }
  }

  /** The connection to this peer is (back) up: send whatever chat is still waiting, oldest first. */
  private flushChat(peerId: string) {
    const box = this.chatOutbox.get(peerId)
    if (!box) return
    const now = Date.now()
    for (const [id, e] of box) {
      if (e.until < now) {
        box.delete(id)
        continue
      }
      if (e.msg.status === 'failed' || e.msg.status === 'sent') void this.deliverText(peerId, e.msg)
    }
  }

  /** Push a clipboard change to every online contact that has clipboard sync on. */
  async broadcastClip(body: string): Promise<number> {
    let n = 0
    for (const c of this.contactList) {
      if (!c.syncClipboard) continue
      for (const p of this.signaling.peers().filter((x) => x.deviceId === c.deviceId)) {
        try {
          await (await this.connect(p.id)).sendClip(body)
          n++
        } catch {
          /* offline / failed: skip */
        }
      }
    }
    return n
  }

  /** True if any contact has clipboard sync on (so the UI knows whether to watch the clipboard). */
  clipboardSyncActive(): boolean {
    return this.contactList.some((c) => c.syncClipboard)
  }
  /** Group send: one file set to many peers, each over its own encrypted channel. */
  async sendFilesToMany(peerIds: string[], files: File[], paths?: (string | undefined)[]): Promise<PromiseSettledResult<Transfer>[]> {
    return settlePool(peerIds, FANOUT, (id) => this.sendFiles(id, files, paths))
  }
  async sendTextToMany(peerIds: string[], body: string): Promise<PromiseSettledResult<ChatMessage>[]> {
    return settlePool(peerIds, FANOUT, (id) => this.sendText(id, body))
  }

  cancel(peerId: string, transferId: string): void {
    this.managers.get(peerId)?.cancel(transferId)
  }
  /** End a live share of one transfer: the receiver deletes it. */
  revoke(peerId: string, transferId: string): void {
    this.managers.get(peerId)?.revoke(transferId)
  }
  /** Receiver: a view-once file was opened (and deleted here); tells the sender. */
  markViewed(peerId: string, transferId: string, index: number): void {
    this.managers.get(peerId)?.markViewed(transferId, index)
  }
  manager(peerId: string): TransferManager | undefined {
    return this.managers.get(peerId)
  }
  disconnect(peerId: string): void {
    this.connections.get(peerId)?.close()
  }

  stop(): void {
    for (const c of this.connections.values()) c.close()
    this.signaling?.close()
  }

  // ---- contacts & pairing ----

  contacts(): ContactView[] {
    const peers = this.signaling.peers()
    return this.contactList.map((c) => ({
      ...c,
      emoji: nameFor(c.deviceId).emoji,
      online: peers.filter((p) => p.deviceId === c.deviceId).map((p) => p.id),
    }))
  }

  /** Show a code on this device (role A); the other device enters it. */
  startPairing(): PairingHandle {
    const code = randomPairCode()
    const key = PAIR_PREFIX + code
    this.joinMeta(key, { kind: 'pair', code })
    let cancelled = false
    const done = (async () => {
      try {
        const peerId = await this.waitForPeerIn(key, 120_000, () => cancelled)
        const conn = await this.waitForSecure(peerId, 30_000)
        const contact = await runPairing(conn, 'A', code, this.pairingSelf())
        await this.adoptContact(contact)
        return contact
      } finally {
        this.leaveMeta(key)
      }
    })()
    return { code, done, cancel: () => void (cancelled = true) }
  }

  /** Enter the code shown on the other device (role B). */
  async joinPairing(code: string): Promise<Contact> {
    const clean = code.replace(/\D/g, '')
    if (clean.length !== 6) throw new Error('code must be 6 digits')
    const key = PAIR_PREFIX + clean
    this.joinMeta(key, { kind: 'pair', code: clean })
    try {
      const peerId = await this.waitForPeerIn(key, 2 * 60_000) // the other phone may be in another app for a moment
      await this.connect(peerId)
      const conn = this.connections.get(peerId)!
      const contact = await runPairing(conn, 'B', clean, this.pairingSelf())
      await this.adoptContact(contact)
      return contact
    } finally {
      this.leaveMeta(key)
    }
  }

  // ---- share by code: one 6-digit code, anyone who types it gets the items ----

  /**
   * Hand `items` to every device that enters `code` within SHARE_TTL. Each receiver gets its own encrypted
   * channel; SPAKE2 on the code also runs so either side can later turn the session into a contact.
   */
  startShare(items: ShareItems): ShareHandle {
    const code = randomPairCode()
    const key = SHARE_PREFIX + code
    this.joinMeta(key, { kind: 'share', code })
    const served = new Set<string>()
    let stopped = false
    // Live / view-once: everything (text too) goes as one transfer the receiver can be made to delete.
    const live = items.opts && items.opts.mode !== 'download' ? items.opts : undefined
    const given: { peerId: string; id: string }[] = []
    const serve = async (peerId: string) => {
      if (served.has(peerId) || stopped) return
      served.add(peerId)
      const remote = this.signaling.peer(peerId)
      try {
        const tm = await this.connect(peerId)
        this.sharePairing(peerId, 'A', code)
        if (live) {
          const files = [...(items.files ?? [])]
          const paths = [...(items.paths ?? files.map(() => undefined))]
          const text = files.map(() => false)
          if (items.text?.trim()) {
            files.unshift(new File([items.text], 'Text.txt', { type: 'text/plain' }))
            paths.unshift(undefined)
            text.unshift(true)
          }
          if (files.length) given.push({ peerId, id: tm.sendFiles(files, paths, { share: live, text }).id })
        } else {
          if (items.text?.trim()) await tm.sendText(items.text)
          if (items.files?.length) await tm.sendFiles(items.files, items.paths)
        }
        this.emit('share', { code, event: 'sent', peerId, name: remote?.name })
      } catch (err) {
        served.delete(peerId)
        this.emit('share', { code, event: 'failed', peerId, name: remote?.name, reason: (err as Error).message })
      }
    }
    const check = () => {
      for (const p of this.signaling.peers()) if (this.signaling.roomsOf(p.id).includes(key)) void serve(p.id)
    }
    const off = this.signaling.on('peers', check)
    const stop = (reason: 'stopped' | 'expired' = 'stopped') => {
      if (stopped) return
      stopped = true
      off()
      clearTimeout(timer)
      this.leaveMeta(key)
      // Expiry only stops new receivers. Stopping a live share takes it back from everyone who has it.
      if (live && reason === 'stopped') for (const g of given) this.revoke(g.peerId, g.id)
      this.emit('share', { code, event: 'stopped', reason })
    }
    const timer = setTimeout(() => stop('expired'), SHARE_TTL)
    check()
    return { code, stop: () => stop() }
  }

  /** Enter a share code; resolves with the sender's session id once the encrypted channel is up. Items then arrive as usual. */
  async joinShare(code: string): Promise<string> {
    const clean = code.replace(/\D/g, '')
    if (clean.length !== 6) throw new Error('code must be 6 digits')
    const key = SHARE_PREFIX + clean
    this.joinMeta(key, { kind: 'share', code: clean })
    try {
      // The sender may be away for a bit (sending the code in another app, phone in a pocket): wait for it.
      const peerId = await this.waitForPeerIn(key, 3 * 60_000)
      await this.connect(peerId)
      this.sharePairing(peerId, 'B', clean)
      return peerId
    } catch (err) {
      this.leaveMeta(key)
      throw err
    }
  }

  /** Leave a share room (receiver side) without dropping the connection that already exists. */
  leaveShare(code: string): void {
    this.leaveMeta(SHARE_PREFIX + code.replace(/\D/g, ''))
  }

  /** Keep the device behind a share session as a contact (works from either side; the other side adopts too). */
  async addShareContact(peerId: string): Promise<Contact> {
    const pending = this.shareCandidates.get(peerId)
    if (!pending) throw new Error('no share session with this device')
    const contact = await pending
    await this.connections.get(peerId)?.sendControl({ t: 'contact-add' })
    await this.adoptContact(contact)
    return contact
  }

  private sharePairing(peerId: string, role: 'A' | 'B', code: string) {
    const conn = this.connections.get(peerId)
    if (!conn || this.shareCandidates.has(peerId)) return
    const pending = runPairing(conn, role, code, this.pairingSelf(), SHARE_TTL)
    pending.catch(() => this.shareCandidates.delete(peerId))
    this.shareCandidates.set(peerId, pending)
    const off = conn.on('control', (msg) => {
      if (msg.t !== 'contact-add') return
      off()
      void pending.then((c) => this.adoptContact(c)).catch(() => {})
    })
    conn.once('closed', () => this.shareCandidates.delete(peerId))
  }

  async removeContact(deviceId: string): Promise<void> {
    const c = this.contactList.find((x) => x.deviceId === deviceId)
    if (!c) return
    this.leaveMeta(await pairRoomId(this.me.deviceId, c.deviceId, c.pairSecret))
    if (this.pushSubscription) void this.pushPost('/push/unsubscribe', { token: await nudgeToken(c.pairSecret, this.me.deviceId) })
    await contactStore.remove(deviceId)
    this.contactList = this.contactList.filter((x) => x.deviceId !== deviceId)
    this.emitContacts()
    this.emitPeers()
  }

  async updateContact(deviceId: string, patch: Partial<Pick<Contact, 'name' | 'autoAccept' | 'syncClipboard'>>): Promise<void> {
    const c = this.contactList.find((x) => x.deviceId === deviceId)
    if (!c) return
    Object.assign(c, patch)
    this.emitContacts()
    this.emitPeers()
    await contactStore.save(c)
  }

  private pairingSelf() {
    return { deviceId: this.me.deviceId, name: this.me.name, identityPub: this.identity.publicKeyB64 }
  }

  private async adoptContact(contact: Contact) {
    const existing = this.contactList.find((c) => c.deviceId === contact.deviceId)
    if (existing) this.leaveMeta(await pairRoomId(this.me.deviceId, existing.deviceId, existing.pairSecret))
    this.contactList = [...this.contactList.filter((c) => c.deviceId !== contact.deviceId), contact]
    await contactStore.save(contact)
    this.joinMeta(await pairRoomId(this.me.deviceId, contact.deviceId, contact.pairSecret), { kind: 'contact', deviceId: contact.deviceId })
    this.emitContacts()
    this.emitPeers()
    void this.pushSubscribeFor(contact)
  }

  private waitForPeerIn(roomKey: string, timeoutMs: number, isCancelled: () => boolean = () => false): Promise<string> {
    const find = () => this.signaling.peers().find((p) => this.signaling.roomsOf(p.id).includes(roomKey))?.id
    const now = find()
    if (now) return Promise.resolve(now)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off()
        reject(new Error('nobody joined with this code'))
      }, timeoutMs)
      const off = this.signaling.on('peers', () => {
        if (isCancelled()) {
          clearTimeout(timer)
          off()
          return reject(new Error('cancelled'))
        }
        const id = find()
        if (id) {
          clearTimeout(timer)
          off()
          resolve(id)
        }
      })
    })
  }

  /** Wait for the other side to open a secure channel to us (used by the code-showing side). */
  private waitForSecure(peerId: string, timeoutMs: number): Promise<PeerConnection> {
    const existing = this.connections.get(peerId)
    if (existing?.isSecure) return Promise.resolve(existing)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off()
        reject(new Error('other device did not connect'))
      }, timeoutMs)
      const off = this.on('peer-secure', (id) => {
        if (id !== peerId) return
        clearTimeout(timer)
        off()
        resolve(this.connections.get(peerId)!)
      })
    })
  }

  // ---- spaces ----

  spaces(): SpaceView[] {
    const peers = this.signaling.peers()
    return this.spaceList.map((s) => {
      const roomKey = [...this.roomMeta.entries()].find(([, m]) => m.kind === 'space' && m.space.secret === s.secret)?.[0] ?? ''
      return { ...s, roomKey, status: this.signaling.roomStatus(roomKey), members: peers.filter((p) => this.signaling.roomsOf(p.id).includes(roomKey)) }
    })
  }

  async createSpace(name: string): Promise<Space> {
    return this.joinSpace(newSpace(name))
  }

  async joinSpace(input: Pick<Space, 'name' | 'secret'>): Promise<Space> {
    const existing = this.spaceList.find((s) => s.secret === input.secret)
    if (existing) return existing
    const space: Space = { name: input.name, secret: input.secret, joinedAt: Date.now() }
    this.spaceList = [...this.spaceList, space]
    await spaceStore.save(space)
    this.joinMeta(await spaceRoomId(space), { kind: 'space', space })
    this.emitSpaces()
    return space
  }

  async leaveSpace(secret: string): Promise<void> {
    const s = this.spaceList.find((x) => x.secret === secret)
    if (!s) return
    this.leaveMeta(await spaceRoomId(s))
    await spaceStore.remove(s)
    this.spaceList = this.spaceList.filter((x) => x.secret !== secret)
    this.emitSpaces()
    this.emitPeers()
  }

  // ---- internals ----

  private createConnection(remote: PeerInfo, attempt?: string, initiator = false): PeerConnection {
    const conn = new PeerConnection({
      me: this.me,
      remote,
      iceServers: this.iceServers,
      iceTransportPolicy: this.opts.iceTransportPolicy,
      sendSignal: (data) => this.signaling.signal(remote.id, data),
      attempt,
      initiator,
    })
    const tm = new TransferManager(conn, remote.id)
    this.connections.set(remote.id, conn)
    this.managers.set(remote.id, tm)
    conn.on('state', () => this.emitPeers())
    conn.on('secure', () => {
      this.emit('peer-secure', remote.id)
      this.flushChat(remote.id)
      const p = this.paused.get(remote.deviceId)
      if (p) {
        clearTimeout(p.timer)
        this.paused.delete(remote.deviceId)
        tm.adopt(p.entries)
      }
    })
    conn.on('closed', () => {
      if (this.connections.get(remote.id) === conn) {
        this.connections.delete(remote.id)
        this.managers.delete(remote.id)
      }
      this.emit('peer-closed', remote.id)
      this.emitPeers()
      if (this.paused.has(remote.deviceId)) setTimeout(() => this.tryReconnect(remote.deviceId), 1500)
    })
    tm.on('paused', (entries) => this.onPaused(remote, entries))
    tm.on('update', (t) => this.emit('transfer', t))
    tm.on('incoming', (t, d) => this.emit('incoming', t, d))
    tm.on('message', (m) => {
      if (m.direction === 'in') {
        const seen = this.chatSeen.get(remote.id) ?? new Set<string>()
        this.chatSeen.set(remote.id, seen)
        if (seen.has(m.id)) return
        seen.add(m.id)
        if (seen.size > 1000) seen.delete(seen.values().next().value!)
      }
      this.emit('message', m)
    })
    tm.on('text-ack', (id) => {
      const e = this.chatOutbox.get(remote.id)?.get(id)
      if (e) this.setChatStatus(e.msg, 'delivered')
    })
    tm.on('clip', ({ body, ts }) => this.emit('clip', { peerId: remote.id, body, ts, contact: this.contactList.find((c) => c.deviceId === remote.deviceId) }))
    tm.on('complete', (t) => this.emit('complete', t))
    return conn
  }

  /** Store a Team license on this device; used from the next (re)connect on. */
  async setLicense(token: string | undefined): Promise<void> {
    await setSetting('license', token)
    this.signaling.license = token
  }

  // ---- push nudge (opt-in; the server keeps only an opaque subscription per contact pair) ----

  private pushBase(): string {
    return iceUrlFromSignaling(this.opts.signalingUrl).replace(/\/ice$/, '')
  }

  /** VAPID public key if the signaling host has push enabled; null otherwise. */
  async pushPublicKey(): Promise<string | null> {
    if (this.pushKey !== undefined) return this.pushKey
    try {
      const res = await fetch(`${this.pushBase()}/push/key`)
      this.pushKey = res.ok ? (((await res.json()) as { publicKey?: string | null }).publicKey ?? null) : null
    } catch {
      this.pushKey = null
    }
    return this.pushKey
  }

  pushEnabled(): boolean {
    return !!this.pushSubscription
  }

  /** File this device's push subscription under every contact's nudge token. */
  async registerPush(sub: PushSubscriptionJSON): Promise<void> {
    this.pushSubscription = sub
    await setSetting('pushSubscription', sub)
    await Promise.all(this.contactList.map((c) => this.pushSubscribeFor(c)))
  }

  async unregisterPush(): Promise<void> {
    const subs = this.contactList.map(async (c) => this.pushPost('/push/unsubscribe', { token: await nudgeToken(c.pairSecret, this.me.deviceId) }))
    await Promise.all(subs)
    this.pushSubscription = undefined
    await setSetting('pushSubscription', undefined)
  }

  /** Ask the push service to wake a contact's device: "someone wants to reach you". */
  async nudge(deviceId: string): Promise<'sent' | 'no-subscription' | 'too-soon' | 'failed'> {
    const c = this.contactList.find((x) => x.deviceId === deviceId)
    if (!c) return 'failed'
    const status = await this.pushPost('/push/nudge', { token: await nudgeToken(c.pairSecret, c.deviceId) })
    return status === 202 ? 'sent' : status === 404 || status === 410 ? 'no-subscription' : status === 429 ? 'too-soon' : 'failed'
  }

  private async pushSubscribeFor(c: Contact) {
    if (!this.pushSubscription) return
    await this.pushPost('/push/subscribe', { token: await nudgeToken(c.pairSecret, this.me.deviceId), subscription: this.pushSubscription })
  }

  private async pushPost(path: string, body: unknown): Promise<number> {
    try {
      const res = await fetch(`${this.pushBase()}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      return res.status
    } catch {
      return 0
    }
  }

  // ---- resume: keep frozen transfers for a while and reconnect to the same device ----

  private onPaused(remote: PeerInfo, entries: PausedEntry[]) {
    const prev = this.paused.get(remote.deviceId)
    if (prev) clearTimeout(prev.timer)
    const all = [...(prev?.entries ?? []), ...entries]
    const timer = setTimeout(() => this.expirePaused(remote.deviceId), RESUME_WINDOW)
    this.paused.set(remote.deviceId, { entries: all, lastPeerId: remote.id, timer })
    // Both sides try; the polite one waits a little longer so they rarely start at the same instant
    // (if they do, routeSignal lets exactly one attempt win).
    setTimeout(() => this.tryReconnect(remote.deviceId), this.me.id > remote.id ? 1000 : 2500)
  }

  private tryReconnect(deviceId: string) {
    const p = this.paused.get(deviceId)
    if (!p) return
    if (!p.entries.some((e) => e.transfer.status === 'paused')) {
      clearTimeout(p.timer)
      this.paused.delete(deviceId)
      return
    }
    const peer = this.signaling.peers().find((x) => x.deviceId === deviceId)
    if (!peer) return
    const conn = this.connections.get(peer.id)
    if (conn && conn.state !== 'closed' && conn.state !== 'failed') return
    // Keep trying for as long as something is paused (expirePaused ends it after RESUME_WINDOW).
    this.connect(peer.id).catch(() => setTimeout(() => this.tryReconnect(deviceId), 3000))
  }

  private expirePaused(deviceId: string) {
    const p = this.paused.get(deviceId)
    if (!p) return
    this.paused.delete(deviceId)
    for (const e of p.entries) {
      if (e.transfer.status !== 'paused') continue
      e.transfer.status = 'error'
      e.transfer.error = 'could not reconnect'
      e.transfer.finishedAt = Date.now()
      void e.recv?.chain.then(() => e.recv?.sink?.abort()).catch(() => {})
      this.emit('transfer', e.transfer)
    }
  }

  private async onSignal(from: string, data: SignalData) {
    const cur = this.connections.get(from)
    const isOffer = data.kind === 'description' && data.description.type === 'offer'
    const route = routeSignal(
      cur && { attempt: cur.attempt, initiator: cur.initiator, everConnected: cur.everConnected, polite: cur.polite, live: cur.state !== 'closed' && cur.state !== 'failed' },
      { attempt: data.a, isOffer },
    )
    if (route === 'drop') return
    let conn = cur
    if (route !== 'deliver') {
      const remote = this.signaling.peer(from)
      if (!remote) return
      // Register the new connection before closing the old one, so anything waiting on this peer
      // (connect(), a paused transfer) sees a live replacement rather than a failure.
      conn = this.createConnection(remote, data.a, false)
      if (route === 'replace') cur!.close()
    }
    await conn!.handleSignal(data)
  }

  private emitPeers() {
    this.emit('peers', this.peers())
  }
  private emitContacts() {
    this.emit('contacts', this.contacts())
  }
  private emitSpaces() {
    this.emit('spaces', this.spaces())
  }
}

/** Promise.allSettled with at most `limit` tasks in flight; results keep the order of `items`. */
/**
 * The part of the session id that tells two tabs of one browser apart. It is kept for the life of the tab, so a page
 * reload comes back as the same device to everyone (they keep it listed and keep its chat) instead of a new one.
 */
function sessionTag(): string {
  try {
    const store = globalThis.sessionStorage
    let tag = store?.getItem('narad:session')
    if (!tag) {
      tag = randomId(4)
      store?.setItem('narad:session', tag)
    }
    return tag
  } catch {
    return randomId(4)
  }
}

export async function settlePool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      try {
        results[i] = { status: 'fulfilled', value: await fn(items[i]!) }
      } catch (reason) {
        results[i] = { status: 'rejected', reason }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

/**
 * Absolute ws(s) URL of the signaling server. An address without a scheme ("/ws") is taken relative to `base`
 * (the page, by default) and gets ws or wss to match http or https, so one build works on whatever host serves it.
 * A full ws:// or wss:// URL is returned as it is.
 */
export function resolveSignalingUrl(signalingUrl: string, base: string | undefined = typeof location === 'undefined' ? undefined : location.href): string {
  if (/^wss?:\/\//i.test(signalingUrl)) return signalingUrl
  const u = new URL(signalingUrl, base)
  if (u.protocol === 'https:') u.protocol = 'wss:'
  else if (u.protocol === 'http:') u.protocol = 'ws:'
  return u.toString()
}

/** The HTTP(S) twin of the signaling URL: same host, path /ice. /push/* hangs off the same host. */
export function iceUrlFromSignaling(signalingUrl: string, base?: string): string {
  const u = new URL(resolveSignalingUrl(signalingUrl, base))
  u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:'
  u.pathname = '/ice'
  u.search = ''
  return u.toString()
}

export function normalizeCode(code: string): string {
  return code.trim().toLowerCase().replace(/\s+/g, '-')
}

export function detectDevice(): DeviceInfo {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Mac/i.test(ua) ? 'macOS' : /Windows/i.test(ua) ? 'Windows' : /Linux/i.test(ua) ? 'Linux' : 'Unknown'
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  const type = /iPad|Tablet/i.test(ua) ? 'tablet' : /Mobi|Android|iPhone/i.test(ua) ? 'mobile' : 'desktop'
  return { os, browser, type }
}
