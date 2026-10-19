// PIN Store offline app shell. Never cache API, authentication, or private responses.
const CACHE = 'pin-store-shell-v2';
const ROUTES = new Set(['/', '/pos', '/products', '/parties', '/purchases', '/reports', '/settings', '/install']);
const PRECACHE = [...ROUTES, '/manifest.webmanifest', '/icons/store.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Keep the service worker installable if an individual route is temporarily unavailable.
    await Promise.allSettled(PRECACHE.map(path => cache.add(new Request(path, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => (key.startsWith('pin-store-shell-') ||
      key.startsWith('mudi-dokan-shell-')) && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;

  // Online-first navigation prevents a stale POS shell when a new release is published.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request);
        const privateResponse = /private|no-store/i.test(response.headers.get('cache-control') || '');
        if (response.ok && !response.redirected && !privateResponse && ROUTES.has(url.pathname)) {
          await cache.put(url.pathname, response.clone());
        }
        return response;
      } catch {
        return (await cache.match(url.pathname)) ||
          (await cache.match('/')) ||
          Response.error();
      }
    })());
    return;
  }

  // Cache immutable Next.js assets and public app icons, never business data.
  const asset = url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest';
  if (!asset) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      await cache.put(request, response.clone());
    }
    return response;
  })());
});
