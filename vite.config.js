import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

function collectFiles(dir, baseDir, results = []) {
  if (!fs.existsSync(dir)) return results;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(fullPath, baseDir, results);
    } else {
      const rel = path.relative(baseDir, fullPath).replace(/\\/g, '/');
      if (rel === 'sw.js') continue;
      results.push(`./${rel}`);
    }
  }
  return results;
}

function generatePwaServiceWorker() {
  return {
    name: 'generate-pwa-service-worker',
    apply: 'build',
    writeBundle(options) {
      const outDir = options.dir ? path.resolve(options.dir) : path.resolve('dist');
      const discovered = collectFiles(outDir, outDir);
      const precacheAssets = Array.from(new Set(['./', ...discovered])).sort();
      const cacheName = `peritaje-sl259-${Date.now()}`;

      const swSource = `/* Service Worker generado automáticamente por Vite build */
const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE_ASSETS = ${JSON.stringify(precacheAssets, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('peritaje-sl259-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // No interceptar peticiones POST/PUT/DELETE (la sincronización hacia GAS pasa directo a la red)
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // No cachear nunca Google Apps Script ni sus redirecciones
  if (
    url.hostname === 'script.google.com' ||
    url.hostname === 'script.googleusercontent.com'
  ) {
    return;
  }

  // Estrategia stale-while-revalidate segura para Google Fonts (sin fallar offline)
  if (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              cache.put(request, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached || Response.error());
        return cached || networkPromise;
      })
    );
    return;
  }

  // Navegación HTML: cache-first con fallback a ./index.html para abrir 100% offline en galpón cerrado
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cachedIndex =
          (await cache.match('./index.html')) || (await cache.match('./'));
        try {
          const networkRes = await fetch(request);
          if (networkRes && networkRes.ok) {
            cache.put('./index.html', networkRes.clone()).catch(() => {});
          }
          return networkRes;
        } catch (_err) {
          if (cachedIndex) return cachedIndex;
          return new Response('Sin conexión y sin caché local disponible.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        }
      })()
    );
    return;
  }

  // Recursos estáticos del mismo origen: cache-first con respaldo en red
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((networkRes) => {
            if (networkRes && networkRes.ok) {
              const copy = networkRes.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return networkRes;
          })
          .catch(() => cached || Response.error());
      })
    );
  }
});
`;
      fs.writeFileSync(path.join(outDir, 'sw.js'), swSource, 'utf8');
    }
  };
}

export default defineConfig({
  base: './',
  plugins: [generatePwaServiceWorker()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    emptyOutDir: true
  }
});
