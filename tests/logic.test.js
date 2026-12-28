const { test } = require('node:test');
const assert = require('node:assert');

globalThis.FSRS = require('../vendor/ts-fsrs.js');
const Logic = require('../logic.js');

const DAY_MS = 864e5;
const T0 = Date.UTC(2026, 0, 10, 12);

// ---------- parseFile ----------

test('parseFile reads a deck object with Portuguese keys', () => {
  const txt = JSON.stringify({
    baralho: 'Inglês', idioma: 'en',
    cartoes: [{ frente: 'cat', verso: 'gato', dica: 'animal', exemplo: 'The cat sleeps.' }]
  });
  const [deck] = Logic.parseFile(txt);
  assert.equal(deck.name, 'Inglês');
  assert.equal(deck.lang, 'en');
  assert.deepEqual(deck.cards, [{ f: 'cat', b: 'gato', h: 'animal', ex: 'The cat sleeps.' }]);
});

test('parseFile reads {baralhos:[...]} as several decks', () => {
  const txt = JSON.stringify({
    baralhos: [
      { nome: 'A', cartoes: [{ frente: 'x', verso: 'y' }] },
      { nome: 'B', cartoes: [{ frente: 'p', verso: 'q' }] }
    ]
  });
  const decks = Logic.parseFile(txt);
  assert.deepEqual(decks.map(d => d.name), ['A', 'B']);
  assert.deepEqual(decks[1].cards, [{ f: 'p', b: 'q' }]);
});

test('parseFile unwraps JSON inside a code fence', () => {
  const txt = 'Aqui está:\n```json\n[{"frente":"oi","verso":"hi"}]\n```';
  const [deck] = Logic.parseFile(txt);
  assert.deepEqual(deck.cards, [{ f: 'oi', b: 'hi' }]);
});

test('parseFile accepts a plain array of cards', () => {
  const cards = Logic.parseFile(JSON.stringify([{ frente: 'a', verso: 'b' }, { frente: 'c', verso: 'd' }]))[0].cards;
  assert.deepEqual(cards, [{ f: 'a', b: 'b' }, { f: 'c', b: 'd' }]);
});

test('parseFile reads CSV with ; separator and header row', () => {
  const [deck] = Logic.parseFile('frente;verso\ncão;dog\ngato;cat');
  assert.deepEqual(deck.cards, [{ f: 'cão', b: 'dog' }, { f: 'gato', b: 'cat' }]);
});

test('parseFile reads CSV with , separator, quoted cells, escaped quotes and multi-line cells', () => {
  const txt = 'frente,verso\n"casa","house"\n"mesa","""table"""\n"linha","uma\nduas"';
  const [deck] = Logic.parseFile(txt);
  assert.deepEqual(deck.cards, [
    { f: 'casa', b: 'house' },
    { f: 'mesa', b: '"table"' },
    { f: 'linha', b: 'uma\nduas' }
  ]);
});

test('parseFile reads Anki tab export with # header lines and HTML', () => {
  const txt = '#separator:tab\n#html:true\nhola\t<b>hello</b><br>world\nadios\tbye';
  const [deck] = Logic.parseFile(txt);
  assert.deepEqual(deck.cards, [{ f: 'hola', b: 'hello\nworld' }, { f: 'adios', b: 'bye' }]);
});

test('parseFile reads P:/R: pairs, keeping multi-line answers', () => {
  const txt = 'P: What is 2+2?\nR: four\n\nP: Capital?\nR: Paris\nor Lyon';
  const [deck] = Logic.parseFile(txt);
  assert.deepEqual(deck.cards, [
    { f: 'What is 2+2?', b: 'four' },
    { f: 'Capital?', b: 'Paris\nor Lyon' }
  ]);
});

test('parseFile reads "frente :: verso" lines', () => {
  const [deck] = Logic.parseFile('casa :: house\ngato :: cat');
  assert.deepEqual(deck.cards, [{ f: 'casa', b: 'house' }, { f: 'gato', b: 'cat' }]);
});

test('parseFile on prose where every line has commas does not throw (reports output)', () => {
  const txt = 'Esta frase, aqui, tem vírgula, sim\nOutra linha, também, com, vírgulas, muitas\nterceira, linha, aqui, ok';
  const decks = Logic.parseFile(txt);
  assert.ok(Array.isArray(decks));
  // Current behaviour: prose is silently turned into garbage cards, e.g. f:'Esta frase', b:'aqui'.
  // Recorded here as documentation, not as a desired outcome.
});

// ---------- grade / interval ----------

test('grade: new -> Good x3 makes the due date grow each time', () => {
  let s = null, now = T0;
  const dues = [];
  for (let i = 0; i < 4; i++) {
    s = Logic.grade(s, 3, 0.9, now);
    dues.push(s.d);
    now = s.d;
  }
  for (let i = 1; i < dues.length; i++) assert.ok(dues[i] > dues[i - 1], `due ${i} should be after due ${i - 1}`);
  assert.equal(s.r, 4);
});

test('grade: a lapse (Again) shortens the interval, then Good grows it again', () => {
  let s = null, now = T0;
  const intervals = [];
  for (let i = 0; i < 4; i++) {
    s = Logic.grade(s, 3, 0.9, now);
    intervals.push(s.d - now);
    now = s.d;
  }
  s = Logic.grade(s, 1, 0.9, now);
  const lapseInterval = s.d - now;
  assert.equal(s.l, 1, 'lapse counted');
  assert.ok(lapseInterval < intervals[intervals.length - 1], 'interval after Again must be shorter than the last Good interval');
  now = s.d;
  s = Logic.grade(s, 3, 0.9, now);
  assert.ok(s.d - now > lapseInterval, 'Good after the lapse must schedule further out again');
});

test('interval labels: min, h, dia/dias, meses, ano/anos', () => {
  assert.equal(Logic.interval(60e3), '1 min');
  assert.equal(Logic.interval(5 * 60e3), '5 min');
  assert.equal(Logic.interval(2 * 3600e3), '2 h');
  assert.equal(Logic.interval(DAY_MS), '1 dia');
  assert.equal(Logic.interval(5 * DAY_MS), '5 dias');
  assert.equal(Logic.interval(60 * DAY_MS), '2 meses');
  assert.equal(Logic.interval(400 * DAY_MS), '1,1 ano');
  assert.equal(Logic.interval(800 * DAY_MS), '2,2 anos');
});

// ---------- buildQueue ----------

test('buildQueue: due cards come first, future cards are left out', () => {
  const dueCard = { id: 'due', s: { d: Date.UTC(2020, 0, 1) } };
  const future = { id: 'future', s: { d: Date.UTC(2099, 0, 1) } };
  const fresh = { id: 'new1' };
  const q = Logic.buildQueue([future, fresh, dueCard], 5);
  assert.equal(q[0], 'due');
  assert.ok(!q.includes('future'));
  assert.ok(q.includes('new1'));
});

test('buildQueue: respects the new-card limit', () => {
  const cards = [1, 2, 3, 4, 5].map(i => ({ id: 'n' + i }));
  const q = Logic.buildQueue(cards, 2);
  assert.equal(q.length, 2);
  assert.deepEqual(q, ['n1', 'n2']);
});

// ---------- sumDays ----------

test('sumDays merges iPhone and computer parts of the same day', () => {
  const months = {
    '2026-01': {
      d: {
        '10': {
          iphone: { x: 10, n: 5, ok: 3, nw: 1, t: 20, cb: 2 },
          pc: { x: 5, n: 2, ok: 1, nw: 0, t: 5, cb: 4 }
        }
      }
    }
  };
  const days = Logic.sumDays(months);
  assert.deepEqual(days['2026-01-10'], { x: 15, n: 7, ok: 4, nw: 1, t: 25, cb: 4 });
});

// ---------- streak ----------

test('streak: today empty but yesterday studied still counts', () => {
  const now = new Date(2026, 0, 10, 12);
  const days = { '2026-01-09': { n: 3 }, '2026-01-08': { n: 1 } };
  assert.equal(Logic.streak(days, now), 2);
  assert.equal(Logic.streak({ '2026-01-09': { n: 3 }, '2026-01-10': { n: 1 } }, now), 2);
  assert.equal(Logic.streak({}, now), 0);
});

test('bestStreak: finds the longest run across a gap', () => {
  const days = { '2026-01-06': { n: 1 }, '2026-01-08': { n: 1 }, '2026-01-09': { n: 2 }, '2026-01-10': { n: 3 } };
  assert.equal(Logic.bestStreak(days), 3);
});

// ---------- levelAt ----------

test('levelAt: boundaries at 0, 120 and 360 XP', () => {
  assert.deepEqual(Logic.levelAt(0), { l: 1, from: 0, to: 120, pct: 0 });
  assert.equal(Logic.levelAt(119).l, 1);
  assert.equal(Logic.levelAt(119).pct, 99);
  assert.deepEqual(Logic.levelAt(120), { l: 2, from: 120, to: 360, pct: 0 });
  assert.equal(Logic.levelAt(359).l, 2);
  assert.deepEqual(Logic.levelAt(360), { l: 3, from: 360, to: 720, pct: 0 });
});

// ---------- checkTyped ----------

test('checkTyped: ignores case, accents, parentheses and leading articles', () => {
  assert.equal(Logic.checkTyped('sao paulo', 'São Paulo'), 2);
  assert.equal(Logic.checkTyped('CAFÉ', 'café'), 2);
  assert.equal(Logic.checkTyped('house', 'the house'), 2);
  assert.equal(Logic.checkTyped('a casa', 'casa'), 2);
  assert.equal(Logic.checkTyped('Paris', 'Paris (cidade)'), 2);
});

test('checkTyped: a small typo scores 1', () => {
  assert.equal(Logic.checkTyped('helo', 'hello'), 1);
});

test('checkTyped: wrong or empty answers score 0', () => {
  assert.equal(Logic.checkTyped('xyz', 'the house'), 0);
  assert.equal(Logic.checkTyped('', 'the house'), 0);
  assert.equal(Logic.checkTyped('   ', 'the house'), 0);
});

// ---------- splitText ----------

test('splitText: loses no characters when joined back', () => {
  const text = 'Primeira linha\nSegunda linha\nTerceira linha\n'.repeat(20);
  assert.equal(Logic.splitText(text, 3).join(''), text);
});

// ---------- mergeDocs ----------

test('mergeDocs: soma dois aparelhos sem perder revisões nem ressuscitar cartões', () => {
  const s = lr => ({ d: 1, st: 1, di: 1, sc: 1, r: 1, l: 0, q: 2, lr });
  const mine = {
    'deck-a': { name: 'A' }, 'deck-z': { name: 'Z', x: 1 },
    'cards-1': { deck: 'a', cards: { c1: { f: 'x', b: 'y', s: s(50) }, c2: { f: 'm', b: 'n' }, c3: null } },
    'month-2026-12': { d: { '27': { s1: { x: 10, n: 1 } } } }, profile: { goal: 30, buys: { b1: { p: 5 } } }
  };
  const theirs = {
    'deck-a': { name: 'Velho' }, 'deck-z': { name: 'Z' }, 'deck-n': { name: 'N' }, people: { list: {} },
    'cards-1': { deck: 'a', cards: { c1: { f: 'x', b: 'y', s: s(40) }, c2: { f: 'm', b: 'n', s: s(60) }, c3: { f: 'volta', b: 'não' }, c4: { f: 'novo', b: 'q' } } },
    'month-2026-12': { d: { '27': { s1: { x: 10, n: 1 }, s2: { x: 20, n: 2 } } } }, profile: { goal: 10, buys: { b2: { p: 7 } } }
  };
  const o = Logic.mergeDocs(mine, theirs);
  assert.deepEqual(Object.keys(o['cards-1'].cards).sort(), ['c2', 'c4']);
  assert.equal(o['cards-1'].cards.c2.s.lr, 60);
  assert.deepEqual(o['month-2026-12'], { d: { '27': { s2: { x: 20, n: 2 } } } });
  assert.deepEqual(o.profile.buys, { b1: { p: 5 }, b2: { p: 7 } });
  assert.equal(o.profile.goal, undefined);
  assert.deepEqual(o['deck-n'], { name: 'N' });
  assert.ok(!o['deck-a'] && !o['deck-z'] && !o.people);
});

test('parseFile: JSON com frase da IA antes e depois', () => {
  const r = Logic.parseFile('Claro! Aqui está:\n{"baralho":"X","cartoes":[{"frente":"a","verso":"b"}]}\nBons estudos!');
  assert.equal(r[0].name, 'X'); assert.equal(r[0].cards.length, 1);
});

// ---------- planImport ----------

test('planImport: atualiza o conteúdo pela frente, sem tocar na revisão', () => {
  const s = { d: 1, st: 1, di: 1, sc: 1, r: 3, l: 0, q: 2, lr: 9 };
  const mine = [
    { id: 'copia', name: 'Eneida 1', lang: 'la', cards: [{ id: 'z', f: 'arma', b: 'armas' }] },
    { id: 'a', name: 'Eneida 1', lang: 'la', cards: [{ id: '1', f: 'arma', b: 'armas', ex: 'arma virumque', et: 'I, 1', s }, { id: '2', f: 'vir', b: 'homem', h: 'masc.' }, { id: '3', f: 'só aqui', b: 'x' }] },
    { id: 'b', name: 'Eneida 1', lang: '', cards: [] }
  ];
  const [p, q] = Logic.planImport(mine, [
    { name: 'Eneida 1', lang: 'la', cards: [{ f: 'arma', b: 'armas', ex: 'arma virumque', et: 'Canto as armas\nI, 1', s: { r: 99 } }, { f: 'vir', b: 'homem' }, { f: 'cano', b: 'cantar' }] },
    { name: 'Outro', lang: 'la', cards: [{ f: 'arma', b: 'armas' }] }
  ]);
  assert.equal(p.id, 'a'); // entre dois de mesmo nome, vale o que já foi estudado
  assert.equal(p.edits.length, 1); assert.equal(p.edits[0].card.id, '1');
  assert.deepEqual(p.edits[0].o, { et: 'Canto as armas\nI, 1' });
  assert.equal(p.same, 1); assert.deepEqual(p.fresh.map(c => c.f), ['cano']);
  assert.equal(q.id, null); assert.equal(q.fresh.length, 1);
});

// ---------- uso, dificuldade e lembrete ----------

test('diagnose: classifica a dificuldade, aproveitando o histórico antigo', () => {
  const s = o => ({ d: 1, st: 5, di: 5, sc: 1, r: 4, l: 0, q: 2, lr: 1, ...o });
  const cards = [{ id: 'novo' }, { id: 'erra', s: s({ q: 1 }) }, { id: 'antigo', s: s({ r: 9, l: 3 }) }, { id: 'lento', s: s({}) }, { id: 'bem', s: s({}) }, { id: 'firme', s: s({ st: 40, r: 9, l: 2 }) }];
  const use = Logic.sumUse([{ c: { erra: { a: [2, 1, 0, 10, 1] }, lento: { a: [4, 0, 0, 160, 1] }, bem: { a: [4, 0, 0, 16, 1] } } }, { c: { erra: { a: [2, 1, 0, 10, 1], b: null } } }]);
  assert.deepEqual(use.erra, { n: 4, e: 2, h: 0, t: 20 });
  const r = Logic.diagnose(cards, use);
  assert.deepEqual(r.map(x => x.kind), ['novo', 'fixar', 'esquece', 'esforco', 'ok', 'firme']);
  assert.deepEqual(Logic.hardest(r).map(x => x.c.id).sort(), ['antigo', 'erra', 'lento']);
});

test('weakDecks: ordena pela dificuldade e ignora baralho com poucas respostas', () => {
  const x = (deck, n, e, kind) => ({ c: { deck }, n, e, kind });
  assert.deepEqual(Logic.weakDecks([x('a', 10, 1, 'ok'), x('b', 10, 6, 'fixar'), x('c', 2, 2, 'fixar')]).map(d => d.id), ['b', 'a']);
});

test('mergeDocs: soma o uso de dois aparelhos sem contar em dobro', () => {
  const mine = { 'use-2026-12': { c: { x: { a: [5, 1, 0, 9, 1] } } } }, theirs = { 'use-2026-12': { c: { x: { a: [3, 1, 0, 5, 1], b: [2, 2, 0, 4, 1] }, y: { b: [1, 0, 0, 2, 1] } } } };
  assert.deepEqual(Logic.mergeDocs(mine, theirs), { 'use-2026-12': { c: { x: { b: [2, 2, 0, 4, 1] }, y: { b: [1, 0, 0, 2, 1] } } } });
});

test('reminderICS: evento diário com alarme no horário escolhido', () => {
  const t = Logic.reminderICS('19:30', '20261228');
  assert.match(t, /DTSTART:20261228T193000\r\n/); assert.match(t, /RRULE:FREQ=DAILY\r\n/); assert.match(t, /BEGIN:VALARM/);
  assert.ok(Logic.TIMES.includes('06:00') && Logic.TIMES.at(-1) === '23:30');
});

test('leitura: palavras novas seguem o livro, mesmo importado de trás para a frente', () => {
  const decks = [{ id: 'c', name: 'Eneida 3. Livro II', lang: 'la', at: 1 }, { id: 'b', name: 'Eneida 2. Livro I, versos 21 a 47', lang: 'la', at: 2 }, { id: 'a', name: 'Eneida 01. Livro I, versos 1 a 20', lang: 'la', at: 3 }, { id: 'x', name: 'Direito Civil', at: 9 }, { id: 'y', name: 'Lei 8112', at: 5 }, { id: 'z', name: 'Lei 9784', at: 4 }];
  const cards = [{ id: 'c1', deck: 'c', o: 1 }, { id: 'b1', deck: 'b', o: 2 }, { id: 'a1', deck: 'a', o: 3, s: { d: 0, q: 2 } }, { id: 'a2', deck: 'a', o: 4, et: 'os deuses para o Lácio\nLatio: dativo singular. Eneida I, 6' }, { id: 'z1', deck: 'z', o: 5 }, { id: 'y1', deck: 'y', o: 6 }, { id: 'x1', deck: 'x', o: 7 }];
  const r = Logic.inReadingOrder(decks, cards);
  assert.deepEqual(r.cards.map(c => c.id), ['a1', 'a2', 'b1', 'c1', 'z1', 'y1', 'x1']);
  assert.deepEqual(r.decks.map(d => d.id), ['x', 'y', 'z', 'a', 'b', 'c']);
  assert.deepEqual(Logic.buildQueue(r.cards.filter(c => !c.s), 2), ['a2', 'b1']);
  const [e, ...rest] = Logic.reading(decks, cards);
  assert.equal(rest.length, 0);
  assert.deepEqual({ ...e, start: 0 }, { name: 'Eneida', start: 0, all: 4, seen: 1, done: 0, parts: 3, now: { id: 'a', name: 'Livro I, versos 1 a 20', all: 2, seen: 1, ref: 'Eneida I, 6' } });
});

test('leitura: livro todo visto não tem trecho atual', () => {
  const s = { d: 0, q: 2 }, [b] = Logic.reading([{ id: 'a', name: 'Marcos 1' }, { id: 'b', name: 'Marcos 2' }], [{ id: '1', deck: 'a', o: 1, s }, { id: '2', deck: 'b', o: 2, s }]);
  assert.equal(b.now, undefined); assert.equal(b.done, 2);
});
