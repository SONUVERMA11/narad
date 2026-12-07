/**
 * Pushpak — chunked, encrypted, back-pressured file & text transfer over one PeerConnection.
 * Nothing is buffered beyond one chunk on the sender; the receiver streams into a FileSink.
 * If the connection drops mid-transfer, state is handed back as "paused" and can be adopted
 * by the next TransferManager to the same device, which resumes from the last byte received.
 */
import { Emitter } from './emitter'
import type { PeerConnection } from './peer'
import { CHUNK_DATA, CHUNK_HEADER, type ControlMsg, type FileMeta, type ShareOpts } from './protocol'
import { randomId } from './names'

export type TransferStatus = 'pending' | 'active' | 'paused' | 'done' | 'rejected' | 'cancelled' | 'error'

export interface Transfer {
  id: string
  seq: number
  peerId: string
  direction: 'send' | 'receive'
  files: FileMeta[]
  bytesDone: number
  bytesTotal: number
  currentFile: number
  status: TransferStatus
  error?: string
  startedAt: number
  finishedAt?: number
  /** bytes/second, smoothed */
  speed: number
  resumed?: number
  /** Live / view-once share options (absent = an ordinary download). */
  opts?: ShareOpts
  /** Live share ended by the sender: the receiver has deleted (or must delete) what it holds. */
  revoked?: boolean
  /** Sender side, view-once: indexes of the files the receiver has opened (and so deleted). */
  viewed?: number[]
}

/** Options for one outgoing transfer. */
export interface SendOptions {
  share?: ShareOpts
  /** Per file: true where the "file" is text sent as one (shown as text, wiped like a file). */
  text?: boolean[]
}

export interface FileSink {
  write(chunk: Uint8Array): Promise<void>
  close(): Promise<void>
  abort(): Promise<void>
}

export type SinkFactory = (file: FileMeta, transfer: Transfer) => Promise<FileSink>

export interface IncomingDecision {
  accept: (sinks: SinkFactory) => void
  reject: () => void
}

export interface ChatMessage {
  id: string
  peerId: string
  direction: 'in' | 'out'
  body: string
  /**
   * When this device sent (out) or received (in) the message, by this device's own clock. Incoming messages are
   * not stamped with the sender's clock: two devices' clocks can be hours apart, and the chat is ordered by `ts`.
   */
  ts: number
  /** Incoming only: the sender's own timestamp, as it claimed it. Informational; never used for ordering. */
  sentTs?: number
  /** Outgoing only: sending → sent (on the wire) → delivered (the other device confirmed); failed = could not connect. */
  status?: 'sending' | 'sent' | 'delivered' | 'failed'
}

/** A send or receive frozen by a dropped connection; adoptable by a new TransferManager to the same device. */
export interface PausedEntry {
  transfer: Transfer
  files?: File[]
  recv?: ReceiveState
}

interface TransferEvents extends Record<string, unknown[]> {
  update: [Transfer]
  incoming: [Transfer, IncomingDecision]
  message: [ChatMessage]
  /** The other device confirmed one of our chat messages. */
  'text-ack': [string]
  clip: [{ body: string; ts: number }]
  complete: [Transfer]
  paused: [PausedEntry[]]
}

export interface ReceiveState {
  transfer: Transfer
  sinks: SinkFactory
  sink?: FileSink
  chain: Promise<void>
  /** bytes that have arrived per file index (writes are queued on `chain` in the same order) */
  received: number[]
  /** bytes written to the sink but not yet acknowledged to the sender (flow control) */
  unacked: number
}

export interface TransferTuning {
  /** Sender stops when this many bytes are sent but not yet written by the receiver. */
  flowWindow?: number
  /** Receiver acknowledges after this many bytes have reached the sink. */
  ackEvery?: number
}

const RESUME_TIMEOUT = 20_000
/**
 * Receiver-driven flow control. A data channel has no way to pause `onmessage`, so a receiver whose
 * storage is slower than the network (phones, SD cards, network drives) would otherwise queue the whole
 * file in RAM. The sender keeps at most FLOW_WINDOW bytes in flight beyond what the sink has confirmed.
 */
const FLOW_WINDOW = 16 * 1024 * 1024
const ACK_EVERY = 1024 * 1024

/**
 * Ids of transfers this device has fully received. If the connection dies after the last byte was
 * written but before our receipt reached the sender, the sender will ask to resume: we answer
 * "already received" instead of "unknown transfer".
 */
const completedReceives = new Set<string>()
function rememberCompleted(id: string) {
  completedReceives.add(id)
  if (completedReceives.size > 256) completedReceives.delete(completedReceives.values().next().value as string)
}

export class TransferManager extends Emitter<TransferEvents> {
  private seq = 0
  readonly transfers = new Map<string, Transfer>()
  private accepts = new Map<string, { resolve: (ok: boolean) => void }>()
  private receives = new Map<number, ReceiveState>()
  private sendFilesById = new Map<string, File[]>()
  private pausedRecv = new Map<string, ReceiveState>()
  private resumeWaiters = new Map<string, { resolve: (r: { fromFile: number; fromOffset: number } | 'received' | undefined) => void }>()
  /** Senders parked after the last byte, waiting for the receiver's `received`. */
  private receipts = new Map<string, { resolve: () => void; reject: (err: Error) => void }>()
  private cancelled = new Set<string>()
  private closed = false
  /** Per outgoing transfer, when the receiver acks: bytes in flight and the loop's parked continuation. */
  private flow = new Map<string, { inflight: number; wake?: () => void }>()
  private readonly flowWindow: number
  private readonly ackEvery: number

  constructor(
    private readonly peer: PeerConnection,
    readonly peerId: string,
    tuning: TransferTuning = {},
  ) {
    super()
    this.flowWindow = tuning.flowWindow ?? FLOW_WINDOW
    this.ackEvery = tuning.ackEvery ?? ACK_EVERY
    peer.on('control', (msg) => void this.handleControl(msg))
    peer.on('chunk', (bytes) => this.handleChunk(bytes))
    peer.on('closed', () => this.pauseAll())
  }

  /**
   * Put a chat message on the wire. With `opts.id` the caller owns the message (it already showed it and tracks its
   * status), so nothing is emitted here; a repeat with the same id is shown once by the receiver.
   */
  async sendText(body: string, opts: { id?: string; ts?: number } = {}): Promise<ChatMessage> {
    const msg: ChatMessage = { id: opts.id ?? randomId(8), peerId: this.peerId, direction: 'out', body, ts: opts.ts ?? Date.now(), status: 'sent' }
    await this.peer.sendControl({ t: 'text', id: msg.id, body, ts: msg.ts })
    if (!opts.id) this.emit('message', msg)
    return msg
  }

  /** Clipboard sync payload: not a chat message, never shown in the thread. */
  async sendClip(body: string): Promise<void> {
    await this.peer.sendControl({ t: 'clip', body, ts: Date.now() })
  }

  sendFiles(files: File[], paths?: (string | undefined)[], opts: SendOptions = {}): Transfer {
    const seq = this.nextSeq()
    const metas: FileMeta[] = files.map((f, index) => ({
      index,
      name: f.name,
      size: f.size,
      type: f.type,
      lastModified: f.lastModified,
      path: paths?.[index] || (f as File & { webkitRelativePath?: string }).webkitRelativePath || undefined,
      ...(opts.text?.[index] ? { kind: 'text' as const } : {}),
    }))
    const share = opts.share && opts.share.mode !== 'download' ? opts.share : undefined
    const transfer: Transfer = {
      id: randomId(8),
      seq,
      peerId: this.peerId,
      direction: 'send',
      files: metas,
      bytesDone: 0,
      bytesTotal: metas.reduce((a, f) => a + f.size, 0),
      currentFile: 0,
      status: 'pending',
      startedAt: Date.now(),
      speed: 0,
      ...(share ? { opts: share, viewed: [] } : {}),
    }
    this.transfers.set(transfer.id, transfer)
    this.sendFilesById.set(transfer.id, files)
    this.emit('update', transfer)
    void this.runSend(transfer, files)
    return transfer
  }

  cancel(id: string, reason = 'cancelled'): void {
    const t = this.transfers.get(id)
    if (!t || t.status === 'done' || t.status === 'cancelled' || t.status === 'rejected') return
    this.cancelled.add(id)
    this.accepts.get(id)?.resolve(false)
    this.resumeWaiters.get(id)?.resolve(undefined)
    this.releaseFlow(id)
    this.receipts.get(id)?.reject(new Error('cancelled'))
    if (!this.closed) void this.peer.sendControl({ t: 'cancel', id, reason }).catch(() => {})
    this.finish(t, 'cancelled', reason)
    const rs = this.receives.get(t.seq) ?? this.pausedRecv.get(id)
    if (rs) {
      this.receives.delete(t.seq)
      this.pausedRecv.delete(id)
      void rs.chain.then(() => rs.sink?.abort()).catch(() => {})
    }
  }

  /**
   * End a live share of this transfer: the receiver deletes what it holds. Also stops it if it is still sending.
   * Safe to call more than once, and on a connection that is already gone (the receiver also wipes when we leave).
   */
  revoke(id: string): void {
    const t = this.transfers.get(id)
    if (!t || t.direction !== 'send' || t.revoked) return
    t.revoked = true
    if (t.status === 'active' || t.status === 'pending' || t.status === 'paused') this.cancel(id, 'share ended')
    if (!this.closed) void this.peer.sendControl({ t: 'revoke', id }).catch(() => {})
    this.emit('update', t)
  }

  /** Receiver: a view-once file was opened (and is now deleted here); tell the sender. */
  markViewed(id: string, index: number): void {
    const t = this.transfers.get(id)
    if (!t || t.direction !== 'receive') return
    t.viewed = [...new Set([...(t.viewed ?? []), index])]
    this.emit('update', t)
    if (!this.closed) void this.peer.sendControl({ t: 'viewed', id, index }).catch(() => {})
  }

  /** Take over transfers frozen by a previous connection to the same device. */
  adopt(entries: PausedEntry[]): void {
    for (const e of entries) {
      const t = e.transfer
      if (t.status !== 'paused') continue
      t.peerId = this.peerId
      t.resumed = (t.resumed ?? 0) + 1
      this.transfers.set(t.id, t)
      this.emit('update', t)
      if (e.files) {
        this.sendFilesById.set(t.id, e.files)
        void this.resumeSend(t, e.files)
      } else if (e.recv) {
        this.pausedRecv.set(t.id, e.recv)
        setTimeout(() => {
          if (this.pausedRecv.delete(t.id) && t.status === 'paused') this.failReceive(e.recv!, 'sender lost the transfer')
        }, RESUME_TIMEOUT)
      }
    }
  }

  private nextSeq(): number {
    this.seq = (this.seq + 1) & 0xffff
    return this.seq
  }

  private async resumeSend(t: Transfer, files: File[]) {
    try {
      await this.peer.sendControl({ t: 'resume-offer', id: t.id })
      const where = await new Promise<{ fromFile: number; fromOffset: number } | 'received' | undefined>((resolve) => {
        this.resumeWaiters.set(t.id, { resolve })
        setTimeout(() => resolve(undefined), RESUME_TIMEOUT)
      })
      this.resumeWaiters.delete(t.id)
      if (where === 'received') {
        // The receiver had everything; only its receipt was lost with the old connection.
        t.bytesDone = t.bytesTotal
        this.sendFilesById.delete(t.id)
        this.finish(t, 'done')
        this.emit('complete', t)
        return
      }
      if (!where) {
        if (t.status === 'paused') this.finish(t, 'error', 'receiver lost the transfer')
        return
      }
      t.seq = this.nextSeq()
      await this.peer.sendControl({ t: 'resume-ack', id: t.id, seq: t.seq, ...where })
      t.bytesDone = t.files.slice(0, where.fromFile).reduce((a, f) => a + f.size, 0) + where.fromOffset
      await this.runSend(t, files, where.fromFile, where.fromOffset, true)
    } catch (err) {
      if (t.status === 'active' || t.status === 'paused') this.finish(t, 'error', (err as Error).message)
    }
  }

  private async runSend(t: Transfer, files: File[], fromFile = 0, fromOffset = 0, resuming = false) {
    try {
      if (!resuming) {
        await this.peer.sendControl({ t: 'offer-files', id: t.id, seq: t.seq, files: t.files, ...(t.opts ? { opts: t.opts } : {}) })
        const ok = await new Promise<boolean>((resolve) => this.accepts.set(t.id, { resolve }))
        this.accepts.delete(t.id)
        if (!ok) {
          if (t.status === 'pending') this.finish(t, 'rejected')
          return
        }
      }
      t.status = 'active'
      t.startedAt = Date.now()
      this.emit('update', t)
      const header = new DataView(new ArrayBuffer(CHUNK_HEADER))
      let lastTick = Date.now()
      let lastBytes = t.bytesDone
      for (let i = fromFile; i < files.length; i++) {
        if (this.cancelled.has(t.id)) return
        t.currentFile = i
        const offset = i === fromFile ? fromOffset : 0
        if (offset === 0) await this.peer.sendControl({ t: 'file-start', id: t.id, index: i })
        let chunkIndex = Math.floor(offset / CHUNK_DATA)
        const source = offset ? files[i]!.slice(offset) : files[i]!
        for await (const data of chunkFile(source as File)) {
          if (this.cancelled.has(t.id)) return
          header.setUint16(0, t.seq)
          header.setUint16(2, i)
          header.setUint32(4, chunkIndex++)
          const plain = new Uint8Array(CHUNK_HEADER + data.length)
          plain.set(new Uint8Array(header.buffer), 0)
          plain.set(data, CHUNK_HEADER)
          await this.peer.sendChunk(plain)
          await this.peer.waitForDrain()
          t.bytesDone += data.length
          const fc = this.flow.get(t.id)
          if (fc) {
            fc.inflight += data.length
            if (fc.inflight > this.flowWindow) await new Promise<void>((resolve) => (fc.wake = resolve))
          }
          const now = Date.now()
          if (now - lastTick > 250) {
            const inst = ((t.bytesDone - lastBytes) * 1000) / (now - lastTick)
            t.speed = t.speed ? t.speed * 0.7 + inst * 0.3 : inst
            lastTick = now
            lastBytes = t.bytesDone
            this.emit('update', t)
          }
        }
        await this.peer.sendControl({ t: 'file-end', id: t.id, index: i })
      }
      await this.peer.sendControl({ t: 'done', id: t.id })
      // "Sent" is not "arrived": hold the transfer open until the receiver confirms every file is closed.
      // If the connection dies first, the transfer pauses and resumes like any other.
      if (this.flow.has(t.id)) {
        this.emit('update', t)
        await new Promise<void>((resolve, reject) => this.receipts.set(t.id, { resolve, reject }))
        this.receipts.delete(t.id)
      }
      this.sendFilesById.delete(t.id)
      this.flow.delete(t.id)
      this.finish(t, 'done')
      this.emit('complete', t)
    } catch (err) {
      // A dropped connection throws here a tick before 'closed' fires and pauseAll() flips the status
      // to 'paused'; give that a moment before declaring a genuine error.
      if (this.cancelled.has(t.id) || this.closed) return
      setTimeout(() => {
        if (t.status === 'active' && !this.closed) this.finish(t, 'error', (err as Error).message)
      }, 100)
    }
  }

  private async handleControl(msg: ControlMsg) {
    switch (msg.t) {
      case 'text':
        // confirm first, so the sender's tick turns quickly even if showing the message takes a moment
        void this.peer.sendControl({ t: 'text-ack', id: msg.id }).catch(() => {})
        // ts = arrival on this device, so the chat orders by what this device saw, whatever the sender's clock says
        this.emit('message', { id: msg.id, peerId: this.peerId, direction: 'in', body: msg.body, ts: Date.now(), sentTs: msg.ts })
        break
      case 'text-ack':
        this.emit('text-ack', msg.id)
        break
      case 'clip':
        this.emit('clip', { body: msg.body, ts: msg.ts })
        break
      case 'offer-files': {
        const transfer: Transfer = {
          id: msg.id,
          seq: msg.seq,
          peerId: this.peerId,
          direction: 'receive',
          files: msg.files,
          bytesDone: 0,
          bytesTotal: msg.files.reduce((a, f) => a + f.size, 0),
          currentFile: 0,
          status: 'pending',
          startedAt: Date.now(),
          speed: 0,
          ...(msg.opts && msg.opts.mode !== 'download' ? { opts: { mode: msg.opts.mode, allowDownload: msg.opts.allowDownload === true }, viewed: [] } : {}),
        }
        this.transfers.set(transfer.id, transfer)
        this.emit('update', transfer)
        const decision: IncomingDecision = {
          accept: (sinks) => {
            if (transfer.status !== 'pending') return
            transfer.status = 'active'
            transfer.startedAt = Date.now()
            this.receives.set(transfer.seq, { transfer, sinks, chain: Promise.resolve(), received: msg.files.map(() => 0), unacked: 0 })
            this.emit('update', transfer)
            void this.peer.sendControl({ t: 'accept', id: transfer.id, flow: 1 })
          },
          reject: () => {
            if (transfer.status !== 'pending') return
            this.finish(transfer, 'rejected')
            void this.peer.sendControl({ t: 'reject', id: transfer.id })
          },
        }
        this.emit('incoming', transfer, decision)
        break
      }
      case 'revoke': {
        const t = this.transfers.get(msg.id)
        if (!t || t.direction !== 'receive' || !t.opts || t.revoked) return // only live/once shares can be taken back
        t.revoked = true
        if (t.status === 'active' || t.status === 'pending' || t.status === 'paused') this.cancel(msg.id, 'share ended')
        this.emit('update', t)
        break
      }
      case 'viewed': {
        const t = this.transfers.get(msg.id)
        if (!t || t.direction !== 'send' || !t.opts) return
        t.viewed = [...new Set([...(t.viewed ?? []), msg.index])]
        this.emit('update', t)
        break
      }
      case 'accept':
        if (msg.flow) this.flow.set(msg.id, { inflight: 0 })
        this.accepts.get(msg.id)?.resolve(true)
        break
      case 'ack': {
        const t = this.transfers.get(msg.id)
        const fc = this.flow.get(msg.id)
        if (!t || !fc || msg.seq !== t.seq) return // stale: from before a resume
        fc.inflight = Math.max(0, fc.inflight - msg.bytes)
        if (fc.wake && fc.inflight <= this.flowWindow / 2) {
          const wake = fc.wake
          fc.wake = undefined
          wake()
        }
        break
      }
      case 'reject':
        this.accepts.get(msg.id)?.resolve(false)
        break
      case 'file-start': {
        const rs = this.receiveFor(msg.id)
        if (!rs) return
        rs.transfer.currentFile = msg.index
        const meta = rs.transfer.files[msg.index]!
        // Reset now, not inside the queued link: this file's chunks may arrive (and be counted) while the
        // previous file is still closing, and a late reset would wipe them and break the resume offset.
        rs.received[msg.index] = 0
        rs.chain = rs.chain.then(async () => {
          if (rs.sink) await rs.sink.abort().catch(() => {})
          rs.sink = await rs.sinks(meta, rs.transfer)
        })
        rs.chain.catch((err) => this.failReceive(rs, (err as Error).message))
        break
      }
      case 'file-end': {
        const rs = this.receiveFor(msg.id)
        if (!rs) return
        const expected = rs.transfer.files[msg.index]?.size
        if (expected === undefined || rs.received[msg.index] !== expected) {
          this.failReceive(rs, `file incomplete: got ${rs.received[msg.index] ?? 0} of ${expected ?? '?'} bytes`)
          return
        }
        rs.chain = rs.chain.then(async () => {
          await rs.sink?.close()
          rs.sink = undefined
        })
        rs.chain.catch((err) => this.failReceive(rs, (err as Error).message))
        break
      }
      case 'done': {
        const rs = this.receiveFor(msg.id)
        if (!rs) return
        rs.chain = rs.chain.then(() => {
          this.receives.delete(rs.transfer.seq)
          rememberCompleted(rs.transfer.id)
          this.finish(rs.transfer, 'done')
          this.emit('complete', rs.transfer)
          void this.peer.sendControl({ t: 'received', id: rs.transfer.id }).catch(() => {})
        })
        rs.chain.catch((err) => this.failReceive(rs, (err as Error).message))
        break
      }
      case 'cancel': {
        const t = this.transfers.get(msg.id)
        if (!t) return
        if (t.status === 'done' || t.status === 'error' || t.status === 'cancelled' || t.status === 'rejected') return
        this.cancelled.add(t.id)
        this.accepts.get(t.id)?.resolve(false)
        this.resumeWaiters.get(t.id)?.resolve(undefined)
        this.releaseFlow(t.id)
        this.receipts.get(t.id)?.reject(new Error('cancelled'))
        const rs = this.receives.get(t.seq) ?? this.pausedRecv.get(t.id)
        if (rs) {
          this.receives.delete(t.seq)
          this.pausedRecv.delete(t.id)
          void rs.chain.then(() => rs.sink?.abort()).catch(() => {})
        }
        // The other device failed to store the data: that is an error for the sender, not a user cancel.
        if (msg.reason === 'receiver error') this.finish(t, 'error', 'the other device could not save the file')
        else this.finish(t, 'cancelled', msg.reason)
        break
      }
      // ---- resume ----
      case 'received':
        this.resumeWaiters.get(msg.id)?.resolve('received')
        this.receipts.get(msg.id)?.resolve()
        break
      case 'resume-offer': {
        const rs = this.pausedRecv.get(msg.id)
        if (!rs) {
          await this.peer.sendControl(completedReceives.has(msg.id) ? { t: 'received', id: msg.id } : { t: 'resume-reject', id: msg.id })
          return
        }
        const fromFile = rs.received.findIndex((n, i) => n < rs.transfer.files[i]!.size || (rs.transfer.files[i]!.size === 0 && i >= rs.transfer.currentFile))
        const idx = fromFile === -1 ? rs.transfer.files.length : fromFile
        const fromOffset = rs.sink && idx === rs.transfer.currentFile ? (rs.received[idx] ?? 0) : 0
        await this.peer.sendControl({ t: 'resume-request', id: msg.id, fromFile: idx, fromOffset, flow: 1 })
        break
      }
      case 'resume-request':
        if (msg.flow) this.flow.set(msg.id, { inflight: 0 })
        else this.flow.delete(msg.id)
        this.resumeWaiters.get(msg.id)?.resolve({ fromFile: msg.fromFile, fromOffset: msg.fromOffset })
        break
      case 'resume-reject':
        this.resumeWaiters.get(msg.id)?.resolve(undefined)
        break
      case 'resume-ack': {
        const rs = this.pausedRecv.get(msg.id)
        if (!rs) return
        this.pausedRecv.delete(msg.id)
        rs.transfer.seq = msg.seq
        rs.unacked = 0
        rs.transfer.status = 'active'
        rs.transfer.startedAt = Date.now()
        rs.transfer.bytesDone = rs.received.reduce((a, b) => a + b, 0)
        this.receives.set(msg.seq, rs)
        this.emit('update', rs.transfer)
        break
      }
    }
  }

  private handleChunk(bytes: Uint8Array) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const seq = view.getUint16(0)
    const fileIndex = view.getUint16(2)
    const chunkIndex = view.getUint32(4)
    const rs = this.receives.get(seq)
    if (!rs) return
    const data = bytes.subarray(CHUNK_HEADER)
    // Every chunk says where it belongs. Anything other than "the next chunk of the current file" means
    // a frame was lost, duplicated or reordered: fail loudly rather than write a file with a hole in it.
    const arrived = rs.received[fileIndex] ?? 0
    if (fileIndex !== rs.transfer.currentFile || chunkIndex !== Math.floor(arrived / CHUNK_DATA) || arrived % CHUNK_DATA !== 0) {
      this.failReceive(rs, 'chunk out of order')
      return
    }
    rs.chain = rs.chain.then(async () => {
      if (!rs.sink) throw new Error('no open file for incoming data')
      await rs.sink.write(data)
      if (rs.transfer.seq !== seq) return // written after a resume: the sender's window was reset
      rs.unacked += data.length
      if (rs.unacked >= this.ackEvery) {
        const n = rs.unacked
        rs.unacked = 0
        void this.peer.sendControl({ t: 'ack', id: rs.transfer.id, seq, bytes: n }).catch(() => {})
      }
    })
    rs.chain.catch((err) => this.failReceive(rs, (err as Error).message))
    rs.received[fileIndex] = arrived + data.length
    const t = rs.transfer
    t.bytesDone += data.length
    const elapsed = (Date.now() - t.startedAt) / 1000
    if (elapsed > 0) t.speed = rs.received.reduce((a, b) => a + b, 0) / Math.max(elapsed, 1) // conservative
    if (data.length === 0 || t.bytesDone % (CHUNK_DATA * 8) < data.length) this.emit('update', t)
  }

  private releaseFlow(id: string) {
    const fc = this.flow.get(id)
    this.flow.delete(id)
    fc?.wake?.()
  }

  private receiveFor(id: string): ReceiveState | undefined {
    const t = this.transfers.get(id)
    return t ? this.receives.get(t.seq) : undefined
  }

  private failReceive(rs: ReceiveState, reason: string) {
    if (rs.transfer.status !== 'active' && rs.transfer.status !== 'paused') return
    this.receives.delete(rs.transfer.seq)
    this.pausedRecv.delete(rs.transfer.id)
    if (!this.closed) void this.peer.sendControl({ t: 'cancel', id: rs.transfer.id, reason: 'receiver error' }).catch(() => {})
    void rs.chain.then(() => rs.sink?.abort()).catch(() => {})
    this.finish(rs.transfer, 'error', reason)
  }

  private finish(t: Transfer, status: TransferStatus, error?: string) {
    if (t.status === status) return
    t.status = status
    t.error = error
    t.finishedAt = Date.now()
    this.emit('update', t)
  }

  /** Connection dropped: freeze active transfers so a new connection can resume them. */
  private pauseAll() {
    this.closed = true
    const entries: PausedEntry[] = []
    for (const t of this.transfers.values()) {
      if (t.status === 'pending') {
        this.accepts.get(t.id)?.resolve(false)
        this.finish(t, 'error', 'connection closed')
      } else if (t.status === 'active' || t.status === 'paused') {
        t.status = 'paused'
        t.speed = 0
        this.emit('update', t)
        if (t.direction === 'send') entries.push({ transfer: t, files: this.sendFilesById.get(t.id) })
        else {
          const rs = this.receives.get(t.seq) ?? this.pausedRecv.get(t.id)
          if (rs) entries.push({ transfer: t, recv: rs })
        }
      }
    }
    for (const w of this.resumeWaiters.values()) w.resolve(undefined)
    for (const id of [...this.flow.keys()]) this.releaseFlow(id)
    for (const r of this.receipts.values()) r.reject(new Error('channel closed'))
    this.receipts.clear()
    this.receives.clear()
    this.pausedRecv.clear()
    if (entries.length) this.emit('paused', entries)
  }
}

/** Re-chunk a File's stream into fixed-size pieces without loading it in memory. */
export async function* chunkFile(file: File | Blob, size = CHUNK_DATA): AsyncGenerator<Uint8Array> {
  const reader = file.stream().getReader()
  let buf: Uint8Array = new Uint8Array(0)
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      let merged: Uint8Array
      if (buf.length === 0) merged = value as Uint8Array
      else {
        merged = new Uint8Array(buf.length + value.length)
        merged.set(buf, 0)
        merged.set(value, buf.length)
      }
      let offset = 0
      while (merged.length - offset >= size) {
        yield merged.subarray(offset, offset + size)
        offset += size
      }
      buf = merged.subarray(offset)
    }
    if (buf.length > 0) yield buf
    if (file.size === 0) yield new Uint8Array(0)
  } finally {
    reader.releaseLock()
  }
}

/** Receives everything in memory, then hands over a Blob. Fallback for browsers without File System Access. */
export class MemorySink implements FileSink {
  private parts: Uint8Array[] = []
  constructor(
    private readonly meta: FileMeta,
    private readonly onDone: (blob: Blob, meta: FileMeta) => void,
  ) {}
  async write(chunk: Uint8Array) {
    this.parts.push(chunk.slice())
  }
  async close() {
    this.onDone(new Blob(this.parts as BlobPart[], { type: this.meta.type || 'application/octet-stream' }), this.meta)
    this.parts = []
  }
  async abort() {
    this.parts = []
  }
}
