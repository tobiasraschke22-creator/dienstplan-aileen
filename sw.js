/* Offline-Speicher der Web-Version: beim ersten Öffnen werden alle Dateien gemerkt, danach läuft die App ohne Netz. */
const CACHE = 'dienstplan-1.3.0';
const DATEIEN = ['./', 'index.html', 'app.css?v=1.3.0', 'app.js?v=1.3.0', 'icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'manifest.webmanifest'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(DATEIEN)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request).then((n) => {
    if (n && n.ok && new URL(e.request.url).origin === location.origin) { const k = n.clone(); caches.open(CACHE).then((c) => c.put(e.request, k)); }
    return n;
  }).catch(() => caches.match('index.html'))));
});
