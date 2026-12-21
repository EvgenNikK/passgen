const CACHE_NAME = 'passgen-v2';
const ASSETS = [
    './',
    './index.html',
    './icon.svg',
    './app.js',
    './bootstrap.min.css',
    './manifest.json'
];

// Установка и кэширование всех файлов
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
    );
});

// Работа без интернета: берем файлы из кэша, если сети нет
self.addEventListener('fetch', event => {
    event.respondWith(
        caches.match(event.request).then(cached => cached || fetch(event.request))
    );
});
