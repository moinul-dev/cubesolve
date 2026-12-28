/* CubeSolve service worker: cache-first app shell for full offline use. */
var CACHE = 'cubesolve-v5';
var ASSETS = [
  './',
  'index.html',
  'css/styles.css',
  'js/ncube.js',
  'js/validate3.js',
  'js/scan.js',
  'js/cube2.js',
  'js/render.js',
  'js/app.js',
  'js/puzzles.js',
  'js/upgrade.js',
  'solver-worker.js',
  'vendor/cube.js',
  'vendor/solve.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-64.png'
];

self.addEventListener('install', function (ev) {
  ev.waitUntil(
    caches.open(CACHE).then(function (cache) { return cache.addAll(ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (ev) {
  if (ev.request.method !== 'GET') return;
  ev.respondWith(
    caches.match(ev.request, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(ev.request).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(ev.request, copy); });
        return res;
      }).catch(function () {
        return caches.match('index.html');
      });
    })
  );
});
