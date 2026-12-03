/**
 * Disk-backed receiving for browsers without the File System Access pickers (Safari, Firefox, most phones).
 *
 * Without this, a received file is assembled in memory before it can be downloaded, and a phone tab dies
 * somewhere between a few hundred MB and a couple of GB. Here every chunk is appended to a file in the
 * Origin Private File System by a worker, so memory use stays flat. When the file is complete the page
 * gets a disk-backed File and saves it through a normal download.
 */
import type { FileMeta, FileSink, SinkFactory, Transfer } from '@narad/core'

const DIR = 'narad-incoming'
/** Below this, keeping the file in memory is simpler and just as safe. */
export const OPFS_MIN_BYTES = 32 * 1024 * 1024
/** `?opfs=1` forces the disk-backed path for any size (support + tests). */
export const forceOpfs = typeof location !== 'undefined' && new URLSearchParams(location.search).get('opfs') === '1'
export const hasOpfs = typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function' && typeof Worker !== 'undefined'

let worker: Worker | undefined
let seq = 0
const waiting = new Map<number, { resolve: () => void; reject: (e: Error) => void }>()

function boot(): Worker {
  const w = new Worker(new URL('./opfs.worker.ts', import.meta.url), { type: 'module' })
  w.onmessage = (ev: MessageEvent<{ id: number; error?: string }>) => {
    const p = waiting.get(ev.data.id)
    if (!p) return
    waiting.delete(ev.data.id)
    if (ev.data.error) p.reject(new Error(ev.data.error))
    else p.resolve()
  }
  w.onerror = (ev) => {
    for (const p of waiting.values()) p.reject(new Error(ev.message || 'storage worker failed'))
    waiting.clear()
    worker = undefined
  }
  return w
}

function call(msg: { op: string; key: string; buf?: ArrayBuffer }, transfer: Transferable[] = []): Promise<void> {
  worker ??= boot()
  const id = ++seq
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker!.postMessage({ ...msg, id }, transfer)
  })
}

/** Can this browser hold `bytes` more in its private file system right now? */
export async function opfsHasRoom(bytes: number): Promise<boolean> {
  if (!hasOpfs) return false
  try {
    await navigator.storage.getDirectory()
    const { quota = 0, usage = 0 } = await navigator.storage.estimate()
    return quota - usage > bytes * 1.02 + 8 * 1024 * 1024
  } catch {
    return false
  }
}

/** One sink per incoming file; `onFile` receives a disk-backed File once it is complete. */
export function opfsSinks(onFile: (file: Blob, meta: FileMeta, transfer: Transfer) => void): SinkFactory {
  return async (meta, transfer): Promise<FileSink> => {
    const key = `${transfer.id}-${meta.index}-${Date.now().toString(36)}`
    await call({ op: 'open', key })
    let open = true
    return {
      async write(chunk) {
        // The worker takes ownership of the buffer; awaiting its answer is what applies back-pressure.
        const buf = chunk.slice().buffer as ArrayBuffer
        await call({ op: 'write', key, buf }, [buf])
      },
      async close() {
        open = false
        await call({ op: 'close', key })
        const root = await navigator.storage.getDirectory()
        const dir = await root.getDirectoryHandle(DIR)
        onFile(await (await dir.getFileHandle(key)).getFile(), meta, transfer)
      },
      async abort() {
        if (!open) return
        open = false
        await call({ op: 'abort', key }).catch(() => {})
      },
    }
  }
}

/**
 * Remove finished temp files. They cannot be deleted right after the download is triggered (the browser
 * may still be copying them), so anything older than `maxAgeMs` is cleared at start-up and periodically.
 */
export async function sweepOpfs(maxAgeMs = 60 * 60_000): Promise<number> {
  if (!hasOpfs) return 0
  let removed = 0
  try {
    const root = await navigator.storage.getDirectory()
    const dir = await root.getDirectoryHandle(DIR, { create: true })
    const entries = (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()
    for await (const [name, handle] of entries) {
      if (handle.kind !== 'file') continue
      try {
        const file = await (handle as FileSystemFileHandle).getFile()
        if (Date.now() - file.lastModified > maxAgeMs) {
          await dir.removeEntry(name)
          removed++
        }
      } catch {
        /* in use by another tab */
      }
    }
  } catch {
    /* storage unavailable (private mode, blocked) */
  }
  return removed
}
