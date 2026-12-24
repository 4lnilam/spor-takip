// Dosyalardan biri her değiştiğinde bu sayıyı artır; telefonlar yeni sürümü böyle alır.
const VERSION = 5;
const PREFIX = 'spor-takip-';
const CACHE = PREFIX + VERSION;
const FILES = ['./', 'index.html', 'style.css', 'logic.js', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/pirata-one-latin.woff2', 'fonts/pirata-one-latin-ext.woff2',
  'bg/nave.webp', 'bg/exterior.webp', 'bg/rose.webp', 'bg/portal.webp', 'bg/windows.webp'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE)
    .then(c => c.match(e.request, { ignoreSearch: true }))
    .then(hit => hit || fetch(e.request)));
});
