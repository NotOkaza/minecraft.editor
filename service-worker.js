const CACHE_NAME = 'mc-editor-v4';
const APP_SHELL = ['./', './index.html', './manifest.json', './icon-192-v2.png', './icon-512-v2.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => { })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function refreshHtml(request, cache) {
  const response = await fetch(request.url, { cache: 'no-cache' });
  if (!response || !response.ok) return response;

  const newText = await response.clone().text();
  const old = (await cache.match(request)) || (await cache.match('./index.html'));
  const oldText = old ? await old.clone().text() : null;

  await cache.put(request, response.clone());
  await cache.put('./index.html', response.clone());

  if (oldText !== null && oldText !== newText) {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    clients.forEach((client) => client.postMessage({ type: 'HTML_UPDATED' }));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  if (event.request.mode === 'navigate' || event.request.destination === 'document') {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = (await cache.match(event.request)) || (await cache.match('./index.html'));
        const refresh = refreshHtml(event.request, cache).catch(() => cached);
        event.waitUntil(refresh.catch(() => { }));
        return cached || refresh;
      })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((response) => {
          if (event.request.url.startsWith(self.location.origin) && response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => cached);
    })
  );
});
