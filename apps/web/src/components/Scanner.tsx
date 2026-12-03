import { useEffect, useRef, useState } from 'react'

/** The parts of the Barcode Detection API we use (Chrome on Android, macOS and ChromeOS; not Safari or Firefox). */
interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>
}
declare global {
  interface Window {
    BarcodeDetector?: { new (opts: { formats: string[] }): Detector; getSupportedFormats?(): Promise<string[]> }
  }
}

async function nativeDetector(): Promise<Detector | undefined> {
  const BD = window.BarcodeDetector
  if (!BD) return undefined
  try {
    const formats = (await BD.getSupportedFormats?.()) ?? ['qr_code']
    return formats.includes('qr_code') ? new BD({ formats: ['qr_code'] }) : undefined
  } catch {
    return undefined
  }
}

/**
 * Live camera view that reads the first QR code it sees and hands its text to `onResult`.
 * The browser's own detector when there is one; otherwise jsQR (loaded only when needed) on frames drawn to a canvas.
 * Nothing leaves the device: frames are read locally and the camera stops as soon as a code is found or this closes.
 */
export function QrScanner({ onResult, onError }: { onResult: (text: string) => void; onError: (kind: 'camera' | 'unsupported') => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [ready, setReady] = useState(false)
  const done = useRef(false)

  useEffect(() => {
    let stream: MediaStream | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    const stop = () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return onError('camera')
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      } catch {
        return onError('camera')
      }
      if (stopped) return stop()
      const v = video.current!
      v.srcObject = stream
      await v.play().catch(() => {})
      setReady(true)
      const native = await nativeDetector()
      let jsqr: typeof import('jsqr').default | undefined
      if (!native) {
        try {
          jsqr = (await import('jsqr')).default
        } catch {
          stop()
          return onError('unsupported')
        }
      }
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      const tick = async () => {
        if (stopped || done.current) return
        try {
          if (v.readyState >= 2 && v.videoWidth) {
            let text: string | undefined
            if (native) text = (await native.detect(v))[0]?.rawValue
            else if (jsqr && ctx) {
              // a smaller copy is plenty for a QR code and much faster to scan
              const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight))
              canvas.width = Math.round(v.videoWidth * scale)
              canvas.height = Math.round(v.videoHeight * scale)
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
              text = jsqr(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })?.data
            }
            if (text) {
              done.current = true
              stop()
              navigator.vibrate?.(40)
              return onResult(text)
            }
          }
        } catch {
          /* a frame that could not be read: try the next one */
        }
        timer = setTimeout(() => void tick(), 120)
      }
      void tick()
    })()
    return stop
  }, [onResult, onError])

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[300px] overflow-hidden rounded-2xl bg-black" data-testid="qr-scanner">
      <video ref={video} className="h-full w-full object-cover" playsInline muted />
      {/* aiming frame */}
      <div className="pointer-events-none absolute inset-[14%] rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgb(0_0_0/0.35)]" />
      {!ready && <div className="absolute inset-0 grid place-items-center text-sm text-ash">…</div>}
    </div>
  )
}
