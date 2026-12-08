const CACHE_NAME = 'sunny-book-v20261208a';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(k => k.startsWith('sunny-book-') && k !== CACHE_NAME)
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isMedia = /\.(webp|mp3|png|jpg|jpeg)$/i.test(url.pathname);

  if (isMedia) {
    // Cache-first for illustrations & studio audio clips (instant load + full offline support)
    event.respondWith(
      caches.open(CACHE_NAME).then(async cache => {
        const hit = (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true }));
        if (hit) return hit;
        const resp = await fetch(req);
        if (resp && resp.ok) {
          cache.put(req, resp.clone()).catch(() => {});
        }
        return resp;
      })
    );
    return;
  }

  // Network-first with cache fallback for HTML / JS / CSS / manifest so updates arrive promptly online
  event.respondWith(
    caches.open(CACHE_NAME).then(async cache => {
      try {
        const resp = await fetch(req);
        if (resp && resp.ok) {
          cache.put(req, resp.clone()).catch(() => {});
        }
        return resp;
      } catch (_) {
        const hit = (await cache.match(req)) || (await cache.match(req, { ignoreSearch: true }));
        if (hit) return hit;
        throw _;
      }
    })
  );
});
