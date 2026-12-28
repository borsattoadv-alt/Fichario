const { createHash } = require('node:crypto');
// GitHub de mentira: só o que a sincronização usa, com a mesma recusa de envio atrasado.
const hub = (opt = {}) => {
  const blobs = {}, trees = { t0: {} }, commits = { c0: { tree: 't0', parents: [] } }; let head = opt.empty ? null : 'c0', n = 0;
  const h = { calls: [], before: null, blobs, get files() { return trees[commits[head].tree]; } };
  const res = (status, body) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body, text: async () => body });
  const put = c => { const s = createHash('sha1').update(`blob ${Buffer.byteLength(c)}\0${c}`).digest('hex'); blobs[s] = c; return s; };
  h.net = async (url, o) => {
    const p = url.replace('https://api.github.com/repos/eu/dados', '').split('?')[0], b = o.body && JSON.parse(o.body), k = o.method + ' ' + p; h.calls.push(k);
    if (h.down) throw TypeError('rede'); if (o.headers.authorization !== 'Bearer tok') return res(401);
    if (k === 'GET ') return res(200, { private: !opt.public, default_branch: 'main' });
    if (k === 'GET /git/ref/heads/main') return head ? res(200, { object: { sha: head } }) : res(409);
    if (k === 'PUT /contents/README.md') { trees.t1 = { 'README.md': put('x') }; commits.c1 = { tree: 't1', parents: [] }; head = 'c1'; return res(201, {}); }
    if (p.startsWith('/git/commits/')) return res(200, { tree: { sha: commits[p.slice(13)].tree } });
    if (p.startsWith('/git/trees/')) return res(200, { tree: Object.entries(trees[p.slice(11)]).map(([path, sha]) => ({ path, sha, type: 'blob' })) });
    if (p.startsWith('/git/blobs/')) return blobs[p.slice(11)] ? res(200, blobs[p.slice(11)]) : res(404);
    if (k === 'POST /git/trees') { const t = { ...trees[b.base_tree] }; for (const e of b.tree) if (e.sha === null) { if (!t[e.path]) return res(422); delete t[e.path]; } else t[e.path] = put(e.content); const id = 't' + ++n + 'x'; trees[id] = t; return res(201, { sha: id }); }
    if (k === 'POST /git/commits') { const id = 'c' + ++n + 'x'; commits[id] = b; return res(201, { sha: id }); }
    if (k === 'PATCH /git/refs/heads/main') { if (h.before) { const f = h.before; h.before = null; await f(); } if (commits[b.sha].parents[0] !== head) return res(422); head = b.sha; return res(200, {}); }
    throw Error(k);
  };
  return h;
};
module.exports = hub;
