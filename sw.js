const CACHE_VERSION = 'v3'; // ← поднимай при каждом релизе
const CACHE_NAME = `passgen-${CACHE_VERSION}`;

const ASSETS = [
  './index.html',
  './base.css',
  './pages.css',
  './modals.css',
  './app.js',
  './ui.js',
  './icons.svg',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable.png',
  './apple-touch-icon.png',
  './manifest.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(req, canonicalKey) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const isNav = req.mode === 'navigate';
    // Для navigate нельзя передавать init: Request с mode:'navigate'
    // не пересоздаётся через fetch(req, {...}).
    const res = await (isNav ? fetch(req) : fetch(req, { cache: 'no-cache' }));

    if (res && res.ok) {
      cache.put(canonicalKey || req, res.clone()).catch(() => {});
    }
    return res;
  } catch {
    const fallback =
      (canonicalKey && await cache.match(canonicalKey)) ||
      (await cache.match(req, { ignoreSearch: true })) ||
      (await cache.match('./index.html'));
    return fallback || Response.error();
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isNavigation = req.mode === 'navigate';
  const isManifest = url.pathname.endsWith('/manifest.json');
  const isHtml = isNavigation ||
    url.pathname.endsWith('/index.html') ||
    url.pathname === '/' ||
    url.pathname === '';

  // HTML и манифест — всегда из сети (с фолбэком в кэш),
  // чтобы обновления манифеста/разметки доходили сразу.
  if (isHtml || isManifest) {
    const canonicalKey = isNavigation ? './index.html' : req;
    e.respondWith(networkFirst(req, canonicalKey));
    return;
  }

  // Статика — cache-first + фоновое обновление (stale-while-revalidate).
  e.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req, { ignoreSearch: true });

    const network = fetch(req)
      .then((res) => {
        if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
        return res;
      })
      .catch(() => null);

    if (cached) {
      network.catch(() => {});
      return cached;
    }

    const res = await network;
    return res || Response.error();
  })());
});