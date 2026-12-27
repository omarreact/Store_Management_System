/*
 * PIN Store (দোকান হিসাব) service worker.
 *
 * Why this is not "cache everything, forever":
 *  - Pages (HTML) are NETWORK-FIRST. A cache-first page keeps pointing at JS files that a new deploy
 *    has deleted, which leaves shops with a blank/broken app until they clear browser data.
 *  - /_next/static/* files have a content hash in their name, so they are CACHE-FIRST and never go stale.
 *  - Everything else is network-first with the cache as the offline fallback.
 *  - On install every route and the JS/CSS it needs are downloaded, so the first offline start works.
 *
 * Bump VERSION only if this file's own caching rules change; normal deploys need no bump.
 */
const VERSION = 'v4'; // v3: shop app moved to /app/; v4: precache survives trailing-slash redirects, PIN Store icons precached
const SHELL = `mudi-shell-${VERSION}`;
const ASSETS = `mudi-assets-${VERSION}`;
const NAV_TIMEOUT_MS = 4000;

// SITE = folder sw.js is served from: "/" on a domain root, "/Store_Management_System/" on GitHub Pages.
// The shop app lives under SITE + "app/"; the rest of the site (sales pages, /api) is left to the network.
const SITE = new URL('./', self.location).pathname;
const SITE_NO_SLASH = SITE.replace(/\/$/, '');
const BASE = SITE + 'app/';
const ROUTES = ['', 'products/', 'pos/', 'parties/', 'purchases/', 'reports/', 'settings/'].map((r) => BASE + r);
// App icons and manifest live at the site root (not under app/); kept so the installed app shows its logo offline.
const BRAND = ['manifest.webmanifest', 'favicon.ico', 'icons/pin-store.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'].map((p) => SITE + p);
const STATIC_RE = /\/_next\/static\/[^"'\s\\)<>]+/g;

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL, ASSETS]);
      for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
      await self.clients.claim();
    })()
  );
});

async function precache() {
  const shell = await caches.open(SHELL);
  const assets = await caches.open(ASSETS);
  const found = new Set();
  await Promise.all(
    ROUTES.map(async (url) => {
      try {
        const res = await fetch(url, { cache: 'reload' });
        if (!res.ok) return;
        const html = await res.text();
        for (const m of html.matchAll(STATIC_RE)) found.add(SITE_NO_SLASH + m[0]);
        // Hosts differ on trailing slashes (Vercel: /app/pos, Apache: /app/pos/), so the fetch may be redirected.
        // Browsers refuse a redirected response for a navigation: store a fresh copy instead, under both URLs.
        const copy = () => new Response(html, { status: 200, headers: { 'Content-Type': res.headers.get('Content-Type') || 'text/html; charset=utf-8' } });
        await shell.put(url, copy());
        if (res.redirected && res.url !== new URL(url, self.location.origin).href) await shell.put(res.url, copy());
      } catch {
        /* offline while installing: the page is cached the first time it is visited */
      }
    })
  );
  await Promise.all(
    BRAND.map(async (url) => {
      try {
        const res = await fetch(url, { cache: 'reload' });
        if (res.ok) await shell.put(url, res);
      } catch {
        /* cached at runtime instead */
      }
    })
  );
  await Promise.all(
    [...found].map(async (url) => {
      try {
        const res = await fetch(url);
        if (res.ok) await assets.put(url, res);
      } catch {
        /* cached at runtime instead */
      }
    })
  );
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

/** Find a cached page for a URL, tolerant of a trailing slash and of query strings. */
async function matchPage(cache, url) {
  const u = new URL(url);
  const withSlash = u.origin + (u.pathname.endsWith('/') ? u.pathname : u.pathname + '/');
  const withoutSlash = withSlash.length > 1 ? withSlash.replace(/\/$/, '') : withSlash;
  return (
    (await cache.match(url, { ignoreSearch: true })) ||
    (await cache.match(withSlash, { ignoreSearch: true })) ||
    (await cache.match(withoutSlash, { ignoreSearch: true }))
  );
}

async function navigate(request) {
  const cache = await caches.open(SHELL);
  const cached = await matchPage(cache, request.url);
  try {
    // With a cached copy we wait only briefly for the network, so a bad connection never blocks the shop.
    const network = fetch(request);
    const res = cached ? await withTimeout(network, NAV_TIMEOUT_MS) : await network;
    if (res.ok && !res.redirected) cache.put(request, res.clone()).catch(() => {});
    return res;
  } catch {
    return cached || (await cache.match(BASE)) || Response.error();
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone()).catch(() => {});
  return res;
}

async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(request);
    // Skip query-string variants (Next's ?_rsc=... payloads) so the cache cannot grow without limit.
    if (res.ok && !new URL(request.url).search) cache.put(request, res.clone()).catch(() => {});
    return res;
  } catch {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw new Error('offline');
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const refresh = fetch(request)
    .then((res) => {
      if (res.ok || res.type === 'opaque') cache.put(request, res.clone()).catch(() => {});
      return res;
    })
    .catch(() => undefined);
  return hit || (await refresh) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.endsWith('/sw.js')) return; // always from the network so updates are noticed
    if (url.pathname.startsWith(SITE + 'api/')) return; // license checks must never be answered from cache
    if (request.mode === 'navigate') {
      if (!url.pathname.startsWith(BASE) && url.pathname + '/' !== BASE) return; // sales pages: plain network
      return event.respondWith(navigate(request));
    }
    if (url.pathname.includes('/_next/static/')) return event.respondWith(cacheFirst(request, ASSETS));
    return event.respondWith(networkFirst(request));
  }

  // Bangla web fonts: keep them for offline use.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(request, ASSETS));
  }
});
