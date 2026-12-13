// SunnyBook Offline Cache Manager (Two-Tier Incremental Caching):
// - APP_CACHE stores tiny HTML/CSS/JS shell (updated on code releases).
// - MEDIA_CACHE permanently stores images/*.webp and audio/*.mp3 so UI/layout tweaks NEVER
//   re-download media, and adding new Level A units only downloads the newly added files!

import { BOOKS } from './books.js?v=20261213c';
import { JP_BOOKS } from './books_jp.js?v=20261213c';

export const APP_VERSION = '20261213c';
export const APP_CACHE = `sunny-book-app-v${APP_VERSION}`;
export const MEDIA_CACHE = 'sunny-book-media-v1';

const listeners = new Set();

const status = {
  supported: typeof caches !== 'undefined',
  swReady: false,
  state: 'idle', // 'idle' | 'checking' | 'downloading' | 'paused' | 'done' | 'error'
  cached: 0,
  total: 0,
  imgCount: 0,
  audCount: 0,
  failed: 0,
  persisted: false,
};

let paused = false;
let running = false;

function emit() {
  const snap = { ...status };
  listeners.forEach(fn => {
    try { fn(snap); } catch (_) {}
  });
}

export function getOfflineStatus() {
  return { ...status };
}

export function onOfflineStatus(fn) {
  listeners.add(fn);
  fn({ ...status });
  return () => listeners.delete(fn);
}

export function collectAssets() {
  const appUrls = [
    './',
    'index.html',
    `style.css?v=${APP_VERSION}`,
    `audio/manifest.js?v=${APP_VERSION}`,
    `src/app.js?v=${APP_VERSION}`,
    `src/books.js?v=${APP_VERSION}`,
    `src/books_jp.js?v=${APP_VERSION}`,
    `src/kana_jp.js?v=${APP_VERSION}`,
    `src/audio.js?v=${APP_VERSION}`,
    `src/buddy.js?v=${APP_VERSION}`,
    `src/offline.js?v=${APP_VERSION}`,
    'manifest.json',
  ];

  const imgs = new Set();
  for (const b of [...BOOKS, ...JP_BOOKS]) {
    if (b.cover) imgs.add(b.cover);
    for (const p of b.pages) {
      if (p.img) imgs.add(p.img);
    }
  }
  const auds = window.AUDIO_MANIFEST ? Array.from(window.AUDIO_MANIFEST) : [];

  const mediaUrls = [
    ...Array.from(imgs).map(f => `images/${f}`),
    ...auds.map(k => `audio/${k}.mp3`),
  ];

  status.imgCount = imgs.size;
  status.audCount = auds.length;
  return { appUrls, mediaUrls };
}

async function getCachedPathSet(cacheName, includeSearch) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  const set = new Set();
  for (const r of keys) {
    const u = new URL(r.url);
    set.add(includeSearch ? (u.pathname + u.search) : u.pathname);
  }
  return { cache, set };
}

export async function initOfflineSupport({ autoStart = true } = {}) {
  if (!status.supported) {
    status.state = 'error';
    emit();
    return;
  }

  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('./sw.js', { scope: './' });
      status.swReady = true;
    } catch (_) {}
  }

  if (navigator.storage && navigator.storage.persist) {
    try {
      status.persisted = await navigator.storage.persist();
    } catch (_) {}
  }

  await checkCacheStatus();

  if (autoStart && status.cached < status.total && navigator.onLine !== false) {
    setTimeout(() => {
      if (!paused && status.cached < status.total) startOfflineDownload();
    }, 900);
  }
}

export async function checkCacheStatus() {
  if (!status.supported) return getOfflineStatus();
  const { appUrls, mediaUrls } = collectAssets();
  status.total = appUrls.length + mediaUrls.length;
  status.state = 'checking';
  emit();

  try {
    const { set: appSet } = await getCachedPathSet(APP_CACHE, true);
    const { set: mediaSet } = await getCachedPathSet(MEDIA_CACHE, false);

    let hit = 0;
    for (const rel of appUrls) {
      const abs = new URL(rel, window.location.href);
      if (appSet.has(abs.pathname + abs.search)) hit++;
    }
    for (const rel of mediaUrls) {
      const abs = new URL(rel, window.location.href);
      if (mediaSet.has(abs.pathname)) hit++;
    }
    status.cached = hit;
    status.state = hit >= status.total ? 'done' : 'idle';
  } catch (_) {
    status.state = 'idle';
  }
  emit();
  return getOfflineStatus();
}

export async function startOfflineDownload({ concurrency = 4 } = {}) {
  if (!status.supported || running) return;
  paused = false;
  running = true;

  const { appUrls, mediaUrls } = collectAssets();
  status.total = appUrls.length + mediaUrls.length;
  status.failed = 0;
  status.state = 'downloading';
  emit();

  try {
    const { cache: appCache, set: appSet } = await getCachedPathSet(APP_CACHE, true);
    const { cache: mediaCache, set: mediaSet } = await getCachedPathSet(MEDIA_CACHE, false);

    const queue = [];
    let cachedCount = 0;

    for (const rel of appUrls) {
      const abs = new URL(rel, window.location.href);
      if (appSet.has(abs.pathname + abs.search)) cachedCount++;
      else queue.push({ rel, cache: appCache, key: rel });
    }
    for (const rel of mediaUrls) {
      const abs = new URL(rel, window.location.href);
      if (mediaSet.has(abs.pathname)) cachedCount++;
      else queue.push({ rel, cache: mediaCache, key: abs.origin + abs.pathname });
    }

    status.cached = cachedCount;
    emit();

    if (!queue.length) {
      status.state = 'done';
      running = false;
      emit();
      return;
    }

    let cursor = 0;
    let lastEmit = 0;

    async function worker() {
      while (!paused) {
        const idx = cursor++;
        if (idx >= queue.length) break;
        const job = queue[idx];
        try {
          const resp = await fetch(job.rel);
          if (resp && resp.ok) {
            await job.cache.put(job.key, resp);
            status.cached++;
          } else {
            status.failed++;
          }
        } catch (_) {
          status.failed++;
        }
        const now = performance.now();
        if (now - lastEmit > 120 || status.cached >= status.total) {
          lastEmit = now;
          emit();
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));

    if (paused) status.state = 'paused';
    else if (status.cached >= status.total) status.state = 'done';
    else status.state = 'idle';
  } catch (_) {
    status.state = 'error';
  } finally {
    running = false;
    emit();
  }
}

export function pauseOfflineDownload() {
  paused = true;
  if (running) {
    status.state = 'paused';
    emit();
  }
}

export async function clearOfflineCache() {
  pauseOfflineDownload();
  if (!status.supported) return;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('sunny-book-')).map(k => caches.delete(k)));
  } catch (_) {}
  status.cached = 0;
  status.failed = 0;
  status.state = 'idle';
  emit();
}
