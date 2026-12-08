// SunnyBook Offline Cache Manager:
// Registers Service Worker, requests persistent storage, and incrementally downloads
// all storybook illustrations + studio bilingual audio clips into CacheStorage for instant offline use.

import { BOOKS } from './books.js?v=20261208a';

export const CACHE_VERSION = '20261208a';
export const CACHE_NAME = `sunny-book-v${CACHE_VERSION}`;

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

export function collectAllAssets() {
  const urls = new Set([
    './',
    'index.html',
    `style.css?v=${CACHE_VERSION}`,
    `audio/manifest.js?v=${CACHE_VERSION}`,
    `src/app.js?v=${CACHE_VERSION}`,
    `src/books.js?v=${CACHE_VERSION}`,
    `src/audio.js?v=${CACHE_VERSION}`,
    `src/buddy.js?v=${CACHE_VERSION}`,
    `src/offline.js?v=${CACHE_VERSION}`,
    'manifest.json',
  ]);

  const imgs = new Set();
  for (const b of BOOKS) {
    if (b.cover) imgs.add(b.cover);
    for (const p of b.pages) {
      if (p.img) imgs.add(p.img);
    }
  }
  imgs.forEach(f => urls.add(`images/${f}`));

  const auds = window.AUDIO_MANIFEST ? Array.from(window.AUDIO_MANIFEST) : [];
  auds.forEach(k => urls.add(`audio/${k}.mp3?v=${CACHE_VERSION}`));

  status.imgCount = imgs.size;
  status.audCount = auds.length;
  return Array.from(urls);
}

export async function initOfflineSupport({ autoStart = true } = {}) {
  if (!status.supported) {
    status.state = 'error';
    emit();
    return;
  }

  // Register Service Worker
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('./sw.js', { scope: './' });
      status.swReady = true;
    } catch (_) {}
  }

  // Ask browser for persistent storage so iPad/Chrome keeps cached storybooks long-term
  if (navigator.storage && navigator.storage.persist) {
    try {
      status.persisted = await navigator.storage.persist();
    } catch (_) {}
  }

  await checkCacheStatus();

  if (autoStart && status.cached < status.total && navigator.onLine !== false) {
    // Brief polite delay so first paint & cover images load first
    setTimeout(() => {
      if (!paused && status.cached < status.total) startOfflineDownload();
    }, 900);
  }
}

export async function checkCacheStatus() {
  if (!status.supported) return getOfflineStatus();
  const assets = collectAllAssets();
  status.total = assets.length;
  status.state = 'checking';
  emit();

  try {
    const cache = await caches.open(CACHE_NAME);
    const existingKeys = await cache.keys();
    const existingPaths = new Set(existingKeys.map(r => {
      const u = new URL(r.url);
      return u.pathname + u.search;
    }));
    const existingNoQuery = new Set(existingKeys.map(r => new URL(r.url).pathname));

    let hit = 0;
    for (const rel of assets) {
      const abs = new URL(rel, window.location.href);
      if (existingPaths.has(abs.pathname + abs.search) || existingNoQuery.has(abs.pathname)) {
        hit++;
      }
    }
    status.cached = hit;
    status.state = hit >= assets.length ? 'done' : 'idle';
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

  const assets = collectAllAssets();
  status.total = assets.length;
  status.failed = 0;
  status.state = 'downloading';
  emit();

  try {
    const cache = await caches.open(CACHE_NAME);
    const existingKeys = await cache.keys();
    const existingExact = new Set(existingKeys.map(r => {
      const u = new URL(r.url);
      return u.pathname + u.search;
    }));
    const existingNoQuery = new Set(existingKeys.map(r => new URL(r.url).pathname));

    const missing = [];
    let cachedCount = 0;
    for (const rel of assets) {
      const abs = new URL(rel, window.location.href);
      const isMedia = /\.(webp|mp3)$/i.test(abs.pathname);
      const has = isMedia
        ? (existingExact.has(abs.pathname + abs.search) || existingNoQuery.has(abs.pathname))
        : existingExact.has(abs.pathname + abs.search);
      if (has) cachedCount++;
      else missing.push(rel);
    }

    status.cached = cachedCount;
    emit();

    if (!missing.length) {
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
        if (idx >= missing.length) break;
        const rel = missing[idx];
        try {
          const resp = await fetch(rel, { cache: 'no-cache' });
          if (resp && resp.ok) {
            await cache.put(rel, resp);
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

    await Promise.all(Array.from({ length: Math.min(concurrency, missing.length) }, worker));

    if (paused) {
      status.state = 'paused';
    } else if (status.cached >= status.total) {
      status.state = 'done';
    } else {
      status.state = 'idle';
    }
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
