const CACHE = 'kb-v176';
const FILES = ['./', 'index.html', 'styles.css', 'core.js', 'views.js', 'share.js', 'draft.js', 'patterns.js', 'charts.js', 'wizard.js', 'wizpat.js', 'stats.js', 'info.js', 'media.js', 'notes.js', 'series.js', 'goals.js', 'pace.js', 'follow.js', 'symchart.js', 'backup.js', 'vendor/pdf.min.js', 'vendor/pdf.worker.min.js', 'main.js', 'manifest.json', 'icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// network-first so edits show up; fall back to cache offline
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
