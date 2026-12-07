/**
 * Keep a transfer going when the phone puts the app in the background.
 *
 * Mobile browsers freeze a page soon after it is hidden (another app opened, screen off), which stops WebRTC and the
 * transfer with it. A page that is playing media is the exception: Chrome on Android keeps it running and shows a
 * media notification, and iOS keeps playing audio started while the page was in front. So, only while a transfer is
 * moving and only on phones, Narad plays an inaudible looping sound and puts the progress in that notification
 * ("Narad · Sending 45%"). It stops the moment nothing is moving; pausing it from the notification turns it off.
 *
 * It cannot outlast the OS: a phone that kills the browser, or iOS under memory pressure, still stops the page. The
 * transfer then resumes from the same byte when Narad is opened again.
 */

export interface Progress {
  direction: 'send' | 'receive'
  /** 0..100 over every active transfer */
  pct: number
}

const isPhone = () => /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** A few seconds of near-silence (±1 LSB noise): "playing audio" to the OS, inaudible to people. */
function silentWav(seconds = 3, rate = 8000): Blob {
  const n = seconds * rate
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const s = (o: number, x: string) => [...x].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVE'); s(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, (i % 2 ? 1 : -1), true)
  return new Blob([buf], { type: 'audio/wav' })
}

export function backgroundKeepAlive(opts: {
  /** Current progress of everything moving, or undefined when nothing is. */
  progress: () => Progress | undefined
  /** Call `fn` whenever transfers change. */
  subscribe: (fn: () => void) => void
  labels: () => { sending: string; receiving: string; hint: string }
  icon: string
}) {
  if (!isPhone() || typeof Audio === 'undefined') return
  let audio: HTMLAudioElement | undefined
  let url: string | undefined
  let declined = false // the person paused it from the notification: leave it off until the next transfer
  let lastTitle = ''
  const ms = 'mediaSession' in navigator ? navigator.mediaSession : undefined

  const stop = () => {
    if (!audio) return
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    audio = undefined
    if (url) URL.revokeObjectURL(url)
    url = undefined
    lastTitle = ''
    if (ms) {
      ms.metadata = null
      ms.playbackState = 'none'
    }
  }

  const start = () => {
    // Needs a tap on this page first (browsers refuse sound otherwise); the tap that started the transfer counts.
    const activated = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true
    if (audio || declined || !activated) return
    url = URL.createObjectURL(silentWav())
    audio = new Audio(url)
    audio.loop = true
    audio.setAttribute('playsinline', '')
    audio.play().catch(() => stop())
    if (ms) {
      ms.playbackState = 'playing'
      try {
        ms.setActionHandler('pause', () => {
          declined = true
          stop()
        })
        ms.setActionHandler('stop', () => {
          declined = true
          stop()
        })
        ms.setActionHandler('play', () => void audio?.play())
      } catch {
        /* an action this browser does not know */
      }
    }
  }

  const label = (p: Progress) => {
    const l = opts.labels()
    const title = `${p.direction === 'send' ? l.sending : l.receiving} ${p.pct}%`
    if (!ms || title === lastTitle) return
    lastTitle = title
    ms.metadata = new MediaMetadata({ title, artist: 'Narad', album: l.hint, artwork: [{ src: opts.icon, sizes: '192x192', type: 'image/png' }] })
  }

  let last = 0
  opts.subscribe(() => {
    const p = opts.progress()
    if (!p) {
      declined = false
      return stop()
    }
    start()
    if (audio && Date.now() - last > 1000) {
      last = Date.now()
      label(p)
    }
  })
}
