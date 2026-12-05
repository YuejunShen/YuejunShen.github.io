/* Static (server-free) mode for the LLM visualizer.
   Answers the app's /api/... requests from precomputed files in data/, written by export_static.py,
   and tokenizes text in the browser with GPT-2's own byte-pair encoding. Load before app.js. */
(() => {
  'use strict';
  const realFetch = window.fetch.bind(window);
  const D = 768;
  let M = null, manifestP = null;
  const raw = new Map(), resid = new Map();

  const getJSON = async p => { const r = await realFetch('data/' + p); if (!r.ok) throw new Error(`missing ${p}`); return r.json(); };
  const loadManifest = () => manifestP || (manifestP = getJSON('manifest.json').then(m => (M = m)));
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
  const fail = (msg, status = 400) => json({ error: msg }, status);

  /* float16 → float32, then repack as the base64 float32 the app already decodes */
  const H2F = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const e = (h >> 10) & 31, f = h & 1023;
    const v = e === 0 ? f * 2 ** -24 : e === 31 ? (f ? NaN : Infinity) : (1 + f / 1024) * 2 ** (e - 15);
    H2F[h] = h >> 15 ? -v : v;
  }
  function f16(o) {
    const bin = atob(o.f16), n = bin.length >> 1, out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = H2F[bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)];
    return out;
  }
  function pack(a, shape) {
    const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return { b64: btoa(s), shape };
  }
  function convert(obj) {
    for (const k in obj) {
      const v = obj[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) obj[k] = v.f16 !== undefined ? pack(f16(v), v.shape) : convert(v);
    }
    return obj;
  }
  const gelu = x => 0.5 * x * (1 + Math.tanh(Math.sqrt(2 / Math.PI) * (x + 0.044715 * x ** 3)));
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
  const chainOf = key => M && M.flatMap(e => e.chain).find(c => c.trace === key);

  async function trace(body) {
    const m = await loadManifest();
    let key = null;
    if (body.ids) {
      const want = body.ids.join(',');
      for (const ex of m) for (const c of ex.chain) if (c.ids.join(',') === want) key = c.trace;
      if (!key) return fail('This online version only has the pre-generated continuation of each example.');
    } else {
      if (body.bos === false) return fail('The online version was precomputed with the start token.');
      const ex = m.find(e => norm(e.text) === norm(body.text));
      if (!ex) return fail(`This online version is precomputed for ${m.length} example sentences: pick one from the Examples menu. Any sentence works when you run the visualizer on your own computer.`);
      key = ex.chain[0].trace;
    }
    if (!raw.has(key)) raw.set(key, await getJSON(key + '/trace.json'));
    return json(convert(structuredClone(raw.get(key))));
  }

  async function detail(q) {
    await loadManifest();
    const key = q.get('trace'), l = +q.get('layer'), pos = +q.get('pos'), c = chainOf(key);
    if (!c || !c.full) return fail('Block-by-block details are included for the example sentences themselves, not for generated tokens. Pick an example again to look inside the blocks.', 404);
    const [d, kv] = await Promise.all([getJSON(`${key}/d${l}_${pos}.json`), getJSON(`${key}/kv${l}.json`)]);
    if (!raw.has(key)) raw.set(key, await getJSON(key + '/trace.json'));
    const t = raw.get(key), n = t.ids.length;
    if (!resid.has(key)) resid.set(key, f16(t.resid));
    const R = resid.get(key), at = L => R.slice((L * n + pos) * D, (L * n + pos + 1) * D);
    const xIn = at(l), post = at(l + 1), attnOut = f16(d.attn_out), mid = new Float32Array(D);
    for (let i = 0; i < D; i++) mid[i] = xIn[i] + attnOut[i];
    const act = f16(d.pre).map(gelu);
    convert(Object.assign(d, kv));
    Object.assign(d, { x_in: pack(xIn, [D]), resid_mid: pack(mid, [D]), resid_post: pack(post, [D]), act: pack(act, [act.length]) });
    return json(d);
  }

  /* GPT-2 byte-level BPE, the same algorithm as the tokenizers library */
  let TOK = null;
  async function loadTok() {
    if (TOK) return TOK;
    const j = await getJSON('tokenizer.json'), vocab = j.model.vocab, id2tok = [];
    for (const k in vocab) id2tok[vocab[k]] = k;
    const ranks = new Map(j.model.merges.map((m, i) => [Array.isArray(m) ? m.join(' ') : m, i]));
    const bs = []; for (let b = 33; b <= 126; b++) bs.push(b); for (let b = 161; b <= 172; b++) bs.push(b); for (let b = 174; b <= 255; b++) bs.push(b);
    const cs = bs.slice(); let extra = 0;
    for (let b = 0; b < 256; b++) if (!bs.includes(b)) { bs.push(b); cs.push(256 + extra++); }
    const b2u = {}, u2b = {};
    bs.forEach((b, i) => { b2u[b] = String.fromCharCode(cs[i]); u2b[String.fromCharCode(cs[i])] = b; });
    return (TOK = { vocab, id2tok, ranks, b2u, u2b, cache: new Map() });
  }
  const PAT = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;
  function bpe(T, word) {
    if (T.cache.has(word)) return T.cache.get(word);
    let parts = [...word];
    while (parts.length > 1) {
      let best = -1, bi = -1;
      for (let i = 0; i < parts.length - 1; i++) { const r = T.ranks.get(parts[i] + ' ' + parts[i + 1]); if (r !== undefined && (best < 0 || r < best)) { best = r; bi = i; } }
      if (bi < 0) break;
      const a = parts[bi], b = parts[bi + 1], np = [];
      for (let i = 0; i < parts.length;) { if (i < parts.length - 1 && parts[i] === a && parts[i + 1] === b) { np.push(a + b); i += 2; } else np.push(parts[i++]); }
      parts = np;
    }
    T.cache.set(word, parts); return parts;
  }
  const dec8 = new TextDecoder(), enc8 = new TextEncoder();
  async function tokenize(text) {
    const T = await loadTok(), ids = [];
    for (const m of text.matchAll(PAT)) for (const p of bpe(T, [...enc8.encode(m[0])].map(b => T.b2u[b]).join(''))) ids.push(T.vocab[p]);
    return ids.slice(0, 200).map(id => [id, dec8.decode(Uint8Array.from([...T.id2tok[id]].map(ch => T.u2b[ch])))]);
  }

  window.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (!url.pathname.startsWith('/api/')) return realFetch(input, init);
    const p = url.pathname.slice(5), q = url.searchParams;
    try {
      if (p === 'static') return json(convert(await getJSON('static.json')));
      if (p === 'trace') return await trace(JSON.parse((init && init.body) || '{}'));
      if (p === 'lens') return json(await getJSON(q.get('trace') + '/lens.json'));
      if (p === 'detail') return await detail(q);
      if (p === 'tokenize') return json(await tokenize(q.get('text') || ''));
    } catch (e) { return fail(`Could not load the precomputed data (${e.message}).`, 500); }
    return fail('unknown endpoint', 404);
  };

  /* The next token of the pre-generated continuation (null at its end), used by "+1 token". */
  window.STATIC_NEXT = ids => {
    const w = ids.join(',');
    for (const ex of M || []) {
      const i = ex.chain.findIndex(c => c.ids.join(',') === w);
      if (i >= 0) return i + 1 < ex.chain.length ? ex.chain[i + 1].ids[ex.chain[i + 1].ids.length - 1] : null;
    }
    return null;
  };
  window.__staticTokenize = tokenize;

  document.addEventListener('DOMContentLoaded', () => {
    const sel = document.getElementById('examples'), input = document.getElementById('prompt');
    loadManifest().then(m => {
      sel.replaceChildren(...m.map(e => { const o = document.createElement('option'); o.value = e.text; o.textContent = e.text; return o; }));
      sel.value = norm(input.value);
    }).catch(() => {});
    sel.addEventListener('change', () => { input.value = sel.value; document.getElementById('prompt-form').requestSubmit(); });
  });
})();
