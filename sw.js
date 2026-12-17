// sw.js — Offline-first Service Worker for Sổ Chi Tiêu & Lịch Âm-Dương

const CACHE_NAME = 'so-chi-tieu-v7';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './css/styles.css?v=1.3.1',
  './js/app.js',
  './js/app.js?v=1.3.1',
  './js/utils.js',
  './js/icons.js',
  './js/lunar.js',
  './js/store.js',
  './js/charts.js',
  './js/receipt.js',
  './js/views/home.js',
  './js/views/calendar.js',
  './js/views/reports.js',
  './js/views/plan.js',
  './js/views/modals.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          ASSETS.map((url) =>
            fetch(new Request(url, { cache: 'reload' }))
              .then((res) => (res.ok ? cache.put(url, res) : null))
              .catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) return;

  // Revalidate with server immediately (bypasses GitHub Pages 10-min max-age HTTP cache); instant cache fallback offline
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((c) => c || caches.match('./index.html')))
  );
});
