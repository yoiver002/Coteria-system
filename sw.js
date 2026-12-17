const CACHE_NAME = 'coteria-pwa-v2';

const CORE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './script.js',
  './manifest.json'
];

const OPTIONAL_ASSETS = [
  './icon.svg',
  './icon-192.png',
  './icon-512.png'
];

function isValidResponseForRequest(request, response) {
  if (!response || !response.ok || response.type !== 'basic') return false;

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const pathname = new URL(request.url).pathname.toLowerCase();

  if (pathname.endsWith('.css')) {
    return contentType.includes('text/css');
  }
  if (pathname.endsWith('.js')) {
    return contentType.includes('javascript') || contentType.includes('ecmascript');
  }
  if (pathname.endsWith('.json')) {
    return contentType.includes('json');
  }
  if (request.mode === 'navigate' || pathname.endsWith('.html')) {
    return contentType.includes('text/html');
  }
  return true;
}

async function cacheIndividually(cache, urls) {
  await Promise.allSettled(
    urls.map(async (url) => {
      try {
        const req = new Request(url, { cache: 'reload' });
        const res = await fetch(req);
        if (isValidResponseForRequest(req, res)) {
          await cache.put(url, res.clone());
        }
      } catch {
        // Ignorar fallos individuales para no abortar la instalación
      }
    })
  );
}

// Instalación: precarga tolerante a fallos
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cacheIndividually(cache, CORE_ASSETS);
      await cacheIndividually(cache, OPTIONAL_ASSETS);
    })
  );
  self.skipWaiting();
});

// Activación: limpieza total de cachés antiguas
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

// Control manual de actualización desde el cliente
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Estrategia híbrida:
// - Network-First para HTML, CSS y JS (evita pantallas sin estilos o desincronizadas)
// - Stale-While-Revalidate para imágenes, iconos y resto de recursos
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin !== self.location.origin) return;

  const pathname = url.pathname.toLowerCase();
  const isCriticalAsset =
    request.mode === 'navigate' ||
    pathname.endsWith('.html') ||
    pathname.endsWith('.css') ||
    pathname.endsWith('.js') ||
    pathname.endsWith('.json') ||
    pathname === '/' ||
    pathname.endsWith('/');

  if (isCriticalAsset) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (isValidResponseForRequest(request, networkResponse)) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(request, { ignoreSearch: true });
          if (cached) return cached;

          if (request.mode === 'navigate') {
            const fallbackHtml = await caches.match('./index.html', { ignoreSearch: true });
            if (fallbackHtml) return fallbackHtml;
          }

          return new Response('', {
            status: 503,
            statusText: 'Offline - Recurso no disponible en caché'
          });
        })
    );
    return;
  }

  // Recursos estáticos no críticos (iconos, imágenes, etc.)
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cachedResponse) => {
      const fetchPromise = fetch(request)
        .then((networkResponse) => {
          if (isValidResponseForRequest(request, networkResponse)) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(() => cachedResponse || new Response('', { status: 503, statusText: 'Offline' }));

      return cachedResponse || fetchPromise;
    })
  );
});
