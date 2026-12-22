/**
 * Keep Narad working while the phone has it in the background.
 *
 * Mobile browsers freeze a page soon after it is hidden (another app opened, screen off), which stops WebRTC, the
 * signaling socket and every transfer with it. Narad stacks several independent guards, so when one is refused
 * another still holds, and it only holds them while something needs them: a transfer moving or waiting to resume,
 * or a share / pairing code that the other person has not typed yet (the moment you switch to WhatsApp to send it).
 *
 *  1. Media playback (phones). A page playing media is kept running: Chrome on Android gives it a media notification
 *     and a foreground service, iOS keeps playing audio started from a tap. Narad loops an inaudible sound and shows
 *     the state in that notification ("Narad · Sending 45%"). Android only does this for media of 5 s or more, so the
 *     loop is 10 s long. iOS only allows sound started inside a tap, so the player is unlocked on the first tap on
 *     the page and reused from then on. If another app takes the audio (a call, a video), it is restarted.
 *  2. Web Audio, as a second sound source if the media element is refused.
 *  3. A Web Lock held while busy: Chrome does not freeze pages that hold one.
 *  4. If none of that could start (and the page is hidden while busy), the person is told to come back, and the
 *     transfer resumes from the same byte when they do (see the core's resume).
 *
 * Pausing the notification turns guards 1-2 off until the next transfer. Nothing here outlasts the OS killing the
 * browser; resume covers that.
 */

export type Activity =
  | { kind: 'send' | 'receive'; pct: number }
  /** a transfer is paused (connection dropped) or waiting for the other side to accept */
  | { kind: 'waiting' }
  /** a share or pairing code is open and waiting for the other device */
  | { kind: 'code'; code: string }

export interface Labels {
  sending: string
  receiving: string
  waiting: string
  code: (code: string) => string
  hint: string
}

export const isPhone = () => /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** Ten seconds of near-silence (tiny noise, about -78 dB): "playing audio" to the OS, inaudible to people. */
export function silentWav(seconds = 10, rate = 8000): Blob {
  const n = seconds * rate
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const s = (o: number, x: string) => [...x].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVE'); s(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true)
  let seed = 7
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    v.setInt16(44 + i * 2, (seed % 9) - 4, true)
  }
  return new Blob([buf], { type: 'audio/wav' })
}

export interface KeepAlive {
  /** Which guards are holding right now (for the UI and tests). */
  guards: () => { media: boolean; webAudio: boolean; lock: boolean }
  /** The looping player, once made (tests). */
  element: () => HTMLAudioElement | undefined
}

export function backgroundKeepAlive(opts: {
  activity: () => Activity | undefined
  /** Call `fn` whenever something that changes `activity` changes. */
  subscribe: (fn: () => void) => void
  labels: () => Labels
  icon: string
  /** The page was hidden while busy and no sound guard could start: tell the person to come back. */
  onUnprotected?: () => void
  /** For tests: act as a phone. */
  forcePhone?: boolean
}): KeepAlive {
  const phone = opts.forcePhone || isPhone()
  const ms = typeof navigator !== 'undefined' && 'mediaSession' in navigator ? navigator.mediaSession : undefined
  let wanted = false // something needs the page awake
  let declined = false // the person paused it from the notification: off until the next activity
  let lastTitle = ''

  // ---- guard 3: Web Lock (every platform) ----
  let releaseLock: (() => void) | undefined
  let locking = false
  const holdLock = () => {
    if (releaseLock || locking || !navigator.locks?.request) return
    locking = true
    void navigator.locks
      .request('narad-busy', { mode: 'shared' }, () =>
        new Promise<void>((res) => {
          locking = false
          if (!wanted) return res() // finished while the lock was being granted
          releaseLock = res
        }),
      )
      .catch(() => {
        locking = false
        releaseLock = undefined
      })
  }
  const dropLock = () => {
    releaseLock?.()
    releaseLock = undefined
  }

  // ---- guard 1: media element (phones) ----
  let audio: HTMLAudioElement | undefined
  let pausingOnPurpose = false
  let retry: ReturnType<typeof setTimeout> | undefined
  let retries = 0
  const player = () => {
    if (audio) return audio
    audio = new Audio(URL.createObjectURL(silentWav()))
    audio.loop = true
    audio.preload = 'auto'
    audio.setAttribute('playsinline', '')
    audio.setAttribute('aria-hidden', 'true')
    // Something else paused it (a call, another app's audio, the OS): play again while it is still needed.
    audio.addEventListener('pause', () => {
      if (pausingOnPurpose || !wanted || declined) return
      clearTimeout(retry)
      if (retries++ < 20) retry = setTimeout(() => void playMedia(), Math.min(1000 * retries, 10_000))
    })
    audio.addEventListener('playing', () => (retries = 0))
    return audio
  }
  const mediaPlaying = () => !!audio && !audio.paused
  const playMedia = async (): Promise<boolean> => {
    const a = player()
    a.muted = false
    try {
      await a.play()
      return true
    } catch {
      return false
    }
  }
  const pauseMedia = () => {
    clearTimeout(retry)
    if (!audio || audio.paused) return
    pausingOnPurpose = true
    audio.pause()
    pausingOnPurpose = false
  }

  // ---- guard 2: Web Audio, if the element is refused ----
  let ctx: AudioContext | undefined
  let osc: OscillatorNode | undefined
  const audioContext = () => {
    if (ctx) return ctx
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return undefined
    ctx = new AC()
    return ctx
  }
  const startWebAudio = async () => {
    const c = audioContext()
    if (!c || osc) return
    try {
      await c.resume()
      const gain = c.createGain()
      gain.gain.value = 0.0002
      osc = c.createOscillator()
      osc.frequency.value = 40
      osc.connect(gain).connect(c.destination)
      osc.start()
    } catch {
      osc = undefined
    }
  }
  const stopWebAudio = () => {
    try {
      osc?.stop()
    } catch {
      /* already stopped */
    }
    osc = undefined
    void ctx?.suspend().catch(() => {})
  }
  const webAudioRunning = () => !!osc && ctx?.state === 'running'

  // iOS (and some Androids) only allow sound started inside a tap: unlock both players on the first one.
  if (phone) {
    const unlock = () => {
      const a = player()
      if (!wanted) {
        a.muted = true
        void a
          .play()
          .then(() => {
            if (!wanted) pauseMedia()
            a.muted = false
          })
          .catch(() => (a.muted = false))
      }
      void audioContext()
        ?.resume()
        .then(() => {
          if (!wanted) void ctx?.suspend()
        })
        .catch(() => {})
    }
    for (const ev of ['pointerdown', 'touchend', 'keydown'] as const) window.addEventListener(ev, unlock, { capture: true, once: true, passive: true })
  }

  const setActions = () => {
    if (!ms) return
    const off = () => {
      declined = true
      stopSound()
    }
    for (const [action, fn] of [['pause', off], ['stop', off], ['play', () => void playMedia()]] as const) {
      try {
        ms.setActionHandler(action, fn)
      } catch {
        /* an action this browser does not know */
      }
    }
  }

  const startSound = async () => {
    if (!phone || declined) return
    // Needs a tap on this page at some point (browsers refuse sound otherwise); the tap that started the transfer counts.
    const activated = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true
    if (!activated) return
    if (!mediaPlaying()) {
      const ok = await playMedia()
      if (!ok) await startWebAudio()
      else stopWebAudio()
    }
    if (ms) {
      ms.playbackState = 'playing'
      setActions()
    }
  }
  const stopSound = () => {
    pauseMedia()
    stopWebAudio()
    lastTitle = ''
    if (ms) {
      ms.metadata = null
      ms.playbackState = 'none'
    }
  }

  const label = (a: Activity) => {
    if (!ms || !mediaPlaying()) return
    const l = opts.labels()
    const title = a.kind === 'send' ? `${l.sending} ${a.pct}%` : a.kind === 'receive' ? `${l.receiving} ${a.pct}%` : a.kind === 'code' ? l.code(a.code) : l.waiting
    if (title === lastTitle) return
    lastTitle = title
    try {
      ms.metadata = new MediaMetadata({ title, artist: 'Narad', album: l.hint, artwork: [{ src: opts.icon, sizes: '192x192', type: 'image/png' }] })
    } catch {
      /* no MediaMetadata */
    }
  }

  let lastLabel = 0
  let labelTimer: ReturnType<typeof setTimeout> | undefined
  const update = () => {
    const a = opts.activity()
    if (!a) {
      wanted = false
      declined = false
      dropLock()
      stopSound()
      return
    }
    const fresh = !wanted
    wanted = true
    holdLock()
    void startSound().then(() => {
      // at most one notification update a second; the last one always lands
      clearTimeout(labelTimer)
      const wait = Math.max(0, 1000 - (Date.now() - lastLabel))
      labelTimer = setTimeout(() => {
        lastLabel = Date.now()
        const now = opts.activity()
        if (now) label(now)
      }, fresh ? 0 : wait)
    })
  }

  opts.subscribe(update)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      retries = 0
      if (wanted) update() // something stopped the sound while away: start it again
      return
    }
    if (wanted && phone && !declined && !mediaPlaying() && !webAudioRunning()) opts.onUnprotected?.()
  })
  update()

  return { guards: () => ({ media: mediaPlaying(), webAudio: webAudioRunning(), lock: !!releaseLock }), element: () => audio }
}
