import { describe, expect, it } from 'vitest'
import { Emitter } from '../src/emitter'
import type { PeerConnection } from '../src/peer'
import { CHUNK_DATA, type ControlMsg, type FileMeta } from '../src/protocol'
import { MemorySink, TransferManager, type FileSink, type PausedEntry, type Transfer } from '../src/transfer'

type Tamper = (index: number, deliver: () => void) => void

/** In-memory PeerConnection pair. `tamper` can delay, drop or reorder chunk deliveries; `sendDelay` makes chunks trickle. */
class FakeConn extends Emitter<{ control: [ControlMsg]; chunk: [Uint8Array]; closed: [] }> {
  other!: FakeConn
  alive = true
  chunksSent = 0
  plainBytesSent = 0
  constructor(private readonly cfg: { dropAfterChunks?: number; tamper?: Tamper; sendDelay?: number } = {}) {
    super()
  }
  async sendControl(msg: ControlMsg) {
    if (!this.alive) throw new Error('channel closed')
    const o = this.other
    setTimeout(() => o.emit('control', msg), 0)
  }
  async sendChunk(plain: Uint8Array) {
    if (!this.alive) throw new Error('channel closed')
    if (this.cfg.sendDelay) await new Promise((r) => setTimeout(r, this.cfg.sendDelay))
    const index = this.chunksSent++
    if (index >= (this.cfg.dropAfterChunks ?? Infinity)) {
      this.drop()
      throw new Error('channel closed')
    }
    this.plainBytesSent += plain.length - 8
    const copy = plain.slice()
    const o = this.other
    const deliver = () => setTimeout(() => o.emit('chunk', copy), 0)
    if (this.cfg.tamper) this.cfg.tamper(index, deliver)
    else deliver()
  }
  async waitForDrain() {}
  drop() {
    if (!this.alive) return
    this.alive = false
    this.other.alive = false
    setTimeout(() => {
      this.emit('closed')
      this.other.emit('closed')
    }, 0)
  }
}
function link(opts?: ConstructorParameters<typeof FakeConn>[0]) {
  const a = new FakeConn(opts)
  const b = new FakeConn()
  a.other = b
  b.other = a
  return [a as unknown as PeerConnection & FakeConn, b as unknown as PeerConnection & FakeConn] as const
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const until = <T>(em: { once: (ev: any, fn: (...a: any[]) => void) => unknown }, ev: string) => new Promise<T>((r) => em.once(ev, (x: T) => r(x)))
const settled = (m: TransferManager, t: Transfer) =>
  new Promise<void>((resolve) => {
    const check = () => ['done', 'error', 'cancelled', 'rejected'].includes(t.status) && resolve()
    m.on('update', check)
    check()
  })
function randomFile(size: number, name: string) {
  const data = new Uint8Array(size)
  for (let i = 0; i < size; i += 65536) crypto.getRandomValues(data.subarray(i, Math.min(size, i + 65536)))
  return { file: new File([data], name), data }
}

describe('receiver-driven flow control', () => {
  it('never lets the sender run more than the window ahead of a slow sink', async () => {
    const { file, data } = randomFile(3_000_000, 'big.bin')
    const [a, b] = link()
    const tuning = { flowWindow: 512 * 1024, ackEvery: 128 * 1024 }
    const sender = new TransferManager(a, 'b:1', tuning)
    const receiver = new TransferManager(b, 'a:1', tuning)
    let written = 0
    let maxGap = 0
    const parts: Uint8Array[] = []
    const slow: FileSink = {
      async write(chunk) {
        await new Promise((r) => setTimeout(r, 2)) // storage slower than the network
        parts.push(chunk.slice())
        written += chunk.length
      },
      async close() {},
      async abort() {},
    }
    receiver.on('incoming', (_t, d) => d.accept(async () => slow))
    sender.on('update', () => (maxGap = Math.max(maxGap, a.plainBytesSent - written)))
    const done = until(sender, 'complete') // fires only after the receiver's receipt
    const t = sender.sendFiles([file])
    await done
    expect(t.status).toBe('done')
    expect(written).toBe(data.length)
    const got = new Uint8Array(written)
    let off = 0
    for (const p of parts) {
      got.set(p, off)
      off += p.length
    }
    expect(got).toEqual(data)
    // window + one chunk in hand + one ack interval of slack; without flow control the gap is the whole file
    expect(maxGap).toBeLessThanOrEqual(tuning.flowWindow + CHUNK_DATA + tuning.ackEvery)
    expect(maxGap).toBeGreaterThan(0)
  })
})

describe('integrity checks on the receiving side', () => {
  const run = async (tamper: Tamper, size = 400_000) => {
    const { file } = randomFile(size, 'x.bin')
    const [a, b] = link({ tamper })
    const sender = new TransferManager(a, 'b:1')
    const receiver = new TransferManager(b, 'a:1')
    let blob: Blob | undefined
    let rt: Transfer | undefined
    receiver.on('incoming', (t, d) => {
      rt = t
      d.accept(async (meta) => new MemorySink(meta, (x) => (blob = x)))
    })
    const t = sender.sendFiles([file])
    await settled(sender, t)
    await settled(receiver, rt!)
    return { t, rt: rt!, blob }
  }

  it('rejects chunks that arrive out of order instead of writing a scrambled file', async () => {
    let held: (() => void) | undefined
    const { t, rt, blob } = await run((index, deliver) => {
      if (index === 2) held = deliver // chunk 2 is overtaken by chunk 3
      else if (index === 3) {
        deliver()
        held?.()
      } else deliver()
    })
    expect(rt.status).toBe('error')
    expect(rt.error).toMatch(/out of order/)
    expect(t.status).toBe('error') // the sender is told the other device could not save it
    expect(blob).toBeUndefined()
  })

  it('rejects a transfer with a missing chunk in the middle', async () => {
    const { rt, blob } = await run((index, deliver) => {
      if (index !== 1) deliver()
    })
    expect(rt.status).toBe('error')
    expect(blob).toBeUndefined()
  })

  it('rejects a file whose last chunk never arrived (size check at file end)', async () => {
    const chunks = Math.ceil(400_000 / CHUNK_DATA)
    const { rt, blob } = await run((index, deliver) => {
      if (index !== chunks - 1) deliver()
    })
    expect(rt.status).toBe('error')
    expect(rt.error).toMatch(/incomplete/)
    expect(blob).toBeUndefined()
  })
})

describe('delivery receipts', () => {
  it('sender is not "done" until the receiver confirms, and a lost receipt is recovered on resume', async () => {
    const { file, data } = randomFile(300_000, 'r.bin')
    const [a1, b1] = link()
    const sender1 = new TransferManager(a1, 'b:1')
    const receiver1 = new TransferManager(b1, 'a:1')
    let blob: Blob | undefined
    receiver1.on('incoming', (_t, d) => d.accept(async (meta) => new MemorySink(meta, (x) => (blob = x))))
    // The receiver finishes writing, then the connection dies before its receipt gets through.
    receiver1.on('complete', () => a1.drop())
    const origSend = b1.sendControl.bind(b1)
    b1.sendControl = async (msg: ControlMsg) => (msg.t === 'received' ? undefined : origSend(msg))
    const pausedA = until<PausedEntry[]>(sender1, 'paused')
    const t = sender1.sendFiles([file])
    const ea = await pausedA
    expect(blob).toBeDefined() // receiver has the whole file
    expect(t.status).toBe('paused') // …but the sender does not claim success yet

    const [a2, b2] = link()
    const sender2 = new TransferManager(a2, 'b:2')
    new TransferManager(b2, 'a:2') // fresh manager on the receiving device: no paused state for this id
    const done = until(sender2, 'complete')
    sender2.adopt(ea)
    await done
    expect(t.status).toBe('done')
    expect(a2.plainBytesSent).toBe(0) // nothing was sent again
    expect(new Uint8Array(await blob!.arrayBuffer())).toEqual(data)
  })
})

describe('multi-file resume with a slow file close', () => {
  it('keeps the byte count of the next file exact while the previous one is still closing', async () => {
    const f0 = randomFile(100_000, 'a.bin') // 2 chunks
    const f1 = randomFile(600_000, 'b.bin') // 10 chunks
    const blobs = new Map<number, Uint8Array>()
    class SlowCloseSink implements FileSink {
      private parts: Uint8Array[] = []
      constructor(private readonly meta: FileMeta) {}
      async write(chunk: Uint8Array) {
        this.parts.push(chunk.slice())
      }
      async close() {
        if (this.meta.index === 0) await new Promise((r) => setTimeout(r, 7)) // e.g. flushing to a slow disk
        const out = new Uint8Array(this.parts.reduce((a, p) => a + p.length, 0))
        let off = 0
        for (const p of this.parts) {
          out.set(p, off)
          off += p.length
        }
        blobs.set(this.meta.index, out)
      }
      async abort() {
        this.parts = []
      }
    }
    // chunks trickle 2 ms apart; the connection dies after 6 chunks (2 of file 0, 4 of file 1)
    const [a1, b1] = link({ dropAfterChunks: 6, sendDelay: 2 })
    const sender1 = new TransferManager(a1, 'b:1')
    const receiver1 = new TransferManager(b1, 'a:1')
    receiver1.on('incoming', (_t, d) => d.accept(async (meta) => new SlowCloseSink(meta)))
    const pausedA = until<PausedEntry[]>(sender1, 'paused')
    const pausedB = until<PausedEntry[]>(receiver1, 'paused')
    const t = sender1.sendFiles([f0.file, f1.file])
    const [ea, eb] = await Promise.all([pausedA, pausedB])
    expect(eb[0]!.recv!.received[1]).toBe(4 * CHUNK_DATA) // all four arrived chunks are still counted

    const [a2, b2] = link()
    const sender2 = new TransferManager(a2, 'b:2')
    const receiver2 = new TransferManager(b2, 'a:2')
    const done = until(sender2, 'complete')
    receiver2.adopt(eb)
    sender2.adopt(ea)
    await done
    expect(t.status).toBe('done')
    expect(blobs.get(0)).toEqual(f0.data)
    expect(blobs.get(1)).toEqual(f1.data)
  })
})
