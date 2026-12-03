/**
 * Timers that keep their pace while the tab is in the background.
 *
 * Browsers slow down a hidden tab's timers; Chrome's "intensive throttling" lets them fire only once a minute
 * after a tab has been hidden for five minutes. Narad's keep-alive ping (every 10 s, server cut-off 25 s) would
 * then miss, and the device would drop out of every list while its tab is merely in the background. Timers in a
 * dedicated worker are not throttled that way, so the tick comes from a tiny worker and only the (cheap) callback
 * runs on the page.
 *
 * Falls back to a plain setInterval where a worker cannot be made: tests, Node, an extension page whose policy
 * forbids blob: workers (its offscreen document is not throttled like a tab anyway).
 */

const TICKER_SOURCE = 'let t;onmessage=(e)=>{clearInterval(t);if(e.data>0)t=setInterval(()=>postMessage(0),e.data)}'

export function backgroundInterval(fn: () => void, ms: number): () => void {
  const worker = makeTicker()
  if (!worker) {
    const id = setInterval(fn, ms)
    return () => clearInterval(id)
  }
  worker.onmessage = () => fn()
  worker.postMessage(ms)
  return () => {
    worker.onmessage = null
    worker.postMessage(0)
    worker.terminate()
  }
}

let blobUrl: string | undefined

function makeTicker(): Worker | undefined {
  try {
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL?.createObjectURL !== 'function') return undefined
    // Only web pages: an extension page's default policy blocks blob: workers (the failure would be silent).
    if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) return undefined
    blobUrl ??= URL.createObjectURL(new Blob([TICKER_SOURCE], { type: 'text/javascript' }))
    return new Worker(blobUrl)
  } catch {
    return undefined
  }
}
