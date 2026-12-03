/// <reference lib="webworker" />
/**
 * Appends incoming chunks to files in the Origin Private File System.
 * Lives in a worker because synchronous access handles (the one OPFS write API that Chrome, Firefox
 * and Safari all ship) only exist here. One message at a time; every message is answered so the page
 * can apply back-pressure.
 */
declare let self: DedicatedWorkerGlobalScope
export {}

const DIR = 'narad-incoming'
type Msg = { id: number; op: 'open' | 'write' | 'close' | 'abort'; key: string; buf?: ArrayBuffer }
interface OpenFile {
  handle: FileSystemSyncAccessHandle
  pos: number
}

const files = new Map<string, OpenFile>()
const dir = navigator.storage.getDirectory().then((root) => root.getDirectoryHandle(DIR, { create: true }))
let queue: Promise<void> = Promise.resolve()

async function handle(msg: Msg) {
  switch (msg.op) {
    case 'open': {
      const fh = await (await dir).getFileHandle(msg.key, { create: true })
      const h = await fh.createSyncAccessHandle()
      await h.truncate(0)
      files.set(msg.key, { handle: h, pos: 0 })
      return
    }
    case 'write': {
      const f = files.get(msg.key)
      if (!f) throw new Error('file is not open')
      const view = new Uint8Array(msg.buf!)
      let off = 0
      while (off < view.length) {
        const n = f.handle.write(view.subarray(off), { at: f.pos + off })
        if (!n) throw new Error('browser storage is full')
        off += n
      }
      f.pos += view.length
      return
    }
    case 'close': {
      const f = files.get(msg.key)
      if (!f) return
      files.delete(msg.key)
      await f.handle.flush()
      await f.handle.close()
      return
    }
    case 'abort': {
      const f = files.get(msg.key)
      files.delete(msg.key)
      try {
        await f?.handle.close()
      } catch {
        /* already closed */
      }
      await (await dir).removeEntry(msg.key).catch(() => {})
      return
    }
  }
}

self.onmessage = (ev: MessageEvent<Msg>) => {
  const msg = ev.data
  queue = queue.then(async () => {
    try {
      await handle(msg)
      self.postMessage({ id: msg.id })
    } catch (err) {
      self.postMessage({ id: msg.id, error: (err as Error)?.message || String(err) })
    }
  })
}
