/* FreshPantry – Offline-Cache */
const V = 'fp-v2.0.6';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'lib.js', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'vendor/fb-core.js', 'vendor/fb-ai.js', 'vendor/fb-4HB52KSH.js', 'vendor/barcode-polyfill.js', 'vendor/zxing_reader.wasm'];
const LAZY = ['tess/tesseract.min.js', 'tess/worker.min.js', 'tess/tesseract-core-simd-lstm.wasm.js', 'tess/tesseract-core-lstm.wasm.js', 'tess/deu-traineddata-gz.b64.txt'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then(async (c) => { await c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))); c.addAll(LAZY).catch(() => {}); }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('fp-') && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  const own = u.origin === location.origin;
  const fonts = u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';
  const off = u.hostname.endsWith('openfoodfacts.org') && /\/images\//.test(u.pathname);
  if (own && u.pathname.endsWith('/version.json')) return; // immer frisch
  if (!own && !fonts && !off) return; // Firestore, KI, Open-Food-Facts-API nicht anfassen
  e.respondWith(caches.open(V).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: own && e.request.mode === 'navigate' });
    const net = fetch(e.request).then((r) => { if (r && (r.ok || r.type === 'opaque')) c.put(e.request, r.clone()); return r; })
      .catch(() => hit || (e.request.mode === 'navigate' ? c.match('index.html') : undefined));
    return hit || net;
  }));
});
