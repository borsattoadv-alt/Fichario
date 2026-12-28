/* Sincronização entre aparelhos por um repositório privado do GitHub. O mesmo arquivo serve ao app web e à Ágora.
   Cada documento vira um arquivo cifrado (AES-GCM) antes de sair do aparelho; nomes de arquivo também não revelam nada.
   O código de sincronização leva o acesso ao repositório e a chave: nunca vai para o repositório nem para as cópias.
   O estado (documento sync-estado, só local) guarda, por documento, o sha no GitHub e um resumo do conteúdo já sincronizado. */
const Sync = (() => {
  const L = typeof Logic !== 'undefined' ? Logic : require('./logic.js');
  const STATE = 'sync-estado', API = 'https://api.github.com/repos/', PRE = 'FED1.';
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const hex = u => [...u].map(x => x.toString(16).padStart(2, '0')).join('');
  const random = n => crypto.getRandomValues(new Uint8Array(n));
  const fail = (code, msg) => Object.assign(Error(msg || code), { code });
  const sum = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909); b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909); return (b >>> 0).toString(36) + (a >>> 0).toString(36) + s.length.toString(36); };
  const synced = id => /^(profile$|(deck|cards|month|use|pc)-[\w-]+$)/.test(id);

  /* ---------- código ---------- */
  const makeCode = c => PRE + b64(enc.encode(JSON.stringify([c.repo, c.branch, c.token, c.space, c.key]))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const readCode = text => {
    try {
      const s = String(text).replace(/\s+/g, ''); if (!s.startsWith(PRE)) return null;
      const [repo, branch, token, space, key] = JSON.parse(dec.decode(unb64(s.slice(PRE.length).replace(/-/g, '+').replace(/_/g, '/'))));
      return /^[\w.-]+\/[\w.-]+$/.test(repo) && branch && token && /^[0-9a-f]{12}$/.test(space) && unb64(key).length === 32 ? { repo, branch, token, space, key } : null;
    } catch { return null; }
  };
  const readRepo = t => /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(String(t).trim())?.[1] || null;

  /* ---------- cifra ---------- */
  const pipe = async (u, S) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(S)).arrayBuffer());
  const box = async conf => {
    const raw = unb64(conf.key), aes = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    const names = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode('nomes' + conf.key)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const known = {};
    return {
      // "p" = só da Ágora: o app do celular não precisa baixar.
      path: async id => known[id] ||= `${conf.space}/${id.startsWith('pc-') ? 'p' : 'c'}${hex(new Uint8Array(await crypto.subtle.sign('HMAC', names, enc.encode(id)))).slice(0, 32)}`,
      seal: async (path, id, doc) => {
        let body = enc.encode(JSON.stringify({ i: id, d: doc })), z = 0;
        if (typeof CompressionStream !== 'undefined') { body = await pipe(body, new CompressionStream('gzip')); z = 1; }
        const iv = random(12), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(path) }, aes, body)), out = new Uint8Array(13 + c.length);
        out[0] = z; out.set(iv, 1); out.set(c, 13); return b64(out);
      },
      open: async (path, text) => {
        try {
          const u = unb64(text.trim()); let body = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(1, 13), additionalData: enc.encode(path) }, aes, u.subarray(13)));
          if (u[0]) body = await pipe(body, new DecompressionStream('gzip'));
          const o = JSON.parse(dec.decode(body)); return [o.i, o.d];
        } catch { throw fail('chave'); }
      }
    };
  };
  const blobSha = async text => { const b = enc.encode(text), h = enc.encode(`blob ${b.length}\0`), u = new Uint8Array(h.length + b.length); u.set(h); u.set(b, h.length); return hex(new Uint8Array(await crypto.subtle.digest('SHA-1', u))); };

  /* ---------- GitHub ---------- */
  const client = (conf, net) => async (method, path, body, raw) => {
    let r;
    try { r = await net(API + conf.repo + path, { method, cache: 'no-store', headers: { authorization: 'Bearer ' + conf.token, accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); }
    catch { throw fail('rede'); }
    if (r.ok) return raw ? r.text() : r.json();
    const limited = r.status === 429 || r.status === 403 && (r.headers.get('x-ratelimit-remaining') === '0' || r.headers.get('retry-after'));
    throw fail(limited ? 'limite' : { 401: 'acesso', 403: 'permissao', 404: 'sumiu', 409: 'conflito', 422: 'conflito' }[r.status] || 'servidor', `${method} ${path.split('?')[0]} ${r.status}`);
  };
  // Primeiro aparelho: confere o repositório e cria a chave deste perfil.
  const create = async (repo, token, net = fetch) => {
    const conf = { repo: readRepo(repo), token: String(token).trim() }; if (!conf.repo) throw fail('repo'); if (!/^[\x21-\x7e]+$/.test(conf.token)) throw fail('acesso');
    const gh = client(conf, net), info = await gh('GET', '');
    if (!info.private) throw fail('publico'); // mesmo cifrados, os dados não devem ficar à vista
    conf.branch = info.default_branch || 'main';
    try { await gh('GET', '/git/ref/heads/' + conf.branch); }
    catch (e) { if (e.code !== 'sumiu' && e.code !== 'conflito') throw e; await gh('PUT', '/contents/README.md', { message: 'Início', content: b64(enc.encode('Dados cifrados do Flashcards em Dia e da Ágora. Não edite nem apague estes arquivos.\n')) }); }
    return { ...conf, space: hex(random(6)), key: b64(random(32)) };
  };
  const another = conf => ({ ...conf, space: hex(random(6)), key: b64(random(32)) }); // outro perfil no mesmo repositório

  /* ---------- junção de três versões ---------- */
  const same = (a, b) => {
    if (a === b) return true; if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    const k = Object.keys(a); return k.length === Object.keys(b).length && k.every(x => Object.hasOwn(b, x) && same(a[x], b[x]));
  };
  // base = última versão comum. Só um lado mudou: vale ele. Os dois mudaram: apagado vence; revisão e item mais recentes vencem; no resto, o que já está na nuvem.
  const merge3 = (id, base, mine, theirs) => {
    const go = (b, m, t) => {
      if (same(m, t) || same(b, t)) return m; if (same(b, m)) return t;
      if (m === null || t === null) return null; if (m === undefined) return t; if (t === undefined) return m;
      if (Array.isArray(m) && Array.isArray(t) && id.startsWith('use-')) return m[0] > t[0] ? m : t;
      if (!isObj(m) || !isObj(t)) return t;
      const rank = id.startsWith('cards-') ? x => x.lr : id.startsWith('month-') ? x => x.n : id.startsWith('pc-') ? x => x.at || x.t : () => undefined, rm = rank(m), rt = rank(t);
      if (typeof rm === 'number' && typeof rt === 'number' && rm !== rt) return rm > rt ? m : t;
      const o = {}; for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) { const v = go(isObj(b) ? b[k] : undefined, m[k], t[k]); if (v !== undefined) o[k] = v; }
      return o;
    };
    return go(base, mine, theirs);
  };

  /* ---------- o mesmo baralho importado nos dois aparelhos ---------- */
  // Baralho daqui que nunca foi enviado e já existe na nuvem com o mesmo nome e idioma: o progresso passa para o da nuvem.
  const fold = (docs, isNew) => {
    const key = t => String(t || '').normalize('NFC').replace(/\s+/g, ' ').trim(), out = { ...docs }, moved = {};
    const name = d => key(d.name) + '|' + (d.lang || ''), inDeck = id => Object.entries(out).filter(([k, d]) => k.startsWith('cards-') && d?.deck === id);
    const there = new Map(); for (const [k, d] of Object.entries(docs)) if (k.startsWith('deck-') && !d.x && !isNew(k) && !there.has(name(d))) there.set(name(d), k.slice(5));
    for (const [k, d] of Object.entries(docs)) {
      const to = k.startsWith('deck-') && !d.x && isNew(k) && there.get(name(d)); if (!to) continue;
      const by = new Map(); for (const [doc, x] of inDeck(to)) for (const [cid, c] of Object.entries(x.cards || {})) if (c) { const f = key(c.f); by.has(f) ? by.get(f).push([doc, cid]) : by.set(f, [[doc, cid]]); }
      for (const [doc, x] of inDeck(k.slice(5))) {
        const left = {};
        for (const [cid, c] of Object.entries(x.cards || {})) {
          if (!c) continue; const hit = by.get(key(c.f))?.shift(); if (!hit) { left[cid] = c; continue; }
          moved[cid] = hit[1]; const own = out[hit[0]].cards[hit[1]];
          if ((c.s?.lr || 0) > (own.s?.lr || 0)) out[hit[0]] = { ...out[hit[0]], cards: { ...out[hit[0]].cards, [hit[1]]: { ...own, s: c.s } } };
        }
        if (Object.keys(left).length) out[doc] = { ...x, deck: to, cards: left }; else delete out[doc];
      }
      delete out[k];
    }
    if (Object.keys(moved).length) for (const [k, d] of Object.entries(out)) if (k.startsWith('use-') && Object.keys(d.c || {}).some(c => moved[c])) {
      const c = {}; for (const [cid, devs] of Object.entries(d.c)) { const t = c[moved[cid] || cid] ||= {}; for (const [dev, u] of Object.entries(devs || {})) if (!t[dev] || (u?.[0] || 0) > t[dev][0]) t[dev] = u; }
      out[k] = { ...d, c };
    }
    return out;
  };

  /* ---------- uma sincronização ---------- */
  // get(): documentos atuais. Devolve { set, del, state, sent, got }; quem chama grava tudo de uma vez.
  const run = async ({ conf, get, pc = false, net = fetch }) => {
    const gh = client(conf, net), bx = await box(conf), snap = {}, text = {};
    const mineDocs = Object.entries(get()).filter(([id, d]) => synced(id) && (pc || !id.startsWith('pc-')) && isObj(d));
    for (const [id, d] of mineDocs) { text[id] = JSON.stringify(d); snap[id] = JSON.parse(text[id]); }
    let old = get()[STATE]; if (old?.space !== conf.space || !mineDocs.some(([id]) => /^(deck|cards|pc)-/.test(id))) old = null; // aparelho novo ou esvaziado: nunca apagar da nuvem
    const was = old?.f || {}, dirty = id => was[id]?.[1] !== sum(text[id]);
    const each = async (list, f) => { const q = [...list]; await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) await f(q.shift()); })); };
    const blobs = {}, blob = async (sha, path) => blobs[sha] ||= await bx.open(path, await gh('GET', '/git/blobs/' + sha, null, true));

    for (let tries = 0; ; tries++) {
      const head = (await gh('GET', '/git/ref/heads/' + conf.branch)).object.sha;
      const pending = Object.keys(text).some(dirty) || Object.keys(was).some(id => !(id in text));
      if (old?.head === head && !pending) return { set: {}, del: [], state: old, sent: 0, got: 0 };
      const root = (await gh('GET', '/git/commits/' + head)).tree.sha, tree = await gh('GET', `/git/trees/${root}?recursive=1`);
      if (tree.truncated) throw fail('servidor', 'árvore incompleta');
      const remote = new Map(tree.tree.filter(x => x.type === 'blob' && x.path.startsWith(conf.space + '/') && (pc || x.path[conf.space.length + 1] !== 'p')).map(x => [x.path, x.sha]));
      const ids = {}; for (const id of new Set([...Object.keys(text), ...Object.keys(was)])) ids[await bx.path(id)] = id;

      let next = {}; const cloud = {}; // cloud: conteúdo remoto baixado ou sabidamente igual ao daqui
      await each(remote, async ([path, sha]) => {
        const id = ids[path];
        if (id && was[id]?.[0] === sha) { if (id in snap) { next[id] = snap[id]; if (!dirty(id)) cloud[id] = text[id]; } return; } // nuvem igual; apagado aqui = apaga lá
        const [rid, doc] = await blob(sha, path); if (!synced(rid) || !isObj(doc) || await bx.path(rid) !== path) throw fail('chave');
        cloud[rid] = JSON.stringify(doc);
        if (!(rid in snap)) { if (!was[rid]) next[rid] = doc; return; }
        if (!dirty(rid)) { next[rid] = doc; return; }
        let base; if (was[rid]) try { base = (await blob(was[rid][0], path))[1]; } catch (e) { if (e.code !== 'sumiu') throw e; }
        next[rid] = merge3(rid, base, snap[rid], doc);
      });
      for (const [path, id] of Object.entries(ids)) if (!remote.has(path) && id in snap && !was[id]) next[id] = snap[id]; // novo aqui; se já esteve na nuvem, foi apagado em outro aparelho
      const isNew = id => !was[id] && !(id in cloud); next = fold(next, isNew);

      const f = {}, out = [], nextText = {};
      await each(Object.entries(next), async ([id, d]) => {
        const path = await bx.path(id), t = nextText[id] = JSON.stringify(d);
        if (cloud[id] !== undefined && (cloud[id] === t || same(JSON.parse(cloud[id]), d))) { f[id] = [remote.get(path), sum(t)]; return; }
        const content = await bx.seal(path, id, d); f[id] = [await blobSha(content), sum(t)]; out.push({ path, mode: '100644', type: 'blob', content });
      });
      const keep = new Set(await Promise.all(Object.keys(next).map(bx.path)));
      const gone = [...remote.keys()].filter(p => !keep.has(p)).map(path => ({ path, mode: '100644', type: 'blob', sha: null }));
      let now = head;
      if (out.length || gone.length) try {
        const t = await gh('POST', '/git/trees', { base_tree: root, tree: [...out, ...gone] });
        now = (await gh('POST', '/git/commits', { message: 'Estudo', tree: t.sha, parents: [head] })).sha;
        await gh('PATCH', '/git/refs/heads/' + conf.branch, { sha: now, force: false }); // recusado se outro aparelho enviou antes
      } catch (e) { if (e.code === 'conflito' && tries < 4) { await new Promise(r => setTimeout(r, 300 * 2 ** tries * (1 + Math.random()))); continue; } throw e; }

      const cur = get(), set = {}, del = []; let got = 0; // o que mudou aqui durante o envio é preservado
      for (const id of new Set([...Object.keys(next), ...Object.keys(snap)])) {
        if (nextText[id] === text[id]) continue; got++;
        const live = cur[id] === undefined ? undefined : JSON.stringify(cur[id]);
        if (!(id in next)) { del.push(id); continue; }
        if (live === text[id]) set[id] = next[id]; else if (live !== undefined) set[id] = merge3(id, snap[id], cur[id], next[id]);
      }
      return { set, del, state: { space: conf.space, head: now, f }, sent: out.length + gone.length, got };
    }
  };

  /* ---------- quando sincronizar ---------- */
  const SAY = { rede: 'Sem internet. Os dados estão salvos aqui e seguem quando a conexão voltar.', acesso: 'O GitHub recusou a chave de acesso. Ela pode ter vencido ou sido apagada.', permissao: 'A chave de acesso não pode gravar neste repositório. Ela precisa da permissão Contents, Read and write.', sumiu: 'Não encontrei o repositório. Confira o nome e se a chave de acesso inclui esse repositório.', publico: 'Este repositório é público. Use um repositório privado.', repo: 'Confira o nome do repositório, no formato conta/repositório.', chave: 'Os dados guardados não abrem com este código. Copie o código de novo do outro aparelho.', limite: 'O GitHub pediu uma pausa. Vou tentar de novo mais tarde.', conflito: 'Outro aparelho estava gravando ao mesmo tempo. Tente de novo em instantes.', servidor: 'O GitHub não respondeu como esperado. Vou tentar de novo mais tarde.' };
  const say = e => SAY[e?.code] || 'Não consegui sincronizar agora. Seus dados continuam salvos neste aparelho.';
  // host: { conf(), get(), apply({ set, del, state }), busy(), changed(), pc }
  const agent = host => {
    let timer = 0, live = null, last = 0;
    const st = { on: false, at: 0, err: '' };
    const now = () => {
      const conf = host.conf(); if (!conf) return Promise.resolve(false); if (live) return live; if (host.busy()) { later(30); return Promise.resolve(false); }
      clearTimeout(timer); timer = 0; st.on = true; host.changed(false);
      return live = run({ conf, get: host.get, pc: host.pc }).then(r => {
        if (host.conf()?.space !== conf.space) return false; // trocou de perfil ou desligou no meio
        if (host.busy()) { later(30); return false; } // não mexe nos cartões durante uma sessão
        host.apply(r); st.at = Date.now(); st.err = ''; return r;
      }).catch(e => { if (!e?.code) console.error(e); st.err = say(e); if (e?.code !== 'acesso' && e?.code !== 'chave') later(300); return false; }).then(r => { st.on = false; live = null; last = Date.now(); host.changed(!!r && r.got > 0); return r; });
    };
    const later = s => { if (!timer && host.conf()) timer = setTimeout(() => { timer = 0; now(); }, s * 1000); };
    return { st, now, touch: () => later(20), hide: () => { if (timer) now(); }, wake: () => { if (Date.now() - last > 30000) now(); }, reset: () => { clearTimeout(timer); timer = 0; Object.assign(st, { at: 0, err: '' }); } };
  };
  return { STATE, makeCode, readCode, readRepo, create, another, merge3, fold, run, agent, say };
})();
if (typeof module !== 'undefined') module.exports = Sync;
