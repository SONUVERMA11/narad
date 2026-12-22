import { create } from 'zustand'
import {
  getSetting, naradId, Narad, parseSpaceLink, setSetting, spaceLink,
  type ChatMessage, type Contact, type ContactView, type FileMeta, type IncomingDecision, type PeerInfo, type PeerView, type RoomStatus, type ShareHandle, type ShareItems, type ShareOpts, type SinkFactory, type SpaceView, type Transfer,
} from '@narad/core'
import { t, type Lang } from './i18n'
import { hasFsAccess, memorySinks, pickDiskSinks, triggerDownload } from './sinks'
import { forceOpfs, hasOpfs, OPFS_MIN_BYTES, opfsHasRoom, opfsSinks, sweepOpfs } from './opfs'
import { backgroundKeepAlive, type Activity } from './background'

export interface ReceivedFile {
  meta: FileMeta
  blob?: Blob
  savedToDisk: boolean
  /** Where the bytes went while receiving: a folder the user picked, the browser's private disk area, or memory. */
  via: 'picker' | 'opfs' | 'memory'
  /** A live or view-once file that is gone: the sender stopped sharing, left, or it was viewed once. */
  wiped?: 'revoked' | 'ended' | 'viewed'
}
/** Things picked/dropped/pasted/shared before a destination is chosen. */
export interface Tray {
  files: File[]
  paths: (string | undefined)[]
  text: string
}
export interface Toast {
  id: number
  text: string
  kind?: 'info' | 'error' | 'success'
  action?: { label: string; run: () => void }
}
export type PairingState =
  | { mode: 'idle' }
  | { mode: 'show'; code: string; status: 'waiting' | 'pairing' }
  | { mode: 'enter'; code: string; status: 'idle' | 'pairing' }
  | { mode: 'done'; contact: Contact }
  | { mode: 'error'; message: string }

interface State {
  narad?: Narad
  me?: PeerInfo
  myId?: string
  peers: PeerView[]
  contacts: ContactView[]
  spaces: SpaceView[]
  rooms: Record<string, RoomStatus>
  /** Short tag of the same-network room; two devices on one Wi-Fi show the same one. */
  networkTag?: string
  sabhaEnabled: boolean
  tray: Tray
  stage: (files: File[], paths?: (string | undefined)[], text?: string) => void
  unstage: (index: number) => void
  setTrayText: (text: string) => void
  clearTray: () => void
  sendTrayTo: (peerId: string) => Promise<void>
  downloadAll: (transferId: string) => void
  selected?: string
  transfers: Record<string, Transfer>
  received: Record<string, ReceivedFile[]>
  messages: Record<string, ChatMessage[]>
  unread: Record<string, number>
  incoming: { transfer: Transfer; decision: IncomingDecision }[]
  toasts: Toast[]
  lang: Lang
  theme: 'dark' | 'light'
  setTheme: (t: 'dark' | 'light') => void
  dragging: boolean
  dialog?: 'pair' | 'spaces' | 'share' | 'receive' | 'room' | 'scan' | 'contacts' | 'install'
  pairing: PairingState
  share?: { code: string; status: 'open' | 'stopped' | 'expired'; summary: string; sent: { peerId: string; name: string }[]; opts?: ShareOpts }
  /** The live / view-once viewer: which received file is open. */
  viewer?: { transferId: string; index: number }
  openViewer: (transferId: string, index: number) => void
  closeViewer: () => void
  /** Sender: end the live share of one transfer (the receiver deletes it). */
  revokeTransfer: (t: Transfer) => void
  receive?: { code: string; status: 'joining' | 'connected' | 'error'; peerId?: string; message?: string }

  init: () => Promise<void>
  select: (peerId?: string) => void
  sendFiles: (peerId: string, files: File[], paths?: (string | undefined)[]) => Promise<void>
  sendText: (peerId: string, body: string) => Promise<void>
  retryText: (peerId: string, id: string) => Promise<void>
  sendClipboard: (peerId: string) => Promise<void>
  acceptIncoming: (transferId: string) => Promise<void>
  rejectIncoming: (transferId: string) => void
  cancelTransfer: (t: Transfer) => void
  joinRoom: (code: string) => void
  leaveRoom: (code: string) => void
  rename: (name: string) => Promise<void>
  setLang: (lang: Lang) => void
  toast: (text: string, kind?: Toast['kind']) => void
  dismissToast: (id: number) => void
  setDragging: (v: boolean) => void
  downloadReceived: (transferId: string, index: number) => void
  openDialog: (d?: State['dialog']) => void
  /** A scanned QR code: a share code, a pairing code, a space or room invite. False if it is not a Narad code. */
  applyScan: (text: string) => Promise<boolean>
  showPairCode: () => void
  enterPairCode: (code: string) => Promise<void>
  setPairing: (p: PairingState) => void
  removeContact: (deviceId: string) => Promise<void>
  setAutoAccept: (deviceId: string, v: boolean) => Promise<void>
  setSyncClipboard: (deviceId: string, v: boolean) => Promise<void>
  pendingClip?: { body: string; from: string }
  applyPendingClip: () => Promise<void>
  multi: string[]
  toggleMulti: (peerId?: string) => void
  selectAllIn: (peerIds: string[]) => void
  sendFilesMulti: (files: File[], paths?: (string | undefined)[]) => Promise<void>
  sendTextMulti: (body: string) => Promise<void>
  sendClipboardMulti: () => Promise<void>
  push: 'unsupported' | 'unavailable' | 'off' | 'on'
  togglePush: () => Promise<void>
  nudge: (deviceId: string) => Promise<void>
  createSpace: (name: string) => Promise<void>
  joinSpaceLink: (link: string) => Promise<void>
  leaveSpace: (secret: string) => Promise<void>
  spaceInvite: (s: SpaceView) => string
  startShare: (items: ShareItems) => void
  stopShare: () => void
  joinShare: (code: string) => Promise<void>
  addShareContact: (peerId: string) => Promise<void>
  shareLink: (code: string) => string
}

/**
 * The host people are on, as they would type it: example.com, app.example.com → example.com, localhost:8794.
 * Used for copy like "open example.com/receive", so it is always the real one, port included.
 */
export const SITE_HOST = location.host.replace(/^(app|www)\./, '')
/**
 * Where this build is served, without a trailing slash: the origin, or the origin plus the base path
 * ("https://example.com/app" in the one-origin bundle). Every link handed to people starts here.
 */
export const APP_URL = location.origin + import.meta.env.BASE_URL.replace(/\/$/, '')
/** Files from public/ (the icon) sit under the base path too. */
export const ICON_URL = `${import.meta.env.BASE_URL}icon.svg`
/**
 * Signaling address, VITE_SIGNALING_URL at build time. A full URL (wss://signaling.example.com/ws) is used as written.
 * A relative one ("/ws") means the host this page came from; the one-origin bundle is built that way, so the same
 * build works on any domain (@narad/core resolves it, and takes /ice and /push/* from the same host).
 * Without it: app.<domain> talks to signaling.<domain>, and a local build to the dev server on :8794.
 */
const SIGNALING_URL =
  (import.meta.env.VITE_SIGNALING_URL as string | undefined) ||
  (location.protocol === 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? `wss://signaling.${location.hostname.replace(/^(app|www)\./, '')}/ws`
    : `ws://${location.hostname}:8794/ws`)

function iceServers(): RTCIceServer[] | undefined {
  const raw = import.meta.env.VITE_ICE_SERVERS as string | undefined
  if (!raw) return undefined
  try {
    return JSON.parse(raw) as RTCIceServer[]
  } catch {
    console.warn('[narad] VITE_ICE_SERVERS is not valid JSON')
    return undefined
  }
}

let toastSeq = 0
let initStarted = false
let pairHandle: ReturnType<Narad['startPairing']> | undefined
let shareHandle: ShareHandle | undefined

/** sessionStorage key for this tab's chat (see loadChat). Defined before the store, which reads it as it is created. */
const CHAT_KEY = 'narad:chat'
/** Messages kept per device; older ones are dropped. */
const CHAT_KEEP = 200

export const useStore = create<State>((set, get) => ({
  peers: [],
  contacts: [],
  spaces: [],
  rooms: {},
  sabhaEnabled: new URLSearchParams(location.search).get('sabha') !== '0',
  tray: { files: [], paths: [], text: '' },
  transfers: {},
  received: {},
  messages: loadChat(),
  unread: {},
  incoming: [],
  toasts: [],
  lang: (localStorage.getItem('narad:lang') as Lang) || (navigator.language.startsWith('hi') ? 'hi' : 'en'),
  theme: document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark',
  dragging: false,
  pairing: { mode: 'idle' },
  multi: [],
  push: 'PushManager' in window && 'serviceWorker' in navigator ? 'unavailable' : 'unsupported',

  async init() {
    if (get().narad || initStarted) return
    initStarted = true
    const displayName = await getSetting<string>('displayName')
    // ?relay=1 forces every connection through the relay: the slowest real-world path, for testing.
    const relayOnly = new URLSearchParams(location.search).get('relay') === '1'
    const narad = new Narad({ signalingUrl: SIGNALING_URL, iceServers: iceServers(), displayName, sabha: get().sabhaEnabled, iceTransportPolicy: relayOnly ? 'relay' : 'all' })
    narad.on('ready', (me) => set({ me, myId: naradId(me.name, me.deviceId) }))
    narad.on('peers', (peers) => {
      set({ peers })
      // A live share lasts while its sender is around: once the sender is gone for good, delete what it showed us.
      // "For good": a phone that put Narad in the background or reloaded comes back within seconds as the same
      // session, so give it LIVE_GRACE first. (Pressing stop takes it back at once, through revoke.)
      const present = new Set(peers.map((p) => p.info.id))
      for (const t of Object.values(get().transfers)) {
        if (t.direction !== 'receive' || t.opts?.mode !== 'live') continue
        if (present.has(t.peerId)) {
          clearTimeout(liveGone.get(t.id))
          liveGone.delete(t.id)
        } else if (!liveGone.has(t.id) && get().received[t.id]?.some((f) => !f.wiped)) {
          liveGone.set(t.id, setTimeout(() => {
            liveGone.delete(t.id)
            if (!get().narad?.peers().some((p) => p.info.id === t.peerId)) wipe(set, t.id, 'ended')
          }, LIVE_GRACE))
        }
      }
      const sel = get().selected
      if (sel && !peers.some((p) => p.info.id === sel)) set({ selected: undefined })
      const multi = get().multi.filter((id) => peers.some((p) => p.info.id === id))
      if (multi.length !== get().multi.length) set({ multi })
    })
    narad.on('contacts', (contacts) => set({ contacts }))
    narad.on('share', (e) =>
      set((s) => {
        if (!s.share || s.share.code !== e.code) return {}
        if (e.event === 'sent') return { share: { ...s.share, sent: [...s.share.sent, { peerId: e.peerId!, name: e.name ?? '?' }] } }
        if (e.event === 'stopped') return { share: { ...s.share, status: e.reason === 'expired' ? 'expired' : 'stopped' } }
        get().toast(`${e.name ?? ''}: ${e.reason ?? 'failed'}`, 'error')
        return {}
      }),
    )
    narad.on('spaces', (spaces) => set({ spaces }))
    narad.on('room', ({ key, status }) =>
      set((s) => {
        const rooms = { ...s.rooms }
        if (status === 'closed' && !narad.rooms().some((r) => r.key === key)) delete rooms[key]
        else rooms[key] = status
        return { rooms, networkTag: narad.networkTag() }
      }),
    )
    narad.on('transfer', (t) => {
      set((s) => ({
        transfers: { ...s.transfers, [t.id]: { ...t } },
        incoming: t.status === 'pending' ? s.incoming : s.incoming.filter((i) => i.transfer.id !== t.id),
      }))
      if (t.direction === 'receive' && t.revoked) wipe(set, t.id, 'revoked') // the sender stopped the live share
      // iPhones are the strictest about background pages: say once, at the first big transfer, to keep Narad open.
      if (t.status === 'active' && t.bytesTotal > 20 * 1024 * 1024 && !iosHinted && isIos()) {
        iosHinted = true
        get().toast(t_(get().lang).bgKeepOpen)
      }
    })
    narad.on('incoming', (transfer, decision) => {
      const peer = narad.peers().find((p) => p.info.id === transfer.peerId)
      const d = t(get().lang)
      // Live and view-once: held in memory only, never written to disk, nothing to ask: the sender chose to show it,
      // and opening it is up to this side.
      if (transfer.opts) {
        if (transfer.bytesTotal > liveMemoryMax()) {
          decision.reject()
          return get().toast(d.liveTooBig, 'error')
        }
        set((s) => ({ received: { ...s.received, [transfer.id]: transfer.files.map((meta) => ({ meta, savedToDisk: false, via: 'memory' as const })) } }))
        decision.accept(memorySinks((blob, meta) => storeBlob(set, transfer.id, meta, blob)))
        get().select(transfer.peerId)
        get().toast(`${peer?.info.name ?? ''}: ${transfer.opts.mode === 'once' ? d.onceArrived : d.liveArrived}`, 'info')
        notify(`${peer?.info.name ?? 'Someone'}: ${transfer.opts.mode === 'once' ? d.onceArrived : d.liveArrived}`)
        return
      }
      // A share code this device typed in: start at once and save when done, no prompt.
      const fromMyCode = !!peer?.via.share && joinedCodes.has(peer.via.share)
      if (fromMyCode || peer?.via.contact?.autoAccept) {
        void bufferSinks(set, transfer).then((buffered) => {
          if (!buffered) return set((s) => ({ incoming: [...s.incoming, { transfer, decision }] })) // no room: let the user decide
          set((s) => ({ received: { ...s.received, [transfer.id]: transfer.files.map((meta) => ({ meta, savedToDisk: false, via: buffered.via })) } }))
          if (fromMyCode) autoSave.add(transfer.id)
          decision.accept(buffered.sinks)
          get().toast(`⬇ ${peer.info.name}: ${transfer.files.map((f) => f.name).join(', ')}`)
        })
        return
      }
      set((s) => ({ incoming: [...s.incoming, { transfer, decision }] }))
      notify(`${peer?.info.name ?? 'Someone'} → ${transfer.files.map((f) => f.name).join(', ')}`)
    })
    narad.on('message', (m) => {
      set((s) => ({
        messages: { ...s.messages, [m.peerId]: [...(s.messages[m.peerId] ?? []), m] },
        unread: m.direction === 'in' && s.selected !== m.peerId ? { ...s.unread, [m.peerId]: (s.unread[m.peerId] ?? 0) + 1 } : s.unread,
      }))
      if (m.direction === 'in') notify(`${narad.peers().find((p) => p.info.id === m.peerId)?.info.name ?? ''}: ${m.body.slice(0, 80)}`)
    })
    narad.on('message-status', ({ peerId, id, status }) =>
      set((s) => ({ messages: { ...s.messages, [peerId]: (s.messages[peerId] ?? []).map((m) => (m.id === id ? { ...m, status } : m)) } })),
    )
    narad.on('clip', async ({ body, contact }) => {
      const from = contact?.name ?? 'peer'
      if (!contact?.syncClipboard) {
        set({ pendingClip: { body, from } })
        get().toast(`${t(get().lang).clipReceived} ${from}`, 'info')
        return
      }
      try {
        await navigator.clipboard.writeText(body)
        lastClipHash = hashText(body)
        get().toast(`📋 ${t(get().lang).clipApplied} ${from}`, 'success')
      } catch {
        set({ pendingClip: { body, from } }) // no focus: apply when the user comes back
      }
    })
    narad.on('complete', (tr) => {
      // finished while the app was in the background: say so
      if (document.visibilityState === 'hidden') notify(`✓ ${tr.files.map((f) => (f.kind === 'text' ? 'Text' : f.name)).join(', ')}`)
      if (tr.direction !== 'receive' || tr.opts) return // live / view-once: shown, never saved by themselves
      const inMemory = (get().received[tr.id] ?? []).filter((f) => f.blob && !f.savedToDisk)
      if (autoSave.delete(tr.id)) {
        // From a code this device typed: everything goes straight to Downloads. Browsers throttle bursts: space them.
        inMemory.forEach((f, i) => setTimeout(() => triggerDownload(f.blob!, f.meta.name), i * 350))
        if (inMemory.length) get().toast(`✓ ${t(get().lang).savedToDownloads} (${inMemory.length})`, 'success')
      } else if (inMemory.length === 1) triggerDownload(inMemory[0]!.blob!, inMemory[0]!.meta.name)
    })
    set({ narad })
    ;(window as unknown as { __narad: Narad }).__narad = narad // dev/test hook
    await narad.start()
    void sweepOpfs()
    setInterval(() => void sweepOpfs(), 15 * 60_000)
    keepAwakeWhileTransferring()
    const keepAlive = backgroundKeepAlive({
      activity: () => activityOf(get()),
      subscribe: (fn) => useStore.subscribe((s, prev) => (s.transfers !== prev.transfers || s.share !== prev.share || s.pairing !== prev.pairing) && fn()),
      labels: () => {
        const d = t(get().lang)
        return { sending: `Narad · ${d.bgSending}`, receiving: `Narad · ${d.bgReceiving}`, waiting: `Narad · ${d.bgWaiting}`, code: (c) => `Narad · ${d.bgCode} ${c}`, hint: d.bgHint }
      },
      icon: `${import.meta.env.BASE_URL}icon-192.png`,
      onUnprotected: () => notify(t(get().lang).bgComeBack),
      forcePhone: new URLSearchParams(location.search).has('phone'),
    })
    ;(window as unknown as { __keepAlive: typeof keepAlive; __naradStore: typeof useStore }).__keepAlive = keepAlive // test hooks
    ;(window as unknown as { __naradStore: typeof useStore }).__naradStore = useStore
    if (new URLSearchParams(location.search).has('share-target')) void takeSharedItems(get)
    if (narad.clipboardSyncActive()) startClipboardWatcher(get)
    void initPush(get, set)
    const code = new URLSearchParams(location.search).get('room')
    if (code) narad.joinRoom(code)
    await handleHash(get)
    window.addEventListener('hashchange', () => void handleHash(get))
  },

  select(peerId) {
    set((s) => ({ selected: peerId, unread: peerId ? { ...s.unread, [peerId]: 0 } : s.unread }))
  },

  async sendFiles(peerId, files, paths) {
    if (!files.length) return
    try {
      await get().narad!.sendFiles(peerId, files, paths)
    } catch (err) {
      get().toast((err as Error).message, 'error')
    }
  },

  async sendText(peerId, body) {
    if (!body.trim()) return
    // The message shows at once with its own status (sending / sent / delivered / failed); a failure is shown on the
    // message itself and it is re-sent by itself when the device is back, so no extra error toast here.
    await get().narad!.sendText(peerId, body).catch(() => {})
  },

  async retryText(peerId, id) {
    if (await get().narad!.resendText(peerId, id)) return
    // A message from before a page refresh: its retry state went with the old page. Send the text again.
    const old = get().messages[peerId]?.find((m) => m.id === id)
    if (!old) return
    set((s) => ({ messages: { ...s.messages, [peerId]: (s.messages[peerId] ?? []).filter((m) => m.id !== id) } }))
    await get().sendText(peerId, old.body)
  },

  async sendClipboard(peerId) {
    const files: File[] = []
    let text = ''
    try {
      if (navigator.clipboard.read) {
        for (const item of await navigator.clipboard.read()) {
          const imgType = item.types.find((t) => t.startsWith('image/'))
          if (imgType) {
            const blob = await item.getType(imgType)
            files.push(new File([blob], `clipboard-${Date.now()}.${imgType.split('/')[1] ?? 'png'}`, { type: imgType }))
          } else if (item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text()
        }
      } else text = await navigator.clipboard.readText()
    } catch {
      /* permission denied / unsupported */
    }
    if (files.length) await get().sendFiles(peerId, files)
    else if (text.trim()) await get().sendText(peerId, text)
    else get().toast('clipboardEmpty', 'info')
  },

  async acceptIncoming(transferId) {
    const entry = get().incoming.find((i) => i.transfer.id === transferId)
    if (!entry) return
    const { transfer, decision } = entry
    let sinks: SinkFactory
    let via: ReceivedFile['via']
    if (hasFsAccess && transfer.bytesTotal > 0 && !forceOpfs) {
      // Desktop Chrome/Edge: stream straight into a file or folder the user picks.
      const picked = await pickDiskSinks(transfer.files)
      if (!picked) return // picker cancelled; keep the request visible
      sinks = picked
      via = 'picker'
    } else {
      const buffered = await bufferSinks(set, transfer)
      if (!buffered) {
        get().toast(t(get().lang).noSpace, 'error')
        return
      }
      sinks = buffered.sinks
      via = buffered.via
    }
    set((s) => ({ received: { ...s.received, [transferId]: transfer.files.map((meta) => ({ meta, savedToDisk: via === 'picker', via })) } }))
    decision.accept(sinks)
    set((s) => ({ incoming: s.incoming.filter((i) => i.transfer.id !== transferId) }))
  },

  rejectIncoming(transferId) {
    get().incoming.find((i) => i.transfer.id === transferId)?.decision.reject()
    set((s) => ({ incoming: s.incoming.filter((i) => i.transfer.id !== transferId) }))
  },

  cancelTransfer(t) {
    get().narad?.cancel(t.peerId, t.id)
  },

  joinRoom(code) {
    const c = code.trim().toLowerCase()
    if (!c) return
    get().narad?.joinRoom(c)
    const url = new URL(location.href)
    url.searchParams.set('room', c)
    history.replaceState(null, '', url)
  },
  leaveRoom(code) {
    get().narad?.leaveRoom(code)
    const url = new URL(location.href)
    url.searchParams.delete('room')
    history.replaceState(null, '', url)
  },

  async rename(name) {
    await setSetting('displayName', name.trim().slice(0, 40))
    location.reload()
  },
  setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('narad:theme', theme)
    set({ theme })
  },
  setLang(lang) {
    localStorage.setItem('narad:lang', lang)
    set({ lang })
  },
  toast(text, kind = 'info') {
    const id = ++toastSeq
    set((s) => ({ toasts: [...s.toasts, { id, text, kind }] }))
    setTimeout(() => get().dismissToast(id), 4000)
  },
  dismissToast(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
  },
  setDragging(v) {
    if (get().dragging !== v) set({ dragging: v })
  },
  downloadReceived(transferId, index) {
    const f = get().received[transferId]?.find((x) => x.meta.index === index)
    if (f?.blob) triggerDownload(f.blob, f.meta.name)
  },
  downloadAll(transferId) {
    // Browsers throttle bursts of downloads: space them out.
    const files = (get().received[transferId] ?? []).filter((f) => f.blob)
    files.forEach((f, i) => setTimeout(() => triggerDownload(f.blob!, f.meta.name), i * 350))
  },

  // ---- tray: pick first, choose the destination after ----
  stage(files, paths, text) {
    set((s) => ({
      tray: {
        files: [...s.tray.files, ...files],
        paths: [...s.tray.paths, ...(paths ?? files.map(() => undefined))],
        text: text ? (s.tray.text ? `${s.tray.text}\n${text}` : text) : s.tray.text,
      },
    }))
  },
  unstage(index) {
    set((s) => ({ tray: { ...s.tray, files: s.tray.files.filter((_, i) => i !== index), paths: s.tray.paths.filter((_, i) => i !== index) } }))
  },
  setTrayText(text) {
    set((s) => ({ tray: { ...s.tray, text } }))
  },
  clearTray() {
    set({ tray: { files: [], paths: [], text: '' } })
  },
  async sendTrayTo(peerId) {
    const { files, paths, text } = get().tray
    get().clearTray()
    get().select(peerId)
    if (text.trim()) await get().sendText(peerId, text)
    if (files.length) await get().sendFiles(peerId, files, paths)
  },

  // ---- pairing ----
  async applyScan(text) {
    return applyScanned(text, get)
  },

  openDialog(d) {
    if (!d && get().pairing.mode === 'show') pairHandle?.cancel()
    set({ dialog: d, pairing: d ? get().pairing : { mode: 'idle' } })
  },
  setPairing(p) {
    set({ pairing: p })
  },
  showPairCode() {
    const narad = get().narad!
    pairHandle?.cancel()
    const handle = narad.startPairing()
    pairHandle = handle
    set({ dialog: 'pair', pairing: { mode: 'show', code: handle.code, status: 'waiting' } })
    handle.done
      .then((contact) => {
        if (pairHandle === handle) set({ pairing: { mode: 'done', contact } })
      })
      .catch((err: Error) => {
        if (pairHandle === handle && err.message !== 'cancelled') set({ pairing: { mode: 'error', message: err.message } })
      })
  },
  async enterPairCode(code) {
    const narad = get().narad!
    set({ dialog: 'pair', pairing: { mode: 'enter', code, status: 'pairing' } })
    try {
      const contact = await narad.joinPairing(code)
      set({ pairing: { mode: 'done', contact } })
    } catch (err) {
      set({ pairing: { mode: 'error', message: (err as Error).message } })
    }
  },
  async removeContact(deviceId) {
    await get().narad?.removeContact(deviceId)
  },
  async setAutoAccept(deviceId, v) {
    await get().narad?.updateContact(deviceId, { autoAccept: v })
  },
  async setSyncClipboard(deviceId, v) {
    await get().narad?.updateContact(deviceId, { syncClipboard: v })
    if (v) startClipboardWatcher(get)
  },
  // ---- group send ----
  toggleMulti(peerId) {
    if (!peerId) return set({ multi: [] })
    set((s) => ({ multi: s.multi.includes(peerId) ? s.multi.filter((x) => x !== peerId) : [...s.multi, peerId] }))
  },
  selectAllIn(peerIds) {
    set({ multi: [...new Set(peerIds)], selected: undefined, dialog: undefined })
  },
  async sendFilesMulti(files, paths) {
    const ids = get().multi
    if (!ids.length || !files.length) return
    const results = await get().narad!.sendFilesToMany(ids, files, paths)
    const ok = results.filter((r) => r.status === 'fulfilled').length
    get().toast(t(get().lang).sentTo(ok), ok === ids.length ? 'success' : 'error')
  },
  async sendTextMulti(body) {
    const ids = get().multi
    if (!ids.length || !body.trim()) return
    const results = await get().narad!.sendTextToMany(ids, body)
    const ok = results.filter((r) => r.status === 'fulfilled').length
    get().toast(t(get().lang).sentTo(ok), ok === ids.length ? 'success' : 'error')
  },
  async sendClipboardMulti() {
    let text = ''
    try {
      text = await navigator.clipboard.readText()
    } catch {
      /* no access */
    }
    if (text.trim()) await get().sendTextMulti(text)
    else get().toast('clipboardEmpty', 'info')
  },
  async togglePush() {
    const narad = get().narad!
    const d = t(get().lang)
    if (get().push === 'on') {
      await narad.unregisterPush()
      const reg = await navigator.serviceWorker.ready
      await (await reg.pushManager.getSubscription())?.unsubscribe()
      set({ push: 'off' })
      return
    }
    try {
      if ((await Notification.requestPermission()) !== 'granted') return
      const key = await narad.pushPublicKey()
      if (!key) return set({ push: 'unavailable' })
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      await narad.registerPush(sub.toJSON())
      set({ push: 'on' })
      get().toast(d.pushOn, 'success')
    } catch (err) {
      get().toast((err as Error).message, 'error')
    }
  },
  async nudge(deviceId) {
    const d = t(get().lang)
    const r = await get().narad!.nudge(deviceId)
    get().toast(r === 'sent' ? d.nudged : r === 'no-subscription' ? d.nudgeNoSub : r === 'too-soon' ? d.nudgeSoon : d.pairFailed, r === 'sent' ? 'success' : 'info')
  },
  async applyPendingClip() {
    const p = get().pendingClip
    if (!p) return
    try {
      await navigator.clipboard.writeText(p.body)
      lastClipHash = hashText(p.body)
      set({ pendingClip: undefined })
      get().toast(`${t(get().lang).clipApplied} ${p.from}`, 'success')
    } catch {
      /* needs focus; stays pending */
    }
  },

  // ---- spaces ----
  async createSpace(name) {
    if (!name.trim()) return
    const narad = get().narad!
    const space = await narad.createSpace(name)
    await navigator.clipboard.writeText(spaceLink(APP_URL, space)).catch(() => {})
    get().toast(`${get().lang === 'hi' ? 'स्पेस बना, लिंक कॉपी हुआ' : 'Space created, invite link copied'}: ${space.name}`, 'success')
  },
  async joinSpaceLink(link) {
    const parsed = parseSpaceLink(link)
    if (!parsed) {
      get().toast('Invalid space link', 'error')
      return
    }
    const s = await get().narad!.joinSpace(parsed)
    get().toast(`✓ ${s.name}`, 'success')
  },
  async leaveSpace(secret) {
    await get().narad?.leaveSpace(secret)
  },
  spaceInvite(s) {
    return spaceLink(APP_URL, s)
  },

  // ---- share by code ----
  startShare(items) {
    const narad = get().narad!
    shareHandle?.stop()
    const handle = narad.startShare(items)
    shareHandle = handle
    const n = items.files?.length ?? 0
    const summary = [n ? (n === 1 ? items.files![0]!.name : `${n} files`) : '', items.text?.trim() ? `“${items.text.trim().slice(0, 40)}${items.text.trim().length > 40 ? '…' : ''}”` : ''].filter(Boolean).join(' + ')
    set({ dialog: 'share', share: { code: handle.code, status: 'open', summary: summary || t(get().lang).shareConnectOnly, sent: [], opts: items.opts } })
  },
  openViewer(transferId, index) {
    const f = get().received[transferId]?.find((x) => x.meta.index === index)
    if (f?.blob && !f.wiped) set({ viewer: { transferId, index } })
  },
  closeViewer() {
    const v = get().viewer
    if (!v) return
    set({ viewer: undefined })
    const tr = get().transfers[v.transferId]
    // View once: the look is over. Delete it here and tell the sender it was seen.
    if (tr?.opts?.mode === 'once') {
      wipe(set, v.transferId, 'viewed', v.index)
      get().narad?.markViewed(tr.peerId, tr.id, v.index)
    }
  },
  revokeTransfer(tr) {
    get().narad?.revoke(tr.peerId, tr.id)
  },
  stopShare() {
    shareHandle?.stop()
    shareHandle = undefined
    set((s) => ({ share: s.share ? { ...s.share, status: 'stopped' } : undefined }))
  },
  async joinShare(code) {
    const clean = code.replace(/\D/g, '')
    joinedCodes.add(clean) // before joining: the sender starts sending the moment we arrive
    set({ dialog: 'receive', receive: { code: clean, status: 'joining' } })
    try {
      const peerId = await get().narad!.joinShare(clean)
      set({ receive: { code: clean, status: 'connected', peerId }, dialog: undefined })
      get().select(peerId)
    } catch (err) {
      set({ receive: { code: clean, status: 'error', message: (err as Error).message } })
    }
  },
  async addShareContact(peerId) {
    try {
      const c = await get().narad!.addShareContact(peerId)
      get().toast(`${t(get().lang).contactAdded}: ${c.name}`, 'success')
    } catch (err) {
      get().toast((err as Error).message, 'error')
    }
  },
  shareLink(code) {
    return `${APP_URL}/#code=${code}`
  },
}))

async function initPush(get: () => State, set: (p: Partial<State>) => void) {
  if (get().push === 'unsupported') return
  const narad = get().narad!
  const key = await narad.pushPublicKey()
  if (!key) return set({ push: 'unavailable' })
  if (!narad.pushEnabled()) return set({ push: 'off' })
  // Re-file the current subscription (push services rotate endpoints; contacts may be new).
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }))
    await narad.registerPush(sub.toJSON())
    set({ push: 'on' })
  } catch {
    set({ push: 'off' })
  }
}

// ---- clipboard sync watcher: only while this tab is focused and some contact has sync on ----
let lastClipHash = ''
let clipTimer: ReturnType<typeof setInterval> | undefined
function hashText(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return `${s.length}:${h >>> 0}`
}
function startClipboardWatcher(get: () => State) {
  if (clipTimer) return
  const tick = async () => {
    const st = get()
    if (!document.hasFocus() || !st.narad?.clipboardSyncActive()) return
    if (st.pendingClip) void st.applyPendingClip()
    let text: string
    try {
      text = await navigator.clipboard.readText()
    } catch {
      return
    }
    if (!text || text.length > 200_000) return
    const h = hashText(text)
    if (h === lastClipHash) return
    const first = lastClipHash === ''
    lastClipHash = h
    if (first) return // don't push whatever was already there when sync started
    await st.narad!.broadcastClip(text)
  }
  clipTimer = setInterval(() => void tick(), 1500)
  window.addEventListener('focus', () => void tick())
}

function storeBlob(set: (fn: (s: State) => Partial<State>) => void, transferId: string, meta: FileMeta, blob: Blob) {
  set((s) => ({
    // a file already wiped (live share ended while it was still arriving) stays gone
    received: { ...s.received, [transferId]: (s.received[transferId] ?? []).map((f) => (f.meta.index === meta.index && !f.wiped ? { ...f, blob } : f)) },
  }))
}

/**
 * Codes this device typed in (or opened from a link). Whatever the other side of such a session sends is accepted and
 * saved without asking: typing the code was the consent. Only the receiving side: a sender does not auto-accept
 * whatever strangers who learned its code might push back.
 */
const joinedCodes = new Set<string>()
/** Transfers accepted that way: saved to Downloads as soon as they complete. */
const autoSave = new Set<string>()
/** Live shares whose sender has dropped off: transfer id → the timer that deletes them if it does not come back. */
const liveGone = new Map<string, ReturnType<typeof setTimeout>>()
const LIVE_GRACE = Number(new URLSearchParams(location.search).get('liveGrace')) || 90_000
const t_ = t // for handlers whose transfer is called `t`
let iosHinted = false
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** Delete what this device holds of a live / view-once transfer (all files, or one). */
function wipe(set: (fn: (s: State) => Partial<State>) => void, transferId: string, reason: NonNullable<ReceivedFile['wiped']>, index?: number) {
  set((s) => {
    const files = s.received[transferId]
    if (!files) return {}
    const next = files.map((f) => (index === undefined || f.meta.index === index ? { ...f, blob: undefined, wiped: f.wiped ?? reason } : f))
    const viewerHere = s.viewer?.transferId === transferId && (index === undefined || s.viewer.index === index)
    return { received: { ...s.received, [transferId]: next }, ...(viewerHere ? { viewer: undefined } : {}) }
  })
}

/** Largest live / view-once share held in memory on this device. */
const liveMemoryMax = () => (((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4) >= 4 ? 1024 ** 3 : 384 * 1024 ** 2)

/**
 * #pair=123456 → enter that code; #code=123456 → receive a share; #space=name.secret → join that space;
 * #install → the "install as an app" sheet (the website's Download button). The fragment never reaches the server.
 */
async function handleHash(get: () => State) {
  const hash = location.hash.slice(1)
  if (!hash) return
  history.replaceState(null, '', location.pathname + location.search)
  if (hash === 'install') return get().openDialog('install')
  await handleFragment(hash, get)
}

/** Act on a Narad link fragment. Returns false if it holds nothing Narad knows. */
async function handleFragment(hash: string, get: () => State): Promise<boolean> {
  const params = new URLSearchParams(hash)
  const pair = params.get('pair')
  const code = params.get('code')
  const space = parseSpaceLink(hash)
  if (pair) await get().enterPairCode(pair)
  else if (code) await get().joinShare(code)
  else if (space) {
    await get().narad!.joinSpace(space)
    get().toast(`✓ ${space.name}`, 'success')
  } else return false
  return true
}

/** Whatever a QR code may hold: six digits, or a Narad link with #code / #pair / #space or ?room=. */
export async function applyScanned(text: string, get: () => State): Promise<boolean> {
  const raw = text.trim()
  const digits = raw.replace(/\s/g, '')
  if (/^\d{6}$/.test(digits)) {
    await get().joinShare(digits)
    return true
  }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.hash.length > 1 && (await handleFragment(url.hash.slice(1), get))) return true
  const room = url.searchParams.get('room')
  if (room) {
    get().joinRoom(room)
    return true
  }
  return false
}

function notify(body: string) {
  if (document.visibilityState === 'visible') return
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  try {
    new Notification('Narad', { body, icon: ICON_URL })
  } catch {
    /* noop */
  }
}

/**
 * Sinks for browsers without save pickers: the private disk area for big files (memory stays flat),
 * memory for small ones. `undefined` = too big for memory and no disk room.
 */
async function bufferSinks(
  set: (fn: (s: State) => Partial<State>) => void,
  transfer: Transfer,
): Promise<{ sinks: SinkFactory; via: ReceivedFile['via'] } | undefined> {
  const onBlob = (blob: Blob, meta: FileMeta) => storeBlob(set, transfer.id, meta, blob)
  if (hasOpfs && (forceOpfs || transfer.bytesTotal >= OPFS_MIN_BYTES)) {
    if (await opfsHasRoom(transfer.bytesTotal)) return { sinks: opfsSinks(onBlob), via: 'opfs' }
  }
  const memoryMax = ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4) >= 4 ? 1024 ** 3 : 384 * 1024 ** 2
  if (transfer.bytesTotal > memoryMax) return undefined
  return { sinks: memorySinks(onBlob), via: 'memory' }
}

const anyActive = (s: State) => Object.values(s.transfers).some((x) => x.status === 'active')

/** What needs this page awake right now, if anything (drives the background guards). */
function activityOf(s: State): Activity | undefined {
  const all = Object.values(s.transfers)
  const moving = all.filter((x) => x.status === 'active')
  if (moving.length) {
    const total = moving.reduce((a, x) => a + x.bytesTotal, 0)
    const done = moving.reduce((a, x) => a + x.bytesDone, 0)
    return { kind: moving.some((x) => x.direction === 'send') ? 'send' : 'receive', pct: total ? Math.floor((done / total) * 100) : 0 }
  }
  // dropped and waiting to resume, or offered and waiting for the other side to accept (not forever)
  if (all.some((x) => x.status === 'paused' || (x.status === 'pending' && x.direction === 'send' && Date.now() - x.startedAt < 10 * 60_000))) return { kind: 'waiting' }
  // a code is on screen and the other person has yet to type it, often while this person is in WhatsApp sending it
  if (s.share?.status === 'open') return { kind: 'code', code: s.share.code }
  if (s.pairing.mode === 'show') return { kind: 'code', code: s.pairing.code }
  return undefined
}

/**
 * Phones dim the screen and suspend the tab mid-transfer; hold a screen wake lock while bytes are moving
 * (released the moment nothing is active), and warn before closing a tab that is still transferring.
 */
function keepAwakeWhileTransferring() {
  let lock: WakeLockSentinel | undefined
  let asking = false
  const sync = async () => {
    const busy = anyActive(useStore.getState())
    if (busy && !lock && !asking && document.visibilityState === 'visible' && 'wakeLock' in navigator) {
      asking = true
      try {
        lock = await navigator.wakeLock.request('screen')
        lock.addEventListener('release', () => (lock = undefined))
      } catch {
        /* low battery / not allowed: carry on without it */
      }
      asking = false
      if (!anyActive(useStore.getState())) void sync()
    } else if (!busy && lock) {
      const l = lock
      lock = undefined
      await l.release().catch(() => {})
    }
  }
  useStore.subscribe((s, prev) => {
    if (s.transfers !== prev.transfers) void sync()
  })
  document.addEventListener('visibilitychange', () => void sync()) // the lock is dropped when the tab hides
  window.addEventListener('beforeunload', (e) => {
    if (anyActive(useStore.getState())) e.preventDefault()
  })
}

/** Files and text handed over by the OS share sheet (installed app → service worker → cache → here). */
async function takeSharedItems(get: () => State) {
  const url = new URL(location.href)
  url.searchParams.delete('share-target')
  history.replaceState(null, '', url)
  try {
    const cache = await caches.open('narad-share-target')
    const metaRes = await cache.match('/__share/meta')
    if (!metaRes) return
    const meta = (await metaRes.json()) as { text: string; count: number }
    const files: File[] = []
    for (let i = 0; i < meta.count; i++) {
      const res = await cache.match(`/__share/file-${i}`)
      if (!res) continue
      const name = decodeURIComponent(res.headers.get('x-name') ?? `shared-${i + 1}`)
      files.push(new File([await res.blob()], name, { type: res.headers.get('content-type') ?? '' }))
    }
    await caches.delete('narad-share-target')
    if (files.length || meta.text) get().stage(files, undefined, meta.text || undefined)
  } catch {
    /* nothing staged */
  }
}

// ---- chat survives a page refresh ------------------------------------------------------------------------
// The thread is kept in this tab's sessionStorage: it survives a refresh (and the phone browser reloading a
// tab it had put to sleep) but goes away with the tab. Nothing is written anywhere longer-lived.

function loadChat(): Record<string, ChatMessage[]> {
  try {
    const raw = sessionStorage.getItem(CHAT_KEY)
    if (!raw) return {}
    const saved = JSON.parse(raw) as Record<string, ChatMessage[]>
    // A message still "sending" when the page went away was never confirmed: show it as not sent (Retry works).
    for (const list of Object.values(saved)) for (const m of list) if (m.status === 'sending') m.status = 'failed'
    return saved
  } catch {
    return {}
  }
}

let chatSaveTimer: ReturnType<typeof setTimeout> | undefined
useStore.subscribe((s, prev) => {
  if (s.messages === prev.messages) return
  clearTimeout(chatSaveTimer)
  chatSaveTimer = setTimeout(() => saveChat(useStore.getState().messages), 300)
})
// Write at once when the page is going away (refresh, tab closed, phone putting it to sleep).
addEventListener('pagehide', () => saveChat(useStore.getState().messages))

function saveChat(messages: Record<string, ChatMessage[]>) {
  try {
    const trimmed = Object.fromEntries(Object.entries(messages).map(([peer, list]) => [peer, list.slice(-CHAT_KEEP)]))
    sessionStorage.setItem(CHAT_KEY, JSON.stringify(trimmed))
  } catch {
    /* storage full or unavailable: the thread just will not survive a refresh */
  }
}