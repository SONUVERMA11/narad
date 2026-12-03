/**
 * "Install Narad as an app": the browser's own install offer where there is one (Chrome / Edge on Android,
 * Windows, macOS, ChromeOS, Linux), step-by-step instructions where there is not (iPhone / iPad, Safari on Mac,
 * Firefox). Imported first thing in main.tsx: browsers fire `beforeinstallprompt` once, early, and it is lost if
 * nobody is listening yet.
 */
import { useSyncExternalStore } from 'react'

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

/** Where we are, as far as installing goes. */
export type InstallPlatform = 'android' | 'ios' | 'mac-safari' | 'firefox' | 'desktop'

let offer: InstallPromptEvent | undefined
let justInstalled = false
const subscribers = new Set<() => void>()
const changed = () => {
  snapshot = compute()
  for (const fn of subscribers) fn()
}

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault() // keep it for our own button instead of the browser's mini bar
  offer = e as InstallPromptEvent
  changed()
})
addEventListener('appinstalled', () => {
  offer = undefined
  justInstalled = true
  changed()
})

export function detectPlatform(ua = navigator.userAgent, touch = navigator.maxTouchPoints): InstallPlatform {
  // iPadOS reports itself as a Mac; a touch screen gives it away.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  if (/Firefox\//.test(ua)) return 'firefox'
  if (/Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua)) return 'mac-safari'
  return 'desktop'
}

/** Running as the installed app (its own window / home-screen app), not in a browser tab. */
export function runningInstalled(): boolean {
  return (
    matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: window-controls-overlay)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export interface InstallState {
  platform: InstallPlatform
  /** Running as the installed app, or installed during this visit. */
  installed: boolean
  /** The browser offered installation: one tap on our button shows its dialog. */
  canPrompt: boolean
}

function compute(): InstallState {
  return { platform: detectPlatform(), installed: justInstalled || runningInstalled(), canPrompt: !!offer }
}
let snapshot = compute()

/** Show the browser's install dialog. Must run from a tap or click. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const e = offer
  if (!e) return 'unavailable'
  offer = undefined // an offer can be used once
  await e.prompt()
  const { outcome } = await e.userChoice
  changed()
  return outcome
}

export function useInstall(): InstallState {
  return useSyncExternalStore(
    (fn) => {
      subscribers.add(fn)
      return () => subscribers.delete(fn)
    },
    () => snapshot,
  )
}
