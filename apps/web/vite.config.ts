import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'

/** Shown in the app footer, so anyone can tell which build a device is running (and whether a refresh picked up a new one). */
const stamp = (() => {
  const when = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
  let hash = ''
  try {
    hash = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    /* not a git checkout */
  }
  return hash ? `${when} · ${hash}` : when
})()

/**
 * Path the app is served under. "/" (default) when it has a host to itself; "/app/" in the one-origin
 * bundle, where the site sits at "/" and signaling at "/ws" (scripts/bundle-web.mjs sets NARAD_BASE).
 * Everything that names a path follows it: asset URLs, the service worker scope and the PWA manifest.
 */
const base = `/${(process.env.NARAD_BASE ?? '').replace(/^\/+|\/+$/g, '')}/`.replace('//', '/')

export default defineConfig({
  base,
  define: { __NARAD_BUILD__: JSON.stringify(stamp) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,webmanifest}'] },
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Narad — Send files online. Free. Instant. No sign‑up.',
        short_name: 'Narad',
        description: 'Send files, text and your clipboard to any device with a 6-digit code or over Wi-Fi. End-to-end encrypted, nothing stored on a server.',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        id: base,
        start_url: base,
        scope: base,
        // PNGs for every platform that wants them (Android home screen and splash, Windows / Mac app icons);
        // the maskable one fills Android's adaptive icon shapes without the mark being cut off.
        icons: [
          { src: `${base}icon.svg`, sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: `${base}icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: `${base}icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: `${base}icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Opening Narad again (icon, share sheet, link) brings the window that is already open forward.
        launch_handler: { client_mode: ['focus-existing', 'auto'] },
        categories: ['productivity', 'utilities'],
        // Installed app shows up in the OS share sheet (Android/desktop Chrome); the service worker receives the POST.
        share_target: {
          action: `${base}share-target`,
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'files', accept: ['*/*'] }] },
        },
      },
    }),
  ],
  server: { port: 5173 },
})
