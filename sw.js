const CACHE = 'forge-v3';
const SHELL = [
  './', './index.html', './manifest.json', './styles.css',
  './js/storage.js', './js/data.js', './js/ranks.js', './js/charts.js', './js/app.js'
];
const CDN = [
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js',
  'https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Inter:wght@400;500;600;700&display=swap'
];
const CDN_HOSTS = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.allSettled([
      ...SHELL.map(url => cache.add(new Request(url, { cache: 'reload' }))),
      ...CDN.map(async url => cache.put(url, await fetch(url, { mode: 'no-cors' })))
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('forge-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const local = url.origin === self.location.origin;
  if (!local && !CDN_HOSTS.includes(url.hostname)) return;

  const network = fetch(req).then(async res => {
    if (res.ok || res.type === 'opaque') {
      const copy = res.clone();
      const cache = await caches.open(CACHE);
      await cache.put(req, copy);
    }
    return res;
  });
  event.waitUntil(network.catch(() => {}));

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Cache-first para todo; `network` (arriba) refresca la copia en segundo plano.
    const navigate = req.mode === 'navigate';
    const hit = await cache.match(req, { ignoreSearch: navigate })
      || (navigate && await cache.match('./index.html'));
    if (hit) return hit;
    try { return await network; }
    catch { return Response.error(); }
  })());
});
