/* Monta a versão independente: node solo/build.js <pasta de saída>
   app/ = site instalável e sem internet; Flashcards-em-Dia.html = arquivo único para abrir no computador. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..'), out = path.resolve(process.argv[2] || path.join(root, 'dist')), app = path.join(out, 'app');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const fonts = url => `@font-face{font-family:Gabarito;src:url(${url('gabarito')}) format("woff2");font-weight:400 900;font-display:swap}\n@font-face{font-family:"Atkinson Hyperlegible Next";src:url(${url('atkinson')}) format("woff2");font-weight:200 800;font-display:swap}\n`;
let html = read('index.html').replace(/<meta name="claude:search"[^>]*>\n/, '').replace(/<link rel="stylesheet" href="https:[^>]*>\n/, '');
const flag = '<script>window.FICHARIO_SOLO = true;</script>\n';

fs.mkdirSync(app, { recursive: true });
for (const d of ['vendor', 'solo/fonts', 'solo/icons']) fs.cpSync(path.join(root, d), path.join(app, path.basename(d)), { recursive: true });
for (const f of ['logic.js', 'store.js', 'sync.js', 'app.js']) fs.copyFileSync(path.join(root, f), path.join(app, f));
fs.writeFileSync(path.join(app, 'app.css'), fonts(n => `fonts/${n}.woff2`) + read('app.css'));
fs.writeFileSync(path.join(app, 'index.html'), html.replace('</head>', `<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icons/icone-192.png"><link rel="apple-touch-icon" href="icons/icone-180.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Flashcards">
<meta name="theme-color" content="#ffd84d"><meta name="robots" content="noindex">
${flag}</head>`));
fs.writeFileSync(path.join(app, 'manifest.webmanifest'), JSON.stringify({
  name: 'Flashcards em Dia', short_name: 'Flashcards', description: 'Flashcards com repetição programada', lang: 'pt-BR', id: './', start_url: './', scope: './', display: 'standalone',
  background_color: '#ffd84d', theme_color: '#ffd84d',
  icons: [192, 512].map(n => ({ src: `icons/icone-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any' })).concat({ src: 'icons/icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' })
}, null, 1));
const L = require('../logic.js');
fs.mkdirSync(path.join(app, 'lembretes'), { recursive: true });
for (const t of L.TIMES) fs.writeFileSync(path.join(app, 'lembretes', t.replace(':', '') + '.ics'), L.reminderICS(t, '20261228')); // no iPhone, só um arquivo servido abre o Calendário
const files = fs.readdirSync(app, { recursive: true }).map(f => f.replace(/\\/g, '/')).filter(f => fs.statSync(path.join(app, f)).isFile() && f !== 'sw.js' && !f.startsWith('lembretes/')).sort();
const hash = crypto.createHash('sha256'); files.forEach(f => hash.update(f).update(fs.readFileSync(path.join(app, f))));
fs.writeFileSync(path.join(app, 'sw.js'), `/* Guarda o app no aparelho para abrir sem internet. */
const NOME = 'fichario-${hash.digest('hex').slice(0, 12)}', ARQ = ${JSON.stringify(['./', ...files])};
addEventListener('install', e => e.waitUntil(caches.open(NOME).then(c => c.addAll(ARQ.map(u => new Request(u, { cache: 'reload' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('fichario-') && k !== NOME).map(k => caches.delete(k)))).then(() => clients.claim())));
addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.matchAll({ type: 'window' }).then(cs => cs[0] ? cs[0].focus() : clients.openWindow('./'))); });
addEventListener('fetch', e => { if (e.request.method === 'GET' && new URL(e.request.url).origin === location.origin) e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
`);

const safe = s => s.replace(/<\/script/gi, '<\\/script'), b64 = f => fs.readFileSync(path.join(root, f)).toString('base64');
let one = html.replace(/<link rel="stylesheet" href="app.css">/, () => `<link rel="icon" href="data:image/png;base64,${b64('solo/icons/icone-180.png')}">\n<style>\n${fonts(n => `data:font/woff2;base64,${b64(`solo/fonts/${n}.woff2`)}`)}${read('app.css')}</style>\n${flag}`);
one = one.replace('<script src="vendor/ts-fsrs.js">', () => ['pdf', 'pdf.worker', 'mammoth'].map(n => `<script type="text/plain" id="lib-${n}">${safe(read(`vendor/${n}.js`))}</script>\n`).join('') + '<script src="vendor/ts-fsrs.js">');
one = one.replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>\n${safe(read(f))}\n</script>`);
fs.writeFileSync(path.join(out, 'Flashcards-em-Dia.html'), one);
console.log('ok', files.length, 'arquivos');
