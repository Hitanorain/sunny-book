// Two-tier caching strategy:
// - APP_CACHE: versioned tiny code shell (HTML/CSS/JS, ~80 KB) — updates whenever UI/code changes.
// - MEDIA_CACHE: permanent incremental cache for images/*.webp and audio/*.mp3 — NEVER wiped on UI/layout updates!
//   When new units are added, only the new media files are downloaded; existing media stays cached locally.
const APP_CACHE = 'sunny-book-app-v20261213d';
const MEDIA_CACHE = 'sunny-book-media-v1';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(k => k.startsWith('sunny-book-') && k !== APP_CACHE && k !== MEDIA_CACHE)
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
    // Cache-first in permanent MEDIA_CACHE:
    // - Clean URLs match by cleanUrl so UI/layout updates never invalidate cached media.
    // - Explicit revision URLs (?r=...) match exact URL so a single re-recorded clip bypasses stale cache.
    const hasRev = url.search.length > 0;
    const cleanUrl = url.origin + url.pathname;
    event.respondWith(
      caches.open(MEDIA_CACHE).then(async cache => {
        const hit = hasRev
          ? await cache.match(req)
          : ((await cache.match(req)) || (await cache.match(cleanUrl)));
        if (hit) return hit;
        const resp = await fetch(req);
        if (resp && resp.ok) {
          cache.put(hasRev ? req : cleanUrl, resp.clone()).catch(() => {});
        }
        return resp;
      })
    );
    return;
  }

  // Network-first (bypassing stale HTTP disk cache) with APP_CACHE fallback for HTML / CSS / JS / manifest
  event.respondWith(
    caches.open(APP_CACHE).then(async cache => {
      try {
        const resp = await fetch(req, { cache: 'no-cache' });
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
