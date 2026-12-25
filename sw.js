const APP_VERSION = '49';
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
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(req).then((res) => {
      clearTimeout(timer);
      resolve(res);
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Stale-while-revalidate for icons/images/manifest so logo renders in 0ms on splash!
  const isStaticAsset = /\.(png|jpg|jpeg|svg|webp|ico|webmanifest)$/i.test(url.pathname);
  if (isStaticAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          const networkPromise = fetch(req).then((res) => {
            if (res && res.status === 200) cache.put(req, res.clone());
            return res;
          }).catch(() => cached);
          return cached || networkPromise;
        })
      )
    );
    return;
  }

  // Network-first with fast 2.2s timeout fallback to cache for HTML/CSS/JS
  // (updates arrive immediately on good connections, zero hang on slow 4G!)
  const isHtml = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname === '/';
  const netReq = isHtml ? new Request(req.url, { cache: 'no-store' }) : req;

  event.respondWith(
    fetchWithTimeout(netReq, 2200)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((c) => c || (isHtml ? caches.match('./index.html') : undefined)))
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
  const targetUrl = (event.notification.data && event.notification.data.url) || './index.html';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});
