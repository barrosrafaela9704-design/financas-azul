const APP_VERSION = '89';
const CACHE_NAME = `jr-finance-v${APP_VERSION}`;
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/defaults.js',
  './js/supabase.js',
  './js/db.js',
  './js/importer.js',
  './js/report.js',
  './js/assistant.js',
  './js/push.js',
  './js/ui.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/logo-badge.png',
  './icons/logo-banner.png',
  './icons/logo-light.png',
  './icons/jr-mark-light.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'SW_UPDATED', version: APP_VERSION });
        });
      })
  );
});

function fetchWithTimeout(req, ms) {
  if (typeof AbortController === 'undefined') return fetch(req);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(req, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Stale-while-revalidate for icons/images/manifest (ignoreSearch matches ?v=45 in precache!)
  const isStaticAsset = /\.(png|jpg|jpeg|svg|webp|ico|webmanifest)$/i.test(url.pathname);
  if (isStaticAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req, { ignoreSearch: true }).then((cached) => {
          const networkPromise = fetch(req).then((res) => {
            if (res && res.status === 200) cache.put(req, res.clone());
            return res;
          }).catch(() => cached || new Response('', { status: 503 }));
          event.waitUntil(networkPromise);
          return cached || networkPromise;
        })
      )
    );
    return;
  }

  // Cache-first for versioned CSS/JS assets (eliminates version skew on slow 4G — updates arrive atomically with APP_VERSION!)
  const isCodeAsset = /\.(css|js)$/i.test(url.pathname);
  if (isCodeAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          return fetchWithTimeout(req, 4000).then((res) => {
            if (res && res.status === 200) cache.put(req, res.clone());
            return res;
          }).catch(() => new Response('', { status: 503 }));
        })
      )
    );
    return;
  }

  // Network-first with fast 2.5s timeout fallback to cache for HTML navigation
  const isHtml = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname === '/';
  const netReq = isHtml ? new Request(req.url, { cache: 'no-store' }) : req;

  event.respondWith(
    fetchWithTimeout(netReq, 2500)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true }).then((c) =>
          c || (isHtml ? caches.match('./index.html', { ignoreSearch: true }) : null) || new Response('', { status: 503 })
        )
      )
  );
});

// Web Push notification received (even when the app is closed!)
self.addEventListener('push', (event) => {
  let payload = { title: 'Novo aviso', body: 'Você tem uma novidade no app.', url: './index.html' };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch (_) {
    try {
      if (event.data) payload.body = event.data.text();
    } catch (_) {}
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title || 'JR Finance', {
        body: payload.body || '',
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
        tag: payload.tag || 'jr-finance-push',
        renotify: true,
        data: { url: payload.url || './index.html' }
      }),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'PUSH_RECEIVED', notification: payload });
        });
      })
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data && event.notification.data.url) || './index.html';
  const target = new URL(rawUrl, self.registration.scope);
  target.searchParams.set('openNotifications', '1');
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && client.url.startsWith(self.registration.scope) && 'focus' in client) {
          return client.focus().then((focused) => {
            const c = focused || client;
            if (c && c.postMessage) c.postMessage({ type: 'OPEN_NOTIFICATIONS' });
            return c;
          });
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(target.href).then((opened) => {
          if (opened && opened.postMessage) opened.postMessage({ type: 'OPEN_NOTIFICATIONS' });
          return opened;
        });
      }
    })
  );
});
