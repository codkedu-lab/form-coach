/* sw.js — makes the app work with no internet.
 *
 * The app shell is cached as soon as the app is installed. The big files (the
 * movement model and the engine that runs it) are cached the first time they
 * are used, so after one workout the whole app works offline.
 */

const VERSION = 'formcoach-v1';
const SHELL = [
  './',
  './index.html',
  './css/app.css',
  './js/app.js',
  './js/analyzer.js',
  './js/catalog.js',
  './js/metrics.js',
  './js/patterns.js',
  './js/charts.js',
  './js/coach.js',
  './js/geom.js',
  './js/pose.js',
  './js/store.js',
  './vendor/vision_bundle.mjs',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())   // a missing file must not block install
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  e.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) {
      // Refresh the page shell quietly in the background so updates land.
      if (req.mode === 'navigate') {
        fetch(req).then((r) => {
          if (r && r.ok) caches.open(VERSION).then((c) => c.put(req, r.clone()));
        }).catch(() => {});
      }
      return cached;
    }
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    } catch (err) {
      const fallback = await caches.match('./index.html');
      if (req.mode === 'navigate' && fallback) return fallback;
      throw err;
    }
  })());
});
