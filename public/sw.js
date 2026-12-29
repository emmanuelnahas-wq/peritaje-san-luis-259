/* Stub de Service Worker para entorno dev; en build Vite genera dist/sw.js con precaché completo */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
