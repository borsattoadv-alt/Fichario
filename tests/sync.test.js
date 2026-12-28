const test = require('node:test'), assert = require('node:assert/strict');
const Sync = require('../sync.js');
const hub = require('./hub.js');
const device = (docs, pc) => { const d = { docs, sync: async (conf, h) => { const r = await Sync.run({ conf, get: () => d.docs, pc, net: h.net }); d.docs = { ...d.docs, ...r.set, [Sync.STATE]: r.state }; r.del.forEach(k => delete d.docs[k]); d.docs = JSON.parse(JSON.stringify(d.docs)); return r; } }; return d; };
const clean = d => { const { [Sync.STATE]: _, ...o } = d.docs; return o; };
const s = lr => ({ d: 1, st: 1, di: 1, sc: 1, r: 1, l: 0, q: 2, lr });
const seed = () => ({ profile: { goal: 20 }, 'deck-a': { name: 'Eneida 1', lang: 'la', at: 1 }, 'cards-1': { deck: 'a', cards: { c1: { f: 'arma', b: 'armas' }, c2: { f: 'vir', b: 'homem' } } } });
const pair = async (docs = seed(), pc) => { const h = hub(), conf = await Sync.create('https://github.com/eu/dados', ' tok ', h.net), A = device(docs), B = device({}, pc); await A.sync(conf, h); await B.sync(conf, h); return { h, conf, A, B }; };

test('código: vai e volta, e recusa texto estranho', async () => {
  const conf = await Sync.create('eu/dados', 'tok', hub().net), code = Sync.makeCode(conf);
  assert.deepEqual(Sync.readCode(` ${code.slice(0, 20)}\n${code.slice(20)} `), conf);
  for (const x of ['', 'oi', 'FED1.xx', code.slice(0, -9)]) assert.equal(Sync.readCode(x), null);
});
test('create: recusa público e chave errada; prepara repositório vazio', async () => {
  await assert.rejects(Sync.create('eu/dados', 'tok', hub({ public: true }).net), { code: 'publico' });
  await assert.rejects(Sync.create('eu/dados', 'ruim', hub().net), { code: 'acesso' });
  const h = hub({ empty: true }); await Sync.create('eu/dados', 'tok', h.net); assert.ok(h.files['README.md']);
});
test('aparelho novo recebe tudo, e nada fica legível no repositório', async () => {
  const { h, A, B, conf } = await pair(); assert.deepEqual(clean(B), clean(A));
  const all = JSON.stringify([h.files, h.blobs]); for (const w of ['arma', 'Eneida', 'cards', 'profile', 'tok']) assert.ok(!all.includes(w), w);
  h.calls.length = 0; const r = await B.sync(conf, h); assert.equal(r.sent + r.got, 0); assert.equal(h.calls.length, 1);
});
test('estudo sem internet nos dois lados se soma, e só o que mudou é enviado', async () => {
  const { h, A, B, conf } = await pair();
  A.docs['cards-1'].cards.c1.s = s(50); A.docs['month-2026-12'] = { d: { '28': { a1: { x: 1, n: 3 } } } }; A.docs.profile.goal = 50;
  B.docs['cards-1'].cards.c1.s = s(40); B.docs['cards-1'].cards.c2.s = s(60); B.docs['month-2026-12'] = { d: { '28': { b1: { x: 1, n: 2 } } } }; B.docs.profile.vol = .2;
  assert.equal((await A.sync(conf, h)).sent, 3); await B.sync(conf, h); await A.sync(conf, h);
  assert.deepEqual(clean(A), clean(B)); const c = A.docs['cards-1'].cards;
  assert.equal(c.c1.s.lr, 50); assert.equal(c.c2.s.lr, 60); assert.deepEqual(Object.keys(A.docs['month-2026-12'].d['28']).sort(), ['a1', 'b1']); assert.deepEqual(A.docs.profile, { goal: 50, vol: .2 });
});
test('edição e apagamento chegam ao outro lado e não voltam', async () => {
  const { h, A, B, conf } = await pair({ ...seed(), 'deck-b': { name: 'Outro' }, 'cards-2': { deck: 'b', cards: { z: { f: '1', b: '2' } } } });
  A.docs['cards-1'].cards.c1.b = 'as armas'; A.docs['cards-1'].cards.c2 = null; A.docs['deck-a'].name = 'Novo nome'; delete A.docs['cards-2']; A.docs['deck-b'].x = 1;
  B.docs['cards-1'].cards.c2.s = s(9);
  await A.sync(conf, h); await B.sync(conf, h); await A.sync(conf, h);
  assert.deepEqual(clean(A), clean(B)); assert.equal(B.docs['cards-1'].cards.c1.b, 'as armas'); assert.equal(B.docs['cards-1'].cards.c2, null); assert.equal(B.docs['deck-a'].name, 'Novo nome'); assert.ok(!B.docs['cards-2']);
});
test('aparelho esvaziado recebe de volta, sem apagar a nuvem', async () => {
  const { h, A, B, conf } = await pair(); B.docs = { [Sync.STATE]: B.docs[Sync.STATE], profile: { goal: 20 } };
  await B.sync(conf, h); await A.sync(conf, h); assert.deepEqual(clean(B), clean(A)); assert.ok(A.docs['cards-1']);
});
test('mesmo baralho importado nos dois aparelhos vira um só, com o progresso dos dois', async () => {
  const h = hub(), conf = await Sync.create('eu/dados', 'tok', h.net), a = seed(), b = { 'deck-q': { name: 'Eneida  1', lang: 'la', at: 9 }, 'cards-9': { deck: 'q', cards: { k1: { f: 'arma', b: 'armas', s: s(70) }, k2: { f: 'vir', b: 'homem', s: s(5) }, k3: { f: 'cano', b: 'cantar' } } }, 'use-2026-12': { c: { k1: { pc: [4, 1, 0, 9, 1] } } } };
  a['cards-1'].cards.c2.s = s(80); const A = device(a), B = device(b, true); await A.sync(conf, h); await B.sync(conf, h); await A.sync(conf, h);
  assert.deepEqual(clean(A), clean(B)); assert.deepEqual(Object.keys(A.docs).filter(k => k.startsWith('deck-')), ['deck-a']);
  assert.equal(A.docs['cards-1'].cards.c1.s.lr, 70); assert.equal(A.docs['cards-1'].cards.c2.s.lr, 80); assert.deepEqual(A.docs['cards-9'], { deck: 'a', cards: { k3: { f: 'cano', b: 'cantar' } } }); assert.deepEqual(A.docs['use-2026-12'].c, { c1: { pc: [4, 1, 0, 9, 1] } });
});
test('envio simultâneo: o atrasado refaz a junção; mudança durante o envio não se perde', async () => {
  const { h, A, B, conf } = await pair(); A.docs['cards-1'].cards.c1.s = s(50); B.docs['cards-1'].cards.c2.s = s(60);
  h.before = async () => { await B.sync(conf, h); A.docs = { ...A.docs, 'cards-1': { deck: 'a', cards: { ...A.docs['cards-1'].cards, c1: { f: 'arma', b: 'armas', s: s(99) } } } }; };
  await A.sync(conf, h); assert.equal(A.docs['cards-1'].cards.c1.s.lr, 99); assert.equal(A.docs['cards-1'].cards.c2.s.lr, 60);
  await A.sync(conf, h); await B.sync(conf, h); assert.deepEqual(clean(A), clean(B)); assert.equal(B.docs['cards-1'].cards.c1.s.lr, 99);
});
test('dados só da Ágora: o celular ignora e não apaga', async () => {
  const h = hub(), conf = await Sync.create('eu/dados', 'tok', h.net), P = device({ ...seed(), 'pc-notas': { n: { a: { t: 1 } } } }, true), C = device({}), P2 = device({}, true);
  await P.sync(conf, h); await C.sync(conf, h); assert.ok(!C.docs['pc-notas']); C.docs.profile.goal = 5; await C.sync(conf, h); await P2.sync(conf, h); assert.deepEqual(P2.docs['pc-notas'], { n: { a: { t: 1 } } });
});
test('falhas: sem rede e código de outra chave não mudam nada', async () => {
  const { h, A, conf } = await pair(); A.docs.profile.goal = 9; h.down = true; await assert.rejects(A.sync(conf, h), { code: 'rede' }); assert.equal(A.docs.profile.goal, 9); h.down = false;
  const X = device({}); await assert.rejects(X.sync({ ...conf, key: Sync.another(conf).key }, h), { code: 'chave' }); assert.deepEqual(X.docs, {});
});
