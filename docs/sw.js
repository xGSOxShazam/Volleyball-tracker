const prefix = 'volleyball-command-';
const cacheName = prefix + 'v1';
const files = ['./', 'index.html', 'styles.css', 'app.mjs', 'model.mjs', 'sync.mjs',
  'manifest.webmanifest', 'assets/icon-192.png', 'assets/icon-512.png', 'assets/court.webp'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)))));
});
self.addEventListener('fetch', event => {
  const scope = self.registration.scope;
  if (event.request.method !== 'GET' || !event.request.url.startsWith(scope)) return;
  const url = event.request.mode === 'navigate' ? scope : event.request.url;
  if (!files.some(file => new URL(file, scope).href === url)) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    try {
      const response = await fetch(event.request);
      if (response.ok) await cache.put(url, response.clone());
      return response;
    } catch {
      return (await cache.match(url)) ?? Response.error();
    }
  }));
});
