/**
 * Service worker of the web build: after the first visit the whole app is on
 * the device and opens with no network. scripts/build-sw.mjs fills in the
 * file lists after `expo export` and writes the result to dist/sw.js.
 *
 * - Hashed files (bundles, fonts) never change under one URL: one shared
 *   cache, cache first. An update downloads only the files that changed.
 * - Pages and the manifest: a cache per build. Pages are network first with a
 *   short wait, so a deploy shows up at once and a dead network does not hang.
 * - /sync, /health, other origins and non-GET requests are never touched.
 * - A new worker takes over at once, so offline never serves an older app over
 *   data a newer one has written. Bundles of the previous build stay for tabs
 *   that are still open on it.
 */
const VERSION = '__VERSION__';
const PAGES = __PAGES__;
const HASHED = __HASHED__;

const STATIC_CACHE = 'orleu-static';
/** Not a real file: the bundle list of the active build, kept in the static cache. */
const BUILD_KEY = '/__build.json';
const PAGE_CACHE = `orleu-pages-${VERSION}`;
const PAGE_WAIT_MS = 2500;
const DOWNLOADS_AT_ONCE = 4;

/** Stores what is not cached yet. A failed file fails the install; the next visit continues from there. */
async function addMissing(cacheName, urls, init) {
  const cache = await caches.open(cacheName);
  const queue = [...urls];
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      if (await cache.match(url)) continue;
      const res = await fetch(url, init);
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      await cache.put(url, res);
    }
  };
  await Promise.all(Array.from({ length: DOWNLOADS_AT_ONCE }, worker));
}

async function cleanUp() {
  for (const name of await caches.keys()) {
    if (name.startsWith('orleu-pages-') && name !== PAGE_CACHE) await caches.delete(name);
  }
  const cache = await caches.open(STATIC_CACHE);
  const previous = (await (await cache.match(BUILD_KEY))?.json()) ?? [];
  const keep = new Set([BUILD_KEY, ...HASHED, ...previous].map((u) => new URL(u, self.location.origin).href));
  for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
  await cache.put(BUILD_KEY, new Response(JSON.stringify(HASHED)));
}

async function cachedPage(path) {
  const cache = await caches.open(PAGE_CACHE);
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path;
  return (await cache.match(clean)) ?? (await cache.match('/'));
}

async function page(request) {
  const path = new URL(request.url).pathname;
  if (self.navigator.onLine === false) return (await cachedPage(path)) ?? fetch(request);
  let timer;
  try {
    return await Promise.race([
      fetch(request),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('slow network')), PAGE_WAIT_MS);
      }),
    ]);
  } catch {
    return (await cachedPage(path)) ?? fetch(request);
  } finally {
    clearTimeout(timer);
  }
}

async function hashedFile(request) {
  const hit = await caches.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) await (await caches.open(STATIC_CACHE)).put(request, res.clone());
  return res;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([addMissing(STATIC_CACHE, HASHED), addMissing(PAGE_CACHE, PAGES, { cache: 'no-cache' })]).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(cleanUp().then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname === '/sync' || url.pathname === '/health' || url.pathname === '/sw.js') return;
  if (request.mode === 'navigate') event.respondWith(page(request));
  else if (url.pathname.startsWith('/_expo/static/') || url.pathname.startsWith('/assets/')) event.respondWith(hashedFile(request));
  else if (PAGES.includes(url.pathname)) event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
});
