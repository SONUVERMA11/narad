import { describe, expect, it } from 'vitest'
import { Emitter } from '../src/emitter'
import type { PeerConnection } from '../src/peer'
import type { ControlMsg, FileMeta } from '../src/protocol'
import { MemorySink, TransferManager, type IncomingDecision, type Transfer } from '../src/transfer'

/** In-memory stand-in for a PeerConnection pair (as in resume.test.ts). */
class FakeConn extends Emitter<{ control: [ControlMsg]; chunk: [Uint8Array]; closed: [] }> {
  other!: FakeConn
  sent: ControlMsg[] = []
  async sendControl(msg: ControlMsg) {
    this.sent.push(msg)
    const o = this.other
    setTimeout(() => o.emit('control', msg), 0)
  }
  async sendChunk(plain: Uint8Array) {
    const copy = plain.slice()
    const o = this.other
    setTimeout(() => o.emit('chunk', copy), 0)
  }
  async waitForDrain() {}
}
function link() {
  const a = new FakeConn()
  const b = new FakeConn()
  a.other = b
  b.other = a
  return [a as unknown as PeerConnection & FakeConn, b as unknown as PeerConnection & FakeConn] as const
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const until = <T>(em: { once: (ev: any, fn: (...a: any[]) => void) => unknown }, ev: string) => new Promise<T>((r) => em.once(ev, (...x: unknown[]) => r(x as T)))
const waitFor = async (cond: () => boolean, ms = 2000) => {
  const t0 = Date.now()
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 5))
  }
}

function pair() {
  const [a, b] = link()
  const sender = new TransferManager(a, 'b:1')
  const receiver = new TransferManager(b, 'a:1')
  const sinks = (meta: FileMeta) => new MemorySink(meta, () => {})
  return { a, b, sender, receiver, sinks }
}

describe('share modes: live and view-once', () => {
  it('a live offer carries its options and marks the text item', async () => {
    const { sender, receiver } = pair()
    const incoming = until<[Transfer, IncomingDecision]>(receiver, 'incoming')
    sender.sendFiles([new File(['hello'], 'Text.txt', { type: 'text/plain' }), new File(['xyz'], 'a.png')], undefined, { share: { mode: 'live', allowDownload: false }, text: [true, false] })
    const [t, decision] = await incoming
    expect(t.opts).toEqual({ mode: 'live', allowDownload: false })
    expect(t.files[0]!.kind).toBe('text')
    expect(t.files[1]!.kind).toBeUndefined()
    decision.reject()
  })

  it('an ordinary download carries no options', async () => {
    const { sender, receiver } = pair()
    const incoming = until<[Transfer, IncomingDecision]>(receiver, 'incoming')
    sender.sendFiles([new File(['x'], 'a.bin')], undefined, { share: { mode: 'download' } })
    const [t, decision] = await incoming
    expect(t.opts).toBeUndefined()
    decision.reject()
  })

  it('revoking a finished live share tells the receiver to delete it', async () => {
    const { sender, receiver, sinks } = pair()
    receiver.on('incoming', (_t, d) => d.accept(async (meta) => sinks(meta)))
    const st = sender.sendFiles([new File(['live bytes'], 'a.txt')], undefined, { share: { mode: 'live' } })
    await waitFor(() => st.status === 'done')
    const rt = receiver.transfers.get(st.id)!
    expect(rt.status).toBe('done')
    expect(rt.revoked).toBeFalsy()
    sender.revoke(st.id)
    await waitFor(() => rt.revoked === true)
    expect(st.revoked).toBe(true)
    expect(rt.status).toBe('done') // what arrived stays "done"; the app deletes its copy
  })

  it('revoking mid-transfer stops it on both sides', async () => {
    const { sender, receiver } = pair()
    // the receiver never accepts: the offer stays pending until the share is taken back
    const incoming = until<[Transfer, IncomingDecision]>(receiver, 'incoming')
    const st = sender.sendFiles([new File([new Uint8Array(200_000)], 'big.bin')], undefined, { share: { mode: 'live' } })
    const [rt] = await incoming
    sender.revoke(st.id)
    await waitFor(() => rt.revoked === true)
    expect(st.status).toBe('cancelled')
    await waitFor(() => rt.status === 'cancelled')
  })

  it('a receiver ignores revoke for an ordinary transfer', async () => {
    const { sender, receiver, sinks, a } = pair()
    receiver.on('incoming', (_t, d) => d.accept(async (meta) => sinks(meta)))
    const st = sender.sendFiles([new File(['keep me'], 'a.txt')])
    await waitFor(() => st.status === 'done')
    void a.sendControl({ t: 'revoke', id: st.id }) // a forged or buggy revoke
    await new Promise((r) => setTimeout(r, 30))
    expect(receiver.transfers.get(st.id)!.revoked).toBeFalsy()
  })

  it('opening a view-once item tells the sender which file was seen', async () => {
    const { sender, receiver, sinks } = pair()
    receiver.on('incoming', (_t, d) => d.accept(async (meta) => sinks(meta)))
    const st = sender.sendFiles([new File(['one look'], 'Text.txt'), new File(['pic'], 'b.png')], undefined, { share: { mode: 'once' }, text: [true, false] })
    await waitFor(() => st.status === 'done')
    receiver.markViewed(st.id, 1)
    await waitFor(() => (st.viewed ?? []).includes(1))
    expect(st.viewed).toEqual([1])
    expect(receiver.transfers.get(st.id)!.viewed).toEqual([1])
  })
})
