/// <reference lib="webworker" />
/**
 * Narad service worker: offline shell (workbox precache) + the push "nudge".
 * A nudge carries no payload: the notification only says a contact wants to reach you.
 */
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { clientsClaim } from 'workbox-core'

declare let self: ServiceWorkerGlobalScope

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
self.skipWaiting()
clientsClaim()

/**
 * Web Share Target: with Narad installed, the OS share sheet can hand files/text straight to it.
 * The POST lands here; items wait in a cache and the app stages them on load. Nothing leaves the device.
 */
const SHARE_CACHE = 'narad-share-target'
/** Where the app is served ("/" or "/app/"): every path this worker names is relative to it, never to the host root. */
const SCOPE = self.registration.scope
const SHARE_PATH = new URL('share-target', SCOPE).pathname
const ICON = new URL('icon.svg', SCOPE).href
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method === 'POST' && url.pathname === SHARE_PATH) event.respondWith(receiveShare(event.request))
})

async function receiveShare(request: Request): Promise<Response> {
  try {
    const form = await request.formData()
    const files = form.getAll('files').filter((f): f is File => f instanceof File)
    const text = [form.get('title'), form.get('text'), form.get('url')].filter((x): x is string => typeof x === 'string' && x.length > 0).join('\n')
    await caches.delete(SHARE_CACHE)
    const cache = await caches.open(SHARE_CACHE)
    await Promise.all(
      files.map((f, i) =>
        cache.put(`/__share/file-${i}`, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name) } })),
      ),
    )
    await cache.put('/__share/meta', new Response(JSON.stringify({ text, count: files.length }), { headers: { 'content-type': 'application/json' } }))
  } catch {
    /* fall through to the app; it simply finds nothing staged */
  }
  return Response.redirect(new URL('?share-target=1', SCOPE).href, 303)
}

self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('Narad', {
      body: 'A contact wants to send you something. Open Narad to receive it.',
      icon: ICON,
      badge: ICON,
      tag: 'narad-nudge',
      renotify: true,
    } as NotificationOptions),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const w = wins[0]
      return w ? w.focus() : self.clients.openWindow(SCOPE)
    }),
  )
})
