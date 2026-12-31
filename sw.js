// Offline copy of the app. VERSION and FILES are filled in by scripts/build-web.mjs.
const VERSION = 'boflow-2fe5269f2632', FILES = ["./","app.mjs","calc.mjs","i18n.mjs","style.css","bull.png","wordmark.png","Vazirmatn.woff2","boot.mjs","desk-web.mjs","report.mjs","mobile.css","manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png","icon-maskable.png"]
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())) })
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('boflow-') && n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())) })
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  const page = e.request.mode === 'navigate'
  e.respondWith(caches.open(VERSION).then(async c => (await c.match(page ? './' : e.request, { ignoreSearch: true })) || fetch(e.request)))
})
