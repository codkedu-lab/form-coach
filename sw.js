/* sw.js — makes the app work with no internet.
 * Change VERSION on every release: phones then fetch the new app by themselves.
 * The big model files live in their own cache so an update never re-downloads them. */
const VERSION = 'formcoach-app-8';
const BIG = 'formcoach-models-1';
const SHELL = ['./', './index.html', './css/app.css', './fonts/inter.woff2', './manifest.json', './icons/coach-192.png', './icons/coach-512.png',
  './vendor/vision_bundle.mjs',
  ...['app', 'analyzer', 'catalog', 'charts', 'coach', 'geom', 'grip', 'icons', 'metrics', 'onerm', 'patterns', 'planner', 'pose', 'recorder', 'science', 'sets', 'stats', 'store'].map((f) => `./js/${f}.js`)];
const isBig = (url) => /\.(task|wasm)$|vision_wasm/.test(url.pathname);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('formcoach') && k !== VERSION && k !== BIG).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    const hit = await caches.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(e.request);
      if (res.ok && isBig(url)) { const copy = res.clone(); caches.open(BIG).then((c) => c.put(e.request, copy)).catch(() => {}); }
      return res;
    } catch (err) {
      const home = e.request.mode === 'navigate' && await caches.match('./index.html');
      if (home) return home;
      throw err;
    }
  })());
});
