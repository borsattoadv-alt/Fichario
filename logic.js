/* Regras do Flashcards em Dia, sem tela: repetição espaçada, pontuação e leitura de arquivos. */
const Logic = (() => {
  const DAY = 864e5;
  const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  const p2 = n => String(n).padStart(2, '0');
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const endOfDay = (t = Date.now()) => { const d = new Date(t); d.setHours(23, 59, 59, 999); return +d; };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

  /* ---------- repetição espaçada (FSRS) ---------- */
  // Estado salvo de forma compacta: d prazo, st estabilidade, di dificuldade, sc intervalo,
  // r revisões, l lapsos, ls passo, q fase (0 novo, 1 aprendendo, 2 revisão, 3 reaprendendo), lr última revisão.
  let sched = null, schedRet = 0;
  const engine = ret => {
    if (!sched || schedRet !== ret) { sched = FSRS.fsrs({ request_retention: ret, enable_fuzz: false }); schedRet = ret; }
    return sched;
  };
  const toCard = (s, now) => s ? {
    due: new Date(s.d), stability: s.st, difficulty: s.di, elapsed_days: 0, scheduled_days: s.sc,
    learning_steps: s.ls || 0, reps: s.r, lapses: s.l, state: s.q, last_review: s.lr ? new Date(s.lr) : undefined
  } : FSRS.createEmptyCard(new Date(now));
  const fromCard = c => ({
    d: +c.due, st: +c.stability.toFixed(4), di: +c.difficulty.toFixed(4), sc: c.scheduled_days,
    ls: c.learning_steps || 0, r: c.reps, l: c.lapses, q: c.state, lr: +c.last_review
  });
  const grade = (s, g, ret, now = Date.now()) => fromCard(engine(ret).next(toCard(s, now), new Date(now), g).card);
  const interval = ms => {
    const m = Math.max(1, Math.round(ms / 6e4));
    if (m < 60) return m + ' min';
    if (m < 1440) return Math.round(m / 60) + ' h';
    const d = Math.round(m / 1440);
    if (d < 31) return d + (d === 1 ? ' dia' : ' dias');
    if (d < 365) { const k = Math.round(d / 30); return k + (k === 1 ? ' mês' : ' meses'); }
    return (d / 365).toFixed(1).replace('.', ',').replace(',0', '') + (d < 548 ? ' ano' : ' anos');
  };
  const isNew = c => !c.s;
  const isDue = (c, now = Date.now()) => !!c.s && c.s.d <= endOfDay(now);

  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // Atrasados primeiro; os novos entram espalhados entre as revisões.
  const buildQueue = (cards, newLeft) => {
    const due = shuffle(cards.filter(c => isDue(c)));
    const fresh = cards.filter(isNew).slice(0, Math.max(0, newLeft));
    if (!due.length) return fresh.map(c => c.id);
    const out = [], step = Math.max(1, Math.floor(due.length / (fresh.length + 1)));
    due.forEach((c, i) => { out.push(c.id); if ((i + 1) % step === 0 && fresh.length) out.push(fresh.shift().id); });
    return out.concat(fresh.map(c => c.id));
  };

  /* ---------- livros lidos do começo ao fim ---------- */
  // Baralhos numerados com o mesmo começo de nome ("Eneida 01. Livro I, versos 1 a 20", "Eneida 02. ...") são trechos de um livro.
  const books = (decks, cards) => {
    const groups = new Map(), start = {}, by = {};
    for (const d of decks) {
      const m = /^(.*?\S)\s+(\d{1,4})(?!\d)[.:,)\s-]*(.*)$/.exec(d.name || ''); if (!m) continue;
      const k = norm(m[1]) + '|' + (d.lang || ''); if (!groups.has(k)) groups.set(k, { name: m[1], parts: [] });
      groups.get(k).parts.push({ id: d.id, n: +m[2], name: m[3] || d.name });
    }
    for (const c of cards) { start[c.deck] = Math.min(start[c.deck] ?? Infinity, c.o || 0); (by[c.deck] ||= []).push(c); }
    return [...groups.values()].filter(g => {
      const n = g.parts.map(p => p.n); // "Lei 8112" e "Lei 9784" não são trechos de um livro
      return new Set(n).size > 1 && Math.max(...n) - Math.min(...n) < 2 * n.length + 3;
    }).map(g => {
      g.parts.sort((a, b) => a.n - b.n || (start[a.id] ?? 0) - (start[b.id] ?? 0));
      return { ...g, start: Math.min(...g.parts.map(p => start[p.id] ?? Infinity)), by };
    });
  };
  // Cartões e baralhos na ordem em que se lê; o que não é livro continua na ordem em que foi criado.
  const inReadingOrder = (decks, cards) => {
    const bs = books(decks, cards), at = {};
    for (const b of bs) b.parts.forEach((p, i) => { at[p.id] = [b.start, i]; });
    const o = c => c.o || 0, key = c => at[c.deck] || [o(c), 0];
    const newest = {}; for (const b of bs) { const t = Math.max(...b.parts.map(p => decks.find(d => d.id === p.id).at || 0)); b.parts.forEach(p => { newest[p.id] = t; }); }
    const when = d => newest[d.id] ?? (d.at || 0), book = d => at[d.id]?.[0] ?? -1, part = d => at[d.id]?.[1] ?? 0;
    return {
      cards: cards.slice().sort((a, b) => key(a)[0] - key(b)[0] || key(a)[1] - key(b)[1] || o(a) - o(b)),
      decks: decks.slice().sort((a, b) => when(b) - when(a) || book(a) - book(b) || part(a) - part(b))
    };
  };
  // Onde a leitura está: o primeiro trecho que ainda tem palavra nova. "ref" é o lugar da próxima palavra nova no livro.
  const reading = (decks, cards) => books(decks, cards).map(b => {
    const list = p => (b.by[p.id] || []).slice().sort((x, y) => (x.o || 0) - (y.o || 0)), all = b.parts.flatMap(list);
    const i = b.parts.findIndex(p => list(p).some(isNew)), now = b.parts[i], cs = now ? list(now) : [], next = cs.find(isNew);
    const ref = /(?:^|[.\n]\s*)([^.\n]*\d)\.?\s*$/.exec(next?.et || '');
    return { name: b.name, start: b.start, all: all.length, seen: all.filter(c => !isNew(c)).length, done: i < 0 ? b.parts.length : i, parts: b.parts.length,
      now: now && { id: now.id, name: now.name, all: cs.length, seen: cs.filter(c => !isNew(c)).length, ref: ref ? ref[1].trim() : '' } };
  }).filter(b => b.all).sort((a, b) => a.start - b.start);

  /* ---------- pontos ---------- */
  const xpFor = (g, combo, free) => free ? 3 : g === 1 ? 4 : 10 + Math.min(5, Math.floor(combo / 5));
  const levelAt = xp => { let l = 1; while (60 * l * (l + 1) <= xp) l++; const a = 60 * l * (l - 1), b = 60 * l * (l + 1); return { l, from: a, to: b, pct: Math.round((xp - a) / (b - a) * 100) }; };
  const MISSIONS = [
    { id: 'n', goal: 20, name: 'Responder 20 cartões' },
    { id: 'ok', goal: 15, name: 'Acertar 15 cartões' },
    { id: 'cb', goal: 8, name: 'Acertar 8 seguidos' }
  ];
  const zero = () => ({ x: 0, n: 0, ok: 0, nw: 0, t: 0, cb: 0 });
  // Cada sessão grava só a própria parte do dia, então iPhone e computador se somam sem se apagar.
  const sumDays = months => {
    const days = {};
    for (const [mk, m] of Object.entries(months)) for (const [d, parts] of Object.entries(m.d || {})) {
      const o = days[mk + '-' + d] = zero();
      for (const p of Object.values(parts || {})) if (p) {
        for (const k of ['x', 'n', 'ok', 'nw', 't']) o[k] += +p[k] || 0;
        o.cb = Math.max(o.cb, +p.cb || 0);
      }
    }
    return days;
  };
  const streak = (days, now = new Date()) => {
    const has = d => days[dayKey(d)]?.n > 0;
    let d = has(now) ? now : addDays(now, -1), n = 0;
    while (has(d)) { n++; d = addDays(d, -1); }
    return n;
  };
  const bestStreak = days => {
    let best = 0, run = 0, prev = null;
    for (const k of Object.keys(days).filter(k => days[k].n > 0).sort()) {
      const [y, m, d] = k.split('-').map(Number), cur = new Date(y, m - 1, d);
      run = prev && dayKey(addDays(prev, 1)) === k ? run + 1 : 1; prev = cur; best = Math.max(best, run);
    }
    return best;
  };
  const dayCoins = o => Math.floor(o.x / 10) + 10 * MISSIONS.filter(m => o[m.id] >= m.goal).length;

  /* ---------- leitura de arquivos ---------- */
  const pick = (o, names) => { for (const n of names) if (o[n] != null && String(o[n]).trim()) return String(o[n]).trim(); return ''; };
  const clip = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
  const card = o => {
    if (!o || typeof o !== 'object') return null;
    const k = {}; for (const [a, v] of Object.entries(o)) k[a.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')] = v;
    const c = {
      f: clip(pick(k, ['f', 'frente', 'front', 'pergunta', 'question', 'q', 'p', 'termo', 'term', 'palavra', 'word']), 1200),
      b: clip(pick(k, ['b', 'verso', 'back', 'resposta', 'answer', 'a', 'r', 'traducao', 'translation', 'definicao', 'definition', 'significado']), 2400)
    };
    if (!c.f || !c.b) return null;
    const ex = pick(k, ['ex', 'exemplo', 'example', 'frase', 'sentence']), et = pick(k, ['et', 'exemplo_traducao', 'traducao_exemplo', 'example_translation']);
    const h = pick(k, ['h', 'dica', 'hint']), pr = pick(k, ['pr', 'pronuncia', 'pronunciation', 'ipa', 'leitura']);
    if (ex) c.ex = clip(ex, 800); if (et) c.et = clip(et, 800); if (h) c.h = clip(h, 400); if (pr) c.pr = clip(pr, 200);
    if (k.s && typeof k.s === 'object' && ['d', 'st', 'di', 'sc', 'r', 'l', 'q', 'lr'].every(x => Number.isFinite(k.s[x])) && [1, 2, 3].includes(k.s.q)) c.s = k.s;
    return c;
  };
  const deckOf = (o, name) => ({
    name: clip(pick(o, ['nome', 'name', 'baralho', 'deck', 'titulo', 'title']) || name, 80),
    lang: pick(o, ['idioma', 'lang', 'language']), sum: clip(pick(o, ['resumo', 'summary']), 12000),
    cards: (o.cartoes || o['cartões'] || o.cards || o.flashcards || []).map(card).filter(Boolean)
  });
  const fromJSON = (txt, name) => {
    const m = txt.match(/```(?:json)?\s*([\s\S]*?)```/); let j;
    const cut = txt.slice(txt.indexOf('{'), txt.lastIndexOf('}') + 1); // a IA às vezes escreve uma frase antes ou depois
    for (const t of [m && m[1], txt, cut]) if (t && j === undefined) try { j = JSON.parse(t); } catch {}
    if (j === undefined) return null;
    if (Array.isArray(j)) return j[0] && (j[0].cartoes || j[0].cards) ? j.map(d => deckOf(d, name)) : [deckOf({ cards: j }, name)];
    if (!j || typeof j !== 'object') return null;
    const many = j.baralhos || j.decks;
    return Array.isArray(many) ? many.map(d => deckOf(d, name)) : [deckOf(j, name)];
  };
  const rows = (txt, sep) => {
    const out = []; let row = [], cell = '', q = false;
    for (let i = 0; i < txt.length; i++) {
      const ch = txt[i];
      if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"' && !cell.trim()) { q = true; cell = ''; }
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); out.push(row); row = []; cell = ''; }
      else if (ch !== '\r') cell += ch;
    }
    row.push(cell); out.push(row);
    return out.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
  };
  const plain = s => /<[a-z/][^>]*>/i.test(s) ? s.replace(/<br\s*\/?>|<\/(div|p|li)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim() : s;
  const HEAD = /^(frente|front|pergunta|question|termo|term|palavra|word)$/i;
  const fromTable = txt => {
    txt = txt.replace(/^#.*\n/gm, '');
    const lines = txt.split('\n').filter(l => l.trim());
    const score = s => lines.filter(l => l.includes(s)).length;
    const sep = ['\t', ';', ','].find(s => score(s) >= Math.max(1, lines.length * .6));
    if (!sep) return [];
    const r = rows(txt, sep); if (!r.length) return [];
    if (sep === ',' && r.some(x => x.length !== r[0].length)) return []; // texto corrido com vírgulas, não tabela
    let cols = ['f', 'b', 'ex', 'h', 'pr'];
    if (HEAD.test(r[0][0])) cols = r.shift();
    return r.map(x => card(Object.fromEntries(cols.map((c, i) => [c, plain(x[i] || '')])))).filter(Boolean);
  };
  const fromMarks = txt => {
    const out = [], re = /(?:^|\n)\s*(?:P|Q|Pergunta|Frente)\s*[:.)-]\s*([\s\S]*?)\n\s*(?:R|A|Resposta|Verso)\s*[:.)-]\s*([\s\S]*?)(?=\n\s*(?:P|Q|Pergunta|Frente)\s*[:.)-]|$)/gi;
    let m; while ((m = re.exec(txt))) out.push(card({ f: m[1], b: m[2] }));
    if (!out.length) for (const l of txt.split('\n')) { const i = l.indexOf('::'); if (i > 0) out.push(card({ f: l.slice(0, i), b: l.slice(i + 2) })); }
    return out.filter(Boolean);
  };
  const parseFile = (txt, name = 'Baralho importado') => {
    txt = String(txt).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    if (!txt) return [];
    const j = fromJSON(txt, name); if (j) return j.filter(d => d.cards.length);
    const nd = lines(txt); if (nd.length) return [{ name, lang: '', sum: '', cards: nd }];
    let c = fromMarks(txt); if (!c.length) c = fromTable(txt);
    return c.length ? [{ name, lang: '', sum: '', cards: c }] : [];
  };
  // Resposta da IA: um objeto JSON por linha; ignora linhas incompletas.
  const lines = txt => txt.split('\n').map(l => { l = l.trim().replace(/,$/, ''); if (l[0] !== '{') return null; try { return card(JSON.parse(l)); } catch { return null; } }).filter(Boolean);
  const splitText = (t, n) => {
    if (n < 2) return [t];
    const out = []; let at = 0;
    for (let i = 1; i < n; i++) {
      const want = Math.round(t.length * i / n), nl = t.indexOf('\n', want), cut = nl > 0 && nl < want + 1500 ? nl : want;
      if (cut > at) { out.push(t.slice(at, cut)); at = cut; }
    }
    out.push(t.slice(at)); return out.filter(x => x.trim());
  };

  /* ---------- uso e dificuldade ---------- */
  // use-<aaaa-mm>: { c: { <cartão>: { <aparelho>: [respostas, erros, "difícil", segundos, última] } } }. Cada aparelho grava só a própria parte.
  const sumUse = docs => {
    const out = {};
    for (const m of docs) for (const [id, devs] of Object.entries(m?.c || {})) for (const u of Object.values(devs || {})) if (Array.isArray(u)) {
      const o = out[id] ||= { n: 0, e: 0, h: 0, t: 0 }; ['n', 'e', 'h', 't'].forEach((k, i) => { o[k] += +u[i] || 0; });
    }
    return out;
  };
  const KINDS = {
    fixar: { n: 'Ainda não fixou', p: 'Erra com frequência desde o começo.' },
    esquece: { n: 'Esquece depois', p: 'Chega a aprender, mas perde com o tempo.' },
    esforco: { n: 'Lembra com esforço', p: 'Acerta, mas demora ou marca “Difícil”.' },
    ok: { n: 'Indo bem', p: 'Está no caminho certo.' },
    firme: { n: 'Dominado', p: 'Só volta depois de semanas ou meses.' },
    novo: { n: 'Ainda não estudado', p: 'Sem respostas para avaliar.' }
  };
  const HARD = ['fixar', 'esquece', 'esforco'];
  // O histórico anterior a este registro vem do próprio estado de revisão (s.r respostas, s.l esquecimentos).
  const diagnose = (cards, use) => {
    const avg = cards.map(c => use[c.id]).filter(u => u?.n).map(u => u.t / u.n).sort((a, b) => a - b), slow = Math.max(15, 2 * (avg[avg.length >> 1] || 0));
    return cards.map(c => {
      const u = use[c.id] || { n: 0, e: 0, h: 0, t: 0 }, s = c.s, n = Math.max(u.n, s?.r || 0), e = Math.min(n, Math.max(u.e, s?.l || 0)), l = s?.l || 0, bad = n ? e / n : 0;
      const kind = !n ? 'novo' : l >= 2 && bad >= .2 && (s.st < 21 || l >= 4) ? 'esquece' : s?.st >= 21 ? 'firme' : n >= 2 && bad >= .35 ? 'fixar' : u.n >= 2 && (u.h / u.n >= .4 || u.t / u.n >= slow) ? 'esforco' : 'ok';
      return { c, n, e, kind, score: (e + .3) / (n + 1.5) + ((s?.di || 5) - 5) / 25 + (HARD.includes(kind) ? .5 : 0) };
    });
  };
  const hardest = list => list.filter(x => HARD.includes(x.kind)).sort((a, b) => b.score - a.score);
  // Só entra na lista o baralho com respostas suficientes para comparar.
  const weakDecks = list => {
    const by = {};
    for (const x of list) if (x.n) { const o = by[x.c.deck] ||= { id: x.c.deck, n: 0, e: 0, hard: 0, seen: 0 }; o.n += x.n; o.e += x.e; o.seen++; if (HARD.includes(x.kind)) o.hard++; }
    return Object.values(by).filter(o => o.n >= 5 && (o.hard || o.e)).map(o => ({ ...o, err: o.e / o.n, score: o.e / o.n + o.hard / o.seen })).sort((a, b) => b.score - a.score);
  };
  const period = (days, from, to, now = new Date()) => { const o = { n: 0, ok: 0, t: 0, d: 0 }; for (let i = from; i < to; i++) { const x = days[dayKey(addDays(now, -i))]; if (x?.n) { o.n += x.n; o.ok += x.ok; o.t += x.t; o.d++; } } return o; };

  /* ---------- lembrete no calendário ---------- */
  const reminderICS = (time, day) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Flashcards em Dia//PT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:flashcards-em-dia-${time.replace(':', '')}@fichario`, `DTSTAMP:${day}T000000Z`, `DTSTART:${day}T${time.replace(':', '')}00`, 'DURATION:PT15M', 'RRULE:FREQ=DAILY', 'SUMMARY:Estudar no Flashcards em Dia', 'DESCRIPTION:Hora de revisar seus cartões.', 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Hora de revisar seus cartões', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  const TIMES = Array.from({ length: 36 }, (_, i) => `${p2(6 + (i >> 1))}:${i % 2 ? '30' : '00'}`);

  /* ---------- juntar cópias de dois aparelhos ---------- */
  // Devolve o que gravar em "mine". Cartão: vale a revisão mais recente; apagado em um lado continua apagado.
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const deep = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = isObj(v) && isObj(o[k]) ? deep(o[k], v) : o[k] === null ? null : v; return o; };
  const mergeDocs = (mine, theirs) => {
    const out = {};
    for (const [id, t] of Object.entries(theirs)) {
      if (!isObj(t) || !/^(profile$|(deck|cards|month|use)-[\w-]+$)/.test(id)) continue;
      const m = mine[id];
      if (!m) { out[id] = t; continue; }
      if (id.startsWith('cards-')) {
        const cards = {};
        for (const [cid, c] of Object.entries(t.cards || {})) {
          const own = m.cards?.[cid];
          if (own === null) continue;
          if (c === null || own === undefined) cards[cid] = c;
          else if ((c.s?.lr || 0) > (own.s?.lr || 0)) cards[cid] = { s: c.s };
        }
        if (Object.keys(cards).length) out[id] = { cards };
      } else if (id === 'profile') { // compras, conquistas e prêmios se somam; ajustes daqui prevalecem
        const o = {}; for (const k of ['buys', 'ach', 'wish']) if (isObj(t[k])) o[k] = deep(t[k], m[k] || {});
        out[id] = o;
      } else if (id.startsWith('month-')) {
        const d = {}; // cada parte pertence a uma única sessão; fica a versão com mais respostas
        for (const [day, parts] of Object.entries(t.d || {})) for (const [sid, p] of Object.entries(parts || {})) if (p && !((m.d?.[day]?.[sid]?.n || 0) >= p.n)) (d[day] ||= {})[sid] = p;
        if (Object.keys(d).length) out[id] = { d };
      } else if (id.startsWith('use-')) {
        const c = {};
        for (const [cid, devs] of Object.entries(t.c || {})) for (const [dev, u] of Object.entries(devs || {})) if (Array.isArray(u) && !((m.c?.[cid]?.[dev]?.[0] || 0) >= u[0])) (c[cid] ||= {})[dev] = u;
        if (Object.keys(c).length) out[id] = { c };
      } else if (t.x && !m.x) out[id] = { x: 1 };
    }
    return out;
  };

  /* ---------- importar de novo um baralho que já existe ---------- */
  // Mesmo nome e idioma = atualizar. Mesma frente = troca só o conteúdo; a revisão feita aqui fica como está.
  // mine: [{ id, name, lang, cards }]. Devolve, por baralho do arquivo: { d, id, edits: [{ card, o }], fresh, same }.
  const planImport = (mine, incoming) => {
    const key = t => String(t || '').normalize('NFC').replace(/\s+/g, ' ').trim(), used = new Set();
    const seen = d => d.cards.filter(c => c.s).length;
    return incoming.map(d => {
      const own = mine.filter(m => !used.has(m.id) && key(m.name) === key(d.name) && (m.lang || '') === (d.lang || '')).sort((a, b) => seen(b) - seen(a))[0];
      if (!own) return { d, id: null, edits: [], fresh: d.cards, same: 0 };
      used.add(own.id);
      const by = new Map(), edits = [], fresh = []; let same = 0;
      for (const c of own.cards) { const k = key(c.f); by.has(k) ? by.get(k).push(c) : by.set(k, [c]); }
      for (const q of by.values()) q.sort((a, b) => !!b.s - !!a.s);
      for (const c of d.cards) {
        const card = by.get(key(c.f))?.shift();
        if (!card) { fresh.push(c); continue; }
        const o = {}; for (const f of ['b', 'ex', 'et', 'h', 'pr']) if (c[f] && c[f] !== card[f]) o[f] = c[f];
        if (Object.keys(o).length) edits.push({ card, o }); else same++;
      }
      return { d, id: own.id, edits, fresh, same };
    });
  };

  /* ---------- conferência da resposta digitada ---------- */
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const lev = (a, b) => {
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = c; }
    return p[b.length];
  };
  const noArt = s => s.replace(/^(the|a|an|to|el|la|los|las|un|una|le|les|une|il|lo|gli|der|die|das|ein|eine) /, '');
  const checkTyped = (typed, answer) => {
    const t = norm(typed); if (!t) return 0;
    let best = 0;
    for (const alt of [answer, ...answer.split(/[\/;,]| ou /)]) {
      const a = norm(alt); if (!a) continue;
      if (a === t || noArt(a) === noArt(t)) return 2;
      if (a.length > 4 && lev(a, t) <= (a.length > 9 ? 2 : 1)) best = 1;
    }
    return best;
  };

  return { DAY, uid, p2, dayKey, endOfDay, addDays, grade, interval, isNew, isDue, shuffle, buildQueue, inReadingOrder, reading, xpFor, levelAt, MISSIONS, zero, sumDays, streak, bestStreak, dayCoins, card, parseFile, lines, splitText, sumUse, KINDS, HARD, diagnose, hardest, weakDecks, period, reminderICS, TIMES, mergeDocs, planImport, norm, checkTyped };
})();
if (typeof module !== 'undefined') module.exports = Logic;
