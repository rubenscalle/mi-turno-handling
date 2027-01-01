const CACHE = 'miturno-v80';
const FILES = ['.', 'index.html', 'css/app.css', 'js/ui.js', 'js/calc.js', 'js/tarifas.js', 'js/store.js', 'js/search.js', 'js/rotation.js', 'js/roster.js', 'js/roster-pdf.js', 'js/payslip-pdf.js', 'js/payslips.js', 'js/payslip-view.js', 'qr.png', 'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs', 'js/holidays.js', 'js/holidays-data.js', 'data/convenios.json', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
// Primero la red (para recibir cambios); sin conexión, la copia guardada.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
