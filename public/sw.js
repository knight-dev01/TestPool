/* TestPool + Workpool service worker.
   - Offline: saves the app's files (from /precache.json) so it opens without
     a connection, and keeps the last copy of data the app has fetched
     (GET /api/...) to show while offline.
   - Notifications: shows local and push notifications, opens the right page. */

const APP_CACHE = 'tp-app';
const API_CACHE = 'tp-api-v1';
/* Stamped with the build version by scripts/precache.mjs so this file changes
   on every deploy and browsers pick up the new worker straight away. */
const BUILD_VERSION = '__TP_BUILD_VERSION__';

/** HTML answers (the SPA fallback) must never be saved or served as app files. */
function isHtmlResponse(response) {
  return (response.headers.get('content-type') || '').includes('text/html');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const res = await fetch('/precache.json', {cache: 'no-store'});
        if (res.ok) {
          const {version, files} = await res.json();
          const cache = await caches.open(`${APP_CACHE}-${version}`);
          // One by one, so one missing file can't stop the rest being saved.
          await Promise.all(
            files.map(async (f) => {
              try {
                const res = await fetch(new Request(f, {cache: 'reload'}));
                // Never save the SPA fallback page (text/html) as a script file.
                if (res.ok && (f === '/' || !isHtmlResponse(res))) await cache.put(f, res);
              } catch {
                // skipped: saved at runtime instead
              }
            }),
          );
        }
      } catch {
        // offline on first install: files are saved as they are used instead
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Keep only the newest app files (and the API copies).
      const names = await caches.keys();
      const appCaches = names.filter((n) => n.startsWith(`${APP_CACHE}-`));
      let newest = null;
      try {
        const res = await fetch('/precache.json', {cache: 'no-store'});
        if (res.ok) newest = `${APP_CACHE}-${(await res.json()).version}`;
      } catch {
        // offline: keep everything
      }
      if (newest && appCaches.includes(newest)) {
        await Promise.all(appCaches.filter((n) => n !== newest).map((n) => caches.delete(n)));
      }
      await self.clients.claim();
    })(),
  );
});

async function fromAnyAppCache(request) {
  const names = (await caches.keys()).filter((n) => n.startsWith(`${APP_CACHE}-`)).reverse();
  const path = new URL(request.url).pathname;
  for (const n of names) {
    const hit = await (await caches.open(n)).match(request, {ignoreSearch: request.mode === 'navigate'});
    // Ignore an earlier poisoned entry: HTML saved where a script belongs.
    if (hit && request.mode !== 'navigate' && path.startsWith('/assets/') && isHtmlResponse(hit)) continue;
    if (hit) return hit;
  }
  return undefined;
}

async function putInAppCache(request, response) {
  const names = (await caches.keys()).filter((n) => n.startsWith(`${APP_CACHE}-`));
  const cache = await caches.open(names[names.length - 1] || `${APP_CACHE}-runtime`);
  await cache.put(request, response);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Pages: always try the network (fresh code), fall back to the saved app.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
            void putInAppCache(new Request('/'), res.clone());
          }
          return res;
        } catch {
          return (await fromAnyAppCache(new Request('/'))) || new Response('You are offline.', {status: 503});
        }
      })(),
    );
    return;
  }

  // Data: network first; while offline, the last saved copy (marked as such).
  if (url.pathname.startsWith('/api/')) {
    if (url.pathname.startsWith('/api/auth/') || url.pathname.startsWith('/api/drive/')) return;
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res.ok) {
            const copy = res.clone();
            void caches.open(API_CACHE).then((c) => c.put(req.url, copy));
          }
          return res;
        } catch {
          const hit = await (await caches.open(API_CACHE)).match(req.url);
          if (!hit) throw new TypeError('offline');
          const headers = new Headers(hit.headers);
          headers.set('x-tp-offline', '1');
          return new Response(await hit.blob(), {status: 200, headers});
        }
      })(),
    );
    return;
  }

  // App files (hashed, never change): saved copy first, then the network.
  if (/^\/(assets|illustrations)\//.test(url.pathname) || /\.(png|svg|ico|webmanifest|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const hit = await fromAnyAppCache(req);
        if (hit) return hit;
        const res = await fetch(req);
        // The SPA fallback answers missing chunks with index.html (200):
        // passing it through fails honestly, but never cache it as the chunk.
        if (res.ok && !isHtmlResponse(res)) void putInAppCache(req, res.clone());
        return res;
      })(),
    );
  }
});

/* Signing out clears the saved data copies. */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'tp-clear-data') {
    event.waitUntil(caches.delete(API_CACHE));
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = data.title || 'TestPool';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/favicon.ico',
      badge: '/favicon.ico',
      tag: data.tag || 'testpool',
      data: {url: data.url || '/'},
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients
      .matchAll({type: 'window', includeUncontrolled: true})
      .then((list) => {
        for (const client of list) {
          if ('focus' in client) {
            client.focus();
            if ('navigate' in client) return client.navigate(url);
            return undefined;
          }
        }
        return self.clients.openWindow(url);
      }),
  );
});
