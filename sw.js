const CACHE_NAME = 'passgen-cache-v11';

const ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './bootstrap.min.css',
    './style.css',
    './icons.svg',
    './ui.js',
    './app.js?v=1'
];

// 1. Установка Service Worker и кэширование всех локальных ресурсов
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(ASSETS);
        })
    );
    self.skipWaiting();
});

// 2. Активация и автоматическая очистка старых версий кэша
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            );
        })
    );
    self.clients.claim();
});

// 3. Стратегия Cache-First (сначала из кэша для мгновенной работы офлайн)
self.addEventListener('fetch', (event) => {
    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            return cachedResponse || fetch(event.request);
        })
    );
});
