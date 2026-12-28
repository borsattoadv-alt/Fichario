/* Armazenamento. Na nuvem (conta do Claude) quando houver; senão, neste navegador.
   Cada perfil é uma "caixa" com os documentos profile, deck-<id>, cards-<id> (até 60 cartões) e month-<aaaa-mm>.
   O perfil "main" usa a coleção original da conta; os demais ficam em pf-<id>/docs. A lista fica em people, na caixa main.
   Campo null = apagado. */
const Store = (() => {
  const LS = 'fichario:v1';
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = isObj(v) && isObj(o[k]) ? merge(o[k], v) : v; return o; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const boxes = {};
  let db = null, rootPath = '', cloud = false, person = null, onChange = () => {}, onStatus = () => {}, onWrite = () => {}, slow = 0;

  const makeBox = pid => {
    const key = pid === 'main' ? LS : `${LS}:${pid}`;
    const base = {}, wait = {}, busy = {}, gone = new Set(); // recebido; na fila; em envio; apagado
    let col = null, mode = 'loading', wrote = false, stop = null;
    const readLocal = () => { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } };
    const saveLocal = () => { try { localStorage.setItem(key, JSON.stringify(base)); } catch { onStatus('localfull'); } };
    const docs = () => {
      const out = {};
      for (const id of new Set([...Object.keys(base), ...Object.keys(busy), ...Object.keys(wait)])) {
        if (gone.has(id)) continue;
        let d = base[id] || {};
        if (busy[id]) d = merge(d, busy[id]);
        if (wait[id]) d = merge(d, wait[id]);
        out[id] = d;
      }
      return out;
    };
    const flush = async id => {
      if (busy[id] || !wait[id] || mode !== 'cloud') return;
      const data = busy[id] = wait[id]; delete wait[id];
      for (let tries = 0; ; tries++) {
        try {
          const ref = col.doc(id);
          if (base[id] || (await ref.get()).exists) await ref.update(data); else await ref.set(data);
          if (mode !== 'cloud') return;
          base[id] = merge(base[id] || {}, data); delete busy[id]; wrote = true;
          if (box.failed && !Object.keys(busy).length && !Object.keys(wait).length) { box.failed = false; if (!Object.values(boxes).some(b => b.failed)) onStatus('ok'); }
          break;
        } catch (e) {
          if (mode !== 'cloud') return;
          if (gone.has(id)) { delete busy[id]; delete wait[id]; return; }
          const again = e?.code === 'unavailable' || e?.code === 'resource_exhausted';
          if (again && tries < 4) { await sleep(800 * 2 ** tries + Math.random() * 400); continue; }
          wait[id] = merge(data, wait[id] || {}); delete busy[id];
          // Quem abre pelo link público pode ler o app, mas não gravar na nuvem: guarda no aparelho.
          if (e?.code === 'invalid_argument' && !wrote && !Object.keys(base).length) return allLocal();
          box.failed = true; onStatus(e?.code === 'quota_exceeded' ? 'full' : 'unsaved'); return;
        }
      }
      if (wait[id]) flush(id);
    };
    const patch = (id, data) => {
      gone.delete(id);
      if (mode === 'local') { base[id] = merge(base[id] || {}, data); saveLocal(); return; }
      wait[id] = merge(wait[id] || {}, data); flush(id);
    };
    const remove = id => {
      if (mode === 'local') { delete base[id]; saveLocal(); return; }
      gone.add(id); delete wait[id];
      col.doc(id).delete().then(() => { delete base[id]; }).catch(() => { gone.delete(id); onStatus('unsaved'); onChange(); });
    };
    const openLocal = () => {
      const now = docs(); stop?.(); mode = 'local';
      for (const o of [base, wait, busy]) for (const k of Object.keys(o)) delete o[k];
      const old = readLocal(); for (const k of new Set([...Object.keys(old), ...Object.keys(now)])) base[k] = merge(old[k] || {}, now[k] || {});
      if (Object.keys(now).length) saveLocal();
    };
    const openCloud = () => {
      col = db.collection(pid === 'main' ? rootPath : `${rootPath}/pf-${pid}/docs`);
      stop = col.onSnapshot(snap => {
        if (mode === 'local' || snap.metadata.fromCache && mode === 'loading') return; // espera a versão confirmada antes de permitir edição
        const seen = new Set();
        for (const d of snap.docs) { seen.add(d.id); base[d.id] = d.data(); }
        if (!snap.metadata.fromCache) for (const k of Object.keys(base)) if (!seen.has(k)) delete base[k];
        if (mode === 'loading') { mode = 'cloud'; clearTimeout(slow); onStatus('ok'); Object.keys(wait).forEach(flush); }
        onChange();
      }, () => { if (mode !== 'local') { clearTimeout(slow); onStatus('lost'); } });
    };
    // Grava de uma vez o resultado da sincronização (só no modo local): documentos inteiros, sem somar com os daqui.
    const replace = ({ set, del, state }, key) => { if (mode !== 'local') return; for (const id of del) delete base[id]; Object.assign(base, set, { [key]: state }); saveLocal(); };
    const box = { replace, failed: false, docs, patch, remove, openLocal, retry: () => Object.keys(wait).forEach(flush), readLocal, get mode() { return mode; } };
    if (cloud) openCloud(); else openLocal();
    return box;
  };
  const boxOf = pid => boxes[pid] ||= makeBox(pid);
  const allLocal = () => { cloud = false; clearTimeout(slow); Object.values(boxes).forEach(b => b.openLocal()); onStatus('local'); onChange(); };
  const waitSlow = () => { clearTimeout(slow); slow = setTimeout(() => onStatus('slow'), 10000); };

  const start = async (change, status) => {
    onChange = change; onStatus = status;
    let id = null, can = null;
    if (window.claude?.use) {
      waitSlow();
      try { let user; [db, user] = await Promise.all([claude.use('db'), claude.use('user')]); id = await user?.id(); can = await user?.can?.('data.write'); } catch {}
    }
    cloud = !!(db && id && can !== false);
    if (cloud) { rootPath = 'data/users/' + id; boxOf('main'); } else { boxOf('main'); allLocal(); }
  };

  const cur = () => boxes[person];
  // null = ainda carregando. O perfil main existe sempre, mesmo sem nome salvo.
  const people = () => {
    if (!boxes.main || boxes.main.mode === 'loading') return null;
    const list = boxes.main.docs().people?.list || {};
    return [{ id: 'main', at: 0, ...list.main }, ...Object.entries(list).filter(([id, p]) => p && id !== 'main').map(([id, p]) => ({ id, ...p })).sort((a, b) => a.at - b.at)];
  };
  const chosenBefore = () => !!boxes.main?.docs().people;
  const setPerson = pid => { person = pid; if (pid) { boxOf(pid); if (cur().mode === 'loading') waitSlow(); } };
  const savePerson = (pid, data) => boxes.main.patch('people', { list: { [pid]: data } });
  // Apaga os documentos do perfil só depois de carregá-los por completo.
  const dropPerson = async pid => {
    if (pid === 'main') return false;
    const b = boxOf(pid);
    for (let i = 0; i < 80 && b.mode === 'loading'; i++) await sleep(100);
    if (b.mode === 'loading') return false;
    Object.keys(b.docs()).forEach(b.remove); savePerson(pid, null); return true;
  };
  const localLeft = () => { const b = cur(); if (b?.mode !== 'cloud') return {}; const have = b.docs(); return Object.fromEntries(Object.entries(b.readLocal()).filter(([k]) => /^(deck|cards)-/.test(k) && !have[k])); };
  const bringLocal = () => { const l = localLeft(); for (const [k, v] of Object.entries(l)) cur().patch(k, v); return Object.keys(l).length; };

  return {
    start, people, chosenBefore, setPerson, savePerson, dropPerson, localLeft, bringLocal,
    docs: () => cur()?.docs() || {}, patch: (id, d) => { cur().patch(id, d); onWrite(); }, remove: id => { cur().remove(id); onWrite(); }, replace: (r, key) => cur().replace(r, key), set onWrite(f) { onWrite = f; }, retry: () => Object.values(boxes).forEach(b => b.retry()),
    get person() { return person; }, get mode() { return cur()?.mode || 'loading'; }
  };
})();
