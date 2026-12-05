/* The tour: one render function + one explanation per step.
 * Every number drawn here comes from the real GPT-2 forward pass in engine.py. */
'use strict';

const D = 768;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const vt = id => S.trace?.vocab[id] ?? S.lens?.vocab?.[id] ?? `#${id}`;
const toks = () => S.trace.ids.map(vt);
const qt = s => `<span class="tag">${esc(tokText(s))}</span>`;
const selTok = () => qt(vt(S.trace.ids[S.pos]));
const isStart = i => S.trace.ids[i] === 50256;
const live = g => g === G.gen;

function card(title, ...kids) { return h('div', { class: 'card fade-in' }, title ? h('h4', { html: title }) : null, ...kids); }
function labeled(lbl, el, extra) { return h('div', { class: 'col' }, h('div', { class: 'lbl', html: lbl }), el, extra || null); }
function op(s) { return h('div', { class: 'big-op' }, s); }
function arrowEl(s = '→') { return h('div', { class: 'arrow' }, s); }
function opBox(title, sub) {
  return h('div', { class: 'col', style: { alignSelf: 'center', alignItems: 'center', padding: '0 6px' } },
    h('div', { style: { padding: '10px 12px', border: '1px dashed #3a4757', borderRadius: '10px', background: '#10151c', textAlign: 'center', fontSize: '12.5px' }, html: title }),
    sub ? h('div', { class: 'lbl', style: { maxWidth: '150px', textAlign: 'center' }, html: sub }) : null);
}
function loadingEl(msg = 'Computing') { return h('div', { class: 'loading' }, msg); }

/* ================================================================ 0 · overview */
async function stOverview(body) {
  const t = S.trace, top = vt(t.next.ids[0]);
  const node = (x, y, w, hh, title, sub, step, extra = '') => `
    <g class="node" data-step="${step}" transform="translate(${x},${y})">${extra}
      <rect width="${w}" height="${hh}" rx="10"/>
      <text x="${w / 2}" y="${sub ? hh / 2 - 3 : hh / 2 + 4}" text-anchor="middle" font-weight="600">${title}</text>
      ${sub ? `<text class="sub" x="${w / 2}" y="${hh / 2 + 13}" text-anchor="middle">${sub}</text>` : ''}
    </g>`;
  const stackBg = `<rect x="8" y="-8" width="154" height="60" rx="10" fill="#1a222d" stroke="#2a3441"/><rect x="4" y="-4" width="162" height="60" rx="10" fill="#1a222d" stroke="#2a3441"/>`;
  const pulses = (path, n, dur, color = 'var(--pos)') => Array.from({ length: n }, (_, i) =>
    `<circle r="4" class="pulse" style="fill:${color}"><animateMotion dur="${dur}s" begin="-${(i * dur / n).toFixed(2)}s" repeatCount="indefinite" path="${path}"/></circle>`).join('');
  const svg = `
  <svg viewBox="0 0 860 320" width="100%" style="max-width:900px">
    <defs><marker id="ah" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#3a4757"/></marker></defs>
    <path class="flow" d="M 4 70 H 856" marker-end="url(#ah)"/>
    <path d="M 314 100 L 20 160 M 484 100 L 840 160" stroke="#3a4757" stroke-dasharray="4 4" fill="none"/>
    <rect x="20" y="160" width="820" height="148" rx="14" fill="#0f141b" stroke="#2a3441"/>
    <text x="34" y="182" class="sub" style="fill:#c084fc;font-size:11px;letter-spacing:1px">INSIDE ONE BLOCK (repeated 12 times)</text>
    <path class="flow" d="M 34 272 H 830" marker-end="url(#ah)" style="stroke:#3d6fa8;stroke-width:3"/>
    <text x="40" y="296" class="sub" style="font-size:10.5px;fill:#6f8bb0">residual stream: each token's 768-number vector flows straight through; sublayers only add to it</text>
    <path class="flow" d="M 70 272 V 227 H 90 M 160 227 H 185 M 335 227 H 380 V 260 M 410 272 V 227 H 430 M 500 227 H 525 M 655 227 H 720 V 260"/>
    ${pulses('M 4 70 H 856', 5, 6)}
    ${pulses('M 34 272 H 830', 4, 5, '#58a6ff')}
    ${pulses('M 70 272 V 227 H 380 V 260', 2, 3, '#c084fc')}
    ${pulses('M 410 272 V 227 H 720 V 260', 2, 3, '#2dd4bf')}
    ${node(0, 40, 84, 60, 'Text', 'your sentence', 'tokenize')}
    ${node(100, 40, 84, 60, 'Tokenizer', `${t.ids.length} tokens`, 'tokenize')}
    ${node(200, 40, 98, 60, 'Embedding', 'token + position', 'embed')}
    ${node(314, 40, 170, 52, 'Transformer block ×12', 'attention + MLP', 'qkv', stackBg)}
    ${node(500, 40, 80, 60, 'Final', 'LayerNorm', 'output')}
    ${node(596, 40, 84, 60, 'Unembed', '× embeddingᵀ', 'output')}
    ${node(696, 40, 74, 60, 'Softmax', 'probabilities', 'output')}
    ${node(786, 40, 74, 60, esc(tokText(top)).slice(0, 9), `${pct(t.next.probs[0])}`, 'generate')}
    ${node(90, 205, 70, 44, 'LayerNorm', '', 'ln')}
    ${node(185, 205, 150, 44, 'Self-attention', '12 heads · tokens talk', 'attend')}
    <g class="node" data-step="attnout"><circle cx="380" cy="272" r="13" fill="#1a222d" stroke="#c084fc" stroke-width="2"/><text x="380" y="277" text-anchor="middle" font-size="16">+</text></g>
    ${node(430, 205, 70, 44, 'LayerNorm', '', 'ln')}
    ${node(525, 205, 130, 44, 'MLP', '768 → 3072 → 768', 'mlp')}
    <g class="node" data-step="mlp"><circle cx="720" cy="272" r="13" fill="#1a222d" stroke="#2dd4bf" stroke-width="2"/><text x="720" y="277" text-anchor="middle" font-size="16">+</text></g>
  </svg>`;
  const diagram = card('The whole model (click any box to jump there)', h('div', { html: svg }));
  diagram.querySelectorAll('[data-step]').forEach(g => g.addEventListener('click', () => goId(g.dataset.step)));

  const c = t.config;
  const stats = h('div', { class: 'stats' },
    ...[[c.n_params.toLocaleString(), 'learned parameters'], [c.vocab.toLocaleString(), 'tokens in vocabulary'],
      [c.d_model, 'numbers per token vector'], [c.n_layer, 'transformer blocks'],
      [`${c.n_head} × ${c.d_head}`, 'attention heads × dims'], [c.d_mlp.toLocaleString(), 'MLP neurons per block'],
      [c.n_ctx.toLocaleString(), 'max context (tokens)'], [`${t.ms} ms`, `this run (${t.ids.length} tokens)`]]
      .map(([v, k]) => h('div', { class: 'stat' }, h('div', { class: 'v' }, v), h('div', { class: 'k' }, k))));

  const parts = [['Token embeddings', 38597376, '#58a6ff'], ['Positions', 786432, '#38bdf8'], ['Attention ×12', 28348416, '#c084fc'],
    ['MLP ×12', 56669184, '#2dd4bf'], ['LayerNorms', 38400, '#facc15']];
  const bar = h('div', { class: 'pbar' }, ...parts.map(([n, v, col]) =>
    h('div', { style: { width: (v / c.n_params * 100) + '%', background: col }, title: `${n}: ${v.toLocaleString()}` }, v / c.n_params > 0.08 ? `${n} ${(v / 1e6).toFixed(1)}M` : '')));
  const params = card('Where the 124 million parameters live', bar,
    h('div', { class: 'lbl' }, 'Hover the bar for exact counts. Two-thirds of each block is the MLP; the embedding table is reused at the output ("weight tying").'));

  const items = [diagram, h('div', { class: 'spacer' }), stats, h('div', { class: 'spacer' }), params];
  body.append(...items);
  await reveal(items, 180);
}

function exOverview() {
  const t = S.trace;
  return `<h3>What you are looking at</h3>
  <p>This is <b>GPT-2 small</b>, the 124-million-parameter model OpenAI released in 2019. Every vector, attention pattern, and probability in this online version was computed by its real weights with about 40 lines of NumPy (<code>engine.py</code>) and saved for these example sentences. Nothing is simulated.</p>
  <h3>The one job of a language model</h3>
  <p>Given some text, output a <b>probability for every possible next token</b>. That's all. Long answers are this step in a loop: pick a token, append it, and run again.</p>
  <p>For your sentence, GPT-2's top guess is ${qt(vt(t.next.ids[0]))} with ${pct(t.next.probs[0])} probability.</p>
  <h3>The journey</h3>
  <p>Text → <em>tokens</em> → <em>vectors</em> (768 numbers each) → 12 <em>transformer blocks</em> → a score for each of the 50,257 tokens → <em>softmax</em> gives probabilities.</p>
  <p>Each block has two parts. <b>Attention</b> lets tokens share information with each other. The <b>MLP</b> processes each token on its own. Both <i>add</i> their result onto the token's vector, which is called the residual stream.</p>
  <div class="try">Press <b>▶ Play tour</b> to animate every step, or click any box. Change the sentence at the top at any time.</div>`;
}

/* ================================================================ 1 · tokenize */
async function stTokenize(body) {
  const t = S.trace, tk = toks();
  const spans = tk.map((s, i) => h('span', { 'data-i': i }, isStart(i) ? '' : s));
  const raw = h('div', { class: 'raw-text' }, ...spans);
  const chips = h('div', { class: 'tokens', style: { maxHeight: 'none', gap: '6px' } },
    ...tk.map((s, i) => h('div', { class: 'chip' + (isStart(i) ? ' special' : ''), style: { borderColor: tokColor(i), opacity: 0 } },
      tokEl(s), h('small', {}, t.ids[i]))));
  const table = h('table', { class: 'tok-table' },
    h('tr', {}, h('th', {}, 'pos'), h('th', {}, 'token'), h('th', {}, 'id'), h('th', {}, 'kind')),
    ...tk.map((s, i) => h('tr', {}, h('td', { class: 'mono muted' }, i), h('td', {}, tokEl(s)), h('td', { class: 'mono' }, t.ids[i]),
      h('td', { class: 'muted' }, isStart(i) ? 'special start-of-text token'
        : /^ ?[A-Za-z]+$/.test(s) ? (s.startsWith(' ') ? 'word (with its leading space)' : 'word or word-piece')
          : /^ ?\d+$/.test(s) ? 'digits' : /^\s+$/.test(s) ? 'whitespace' : 'punctuation / piece'))));

  const pin = h('input', { value: 'unbelievably ChatGPT 2024 Eiffel', placeholder: 'type anything…' });
  const pout = h('div', { class: 'tokens', style: { maxHeight: 'none', marginTop: '8px' } });
  let timer;
  const runPlay = async () => {
    const r = await fetch('/api/tokenize?text=' + encodeURIComponent(pin.value)).then(r => r.json());
    pout.replaceChildren(...r.map(([id, s], i) => h('div', { class: 'chip', style: { borderColor: tokColor(i) } }, tokEl(s), h('small', {}, id))),
      h('div', { class: 'lbl', style: { alignSelf: 'center', marginLeft: '6px' } }, `${pin.value.length} characters → ${r.length} tokens`));
  };
  pin.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(runPlay, 150); });
  runPlay();

  body.append(card('Your text', raw), h('div', { class: 'arrow', style: { textAlign: 'center' } }, '↓ split into tokens (byte-pair encoding)'),
    card(`${t.ids.length} tokens (each one becomes a single integer ID)`, chips), h('div', { class: 'spacer' }),
    h('div', { class: 'row' }, card('Token table', table), card('Tokenizer playground', h('div', { class: 'play-tok' }, pin), pout)));

  for (let i = 0; i < tk.length; i++) {
    spans[i].style.background = tokColor(i) + '44';
    spans[i].style.boxShadow = `inset 0 -3px ${tokColor(i)}`;
    chips.children[i].style.transition = 'opacity .3s, transform .3s';
    chips.children[i].style.transform = 'translateY(-10px)';
    if (!(await wait(110))) break;
    chips.children[i].style.opacity = 1; chips.children[i].style.transform = 'none';
  }
  [...chips.children].forEach(c => { c.style.opacity = 1; c.style.transform = 'none'; });
}

function exTokenize() {
  const t = S.trace, n = t.ids.length - (isStart(0) ? 1 : 0);
  return `<h3>Why tokens?</h3>
  <p>A neural network only does arithmetic, so text first has to become numbers. GPT-2 splits text into <b>tokens</b> from a fixed vocabulary of <b>50,257</b> pieces, using <i>byte-pair encoding</i> (BPE).</p>
  <p>BPE learned its pieces by repeatedly merging the most common pairs of characters in its training text. Common words end up as a single token. Rare words get split into several pieces.</p>
  <h3>Things to notice</h3>
  <p>• The space belongs to the <i>start</i> of the next word (shown as <span class="tag">·</span>), so <span class="tag">·Paris</span> and <span class="tag">Paris</span> are different tokens with different IDs.</p>
  <p>• Your ${n} visible tokens came from ${t.text.length} characters, so a token is roughly ¾ of a word in English.</p>
  ${isStart(0) ? `<p>• The first token, ${qt('<|endoftext|>')}, is GPT-2's "start of text" marker. During training, documents were separated by it, so the model behaves more naturally with it in front. Untick <b>start token</b> at the top to remove it, and watch how much the attention patterns change in step 7.</p>` : ''}
  <div class="math">text  →  [${t.ids.slice(0, 6).join(', ')}${t.ids.length > 6 ? ', …' : ''}]</div>
  <div class="try">In the playground, try a long rare word, a number like <span class="tag">1234567</span>, another language, or emoji. You'll see why LLMs are bad at spelling and arithmetic: they never see individual letters or digits.</div>`;
}

/* ================================================================ 2 · token embedding */
async function stEmbed(body) {
  const t = S.trace, n = t.ids.length, tk = toks();
  const rh = clamp(Math.floor(300 / n), 6, 22);
  const H = n * rh;
  // left: chips, middle: lookup table drawing, right: resulting matrix
  const svgW = 190, tableX = 80, tableW = 34, tableH = Math.max(H, 200);
  const list = h('div', { class: 'col', style: { gap: 0, width: '110px' } }, ...tk.map((s, i) =>
    h('div', { style: { height: rh + 'px', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', fontSize: Math.min(12, rh - 1) + 'px', overflow: 'hidden' } }, tokEl(s, i === S.pos ? 'sel-tok' : ''))));
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', svgW); svg.setAttribute('height', tableH);
  svg.innerHTML = `<rect x="${tableX}" y="0" width="${tableW}" height="${tableH}" rx="4" fill="#1a222d" stroke="#3a4757"/>
    <text x="${tableX + tableW / 2}" y="${tableH / 2}" fill="#8b98a8" font-size="10" text-anchor="middle" transform="rotate(-90 ${tableX + tableW / 2} ${tableH / 2})">50,257 rows × 768</text>`;
  const lines = t.ids.map((id, i) => {
    const ty = id / 50257 * tableH, y = i * rh + rh / 2, col = tokColor(i);
    const g = document.createElementNS(NS, 'g');
    g.innerHTML = `<path d="M0,${y} C40,${y} 40,${ty} ${tableX},${ty}" stroke="${col}" fill="none" stroke-width="1.3" opacity=".8"/>
      <line x1="${tableX}" x2="${tableX + tableW}" y1="${ty}" y2="${ty}" stroke="${col}" stroke-width="2"/>
      <path d="M${tableX + tableW},${ty} C${svgW - 40},${ty} ${svgW - 40},${y} ${svgW},${y}" stroke="${col}" fill="none" stroke-width="1.3" opacity=".8"/>`;
    g.style.opacity = 0; svg.append(g); return g;
  });
  const mat = heat(t.tok_emb, n, D, {
    cell: 0.72, cellH: rh, scale: robust(t.tok_emb), reveal: true,
    label: (i, v) => `${tokText(tk[Math.floor(i / D)])} · dim ${i % D}: ${fmt(v, 4)}`, onclick: i => selectPos(Math.floor(i / D)),
  });
  mat.style.imageRendering = 'auto';
  const top = card('Look up one row of the embedding table per token',
    h('div', { class: 'row', style: { gap: '0', flexWrap: 'nowrap', alignItems: 'flex-start' } }, list, svg,
      labeled(`<b>${n} × 768</b> matrix: one row per token (click a row)`, mat, legend('div', robust(t.tok_emb)))));

  // selected token: its vector, nearest neighbours, and a 2-D map of embedding space
  const i = S.pos, v = row(t.tok_emb, i, D);
  const nb = t.neighbors[i];
  const nbEl = h('div', { class: 'nb' }, ...nb.flatMap(([id, s]) => [h('div', { class: 'w' }, tokText(vt(id))), h('div', { class: 'b', style: { width: Math.max(4, s * 100) + '%' } }), h('div', { class: 's' }, s.toFixed(2))]));
  const sel = card(`Token embedding of ${selTok()}  ·  id ${t.ids[i]}`,
    h('div', { class: 'row' },
      labeled(`768 numbers, as a 24×32 grid · length ${fmt(norm(v), 2)}`, vecGrid(v, { cell: 9 })),
      labeled('Closest tokens (cosine similarity)', nbEl)));
  const map = card('Embedding space: 2,500 common words flattened from 768-D to 2-D (PCA)', embMap(i, 470, 360));
  body.append(top, h('div', { class: 'spacer' }), h('div', { class: 'row' }, sel, map));

  for (const g of lines) { g.style.transition = 'opacity .3s'; g.style.opacity = 1; if (!(await wait(Math.max(25, 500 / n)))) break; }
  lines.forEach(g => g.style.opacity = 1);
  await anim(900, f => mat.draw(f), x => x);
}

function embMap(selI, W, Hh) {
  const cv = hiDPI(W, Hh), ctx = cv.ctx;
  const xy = S.st.words.xy, words = S.st.words.text, N = words.length, inp = S.trace.emb_xy, tk = toks();
  const xs = [], ys = [];
  for (let k = 0; k < N; k++) { xs.push(xy[2 * k]); ys.push(xy[2 * k + 1]); }
  const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
  let x0 = q(xs, 0.01), x1 = q(xs, 0.99), y0 = q(ys, 0.01), y1 = q(ys, 0.99);
  inp.forEach(([x, y], i) => { if (isStart(i)) return; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
  const px = x => 20 + (x - x0) / (x1 - x0) * (W - 40), py = y => 16 + (y - y0) / (y1 - y0) * (Hh - 32);
  const labelEvery = Math.ceil(N / 70);
  const draw = f => {
    ctx.clearRect(0, 0, W, Hh);
    ctx.font = '10px -apple-system, sans-serif';
    for (let k = 0; k < N; k++) {
      ctx.fillStyle = '#34404f'; ctx.beginPath(); ctx.arc(px(xs[k]), py(ys[k]), 1.6, 0, 7); ctx.fill();
      if (k % labelEvery === 0) { ctx.fillStyle = '#4b5a6c'; ctx.fillText(words[k].trim(), px(xs[k]) + 3, py(ys[k]) - 2); }
    }
    inp.forEach(([x, y], i) => {
      if (isStart(i)) return;
      const X = lerp(W / 2, px(x), f), Y = lerp(Hh / 2, py(y), f);
      ctx.globalAlpha = f;
      ctx.fillStyle = tokColor(i); ctx.beginPath(); ctx.arc(X, Y, i === selI ? 7 : 4.5, 0, 7); ctx.fill();
      if (i === selI) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
      ctx.font = (i === selI ? '600 13px' : '12px') + ' -apple-system, sans-serif';
      ctx.fillStyle = '#e6edf3'; ctx.fillText(tk[i].trim() || tokText(tk[i]), X + 8, Y + 4);
      ctx.globalAlpha = 1;
    });
  };
  draw(0);
  anim(1100, draw).then(ok => ok || draw(1));
  hover(cv, e => {
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 64;
    for (let k = 0; k < N; k++) { const d = (px(xs[k]) - mx) ** 2 + (py(ys[k]) - my) ** 2; if (d < bd) { bd = d; best = words[k]; } }
    return best ? tokText(best) : null;
  });
  return cv;
}

function exEmbed() {
  const t = S.trace, i = S.pos, nb = t.neighbors[i].slice(0, 4).map(([id]) => qt(vt(id))).join(' ');
  return `<h3>From ID to vector</h3>
  <p>The model owns a big table with <b>50,257 rows × 768 columns</b> (38.6 million learned numbers). Token ID <span class="tag">${t.ids[i]}</span> simply means "take row ${t.ids[i]}". The result is a vector of 768 numbers, drawn here as colours: <span style="color:var(--pos)">orange = positive</span>, <span style="color:var(--neg)">blue = negative</span>.</p>
  <h3>Meaning = direction</h3>
  <p>No single number means "animal" or "plural". Meaning is spread across all 768 dimensions. Tokens used in similar ways ended up pointing in similar directions during training. The nearest neighbours of ${selTok()} are ${nb}.</p>
  <div class="note">The 2-D map is a <i>shadow</i> of 768-D space (PCA keeps the 2 directions with the most variation). Points close in 2-D are not always close in 768-D, so trust the neighbour list more.</div>
  <h3>Important limitation</h3>
  <p>The vector here depends <i>only on the token</i>, not its context. "bank" in "river bank" and "bank account" starts out identical. Separating such meanings is exactly the job of the attention layers that come next.</p>
  <div class="math">x_tok = W_te[id]        W_te: 50257 × 768</div>
  <div class="try">Click different tokens in the token bar to see their vectors and neighbours.</div>`;
}

/* ================================================================ 3 · position */
async function stPosition(body) {
  const t = S.trace, n = t.ids.length, wpe = S.st.wpe, P = 256;
  const img = heat(wpe, P, D, { cell: 0.55, cellH: 1, scale: robust(wpe, 0.9), label: (k, v) => `position ${Math.floor(k / D)} · dim ${k % D}: ${fmt(v, 4)}` });
  img.style.imageRendering = 'auto';
  img.draw(1, k => Math.floor(k / D) < n, 0.6);
  // smooth curves: the 5 dimensions that vary most across positions
  const varOf = d => { let m = 0, m2 = 0; for (let p = 0; p < P; p++) { const x = wpe[p * D + d]; m += x; m2 += x * x; } m /= P; return m2 / P - m * m; };
  const dims = [...Array(D).keys()].sort((a, b) => varOf(b) - varOf(a)).slice(0, 5);
  const ch = hiDPI(380, 220);
  let lo = Infinity, hi = -Infinity;
  dims.forEach(d => { for (let p = 0; p < P; p++) { lo = Math.min(lo, wpe[p * D + d]); hi = Math.max(hi, wpe[p * D + d]); } });
  const drawCurves = f => {
    ch.ctx.clearRect(0, 0, 380, 220);
    const ax = axes(ch, { x0: 0, x1: P - 1, y0: lo, y1: hi, xlabel: 'position', xticks: [[0, '0'], [64, '64'], [128, '128'], [192, '192'], [255, '255']] });
    ch.ctx.fillStyle = '#ff9a3c22'; ch.ctx.fillRect(ax.X(0), ax.pt, ax.X(n - 1) - ax.X(0) + 1, ax.H);
    dims.forEach((d, k) => {
      ch.ctx.strokeStyle = PALETTE[(k + 1) % PALETTE.length]; ch.ctx.lineWidth = 1.6; ch.ctx.beginPath();
      for (let p = 0; p < P * f; p++) { const X = ax.X(p), Y = ax.Y(wpe[p * D + d]); p ? ch.ctx.lineTo(X, Y) : ch.ctx.moveTo(X, Y); }
      ch.ctx.stroke();
    });
  };
  const i = S.pos, tv = row(t.tok_emb, i, D), pv = row(t.pos_emb, i, D), x0 = row(t.resid, i, D);
  const sc = robust(x0);
  const grids = [vecGrid(tv, { scale: sc }), vecGrid(pv, { scale: sc }), vecGrid(x0, { scale: sc })];
  const eq = h('div', { class: 'row', style: { alignItems: 'center' } },
    labeled(`token ${selTok()}`, grids[0]), op('+'), labeled(`position <b>${i}</b>`, grids[1]), op('='), labeled('<b>x₀</b>: the input to block 1', grids[2]), legend('div', sc));
  const parts = [...eq.children];
  body.append(
    h('div', { class: 'row' },
      card(`Position table: one learned vector per position (first ${P} of 1,024 shown; your ${n} positions bright)`, img),
      card(`5 most varying dimensions vs. position (your tokens shaded)`, ch)),
    h('div', { class: 'spacer' }),
    card(`Add them up for token #${i}`, eq));
  parts.forEach(p => p.style.opacity = 0);
  await anim(1000, drawCurves);
  await reveal(parts, 260);
}

function exPosition() {
  return `<h3>The model needs to know word order</h3>
  <p>Attention (coming up) compares every token with every other token, but on its own it has no idea which came first. "dog bites man" and "man bites dog" would look identical.</p>
  <p>GPT-2's fix is simple: a second learned table with <b>1,024 rows</b>, one per position. Row <i>p</i> is <b>added</b> to the token vector at position <i>p</i>.</p>
  <div class="math">x₀[i] = W_te[id_i] + W_pe[i]</div>
  <h3>Look at the curves</h3>
  <p>Nobody told GPT-2 to use waves, but training produced smooth, sine-like patterns across positions. Nearby positions get similar vectors, so the model can tell "near" from "far".</p>
  <div class="note">Because there are only 1,024 rows, GPT-2 cannot read past 1,024 tokens. Modern LLMs (Llama, Qwen, …) instead <i>rotate</i> the query and key vectors by position (RoPE), which handles much longer texts.</div>
  <p>Now each token is a single 768-number vector x₀. Everything from here on transforms these vectors, which together are called the <b>residual stream</b>.</p>`;
}

/* ================================================================ 4 · LayerNorm */
async function stLN(body) {
  const g = G.gen;
  body.append(loadingEl());
  const d = await getDetail(S.layer, S.pos);
  if (!live(g)) return;
  body.replaceChildren();
  const x = d.x_in, xhat = x.map(v => (v - d.ln1_mean) / d.ln1_std), out = d.ln1;
  const top3 = [...x.keys()].sort((a, b) => Math.abs(x[b]) - Math.abs(x[a])).slice(0, 3);
  const flow = h('div', { class: 'row', style: { alignItems: 'center' } },
    labeled(`input x · mean <b>${fmt(d.ln1_mean)}</b> · std <b>${fmt(d.ln1_std)}</b>`, vecGrid(x)),
    opBox('(x − mean) ÷ std', 'now mean 0, std 1'),
    labeled('normalised x̂', vecGrid(xhat)),
    opBox('× γ + β', '768 learned scales and shifts'),
    labeled('output → goes to attention', vecGrid(out)));
  const hist = hiDPI(640, 230);
  const stages = [x, xhat, out], names = ['input x', 'normalised x̂', 'after × γ + β'];
  const R = Math.max(...stages.map(a => robust(a, 0.995))) * 1.15, B = 64;
  const drawHist = (s, f) => {
    const a = stages[s], b = stages[Math.min(s + 1, 2)], vals = a.map((v, k) => lerp(v, b[k], f));
    const counts = new Array(B).fill(0);
    let outl = 0;
    vals.forEach(v => { const k = Math.floor((v + R) / (2 * R) * B); if (k < 0 || k >= B) outl++; counts[clamp(k, 0, B - 1)]++; });
    const ctx = hist.ctx, mx = Math.max(...counts);
    ctx.clearRect(0, 0, 640, 230);
    const ax = axes(hist, { x0: -R, x1: R, y0: 0, y1: mx, yticks: 2, xticks: [[-R, fmt(-R, 2)], [0, '0'], [R, fmt(R, 2)]], xlabel: 'value of each of the 768 numbers', ylabel: 'count' });
    counts.forEach((c, k) => {
      const X0 = ax.X(-R + k * 2 * R / B), X1 = ax.X(-R + (k + 1) * 2 * R / B);
      ctx.fillStyle = s === 0 ? '#58a6ff' : '#2dd4bf'; ctx.globalAlpha = .85;
      ctx.fillRect(X0 + .5, ax.Y(c), X1 - X0 - 1, ax.Y(0) - ax.Y(c)); ctx.globalAlpha = 1;
    });
    ctx.fillStyle = '#e6edf3'; ctx.font = '600 13px -apple-system, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(f < 0.5 ? names[s] : names[Math.min(s + 1, 2)], ax.pl + 8, 28);
    if (outl) { ctx.fillStyle = '#f0b429'; ctx.font = '11px -apple-system, sans-serif'; ctx.fillText(`${outl} outlier(s) beyond the axis, piled at the edges`, ax.pl + 8, 46); }
  };
  body.append(card(`LayerNorm of ${selTok()} in block ${S.layer + 1}`, flow), h('div', { class: 'spacer' }),
    h('div', { class: 'row' }, card('Distribution of the 768 values (animated: input → normalised → scaled)', hist),
      card('Largest dimensions of the input', h('div', { class: 'col' }, ...top3.map(k =>
        h('div', { class: 'mono' }, `dim ${k}: `, h('b', { style: { color: x[k] > 0 ? 'var(--pos)' : 'var(--neg)' } }, fmt(x[k], 2))))),
        h('div', { class: 'lbl', style: { maxWidth: '220px', marginTop: '8px' } }, Math.abs(x[top3[0]]) > 8 * d.ln1_std
          ? `Dimension ${top3[0]} is ${fmt(Math.abs(x[top3[0]]) / d.ln1_std, 0)}× the typical size. GPT-2 has a few such "massive" dimensions; LayerNorm keeps them from swamping everything else.`
          : 'No extreme outliers here. Try a deeper block, or the ⟨start⟩ token, to see GPT-2\'s famous "massive" dimensions.'))));
  drawHist(0, 0);
  if (!(await wait(500))) return drawHist(1, 1);
  if (!(await anim(1400, f => drawHist(0, f)))) return drawHist(1, 1);
  if (!(await wait(500))) return drawHist(1, 1);
  if (!(await anim(1200, f => drawHist(1, f)))) drawHist(1, 1);
}

function exLN() {
  return `<h3>Keeping the numbers in a sane range</h3>
  <p>Before each sub-layer, every token's vector is <b>normalised on its own</b>: subtract its mean, divide by its standard deviation. Then 768 learned weights (γ) rescale it and 768 learned biases (β) shift it.</p>
  <div class="math">LN(x) = (x − mean(x)) / std(x) · γ + β</div>
  <p>Without this, numbers would blow up or shrink as they pass through 12 blocks, and training would fail. The shape of the distribution is kept; only its centre and spread change.</p>
  <h3>Where it sits</h3>
  <p>GPT-2 uses <b>pre-LN</b>: LayerNorm comes <i>before</i> attention and before the MLP, plus one final LayerNorm at the very end. The residual stream itself is <i>never</i> normalised. Only copies of it are, on their way into a sub-layer.</p>
  <div class="try">Switch the <b>block</b> number above. Early blocks see small inputs; deep blocks see vectors with a large std. Click the ⟨start⟩ token and look at how huge its values are.</div>`;
}

/* ================================================================ 5 · Q K V */
async function stQKV(body) {
  const g = G.gen;
  body.append(loadingEl());
  const d = await getDetail(S.layer, S.pos);
  if (!live(g)) return;
  body.replaceChildren();
  const n = S.trace.ids.length, i = S.pos, Hh = 12, Dh = 64;
  const kAt = (hd, j) => d.k.subarray((hd * n + j) * Dh, (hd * n + j + 1) * Dh);
  const vAt = (hd, j) => d.v.subarray((hd * n + j) * Dh, (hd * n + j + 1) * Dh);
  const qAt = hd => d.q.subarray(hd * Dh, (hd + 1) * Dh);
  const kinds = [['Q', 'query', qAt, '#ff9a3c'], ['K', 'key', hd => kAt(hd, i), '#58a6ff'], ['V', 'value', hd => vAt(hd, i), '#2dd4bf']];
  const segs = [];
  const rowsEl = kinds.map(([K, name, get, col]) => {
    const all = new Float32Array(768); for (let hd = 0; hd < Hh; hd++) all.set(get(hd), hd * Dh);
    const sc = robust(all);
    return h('div', { class: 'row', style: { alignItems: 'center', gap: '6px', flexWrap: 'nowrap' } },
      h('div', { style: { width: '74px', fontWeight: 700, color: col } }, `${K} `, h('span', { class: 'lbl' }, name)),
      ...Array.from({ length: Hh }, (_, hd) => {
        const el = h('div', { class: 'col', style: { alignItems: 'center', gap: '2px', padding: '3px', borderRadius: '6px', border: `1px solid ${hd === S.head ? '#c084fc' : 'transparent'}`, background: hd === S.head ? '#2a1d3a' : 'none' } },
          heat(get(hd), 8, 8, { cell: 5, scale: sc, onclick: () => setHead(hd), label: (k, v) => `${K} head ${hd + 1} dim ${k}: ${fmt(v, 4)}` }),
          h('div', { class: 'lbl', style: { fontSize: '9.5px' } }, 'h' + (hd + 1)));
        segs.push(el); return el;
      }));
  });
  const big = (lbl, v, col) => labeled(`<b style="color:${col}">${lbl}</b>`, heat(v, 8, 8, { cell: 15, label: (k, x) => `dim ${k}: ${fmt(x, 4)}` }));
  body.append(
    card(`Each token's normalised vector is multiplied by one big learned matrix in block ${S.layer + 1}`,
      h('div', { class: 'row', style: { alignItems: 'center' } },
        labeled(`LN(x) for ${selTok()}`, vecGrid(d.ln1)),
        opBox('× W<sub>QKV</sub> + b', '768 × 2304 learned numbers<br>(1.77 million)'),
        h('div', { class: 'col', style: { gap: '8px' } }, ...rowsEl))),
    h('div', { class: 'spacer' }),
    card(`Zoom: head ${S.head + 1} for ${selTok()} (click any small square above to pick a head)`,
      h('div', { class: 'row', style: { alignItems: 'flex-end' } },
        big('query: what am I looking for?', qAt(S.head), '#ff9a3c'),
        big('key: what do I contain?', kAt(S.head, i), '#58a6ff'),
        big('value: what do I pass on if chosen?', vAt(S.head, i), '#2dd4bf'),
        h('div', { class: 'lbl', style: { maxWidth: '230px' }, html: 'Each is a 64-number vector. The next step compares this token\'s <b>query</b> with every token\'s <b>key</b> to decide which <b>values</b> to collect.' }))));
  await reveal(segs, 28);
}

function exQKV() {
  return `<h3>Three roles for every token</h3>
  <p>Attention starts by turning each token's vector into three new vectors with learned matrix multiplications:</p>
  <p>• <b style="color:var(--pos)">Query</b>: what this token is looking for ("I'm an adjective, where's my noun?")<br>
  • <b style="color:var(--accent)">Key</b>: a label advertising what this token offers<br>
  • <b style="color:var(--mlp)">Value</b>: the information it hands over if someone attends to it</p>
  <div class="math">q = LN(x)·W_Q + b_Q    (768 → 768)
k = LN(x)·W_K + b_K
v = LN(x)·W_V + b_V</div>
  <h3>Split into 12 heads</h3>
  <p>The 768 numbers are cut into <b>12 heads × 64 numbers</b>. Each head runs its own attention independently, so it can look for a different kind of relationship. One might track the previous word, another the subject of the sentence.</p>
  <p>The weights are identical for every token. Only the input vector differs. In the code this is one matrix multiply: <code>h1 @ W_qkv</code> (768 × 2304), split three ways.</p>`;
}

/* ================================================================ 6 · attention, one head */
async function stAttend(body) {
  const g = G.gen;
  body.append(loadingEl());
  const d = await getDetail(S.layer, S.pos);
  if (!live(g)) return;
  body.replaceChildren();
  const n = S.trace.ids.length, i = S.pos, hd = S.head, Dh = 64, tk = toks();
  const q = d.q.subarray(hd * Dh, (hd + 1) * Dh);
  const K = j => d.k.subarray((hd * n + j) * Dh, (hd * n + j + 1) * Dh);
  const V = j => d.v.subarray((hd * n + j) * Dh, (hd * n + j + 1) * Dh);
  const sc = j => d.scores[hd * n + j], w = j => d.attn[hd * n + j];
  const kScale = robust(d.k.subarray(hd * n * Dh, (hd + 1) * n * Dh)), vScale = robust(d.v.subarray(hd * n * Dh, (hd + 1) * n * Dh));
  const strip = (v, s, cw = 3) => heat(v, 1, Dh, { cell: cw, cellH: 13, scale: s });
  const phase = h('div', { class: 'lbl', style: { fontSize: '14px', marginBottom: '8px' } });
  const rows = [], scoreEls = [], barEls = [], wEls = [], vEls = [];
  const maxW = Math.max(...Array.from({ length: i + 1 }, (_, j) => w(j)));
  const tbl = h('table', { class: 'att-table' },
    h('tr', {}, h('th', {}, 'key token j'), h('th', {}, `key k_j (64)`), h('th', {}, 'q·k_j ÷ 8'), h('th', {}, 'attention weight'), h('th', {}, 'value v_j (64)')),
    ...tk.map((s, j) => {
      const se = h('td', { class: 'num' }, ''), be = h('div', { class: 'wbar' }), we = h('span', { class: 'wv' }, ''), ve = strip(V(j), vScale);
      ve.style.opacity = .25; ve.style.transition = 'opacity .5s';
      scoreEls.push(se); barEls.push(be); wEls.push(we); vEls.push(ve);
      const r = h('tr', { class: j === i ? 'cur' : '' },
        h('td', {}, h('span', { class: 'muted mono', style: { fontSize: '10px' } }, j + ' '), tokEl(s)),
        h('td', {}, strip(K(j), kScale)), se,
        h('td', { class: 'wcell' }, h('div', { class: 'wrap' }, h('div', { style: { flex: 1 } }, be), we)),
        h('td', {}, ve));
      rows.push(r); return r;
    }));
  const zEl = h('div', { style: { opacity: 0, transition: 'opacity .6s' } },
    labeled(`<b>output z</b> = Σ weight_j × v_j  for ${selTok()} (head ${hd + 1}) → 64 numbers`, strip(d.z.subarray(hd * Dh, (hd + 1) * Dh), vScale, 6)));
  const topJ = [...Array(i + 1).keys()].sort((a, b) => w(b) - w(a)).slice(0, 3);
  const summary = h('div', { class: 'lbl', style: { marginTop: '8px', opacity: 0, transition: 'opacity .6s' }, html: `${selTok()} mostly looks at ${topJ.map(j => `${qt(tk[j])} <b>${pct(w(j))}</b>`).join(', ')}` });
  body.append(card(`Block ${S.layer + 1}, head ${hd + 1}: how ${selTok()} (position ${i}) gathers information`,
    phase, labeled(`<b style="color:var(--pos)">query q</b> of ${selTok()}`, strip(q, robust(q), 6)), h('div', { class: 'spacer' }), tbl, h('div', { class: 'spacer' }), zEl, summary));

  phase.innerHTML = '<b>① Scores:</b> dot product of the query with every key, divided by √64 = 8';
  const per = Math.max(20, 1200 / n);
  for (let j = 0; j < n; j++) {
    if (j <= i) scoreEls[j].textContent = fmt(sc(j), 2);
    else { scoreEls[j].textContent = '−∞'; rows[j].classList.add('future'); }
    if (!G.instant && !(await wait(per))) return finish();
  }
  if (!(await wait(500))) return finish();
  phase.innerHTML = '<b>② Mask + softmax:</b> future tokens get −∞ (can\'t peek ahead), then softmax turns the scores into weights that sum to 1';
  if (!(await wait(700))) return finish();
  finish(true);
  async function finish(animated) {
    for (let j = 0; j < n; j++) {
      barEls[j].style.width = (j <= i ? w(j) * 100 : 0) + '%';
      wEls[j].textContent = j <= i ? pct(w(j)) : '0';
      if (j > i) rows[j].classList.add('future'), scoreEls[j].textContent = '−∞'; else scoreEls[j].textContent = fmt(sc(j), 2);
    }
    if (animated && !(await wait(900))) animated = false;
    phase.innerHTML = '<b>③ Weighted sum:</b> blend the value vectors using those weights. That blend is what this head passes on';
    vEls.forEach((v, j) => v.style.opacity = j <= i ? 0.15 + 0.85 * w(j) / maxW : 0.08);
    if (animated && !(await wait(700))) { /* fallthrough */ }
    zEl.style.opacity = 1; summary.style.opacity = 1;
  }
}

function exAttend() {
  const i = S.pos;
  return `<h3>The heart of the transformer</h3>
  <p>For the selected token ${selTok()}, in one head:</p>
  <p><b>① Score</b> every token <i>j</i> by how well its key matches our query: a dot product (multiply the 64 pairs of numbers and add them up). Big positive = strong match.</p>
  <p><b>② Mask & softmax.</b> Tokens to the right are in the <i>future</i>, so their score is set to −∞ (this is the "causal mask"). Softmax turns the remaining scores into positive weights that add up to 100%.</p>
  <p><b>③ Blend</b> the value vectors with those weights. ${selTok()} now carries information copied from the tokens it attended to.</p>
  <div class="math">weights = softmax( q·Kᵀ / √64 + mask )
z = weights · V</div>
  <h3>Why ÷ √64?</h3>
  <p>Dot products of 64-number vectors get large. Dividing by 8 keeps the softmax from becoming a hard winner-take-all at the start of training.</p>
  <h3>Why mask the future?</h3>
  <p>During training, the model predicts every position's next token at once. Without the mask it could simply look at the answer. This also means ${i === 0 ? 'the first token can only attend to itself.' : `${selTok()} cannot see anything after position ${i}.`}</p>
  <div class="try">Click other tokens in the token bar and switch heads (1–12 above). Different heads look at completely different things.</div>`;
}

/* ================================================================ 7 · all heads */
/** Rough automatic label for a head, looking past the "attention sink" on the start token. */
function headTag(A, n) {
  const ids = S.trace.ids, s0 = isStart(0) ? 1 : 0;
  let sink = 0, prev = 0, self = 0, ind = 0, indN = 0, c = 0;
  for (let i = s0 + 1; i < n; i++) {
    const sk = s0 ? A[i * n] : 0, rest = Math.max(1 - sk, 1e-6);
    sink += sk; prev += A[i * n + i - 1] / rest; self += A[i * n + i] / rest; c++;
    let t = 0, found = false;
    for (let k = s0; k < i - 1; k++) if (ids[k] === ids[i]) { t += A[i * n + k + 1] / rest; found = true; }
    if (found) { ind += t; indN++; }
  }
  if (!c) return '';
  sink /= c; prev /= c; self /= c;
  if (sink > 0.9) return 'mostly idle (sink)';
  if (indN >= 2 && ind / indN > 0.35) return 'induction';
  if (prev > 0.5) return 'previous token';
  if (self > 0.5) return 'itself';
  return 'spread / content';
}
const attnOf = (l, hd) => { const n = S.trace.ids.length; return S.trace.attn.subarray((l * 12 + hd) * n * n, (l * 12 + hd + 1) * n * n); };

function attnMatrix(A, n, labels, selRow, size = 380) {
  const cell = clamp(Math.floor(size / n), 4, 26), showL = cell >= 9, L = showL ? 76 : 8;
  const cv = hiDPI(L + n * cell + 2, L + n * cell + 2), ctx = cv.ctx;
  ctx.font = `${Math.min(11, cell)}px ui-monospace, Menlo, monospace`;
  const draw = f => {
    ctx.clearRect(0, 0, cv.W, cv.H);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      ctx.fillStyle = j > i ? '#0f141b' : rgb(seqColor(A[i * n + j] * Math.min(1, f * n / Math.max(1, i + 1) * 1.3)));
      if (j <= i && i / n > f) ctx.fillStyle = rgb(BG);
      ctx.fillRect(L + j * cell, L + i * cell, cell - (cell > 6 ? 1 : 0), cell - (cell > 6 ? 1 : 0));
    }
    if (showL) {
      ctx.fillStyle = '#8b98a8';
      labels.forEach((s, k) => {
        const t = tokText(s).slice(0, 9);
        ctx.fillStyle = k === selRow ? '#ff9a3c' : '#8b98a8';
        ctx.textAlign = 'right'; ctx.fillText(t, L - 4, L + k * cell + cell * 0.72);
        ctx.save(); ctx.translate(L + k * cell + cell * 0.7, L - 4); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'left'; ctx.fillText(t, 0, 0); ctx.restore();
      });
    }
    if (selRow != null) { ctx.strokeStyle = '#ff9a3c'; ctx.lineWidth = 2; ctx.strokeRect(L - 1, L + selRow * cell - 1, n * cell + 1, cell + 1); }
  };
  draw(1);
  const at = e => { const r = cv.getBoundingClientRect(); const j = Math.floor((e.clientX - r.left - L) / cell), i = Math.floor((e.clientY - r.top - L) / cell); return (i >= 0 && j >= 0 && i < n && j < n) ? [i, j] : null; };
  hover(cv, e => { const p = at(e); if (!p) return null; const [i, j] = p; return j > i ? `${tokText(labels[i])} can't see ${tokText(labels[j])} (future)` : `${tokText(labels[i])} → ${tokText(labels[j])}: ${pct(A[i * n + j])}`; });
  cv.addEventListener('click', e => { const p = at(e); if (p) selectPos(p[0]); });
  cv.style.cursor = 'pointer';
  cv.draw = draw;
  return cv;
}

function arcView(A, n, labels, i, W = 820) {
  const probe = hiDPI(10, 10).ctx; probe.font = '13px ui-monospace, Menlo, monospace';
  const widths = labels.map(s => Math.max(26, probe.measureText(tokText(s)).width + 12));
  const total = widths.reduce((a, b) => a + b, 0) + 20;
  const Wd = Math.max(W, total), Hh = 190, base = Hh - 26;
  const cv = hiDPI(Wd, Hh), ctx = cv.ctx;
  const xs = []; let acc = 10; widths.forEach(w => { xs.push(acc + w / 2); acc += w; });
  const draw = f => {
    ctx.clearRect(0, 0, Wd, Hh);
    for (let j = 0; j <= i; j++) {
      const a = A[i * n + j]; if (a < 0.01) continue;
      const x0 = xs[i], x1 = xs[j], mid = (x0 + x1) / 2, ht = Math.min(base - 10, 24 + Math.abs(x0 - x1) * 0.45);
      ctx.strokeStyle = `rgba(192,132,252,${(0.15 + 0.85 * a) * f})`; ctx.lineWidth = 1 + 12 * a;
      ctx.beginPath(); ctx.moveTo(x0, base - 14); ctx.quadraticCurveTo(mid, base - 14 - ht * 2 * f, x1, base - 14); ctx.stroke();
    }
    ctx.font = '13px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center';
    labels.forEach((s, k) => {
      const a = k <= i ? A[i * n + k] : 0;
      ctx.fillStyle = k === i ? '#ff9a3c' : k > i ? '#3a4757' : `rgba(230,237,243,${0.45 + 0.55 * Math.min(1, a * 3)})`;
      ctx.fillText(tokText(s), xs[k], base + 6);
      if (k <= i && a >= 0.03) { ctx.fillStyle = '#c084fc'; ctx.font = '10px ui-monospace, Menlo'; ctx.fillText(pct(a), xs[k], base + 20); ctx.font = '13px ui-monospace, Menlo, monospace'; }
    });
  };
  draw(0); cv.draw = draw;
  return cv;
}

async function stHeads(body) {
  const t = S.trace, n = t.ids.length, tk = toks(), L = S.layer;
  if (S.show144) return heads144(body);
  const thumbs = h('div', { class: 'thumbs' }, ...Array.from({ length: 12 }, (_, hd) => {
    const A = attnOf(L, hd), cell = Math.max(1.5, Math.min(7, 84 / n));
    return h('div', { class: 'thumb' + (hd === S.head ? ' on' : ''), onclick: () => setHead(hd) },
      heat(A, n, n, { cmap: 'seq', scale: 1, cell, label: k => `${tokText(tk[Math.floor(k / n)])} → ${tokText(tk[k % n])}: ${pct(A[k])}` }),
      h('div', {}, `head ${hd + 1}`), h('div', { class: 't2' }, headTag(A, n)));
  }));
  const A = attnOf(L, S.head);
  const big = attnMatrix(A, n, tk, S.pos, 400);
  const arcs = arcView(A, n, tk, S.pos, 760);
  body.append(
    h('div', { class: 'row' },
      card(`Block ${L + 1}: all 12 heads (rows = query token, columns = key token)`, thumbs,
        h('div', { class: 'row', style: { marginTop: '10px', alignItems: 'center' } }, legend('seq', 1),
          h('button', { onclick: () => { S.show144 = true; render({ instant: true }); } }, 'Show all 144 heads →'))),
      card(`Block ${L + 1} · head ${S.head + 1} · <b>${headTag(A, n)}</b> · click a row to pick a token`, big)),
    h('div', { class: 'spacer' }),
    card(`Where ${selTok()} looks in block ${L + 1}, head ${S.head + 1} (thicker = more attention)`, h('div', { style: { overflowX: 'auto' } }, arcs)));
  big.draw(0);
  await anim(900, f => big.draw(f), x => x);
  await anim(900, arcs.draw);
}

async function heads144(body) {
  const n = S.trace.ids.length, tk = toks(), cell = Math.max(1, Math.min(4, 46 / n));
  const grid = h('div', { class: 'grid144' }, h('div', {}), ...Array.from({ length: 12 }, (_, hd) => h('div', { style: { textAlign: 'center' } }, 'h' + (hd + 1))));
  const cells = [];
  for (let l = 0; l < 12; l++) {
    grid.append(h('div', { style: { textAlign: 'right', paddingRight: '4px' } }, 'block ' + (l + 1)));
    for (let hd = 0; hd < 12; hd++) {
      const A = attnOf(l, hd);
      const c = heat(A, n, n, { cmap: 'seq', scale: 1, cell, label: () => `block ${l + 1}, head ${hd + 1}: ${headTag(A, n)}\nclick to open`, onclick: () => { S.show144 = false; S.layer = l; S.head = hd; render({ instant: true }); } });
      c.style.outline = l === S.layer && hd === S.head ? '2px solid #c084fc' : ''; cells.push(c); grid.append(c);
    }
  }
  body.append(card('All 144 attention heads for your sentence (12 blocks × 12 heads). Click any to open it.', grid,
    h('div', { class: 'row', style: { marginTop: '10px', alignItems: 'center' } }, legend('seq', 1),
      h('button', { onclick: () => { S.show144 = false; render({ instant: true }); } }, '← back to one block'))));
  await reveal(cells, 6);
}

function exHeads() {
  const n = S.trace.ids.length, tags = Array.from({ length: 12 }, (_, hd) => headTag(attnOf(S.layer, hd), n));
  const cnt = s => tags.filter(x => x === s).length;
  return `<h3>12 heads, 12 different questions</h3>
  <p>Each small square is one head's full attention pattern. Row <i>i</i> shows how much token <i>i</i> attends to each earlier token. The upper-right triangle is always empty because of the causal mask.</p>
  <p>In block ${S.layer + 1}, the automatic labels count: ${cnt('previous token')} <b>previous-token</b>, ${cnt('induction')} <b>induction</b>, ${cnt('itself')} <b>self</b>, ${cnt('spread / content')} <b>content-dependent</b>, and ${cnt('mostly idle (sink)')} <b>mostly idle</b> (parking over 90% of their attention on the first token). These labels are rough guesses that ignore the attention parked on the start token.</p>
  <h3>The "attention sink"</h3>
  <p>Softmax forces the weights to add up to 100%, so a head that has nothing useful to do still has to look <i>somewhere</i>. GPT-2 learned to dump that attention on the first token as a "no-op". This is why so many columns light up at position 0.</p>
  <h3>Patterns researchers found in GPT-2</h3>
  <p>• <b>Previous-token heads</b> copy information from the word just before.<br>
  • <b>Induction heads</b> (around blocks 6–7) continue patterns: if "A B" appeared before, then on seeing "A" again they attend to the token after the earlier "A" and predict "B". This is a basic building block of in-context learning.</p>
  <div class="try">Try the sentence <span class="tag">The cat sat on the mat. The cat sat on the</span>, open <b>Show all 144 heads</b>, and look for diagonal stripes in blocks 6–8. Those are induction heads at work.</div>`;
}

/* ================================================================ 8 · combine heads + residual */
async function stAttnOut(body) {
  const g = G.gen;
  body.append(loadingEl());
  const d = await getDetail(S.layer, S.pos);
  if (!live(g)) return;
  body.replaceChildren();
  const hn = d.head_out_norm, mx = Math.max(...hn);
  const bars = hiDPI(360, 200);
  const drawBars = f => {
    bars.ctx.clearRect(0, 0, 360, 200);
    const ax = axes(bars, { x0: -0.5, x1: 11.5, y0: 0, y1: mx * 1.1, yticks: 3, xticks: hn.map((_, k) => [k, 'h' + (k + 1)]), xlabel: 'head', ylabel: 'size of what it wrote' });
    hn.forEach((v, k) => {
      bars.ctx.fillStyle = k === S.head ? '#c084fc' : '#6d4f99';
      const x = ax.X(k - 0.35), w = ax.X(k + 0.35) - x;
      bars.ctx.fillRect(x, ax.Y(v * f), w, ax.Y(0) - ax.Y(v * f));
    });
  };
  bars.addEventListener('click', e => { const r = bars.getBoundingClientRect(); const k = Math.round((e.clientX - r.left - 40) / (r.width - 52) * 12 - 0.5); if (k >= 0 && k < 12) setHead(k); });
  bars.style.cursor = 'pointer';
  const zc = heat(d.z, 12, 64, { cell: 5, cellH: 9, label: (k, v) => `head ${Math.floor(k / 64)} dim ${k % 64}: ${fmt(v, 4)}` });
  const sc = robust(d.resid_mid);
  const add = [labeled(`residual x (in) · length ${fmt(norm(d.x_in), 1)}`, vecGrid(d.x_in, { scale: sc })), op('+'),
    labeled(`attention output · length ${fmt(norm(d.attn_out), 1)}`, vecGrid(d.attn_out, { scale: sc })), op('='),
    labeled(`new residual · length ${fmt(norm(d.resid_mid), 1)}`, vecGrid(d.resid_mid, { scale: sc })), legend('div', sc)];
  body.append(
    h('div', { class: 'row' },
      card(`Which heads wrote the most into ${selTok()} (block ${S.layer + 1})`, bars),
      card('Concatenate the 12 head outputs, then mix them', h('div', { class: 'row', style: { alignItems: 'center' } },
        labeled('12 heads × 64 = 768', zc), opBox('× W<sub>O</sub> + b', '768 × 768 learned'), labeled('attention output', vecGrid(d.attn_out)))),
    ),
    h('div', { class: 'spacer' }),
    card('Residual connection: add the result onto the token\'s vector (same colour scale for all three)', h('div', { class: 'row', style: { alignItems: 'center' } }, ...add)));
  add.forEach(e => e.style.opacity = 0);
  await anim(800, drawBars);
  await reveal(add, 300);
}

function exAttnOut() {
  return `<h3>Merge the heads</h3>
  <p>The 12 heads each produced 64 numbers. They are placed side by side (768 numbers) and multiplied by one more learned matrix W_O, which mixes the heads' findings together.</p>
  <h3>The residual connection</h3>
  <p>The result is <b>added</b> onto the token's vector. Nothing is replaced. Think of each token's vector as a shared <b>notepad</b>: every attention layer and every MLP reads from it and writes a small edit back.</p>
  <div class="math">x ← x + Attention(LN(x))</div>
  <p>This "residual stream" design is why deep networks can be trained at all. Information and gradients can flow straight from the bottom to the top.</p>
  <div class="note">The bar chart shows how much each head wrote into ${selTok()}. Heads that only "rest on the first token" usually write very little, because they have chosen to do nothing.</div>`;
}

/* ================================================================ 9 · MLP */
async function stMLP(body) {
  const g = G.gen;
  body.append(loadingEl());
  const d = await getDetail(S.layer, S.pos);
  if (!live(g)) return;
  body.replaceChildren();
  const act = d.act, pre = d.pre, nAct = act.filter(v => v > 0.1).length;
  const neurons = heat(act, 48, 64, { cell: 4.5, reveal: true, scale: robust(act, 0.995), label: (k, v) => `neuron ${k}\nbefore GELU ${fmt(pre[k], 3)} → after ${fmt(v, 3)}` });
  const gel = hiDPI(360, 240);
  const drawGelu = f => {
    const ctx = gel.ctx; ctx.clearRect(0, 0, 360, 240);
    const ax = axes(gel, { x0: -5, x1: 5, y0: -2, y1: 5, xticks: [[-4, '−4'], [-2, '−2'], [0, '0'], [2, '2'], [4, '4']], xlabel: 'neuron input', ylabel: 'output' });
    ctx.strokeStyle = '#3a4757'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(ax.X(-2), ax.Y(-2)); ctx.lineTo(ax.X(5), ax.Y(5)); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = '#2dd4bf'; ctx.lineWidth = 2; ctx.beginPath();
    for (let x = -5; x <= 5; x += 0.05) { const y = 0.5 * x * (1 + Math.tanh(0.7978845608 * (x + 0.044715 * x ** 3))); x === -5 ? ctx.moveTo(ax.X(x), ax.Y(y)) : ctx.lineTo(ax.X(x), ax.Y(y)); }
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,154,60,.55)';
    for (let k = 0; k < pre.length; k++) {
      const x = clamp(pre[k], -5, 5), y = clamp(lerp(pre[k], act[k], f), -2, 5);
      ctx.fillRect(ax.X(x) - 1, ax.Y(y) - 1, 2.2, 2.2);
    }
  };
  const sc = robust(d.resid_post);
  const add = [labeled('residual (after attention)', vecGrid(d.resid_mid, { scale: sc })), op('+'),
    labeled(`MLP output · length ${fmt(norm(d.mlp_out), 1)}`, vecGrid(d.mlp_out, { scale: sc })), op('='),
    labeled('residual leaving the block', vecGrid(d.resid_post, { scale: sc })), legend('div', sc)];
  const nt = h('div', { class: 'neur' }, h('div', { class: 'lbl' }, 'neuron'), h('div', { class: 'lbl' }, 'fires'), h('div', { class: 'lbl' }, 'pushes the prediction towards… (rough)'),
    ...d.top_neurons.flatMap(o => [h('div', { class: 'mono' }, '#' + o.i), h('div', { class: 'mono', style: { color: 'var(--pos)' } }, fmt(o.act, 2)),
      h('div', { class: 'w' }, o.promotes.map(tokText).join('  '))]));
  body.append(
    card(`Feed-forward network for ${selTok()} in block ${S.layer + 1}: expand to 3,072 neurons, then compress back`,
      h('div', { class: 'row', style: { alignItems: 'center' } },
        labeled('LN(x): 768', vecGrid(d.ln2)), opBox('× W<sub>in</sub> + b', '768 → 3072'),
        labeled(`3,072 neurons after GELU · <b>${nAct}</b> clearly active`, neurons), opBox('× W<sub>out</sub> + b', '3072 → 768'),
        labeled('MLP output: 768', vecGrid(d.mlp_out)))),
    h('div', { class: 'spacer' }),
    h('div', { class: 'row' },
      card('GELU: negative inputs are squashed to ≈0 (dots fall from the dashed line onto the curve)', gel),
      card('Strongest neurons for this token', nt)),
    h('div', { class: 'spacer' }),
    card('Residual connection again', h('div', { class: 'row', style: { alignItems: 'center' } }, ...add)));
  add.forEach(e => e.style.opacity = 0);
  drawGelu(0);
  await anim(1100, f => neurons.draw(f), x => x);
  await anim(1300, drawGelu);
  await reveal(add, 250);
}

function exMLP() {
  return `<h3>Each token thinks on its own</h3>
  <p>After attention has mixed information <i>between</i> tokens, the MLP (multi-layer perceptron) processes each token <b>separately</b>, with the same weights for every token:</p>
  <div class="math">x ← x + W_out · GELU( W_in · LN(x) + b_in ) + b_out</div>
  <p>The vector is expanded to <b>3,072 "neurons"</b>. Each neuron is a pattern detector that fires when the vector matches a learned direction. GELU zeroes out most negative values, so only some neurons stay active. The active ones then write their own learned direction back into the residual stream.</p>
  <h3>Where facts live</h3>
  <p>The MLPs hold about two-thirds of each block's parameters (4.7M). Interpretability research suggests a lot of factual recall happens here ("Eiffel Tower → Paris"). Mid-layer MLPs act like a key→value memory.</p>
  <div class="note">The "pushes towards" column projects each neuron's output direction straight onto the vocabulary. This is only a rough hint, since later layers keep transforming the stream, but it sometimes reveals neat neurons.</div>`;
}

/* ================================================================ 10 · residual stream across layers */
async function stStream(body) {
  const t = S.trace, n = t.ids.length, tk = toks(), i = S.pos;
  const R = new Float32Array(13 * D);
  for (let l = 0; l < 13; l++) {
    const v = t.resid.subarray((l * n + i) * D, (l * n + i + 1) * D), s = robust(v);
    for (let k = 0; k < D; k++) R[l * D + k] = v[k] / s;
  }
  const evo = heat(R, 13, D, { cell: 0.75, cellH: 13, scale: 1, reveal: true, label: (k) => { const l = Math.floor(k / D); return `${l === 0 ? 'embedding' : 'after block ' + l} · dim ${k % D}: ${fmt(t.resid[(l * n + i) * D + k % D], 3)}`; } });
  evo.style.imageRendering = 'auto';
  const rowLabels = h('div', { class: 'col', style: { gap: 0 } }, ...Array.from({ length: 13 }, (_, l) => h('div', { class: 'lbl', style: { height: '13px', fontSize: '10px', lineHeight: '13px', textAlign: 'right' } }, l === 0 ? 'emb' : 'L' + l)));

  // norms chart
  const nc = hiDPI(400, 240);
  const allN = t.norms.resid.flat(), first = isStart(0) ? 1 : 0;
  const lo = Math.max(1, Math.min(...allN)), hi = Math.max(...allN);
  const drawNorms = f => {
    const ctx = nc.ctx; ctx.clearRect(0, 0, 400, 240);
    const ax = axes(nc, { x0: 0, x1: 12, y0: lo, y1: hi, logY: true, xticks: [0, 2, 4, 6, 8, 10, 12].map(l => [l, l === 0 ? 'emb' : 'L' + l]), xlabel: 'depth', ylabel: 'vector length (log)' });
    for (let j = 0; j < n; j++) {
      ctx.strokeStyle = j === i ? '#ff9a3c' : isStart(j) ? '#6b7280' : tokColor(j) + '88'; ctx.lineWidth = j === i ? 3 : 1.2;
      ctx.beginPath();
      for (let l = 0; l <= 12 * f; l++) { const X = ax.X(l), Y = ax.Y(t.norms.resid[l][j]); l ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.stroke();
    }
  };
  // contributions
  const cc = hiDPI(400, 240);
  const am = t.norms.attn.map(r => r[i]), mm = t.norms.mlp.map(r => r[i]), cmax = Math.max(...am, ...mm);
  const drawContrib = f => {
    const ctx = cc.ctx; ctx.clearRect(0, 0, 400, 240);
    const ax = axes(cc, { x0: 0.4, x1: 12.6, y0: 0, y1: cmax * 1.08, yticks: 3, xticks: Array.from({ length: 12 }, (_, l) => [l + 1, '' + (l + 1)]), xlabel: 'block', ylabel: 'size of update' });
    for (let l = 0; l < 12; l++) {
      const x = ax.X(l + 1);
      ctx.fillStyle = '#c084fc'; ctx.fillRect(x - 9, ax.Y(am[l] * f), 8, ax.Y(0) - ax.Y(am[l] * f));
      ctx.fillStyle = '#2dd4bf'; ctx.fillRect(x + 1, ax.Y(mm[l] * f), 8, ax.Y(0) - ax.Y(mm[l] * f));
    }
    ctx.font = '11px -apple-system, sans-serif'; ctx.fillStyle = '#c084fc'; ctx.fillText('■ attention', ax.pl + 8, 24); ctx.fillStyle = '#2dd4bf'; ctx.fillText('■ MLP', ax.pl + 90, 24);
  };
  // PCA trajectories
  const W = 560, Hh = 380, tc = hiDPI(W, Hh);
  const pts = S.relTraj ? t.traj_rel : t.traj;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  pts.forEach((p, j) => { if (j < first) return; p.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }); });
  const PX = x => 30 + (x - x0) / (x1 - x0 || 1) * (W - 90), PY = y => 20 + (y - y0) / (y1 - y0 || 1) * (Hh - 40);
  const slider = h('input', { type: 'range', min: 0, max: 12, step: 0.01, value: 12, style: { width: '300px', accentColor: '#ff9a3c' } });
  const depthLbl = h('b', { class: 'mono' }, 'L12');
  const drawTraj = f => {
    const ctx = tc.ctx; ctx.clearRect(0, 0, W, Hh);
    const upto = f * 12, boxes = [];
    const freeSpot = (x, y, w) => { if (boxes.some(b => x < b[0] + b[2] && x + w > b[0] && Math.abs(y - b[1]) < 12)) return false; boxes.push([x, y, w]); return true; };
    depthLbl.textContent = upto < 0.5 ? 'embedding' : 'after block ' + Math.round(upto);
    for (let j = first; j < n; j++) {
      const p = pts[j], col = tokColor(j), sel = j === i;
      ctx.strokeStyle = sel ? '#ff9a3c' : col + '99'; ctx.lineWidth = sel ? 3 : 1.4;
      ctx.beginPath();
      let lx, ly;
      for (let l = 0; l <= Math.floor(upto); l++) { lx = PX(p[l][0]); ly = PY(p[l][1]); l ? ctx.lineTo(lx, ly) : ctx.moveTo(lx, ly); }
      const fl = Math.floor(upto), fr = upto - fl;
      if (fl < 12 && fr > 0) { lx = PX(lerp(p[fl][0], p[fl + 1][0], fr)); ly = PY(lerp(p[fl][1], p[fl + 1][1], fr)); ctx.lineTo(lx, ly); }
      ctx.stroke();
      ctx.fillStyle = '#5b6b7f'; ctx.beginPath(); ctx.arc(PX(p[0][0]), PY(p[0][1]), 3, 0, 7); ctx.fill();
      ctx.font = (sel ? '600 13px' : '11.5px') + ' ui-monospace, Menlo, monospace'; ctx.fillStyle = sel ? '#ff9a3c' : '#c9d4e0';
      const lbl = tokText(tk[j]), lw = ctx.measureText(lbl).width, sx = PX(p[0][0]) + 6, sy = PY(p[0][1]) - 5;
      if (sel || freeSpot(sx, sy, lw)) ctx.fillText(lbl, sx, sy);                  // label where the token starts (if room)
      ctx.fillStyle = sel ? '#ff9a3c' : col; ctx.beginPath(); ctx.arc(lx, ly, sel ? 6 : 4, 0, 7); ctx.fill();
      if (sel) { ctx.fillStyle = '#fff'; ctx.font = '600 13px ui-monospace, Menlo, monospace'; ctx.fillText(tokText(tk[j]), lx + 8, ly + 4); }
    }
  };
  slider.addEventListener('input', () => drawTraj(slider.value / 12));
  hover(tc, e => {
    const r = tc.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bd = 100;
    for (let j = first; j < n; j++) for (let l = 0; l <= Math.round(slider.value); l++) {
      const d2 = (PX(pts[j][l][0]) - mx) ** 2 + (PY(pts[j][l][1]) - my) ** 2;
      if (d2 < bd) { bd = d2; best = `${tokText(tk[j])} · ${l === 0 ? 'embedding' : 'after block ' + l}`; }
    }
    return best;
  });
  tc.addEventListener('click', e => {
    const r = tc.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = -1, bd = 200;
    for (let j = first; j < n; j++) for (let l = 0; l <= 12; l++) { const d2 = (PX(pts[j][l][0]) - mx) ** 2 + (PY(pts[j][l][1]) - my) ** 2; if (d2 < bd) { bd = d2; best = j; } }
    if (best >= 0) selectPos(best);
  });
  body.append(
    card(`How ${selTok()}'s vector evolves through the 13 stages (each row scaled separately)`, h('div', { class: 'row', style: { gap: '6px', flexWrap: 'nowrap' } }, rowLabels, evo)),
    h('div', { class: 'spacer' }),
    h('div', { class: 'row' },
      card('Every token\'s path through the layers (2-D PCA of the normalised vectors)', tc,
        h('div', { class: 'row', style: { alignItems: 'center', marginTop: '6px' } }, h('span', { class: 'lbl' }, 'depth'), slider, depthLbl),
        h('label', { class: 'chk', style: { marginTop: '6px' } }, h('input', { type: 'checkbox', ...(S.relTraj ? { checked: '' } : {}), onchange: e => { S.relTraj = e.target.checked; render({ instant: true }); } }),
          'remove the drift all tokens share (shows how tokens differ from each other)')),
      h('div', { class: 'col', style: { gap: '18px' } },
        card('Vector length grows with depth', nc),
        card(`Size of each block's update to ${selTok()}`, cc))));
  drawNorms(0); drawContrib(0); drawTraj(0);
  anim(1000, f => evo.draw(f), x => x);
  await anim(1000, f => { drawNorms(f); drawContrib(f); });
  await anim(2600, f => { drawTraj(f); slider.value = f * 12; }, x => x);
}

function exStream() {
  return `<h3>The residual stream, start to finish</h3>
  <p>Every token keeps <b>one 768-number vector</b> for the whole trip. Each of the 12 blocks reads it, computes an update (attention, then MLP), and <i>adds</i> the update back. By the end, the vector of the <b>last</b> token holds everything needed to predict what comes next.</p>
  <h3>Reading the charts</h3>
  <p>• <b>Paths</b>: each line follows one token's vector from the embedding (grey dot, labelled) to the last block. Drag the depth slider, and hover for details. Notice the big jump at block 1: GPT-2's first MLP works almost like a second embedding layer. After that, the tokens drift together in a shared direction while context gets mixed in.</p>
  <p>• <b>Length grows</b> roughly exponentially with depth, because the updates keep adding up. The final LayerNorm rescales it before the prediction. ${isStart(0) ? 'The grey line is the ⟨start⟩ token: its vector becomes enormous. This is the "attention sink" phenomenon.' : ''}</p>
  <p>• <b>Update sizes</b> show which blocks changed this token the most. The last blocks usually write the biggest edits, because they are shaping the final prediction.</p>
  <div class="try">Tick <b>remove the drift all tokens share</b> to subtract each layer's average vector. You'll see how tokens separate or group by role (for example, repeated words landing on top of each other).</div>
  <div class="note">PCA squeezes 768 dimensions into 2, so treat the picture as a rough sketch of the motion, not exact distances.</div>`;
}

/* ================================================================ 11 · logit lens */
async function stLens(body) {
  const g = G.gen;
  body.append(loadingEl('Decoding all 13 stages against 50,257 tokens'));
  const lens = await getLens();
  if (!live(g)) return;
  body.replaceChildren();
  const t = S.trace, n = t.ids.length, tk = toks(), i = S.pos;
  const name = id => lens.vocab[id] ?? vt(id);
  const trs = [];
  const tbl = h('table', { class: 'lens' },
    h('tr', {}, h('th', { class: 'rowh' }, 'input →'), ...tk.map((s, j) => h('th', { class: j === i ? 'selcol' : '', style: { color: j === i ? '#ff9a3c' : '' } }, tokText(s).slice(0, 10)))),
    h('tr', {}, h('th', { class: 'rowh' }, 'actual next →'), ...tk.map((_, j) => h('th', { style: { color: '#3fb950' } }, j < n - 1 ? tokText(tk[j + 1]).slice(0, 10) : '?'))));
  for (let l = 0; l < 13; l++) {
    const r = h('tr', {}, h('th', { class: 'rowh' }, l === 0 ? 'embedding' : l === 12 ? 'block 12 = output' : 'after block ' + l));
    for (let j = 0; j < n; j++) {
      const id = lens.top[l][j][0], p = lens.p[l][j][0], hit = j < n - 1 && id === t.ids[j + 1];
      const c = seqColor(Math.sqrt(p));
      const td = h('td', { class: (hit ? 'hit ' : '') + (j === i ? 'selcol' : ''), style: { background: rgb(c), color: p > 0.35 ? '#111' : '#e6edf3' } }, tokText(name(id)).slice(0, 10));
      hover(td, () => `${l === 0 ? 'embedding' : 'after block ' + l}, position ${j} (${tokText(tk[j])})\n` +
        lens.top[l][j].map((id2, k) => `${(k + 1)}. ${tokText(name(id2)).padEnd(14)} ${pct(lens.p[l][j][k])}`).join('\n') +
        (j < n - 1 ? `\n\nactual next ${tokText(tk[j + 1])}: ${pct(lens.target[l][j])}` : ''));
      td.addEventListener('click', () => selectPos(j)); td.style.cursor = 'pointer';
      r.append(td);
    }
    trs.push(r); tbl.append(r);
  }
  // per-position chart + overall accuracy
  const finalHits = Array.from({ length: n - 1 }, (_, j) => lens.top[12][j][0] === t.ids[j + 1]).filter(Boolean).length;
  const lossArr = lens.target[12].map(p => -Math.log(Math.max(p, 1e-12)));
  const avgLoss = lossArr.reduce((a, b) => a + b, 0) / Math.max(1, lossArr.length);
  const ch = hiDPI(460, 230);
  const drawCh = f => {
    const ctx = ch.ctx; ctx.clearRect(0, 0, 460, 230);
    const ax = axes(ch, { x0: 0, x1: 12, y0: 0, y1: 1, xticks: [0, 2, 4, 6, 8, 10, 12].map(l => [l, l === 0 ? 'emb' : 'L' + l]), xlabel: 'depth', ylabel: 'probability' });
    if (i >= n - 1) {
      ctx.fillStyle = '#8b98a8'; ctx.font = '12px -apple-system, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('Last token: the true next word is unknown.', ax.pl + 10, 40);
      ctx.fillText('Orange: probability of the final answer at each depth.', ax.pl + 10, 58);
    }
    const finalId = lens.top[12][i][0];
    const series = i < n - 1 ? [[lens.target.map(r => r[i]), '#3fb950']] : [];
    series.push([lens.top.map((r, l) => { const k = r[i].indexOf(finalId); return k >= 0 ? lens.p[l][i][k] : 0; }), '#ff9a3c']);
    series.forEach(([ys, col]) => {
      ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath();
      ys.forEach((y, l) => { if (l > 12 * f) return; const X = ax.X(l), Y = ax.Y(y); l ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
      ctx.stroke();
    });
  };
  const finalId = lens.top[12][i][0];
  body.append(
    card('What would the model predict if we stopped after each block? (top guess per cell, brighter = more confident, green box = correct next token). Hover for the top 5.', h('div', { class: 'lens-wrap' }, tbl)),
    h('div', { class: 'spacer' }),
    h('div', { class: 'row' },
      card(`At position ${i} (${selTok()}): <span style="color:#3fb950">${i < n - 1 ? 'actual next ' + qt(tk[i + 1]) : ''}</span> <span style="color:#ff9a3c">final top guess ${qt(name(finalId))}</span>`, ch),
      card('How well did GPT-2 predict your sentence?', h('div', { class: 'stats', style: { gridTemplateColumns: '1fr 1fr' } },
        h('div', { class: 'stat' }, h('div', { class: 'v' }, `${finalHits}/${n - 1}`), h('div', { class: 'k' }, 'next tokens guessed exactly (top-1)')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, fmt(avgLoss, 2)), h('div', { class: 'k' }, 'average loss (−log p of the true next token)')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, fmt(Math.exp(avgLoss), 1)), h('div', { class: 'k' }, 'perplexity ("as unsure as picking among N tokens")')),
        h('div', { class: 'stat' }, h('div', { class: 'v' }, n - 1), h('div', { class: 'k' }, 'predictions made in parallel in this one run'))))));
  trs.forEach(r => r.style.opacity = 0.08);
  drawCh(0);
  for (const r of trs) { r.style.opacity = 1; if (!(await wait(140))) break; }
  trs.forEach(r => r.style.opacity = 1);
  await anim(900, drawCh, x => x);
}

function exLens() {
  return `<h3>Peeking inside: the logit lens</h3>
  <p>The final prediction is made by applying the last LayerNorm and multiplying by the embedding table. Nothing stops us from doing that to the residual stream <i>halfway through</i>. That reveals what the model would guess if it stopped early. (Introduced by "nostalgebraist", 2020.)</p>
  <h3>What you'll usually see</h3>
  <p>• Early rows guess generic, frequent tokens (<span class="tag">·the</span>, <span class="tag">,</span>) or just echo the input.<br>
  • Middle rows start to show related ideas.<br>
  • The last few blocks lock in the answer, and the colours get brighter.</p>
  <h3>Every position predicts</h3>
  <p>Notice that <b>every column</b> has a prediction, not just the last. In one forward pass, GPT-2 predicts the next token at every position simultaneously. That is how it is <b>trained</b>: the error on all of these guesses (the "loss") is pushed down by gradient descent over billions of examples.</p>
  <div class="math">loss = −log p(actual next token)
perplexity = e^(average loss)</div>
  <div class="try">Type a famous quote or a well-known fact and watch how many cells turn green.</div>`;
}

/* ================================================================ 12 · output probabilities */
function tempered(T) {
  const nx = S.trace.next, lg = nx.logits;
  if (T <= 0.001) return lg.map((_, k) => (k === 0 ? 1 : 0));
  const m = Math.max(...lg), e = lg.map(x => Math.exp((x - m) / T)), s = e.reduce((a, b) => a + b, 0);
  return e.map(x => x / s);
}

async function stOutput(body) {
  const t = S.trace, n = t.ids.length, nx = t.next, last = t.resid.subarray((12 * n + n - 1) * D, (12 * n + n) * D);
  const K = 20;
  const barsEl = h('div', { class: 'bars' });
  const rowsB = nx.ids.slice(0, K).map((id, k) => {
    const w = h('div', { class: 'w' }, tokText(vt(id))), fill = h('div', { class: 'fill', style: { width: '0%' } }),
      tr = h('div', { class: 'track' }, fill), p = h('div', { class: 'p' }), lg = h('div', { class: 'lg' }, fmt(nx.logits[k], 2));
    barsEl.append(w, tr, p, lg);
    return { w, tr, fill, p };
  });
  const info = h('div', { class: 'lbl', style: { margin: '6px 0' } });
  const update = (instant) => {
    const P = tempered(S.temp), mx = Math.max(...P.slice(0, K));
    rowsB.forEach((r, k) => { r.fill.style.width = (P[k] / Math.max(mx, 1e-9) * 100) + '%'; r.p.textContent = pct(P[k]); });
    const H = -P.reduce((a, p) => a + (p > 0 ? p * Math.log(p) : 0), 0);
    info.innerHTML = S.temp <= 0.001 ? '<b>Temperature 0</b>: greedy decoding always takes the top token.'
      : `Temperature <b>${S.temp.toFixed(2)}</b> · entropy ${fmt(H, 2)} nats (≈ choosing among <b>${fmt(Math.exp(H), 1)}</b> tokens) · sampling from the top 50`;
  };
  const tSlider = h('input', { type: 'range', min: 0, max: 2, step: 0.05, value: S.temp, style: { width: '220px', accentColor: '#ff9a3c' } });
  tSlider.addEventListener('input', () => { setTemp(+tSlider.value); update(); });
  S.onTemp = v => { tSlider.value = v; update(); };
  const sampleBtn = h('button', { class: 'primary', onclick: () => spinAndGenerate(rowsB) }, '🎲 Sample the next token');
  body.append(
    card('Turn the last token\'s final vector into a score for every vocabulary token',
      h('div', { class: 'row', style: { alignItems: 'center' } },
        labeled(`final vector of ${qt(vt(t.ids[n - 1]))} (after block 12)`, vecGrid(last)),
        opBox('LayerNorm<sub>f</sub>', ''), opBox('× W<sub>te</sub>ᵀ', 'the same 50,257 × 768 embedding table, reused'),
        opBox('50,257 logits', `top 50 range ${fmt(nx.logits[49], 1)} … ${fmt(nx.logits[0], 1)}<br>(only differences matter)`),
        opBox('softmax(logits ÷ T)', 'probabilities that sum to 1'))),
    h('div', { class: 'spacer' }),
    card(`Top ${K} next-token candidates after ${qt((t.text.length > 40 ? '…' : '') + t.text.slice(-40))}`,
      h('div', { class: 'row', style: { alignItems: 'center', marginBottom: '8px' } }, h('span', { class: 'lbl' }, 'temperature'), tSlider, sampleBtn),
      info, barsEl, h('div', { class: 'lbl', style: { marginTop: '6px' } }, 'right column = raw logit (score before softmax)')));
  update();
  rowsB.forEach(r => r.fill.style.transition = 'none');
  const widths = rowsB.map(r => r.fill.style.width);
  rowsB.forEach(r => r.fill.style.width = '0%');
  await anim(900, f => rowsB.forEach((r, k) => r.fill.style.width = parseFloat(widths[k]) * f + '%'));
  rowsB.forEach(r => r.fill.style.transition = '');
}

async function spinAndGenerate(rowsB) {
  if (S.busy) return;
  const fixed = window.STATIC_NEXT ? STATIC_NEXT(S.trace.ids) : undefined;
  if (fixed === null) { toast('That is the end of the pre-generated continuation for this example.'); return; }
  const j = fixed !== undefined ? S.trace.next.ids.indexOf(fixed) : sampleIndex(S.temp);
  const P = tempered(S.temp);
  const K = rowsB.length;
  const gen = G.gen;
  if (!G.instant && G.speed > 0) {
    let delay = 40;
    for (let s = 0; s < 14; s++) {
      let k; const r = Math.random(); let acc = 0; k = 0;
      for (; k < K - 1; k++) { acc += P[k]; if (r < acc) break; }
      rowsB.forEach((rr, kk) => { rr.w.classList.toggle('hl', kk === k); rr.tr.classList.toggle('hl', kk === k); });
      await new Promise(res => setTimeout(res, delay)); delay *= 1.18;
      if (gen !== G.gen) return;
    }
  }
  rowsB.forEach((rr, kk) => { rr.w.classList.toggle('hl', kk === j); rr.tr.classList.toggle('hl', kk === j); });
  await new Promise(res => setTimeout(res, 500));
  if (gen !== G.gen) return;
  await generate(1, j);
}

function exOutput() {
  const nx = S.trace.next;
  return `<h3>From vector to probabilities</h3>
  <p>Only the <b>last</b> token's final vector is needed to predict what comes next. It gets one last LayerNorm and is then compared, by dot product, with <b>every row of the token embedding table</b>. That gives one score (a <i>logit</i>) for each of the 50,257 tokens. GPT-2 reuses the input embedding table here ("weight tying").</p>
  <div class="math">logits = LN_f(x_last) · W_teᵀ     (50,257 numbers)
p = softmax(logits / T)</div>
  <h3>Temperature</h3>
  <p>Dividing the logits by <b>T</b> before softmax reshapes the distribution:<br>
  • <b>T → 0</b>: all probability goes to the top token (deterministic, often repetitive).<br>
  • <b>T = 1</b>: the model's true distribution.<br>
  • <b>T > 1</b>: flatter, more surprising (and eventually nonsense).</p>
  <p>The current top token, ${qt(vt(nx.ids[0]))}, has a model probability of ${pct(nx.probs[0])}. The model is ${nx.probs[0] > 0.5 ? 'quite sure' : 'not very sure'}, and its entropy over the whole vocabulary is ${fmt(nx.entropy, 2)} nats.</p>
  <div class="try">Drag the temperature slider and watch the bars, then press <b>🎲 Sample</b> a few times.</div>`;
}

/* ================================================================ 13 · generate loop */
async function stGenerate(body) {
  const t = S.trace, tk = toks();
  const story = h('div', { class: 'story' }, ...tk.map((s, i) => isStart(i) ? null : h('span', { class: i >= S.genStart ? 'g' : '' }, s)));
  const loop = `<svg viewBox="0 0 520 170" width="520" height="170">
    <defs><marker id="ah2" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#58a6ff"/></marker></defs>
    <path id="loopPath" d="M 90 40 H 430 Q 480 40 480 85 Q 480 130 430 130 H 90 Q 40 130 40 85 Q 40 40 90 40" fill="none" stroke="#2a3441" stroke-width="3"/>
    <circle r="6" class="pulse"><animateMotion dur="4s" repeatCount="indefinite" path="M 90 40 H 430 Q 480 40 480 85 Q 480 130 430 130 H 90 Q 40 130 40 85 Q 40 40 90 40"/></circle>
    ${[[90, 40, 'tokens so far'], [260, 40, 'GPT-2 (12 blocks)'], [430, 40, 'probabilities'], [430, 130, 'pick one (temp)'], [90, 130, 'append it']]
      .map(([x, y, s]) => `<g transform="translate(${x},${y})"><rect x="-62" y="-15" width="124" height="30" rx="8" fill="#1a222d" stroke="#3a4757"/><text text-anchor="middle" y="4" font-size="12">${s}</text></g>`).join('')}
  </svg>`;
  const hist = h('div', { class: 'history' }, ...S.history.map((e, k) =>
    h('div', { class: 'hist-row' }, h('span', { class: 'mono muted' }, '#' + (k + 1)), h('span', { class: 'w' }, tokText(e.text)),
      h('span', { class: 'mono' }, pct(e.p)), h('span', { class: 'alts' }, 'other options: ' + e.alts.map(([s, p]) => `${tokText(s)} ${pct(p)}`).join('   ')))).reverse());
  const btns = h('div', { class: 'row', style: { alignItems: 'center' } },
    h('button', { class: 'primary', onclick: () => generate(1) }, '+1 token'), h('button', { onclick: () => generate(10) }, '+10 tokens'),
    h('button', { onclick: () => { S.stop = true; } }, '■ stop'), h('span', { class: 'lbl' }, `temperature ${S.temp.toFixed(2)} (change at the top) · ${t.ids.length}/${t.config.max_tokens} tokens`));
  body.append(card('The text so far (green = written by GPT-2)', story), h('div', { class: 'spacer' }),
    h('div', { class: 'row' }, card('Autoregressive generation is just a loop', h('div', { html: loop })), card('Controls', btns)),
    h('div', { class: 'spacer' }),
    card(S.history.length ? 'Every choice so far (newest first). The probability is the chance the token had when it was picked' : 'No tokens generated yet. Press +1 token', hist));
}

function exGenerate() {
  return `<h3>Writing = predicting, over and over</h3>
  <p>To write, the model predicts one token, appends it to the input, and runs the <b>whole model again</b> on the longer text. That's all ChatGPT-style models do too, just with much bigger models (and extra training to follow instructions).</p>
  <p>Each run of the model is called a <b>forward pass</b>. Here a full pass over your text takes about ${S.trace.ms} ms on your CPU.</p>
  <h3>Things worth knowing</h3>
  <p>• <b>No hidden memory</b>: the only thing carried from one step to the next is the text itself.<br>
  • <b>KV cache</b>: real systems don't recompute everything. Earlier tokens' keys and values never change (thanks to the causal mask), so they are cached and only the new token is processed. This app recomputes on purpose, so you can inspect everything.<br>
  • <b>Randomness</b> comes only from the sampling step. With temperature 0 the output is fully deterministic.<br>
  • GPT-2 can read 1,024 tokens. This visualizer stops at ${S.trace.config.max_tokens} to keep the pictures readable.</p>
  <div class="try">Generate 10 tokens at temperature 0, then again at 1.5, and compare. After generating, revisit the attention steps: you can inspect exactly why each generated token was chosen.</div>`;
}

/* ================================================================ registry */
const STEPS = [
  { id: 'overview', group: 'Start', name: 'The big picture', title: 'The big picture', render: stOverview, explain: exOverview },
  { id: 'tokenize', group: 'Input', name: '1 · Tokenize', title: 'Step 1 · Text → tokens', render: stTokenize, explain: exTokenize },
  { id: 'embed', group: 'Input', name: '2 · Token embedding', title: 'Step 2 · Tokens → vectors', render: stEmbed, explain: exEmbed },
  { id: 'position', group: 'Input', name: '3 · Position embedding', title: 'Step 3 · Add position information', render: stPosition, explain: exPosition },
  { id: 'ln', group: 'Inside one block', name: '4 · LayerNorm', title: 'Step 4 · LayerNorm', layer: true, render: stLN, explain: exLN },
  { id: 'qkv', group: 'Inside one block', name: '5 · Query, Key, Value', title: 'Step 5 · Queries, keys and values', layer: true, head: true, render: stQKV, explain: exQKV },
  { id: 'attend', group: 'Inside one block', name: '6 · Attention, step by step', title: 'Step 6 · Attention in one head', layer: true, head: true, render: stAttend, explain: exAttend },
  { id: 'heads', group: 'Inside one block', name: '7 · All attention heads', title: 'Step 7 · Attention patterns of all heads', layer: true, head: true, render: stHeads, explain: exHeads },
  { id: 'attnout', group: 'Inside one block', name: '8 · Combine + residual add', title: 'Step 8 · Combine heads and add to the stream', layer: true, head: true, render: stAttnOut, explain: exAttnOut },
  { id: 'mlp', group: 'Inside one block', name: '9 · MLP (feed-forward)', title: 'Step 9 · The MLP', layer: true, render: stMLP, explain: exMLP },
  { id: 'stream', group: 'Through all 12 blocks', name: '10 · Residual stream', title: 'Step 10 · The residual stream across all blocks', render: stStream, explain: exStream },
  { id: 'lens', group: 'Through all 12 blocks', name: '11 · Logit lens', title: 'Step 11 · Logit lens: predictions forming layer by layer', render: stLens, explain: exLens },
  { id: 'output', group: 'Output', name: '12 · Next-token probabilities', title: 'Step 12 · Unembedding, softmax and temperature', render: stOutput, explain: exOutput },
  { id: 'generate', group: 'Output', name: '13 · Sample & repeat', title: 'Step 13 · Generate text, one token at a time', render: stGenerate, explain: exGenerate },
];
