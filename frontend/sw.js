/* ==========================================================================
   Bonsole · Service Worker
   Precarga del "app shell" + caché de estáticos y de /media/.
   Las peticiones /api/ NUNCA se interceptan ni se cachean: van directo a la
   red, también cuando son navegaciones, para no almacenar datos privados.
   La versión (20261129093843) y el listado de precarga (precache-manifest.js)
   se generan en el despliegue: cualquier cambio invalida la caché anterior.
   ========================================================================== */
/* eslint-disable no-restricted-globals */
const VERSION = '20261129113416';
const SHELL_CACHE = 'bonsole-shell-' + VERSION;
const IMG_CACHE = 'bonsole-img-' + VERSION;
const KEEP = [SHELL_CACHE, IMG_CACHE];

// Listado de precarga generado en el despliegue (tools/gen_precache.py).
try {
  importScripts('/js/precache-manifest.js?v=' + VERSION);
} catch {
  /* sin manifiesto: se usa el shell mínimo de abajo */
}

const FALLBACK_SHELL = [
  '/',
  '/index.html',
  '/offline.html',
  '/css/styles.css?v=' + VERSION,
  '/js/main.js?v=' + VERSION,
  '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const list = (self.BONSOLE_PRECACHE && self.BONSOLE_PRECACHE.length)
        ? self.BONSOLE_PRECACHE
        : FALLBACK_SHELL;
      const cache = await caches.open(SHELL_CACHE);
      // `cache: 'reload'` evita servir copias obsoletas de la caché HTTP.
      await Promise.allSettled(list.map((url) => cache.add(new Request(url, { cache: 'reload' }))));
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // Borrado explícito de la caché heredada de API (datos privados).
      await caches.delete('bonsole-api');
      // Cualquier otra caché que no esté en la lista permitida también se borra.
      await Promise.all(
        keys.filter((k) => k !== 'bonsole-api' && !KEEP.includes(k)).map((k) => caches.delete(k))
      );
      if (self.registration.navigationPreload) {
        try {
          await self.registration.navigationPreload.enable();
        } catch {
          /* noop */
        }
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

const isApi = (url) => url.pathname === '/api' || url.pathname.startsWith('/api/');
const isMedia = (url) =>
  url.pathname.startsWith('/media/') || /\.(png|jpe?g|webp|gif|svg|avif|ico)$/i.test(url.pathname);

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // CDN/fuentes externas: sin interceptar

  // /api/ va directo a la red, incluso en navegaciones: nunca se cachea ni
  // se sirve como app shell. Sin respondWith => el navegador gestiona la petición.
  if (isApi(url)) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }
  if (isMedia(url)) {
    event.respondWith(cacheFirstImage(request));
    return;
  }
  // JS/CSS sin query string (imports internos): red primero para no mezclar
  // módulos de versiones distintas tras un despliegue.
  if (/\.(js|css)$/i.test(url.pathname)) {
    event.respondWith(networkFirstStatic(request));
    return;
  }
  event.respondWith(staleWhileRevalidate(request));
});

/** Navegaciones: red primero; si falla, sirve el shell cacheado. */
async function networkFirst(request) {
  const url = new URL(request.url);
  const isShellRoot = url.pathname === '/' || url.pathname === '/index.html';
  const cache = await caches.open(SHELL_CACHE);
  try {
    const fresh = await fetch(request);
    // Solo '/' y '/index.html' se guardan como '/index.html'. Cualquier otra
    // navegación se devuelve sin cachear. Guarda defensiva: nunca /api/.
    if (isShellRoot && fresh && fresh.ok && !isApi(url)) {
      cache.put('/index.html', fresh.clone()).catch(() => {});
    }
    return fresh;
  } catch {
    return (await cache.match('/index.html')) || (await cache.match('/offline.html')) || Response.error();
  }
}

/** Imágenes y media: caché primero (con relleno en segundo plano). */
async function cacheFirstImage(request) {
  const cache = await caches.open(IMG_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  try {
    const fresh = await fetch(request);
    if (fresh && (fresh.ok || fresh.type === 'opaque')) cache.put(request, fresh.clone());
    return fresh;
  } catch {
    return (await cache.match('/icons/icon-192.png')) || Response.error();
  }
}

/** JS/CSS: red primero, caché solo si no hay conexión. */
async function networkFirstStatic(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) cache.put(request, fresh.clone());
    return fresh;
  } catch {
    return (await cache.match(request)) || Response.error();
  }
}

/** HTML/manifiesto y otros estáticos: sirve de caché y actualiza en segundo plano. */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((fresh) => {
      if (fresh && fresh.ok) cache.put(request, fresh.clone());
      return fresh;
    })
    .catch(() => null);
  return cached || (await network) || Response.error();
}
