/* Guarda o app no aparelho para abrir sem internet. */
const NOME = 'fichario-d77e859b3114', ARQ = ["./","app.css","app.js","fonts/atkinson.woff2","fonts/gabarito.woff2","icons/icone-180.png","icons/icone-192.png","icons/icone-512.png","index.html","logic.js","manifest.webmanifest","store.js","sync.js","vendor/LICENCAS.txt","vendor/mammoth.js","vendor/pdf.js","vendor/pdf.worker.js","vendor/ts-fsrs.js"];
addEventListener('install', e => e.waitUntil(caches.open(NOME).then(c => c.addAll(ARQ.map(u => new Request(u, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('fichario-') && k !== NOME).map(k => caches.delete(k)))).then(() => clients.claim())));
addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.matchAll({ type: 'window' }).then(cs => cs[0] ? cs[0].focus() : clients.openWindow('./'))); });
addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
