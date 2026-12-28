/**
 * Service Worker: кэширует ассеты для офлайн-работы.
 * Стратегия:
 *   - index.html и manifest.json — network-first (свежие при онлайне, кэш — при офлайне);
 *   - остальные ассеты — cache-first + фоновое обновление.
 */

const CACHE_VERSION = 'v4';   // ← поднимай при каждом релизе
const CACHE_NAME = `passgen-${CACHE_VERSION}`;

/* Ассеты для «холодного старта» (будут закэшированы при установке) */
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

/* ---------- INSTALL: кладём всё в кэш и сразу активируемся ---------- */
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

/* ---------- ACTIVATE: чистим старые кэши и берём клиентов под контроль ---------- */
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

/* ---------- Стратегия NETWORK-FIRST ---------- */

/**
 * Сначала пробуем сеть; если получилось — обновляем кэш и возвращаем ответ.
 * Если сеть недоступна — отдаём кэш (canonicalKey → req → index.html).
 */
async function networkFirst(req, canonicalKey) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const isNav = req.mode === 'navigate';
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

/* ---------- РОУТИНГ ЗАПРОСОВ ---------- */

self.addEventListener('fetch', (e) => {
  const req = e.request;

  // Только GET и только «свои» запросы
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isNavigation = req.mode === 'navigate';
  const isManifest = url.pathname.endsWith('/manifest.json');
  const isHtml = isNavigation ||
    url.pathname.endsWith('/index.html') ||
    url.pathname === '/' ||
    url.pathname === '';

  // HTML и манифест — network-first (важно получать свежие)
  if (isHtml || isManifest) {
    const canonicalKey = isNavigation ? './index.html' : req;
    e.respondWith(networkFirst(req, canonicalKey));
    return;
  }

  // Остальное — cache-first + фоновое обновление
  e.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req, { ignoreSearch: true });

    // Параллельно тянем из сети и обновляем кэш
    const network = fetch(req)
      .then((res) => {
        if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
        return res;
      })
      .catch(() => null);

    if (cached) {
      network.catch(() => {});   // не ждём сеть, отдаём кэш сразу
      return cached;
    }

    const res = await network;
    return res || Response.error();
  })());
});