/* Cache para que la app abra rápido y funcione con mala señal. El índice y el modelo se
   guardan la primera vez; la app y los datos se piden primero a la red para tomar las
   actualizaciones. */
const V = 'utcg-v30';
// Modelo, lector de texto, fuentes e imágenes: en un caché aparte que no se borra al actualizar la app.
const ASSETS = 'utcg-assets';
const SHELL = ['./', 'index.html', 'app.css?v=30', 'js/app.js?v=30', 'js/recog.js?v=30', 'js/ebay.js?v=30', 'js/lang.js?v=30', 'js/names.js?v=30', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/logo.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== ASSETS).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname === 'api.anthropic.com' || u.hostname === 'api.pokemontcg.io' || u.hostname === 'api.tcgdex.net' || u.hostname === 'mindicador.cl') return;
  const cacheFirst = u.pathname.includes('/model/') || u.pathname.includes('/ocr/') || /cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com|images\.(pokemontcg\.io|scrydex\.com)/.test(u.hostname + u.pathname);
  if (cacheFirst) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { if (res.ok || res.type === 'opaque') { const cl = res.clone(); caches.open(ASSETS).then(c => c.put(e.request, cl)); } return res; })));
  } else if (u.origin === location.origin) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(res => { if (res.ok) { const cl = res.clone(); caches.open(V).then(c => c.put(e.request, cl)); } return res; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  }
});
