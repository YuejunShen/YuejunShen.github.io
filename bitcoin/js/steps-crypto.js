/* Steps 0–4: the big picture, hashing, inside SHA-256, keys and addresses, signatures. */
'use strict';

const STEPS = [];
const step = s => STEPS.push(s);

/* ================================================================== 0 · overview */
step({
  id: 'overview', group: 'Start', name: 'The big picture',
  title: 'One shared ledger, kept by everyone, owned by no one',
  lede: 'Thousands of computers each keep a full copy of every Bitcoin payment ever made. Cryptography decides who may spend which coins; a costly guessing game decides the order of payments.',
  render(stage) {
    const phases = [
      ['Sign', 'Alice signs “pay Bob” with her private key. Anyone can check it; nobody can forge it.'],
      ['Broadcast', 'The signed payment hops from computer to computer until every node has it.'],
      ['Mine', 'A miner bundles waiting payments into a block and hunts for a nonce that makes its hash small enough.'],
      ['Chain', 'The winning block spreads. Each node checks it and links it to its copy of the chain.'],
    ];
    const chips = phases.map(([b, t], i) => h('div', { class: 'phase' }, h('b', {}, `${i + 1}. ${b}`), t));
    let scene = null;
    const fig = figure('ov-fig', (svg, W, H) => { scene = overviewScene(svg, W, H); }, 400);
    stage.append(fig, h('div', { class: 'phases' }, chips),
      h('div', { class: 'grid3' },
        problem('Who owns which coins?', 'Every coin is locked to an address. Only the matching private key can produce a valid signature to unlock it.', 'keys', 'Keys and addresses'),
        problem('Which payment came first?', 'Payments are grouped into blocks. Making a block costs real work, so nobody can flood the network with competing histories.', 'mining', 'Mining'),
        problem('Can history be rewritten?', 'Each block contains the hash of the one before it. Changing an old payment breaks every later link, and the work would have to be redone.', 'chain', 'The chain')),
      h('div', { class: 'callout' },
        h('h3', {}, 'Is Bitcoin encrypted?'),
        h('p', {}, 'Not the ledger. Every transaction, amount and address is public and readable by anyone. The “crypto” in cryptocurrency is two other tools: ',
          h('b', {}, 'hash functions'), ' (tamper-evident fingerprints) and ', h('b', {}, 'digital signatures'), ' (proof that the owner approved a payment, without revealing the key).'),
        h('p', {}, 'Encryption hides data so only a key-holder can read it. Signatures do the opposite job: everyone can read the payment, and everyone can check who approved it. ', link('signatures', 'Step 5 shows both side by side →'))));
    const T = 15;
    if (reduced) { scene && scene.update(13); chips.forEach(c => c.classList.add('on')); return; }
    frameLoop(ms => {
      if (!scene) return;
      const t = (ms / 1000) % T, ph = t < 3 ? 0 : t < 6 ? 1 : t < 9.5 ? 2 : 3;
      chips.forEach((c, i) => c.classList.toggle('on', i === ph));
      scene.update(t);
    });
  },
  explain: `
    <h2>What problem does Bitcoin solve?</h2>
    <p>Digital things can be copied. If money is just a file, what stops you spending the same coin twice? Banks solve this by keeping the one true ledger. Bitcoin removes the bank: <b>everyone keeps the ledger</b>, and a set of rules lets them agree on it without trusting each other.</p>
    <h3>The four moves in the animation</h3>
    <ol><li><b>Sign:</b> a payment is a message signed with the sender's private key.</li>
    <li><b>Broadcast:</b> nodes pass it on, checking the signature first.</li>
    <li><b>Mine:</b> miners compete to package payments into the next block. Winning requires a huge number of SHA-256 guesses.</li>
    <li><b>Chain:</b> the block links to the previous one by its hash. Rewriting history means redoing all that work.</li></ol>
    <h3>How this tour works</h3>
    <p>Nothing here is faked. The page runs real SHA-256, real secp256k1 elliptic-curve keys and ECDSA signatures (the same algorithms Bitcoin uses), and it has already mined a small <b>sandbox chain</b> in your browser. Later steps let you pay, mine, tamper and attack it.</p>
    <div class="real"><b>Real numbers.</b> Bitcoin started on 3 January 2009. A new block arrives about every 10 minutes, and each one needs roughly 10<sup>23</sup> hash guesses across the whole network (2025).</div>`,
});
function problem(title, text, id, label) {
  return h('div', { class: 'problem' }, h('h3', {}, title), h('p', {}, text), link(id, label + ' →'));
}

function overviewScene(svg, W, H) {
  svg.replaceChildren();
  const add = (tag, a, parent = svg) => parent.appendChild(svgEl(tag, a));
  const cx = W * 0.6, cy = H * 0.36, rx = Math.min(W * 0.27, 300), ry = Math.min(H * 0.21, 110);
  const N = 8, nodes = Array.from({ length: N }, (_, i) => { const a = Math.PI + i * 2 * Math.PI / N; return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), miner: i === 3 || i === 6 }; });
  const edges = [];
  for (let i = 0; i < N; i++) edges.push([i, (i + 1) % N]);
  [[0, 3], [1, 5], [2, 6], [4, 7]].forEach(e => edges.push(e));
  const adj = nodes.map(() => []);
  edges.forEach(([a, b]) => { adj[a].push(b); adj[b].push(a); });
  const bfs = src => { const hop = Array(N).fill(-1), par = Array(N).fill(-1); hop[src] = 0; const q = [src]; while (q.length) { const u = q.shift(); for (const v of adj[u]) if (hop[v] < 0) { hop[v] = hop[u] + 1; par[v] = u; q.push(v); } } return { hop, par }; };
  const txProp = bfs(0), blkProp = bfs(3);
  const muted = 'var(--muted)';

  add('text', { x: cx, y: Math.max(22, cy - ry - 34), 'text-anchor': 'middle', 'font-size': 14, fill: muted }).textContent = W < 560 ? 'Bitcoin network' : 'Bitcoin network: thousands of nodes, each with a full copy';
  edges.forEach(([a, b]) => add('line', { x1: nodes[a].x, y1: nodes[a].y, x2: nodes[b].x, y2: nodes[b].y, stroke: 'var(--line)', 'stroke-width': 2 }));
  const alice = { x: Math.max(58, Math.min(W * 0.11, cx - rx - 110)), y: cy };
  add('line', { x1: alice.x, y1: alice.y, x2: nodes[0].x, y2: nodes[0].y, stroke: 'var(--line)', 'stroke-width': 2, 'stroke-dasharray': '4 4' });
  add('circle', { cx: alice.x, cy: alice.y, r: 28, fill: 'var(--orange-soft)', stroke: 'var(--orange)', 'stroke-width': 2 });
  add('text', { x: alice.x, y: alice.y + 5, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, class: 'plain', fill: 'var(--orange-ink)' }).textContent = 'Alice';
  add('text', { x: alice.x, y: alice.y + 48, 'text-anchor': 'middle', 'font-size': 13, fill: muted }).textContent = 'wallet';

  // Packets travelling along edges (one per receiving node per broadcast).
  const dots = (cls, color) => nodes.map(() => add('circle', { r: 6, fill: color, opacity: 0 }));
  const txDots = dots('tx', 'var(--blue)'), blkDots = dots('blk', 'var(--orange)');
  const nodeEls = nodes.map((n, i) => {
    const c = add('circle', { cx: n.x, cy: n.y, r: n.miner ? 19 : 15, fill: 'var(--bg)', stroke: n.miner ? 'var(--orange)' : muted, 'stroke-width': n.miner ? 3 : 1.5 });
    if (n.miner) add('text', { x: n.x, y: n.y + (n.y > cy ? 36 : -28), 'text-anchor': 'middle', 'font-size': 13, fill: 'var(--orange-ink)', 'font-weight': 600 }).textContent = 'miner';
    const inner = add('circle', { cx: n.x, cy: n.y, r: 6, fill: 'var(--blue)', opacity: 0 });
    return { c, inner };
  });

  // The ledger every node shares, drawn once at the bottom.
  const by = H * 0.8, bw = clamp(W * 0.12, 64, 118), bh = 44, gap = clamp(W * 0.035, 16, 34), x0 = Math.max(16, W * 0.05);
  add('text', { x: x0, y: by - 34, 'font-size': 13, fill: muted }).textContent = 'The chain (identical on every node)';
  const slots = Array.from({ length: 5 }, (_, i) => x0 + i * (bw + gap));
  for (let i = 0; i < 4; i++) {
    add('rect', { x: slots[i], y: by - bh / 2, width: bw, height: bh, rx: 7, fill: 'var(--bg)', stroke: 'var(--ink)', 'stroke-width': 1.5 });
    add('text', { x: slots[i] + (bw >= 96 ? 10 : bw / 2), y: by + (bw >= 96 ? -3 : 5), 'font-size': 13, 'font-weight': 600, 'text-anchor': bw >= 96 ? 'start' : 'middle' }).textContent = (bw >= 96 ? 'Block ' : '#') + (i + 1);
    if (bw >= 96) add('text', { x: slots[i] + 10, y: by + 14, 'font-size': 11, fill: muted, class: 'plain' }).textContent = 'prev: block ' + i;
    if (i) add('line', { x1: slots[i] - gap + 2, y1: by, x2: slots[i] - 3, y2: by, stroke: 'var(--ink)', 'stroke-width': 2, 'marker-end': 'url(#arr)' });
  }
  const defs = add('defs', {});
  const mk = add('marker', { id: 'arr', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
  add('path', { d: 'M0,0 L10,5 L0,10 z', fill: 'var(--ink)' }, mk);
  const newLink = add('line', { x1: slots[4] - gap + 2, y1: by, x2: slots[4] - 3, y2: by, stroke: 'var(--orange)', 'stroke-width': 2.5, 'marker-end': 'url(#arr)', opacity: 0 });

  // The payment document and the block being mined.
  const tx = add('g', { opacity: 0 });
  add('rect', { x: -26, y: -17, width: 52, height: 34, rx: 4, fill: 'var(--bg)', stroke: 'var(--blue)', 'stroke-width': 2 }, tx);
  add('text', { x: 0, y: -2, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, class: 'plain', fill: 'var(--blue)' }, tx).textContent = 'Bob 0.5';
  const sigTxt = add('text', { x: 0, y: 12, 'text-anchor': 'middle', 'font-size': 10, class: 'plain', fill: 'var(--green)', opacity: 0 }, tx);
  sigTxt.textContent = 'signed ✓';
  const blk = add('g', { opacity: 0 });
  add('rect', { x: 0, y: -bh / 2, width: bw, height: bh, rx: 7, fill: 'var(--orange-soft)', stroke: 'var(--orange)', 'stroke-width': 2 }, blk);
  const bt1 = add('text', { x: 9, y: -4, 'font-size': 12, 'font-weight': 600, class: 'plain', fill: 'var(--orange-ink)' }, blk);
  const bt2 = add('text', { x: 9, y: 13, 'font-size': 11, class: 'plain', 'font-family': 'JetBrains Mono, monospace' }, blk);
  const miner = nodes[3], blkHome = { x: miner.x + 26, y: miner.y + (miner.y > cy ? 34 : -56) };

  const ease = x => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
  const lerp = (a, b, k) => a + (b - a) * k;
  const spread = (prop, dotsArr, t0, hopT, t, onArrive) => nodes.forEach((n, v) => {
    const hp = prop.hop[v];
    if (hp === 0) { onArrive(v, t >= t0); dotsArr[v].setAttribute('opacity', 0); return; }
    const k = (t - (t0 + (hp - 1) * hopT)) / hopT, u = nodes[prop.par[v]];
    dotsArr[v].setAttribute('opacity', k > 0 && k < 1 ? 1 : 0);
    if (k > 0 && k < 1) { dotsArr[v].setAttribute('cx', lerp(u.x, n.x, k)); dotsArr[v].setAttribute('cy', lerp(u.y, n.y, k)); }
    onArrive(v, k >= 1);
  });

  return {
    update(t) {
      // 1. sign
      const txIn = ease(t / 0.5), fly = ease((t - 3) / 0.8);
      tx.setAttribute('opacity', t < 3.8 ? txIn : 0);
      tx.setAttribute('transform', `translate(${lerp(alice.x + 6, nodes[0].x, fly)},${lerp(alice.y - 62, nodes[0].y, fly)})`);
      sigTxt.setAttribute('opacity', t > 1.4 ? 1 : 0);
      // 2. broadcast: nodes fill blue as the payment reaches them
      spread(txProp, txDots, 3.8, 0.7, t, (v, got) => nodeEls[v].inner.setAttribute('opacity', got && t < 12.8 ? 1 : 0));
      // 3. mine
      const mining = t >= 6 && t < 9.5, found = t >= 9.2;
      blk.setAttribute('opacity', t >= 6 && t < 13.9 ? 1 : 0);
      if (t < 11.3) blk.setAttribute('transform', `translate(${blkHome.x},${blkHome.y})`);
      if (mining && !found) {
        const nonce = Math.floor((t - 6) * 52731);
        bt1.textContent = 'nonce ' + num(nonce);
        bt2.textContent = toHex(sha256('blk' + nonce)).slice(0, Math.max(6, Math.floor(bw / 9) - 1));
        bt2.setAttribute('fill', 'var(--red)');
      } else if (found) { bt1.textContent = 'Block 5 found'; bt2.textContent = '0000000…'; bt2.setAttribute('fill', 'var(--green)'); }
      // 4. spread the block, then link it into the chain
      spread(blkProp, blkDots, 9.6, 0.45, t, (v, got) => nodeEls[v].c.setAttribute('fill', got && t < 14.5 && t > 9.6 ? 'var(--orange-soft)' : 'var(--bg)'));
      const drop = ease((t - 11.3) / 1.2);
      if (t >= 11.3) blk.setAttribute('transform', `translate(${lerp(blkHome.x, slots[4], drop)},${lerp(blkHome.y, by, drop)})`);
      newLink.setAttribute('opacity', t > 12.5 && t < 13.9 ? 1 : 0);
    },
  };
}

/* ================================================================== 1 · hashing */
step({
  id: 'hashing', group: 'The cryptography', name: 'Hashing (SHA-256)',
  title: 'SHA-256 turns any data into a 256-bit fingerprint',
  lede: 'Change one character and about half of the 256 output bits flip. Same input, same fingerprint, every time; but there is no way to run it backwards.',
  render(stage) {
    const a = h('textarea', { id: 'hash-a', rows: 2, 'aria-label': 'Text A' }, 'Alice pays Bob 1 BTC');
    const b = h('textarea', { id: 'hash-b', rows: 2, 'aria-label': 'Text B' }, 'Alice pays Bob 2 BTC');
    const outA = h('div', { class: 'hexline' }), outB = h('div', { class: 'hexline' });
    const gA = h('div'), gD = h('div'), gB = h('div'), count = h('p', { class: 'diffcount' });
    const lenA = h('small', { class: 'muted' }), lenB = h('small', { class: 'muted' });
    const hexDiff = (x, y) => { const el = h('div', { class: 'hexline' }); for (let i = 0; i < 64; i++) { el.append(h('span', { class: x[i] !== y[i] ? 'd' : '' }, x[i])); if (i % 8 === 7 && i < 63) el.append(' '); } return el; };
    const update = () => {
      const ha = sha256(a.value), hb = sha256(b.value), xa = toHex(ha), xb = toHex(hb), n = bitDiff(ha, hb);
      outA.replaceChildren(hexDiff(xa, xb)); outB.replaceChildren(hexDiff(xb, xa));
      lenA.textContent = `${utf8(a.value).length} bytes in → 32 bytes out`; lenB.textContent = `${utf8(b.value).length} bytes in → 32 bytes out`;
      gA.replaceChildren(bitGrid(ha)); gB.replaceChildren(bitGrid(hb)); gD.replaceChildren(bitGrid(ha, { against: hb, cls: 'diffmap' }));
      count.replaceChildren(h('b', {}, n), ` of 256 bits differ (${(n / 2.56).toFixed(0)}%)`, n === 0 ? ' · identical input, identical hash' : '');
    };
    a.addEventListener('input', update); b.addEventListener('input', update);
    const preset = (label, x, y) => btn(label, () => { a.value = x; b.value = y; update(); }, 'small');
    stage.append(
      card(null,
        h('div', { class: 'hash-io' },
          h('div', {}, h('span', { class: 'label' }, 'Text A'), a, lenA, h('span', { class: 'label', style: { marginTop: '10px' } }, 'SHA-256(A)'), outA),
          h('div', {}, h('span', { class: 'label' }, 'Text B'), b, lenB, h('span', { class: 'label', style: { marginTop: '10px' } }, 'SHA-256(B)'), outB)),
        h('div', { class: 'presets', style: { margin: '14px 0 4px' } },
          preset('One digit changed', 'Alice pays Bob 1 BTC', 'Alice pays Bob 2 BTC'),
          preset('Capital letter', 'hello world', 'Hello world'),
          preset('Trailing space', 'hello world', 'hello world '),
          preset('Short vs. long', 'a', 'Bitcoin: A Peer-to-Peer Electronic Cash System. '.repeat(20)),
          preset('Identical', 'same text', 'same text'))),
      card('The same two fingerprints as 256 squares (blue = bit 1)',
        h('div', { class: 'trio' },
          h('div', {}, h('span', { class: 'label' }, 'A'), gA),
          h('div', {}, h('span', { class: 'label' }, 'Bits that differ (orange)'), gD),
          h('div', {}, h('span', { class: 'label' }, 'B'), gB)),
        count),
      bruteForceCard());
    update();
  },
  explain: `
    <h2>A fingerprint machine</h2>
    <p>A hash function takes any input (a word, a payment, a 4 GB movie) and returns a fixed-size number. Bitcoin uses <b>SHA-256</b>, designed by the NSA and published in 2001, which always returns 256 bits, written as 64 hex digits.</p>
    <h3>The five properties Bitcoin relies on</h3>
    <ul><li><b>Deterministic:</b> the same input always gives the same hash, on every computer.</li>
    <li><b>Fixed size:</b> 1 byte or 1 GB in, 32 bytes out.</li>
    <li><b>Avalanche:</b> a tiny change flips about 50% of the bits, so similar inputs look unrelated.</li>
    <li><b>One-way:</b> from the hash there is no shortcut back to the input; you can only guess and check.</li>
    <li><b>Collision-resistant:</b> nobody has ever found two different inputs with the same SHA-256 hash.</li></ul>
    <h3>Try this</h3>
    <p>Use the presets, then the search below: finding an input whose hash starts with zeros takes many guesses. <b>That guessing is exactly what Bitcoin mining is.</b></p>
    <div class="real"><b>Where Bitcoin uses it:</b> transaction IDs, block IDs, the links between blocks, Merkle trees, addresses and mining. Bitcoin usually hashes twice: SHA-256(SHA-256(x)).</div>`,
});

function bruteForceCard() {
  const base = h('input', { type: 'text', id: 'bf-base', value: 'Alice pays Bob 1 BTC', style: { width: '100%' } });
  let zeros = 3, running = false;
  const out = h('div', { class: 'note', style: { minHeight: '64px' } }, 'Press search. Each guess appends a different number to the text and hashes it.');
  const go = btn('Search', async () => {
    if (running) { running = false; return; }
    running = true; go.textContent = 'Stop';
    const gen = App.gen, want = '0'.repeat(zeros), t0 = performance.now();
    let i = 0, found = null;
    while (running && alive(gen) && !found) {
      const until = performance.now() + 30;
      while (performance.now() < until) { const s = `${base.value} #${i}`, hx = toHex(sha256(s)); if (hx.startsWith(want)) { found = [s, hx]; break; } i++; }
      if (!found) out.replaceChildren(`Tried ${num(i)} inputs… still searching (expected about ${num(16 ** zeros)}).`);
      await sleep(0);
    }
    running = false; go.textContent = 'Search';
    if (found) out.replaceChildren(h('div', {}, 'Found after ', h('b', {}, num(i + 1)), ` guesses in ${ago(performance.now() - t0)}:`),
      h('div', {}, h('code', {}, found[0])), h('div', { class: 'hexline' }, h('span', { class: 'd' }, found[1].slice(0, zeros)), found[1].slice(zeros)));
  }, 'primary');
  return card('Can you work backwards? Only by guessing.',
    h('p', { style: { margin: '0 0 10px' } }, 'Find a text whose SHA-256 starts with a run of zeros. There is no formula; you try inputs until one fits. Each extra zero makes it 16 times harder.'),
    h('div', { class: 'row' }, h('div', { style: { flex: '1 1 260px' } }, field('Text to start from', base)),
      field('Hash must start with', seg([[1, '0'], [2, '00'], [3, '000'], [4, '0000'], [5, '00000']], zeros, v => { zeros = v; })), go),
    out);
}

/* ================================================================== 2 · inside SHA-256 */
step({
  id: 'sha256', group: 'The cryptography', name: 'Inside SHA-256',
  title: 'Inside SHA-256: 64 rounds of shuffling bits',
  lede: 'No magic and no secret key: just rotations, XORs, ANDs and additions on eight 32-bit numbers, repeated 64 times. Step through every round of the real computation.',
  render(stage) {
    const input = h('input', { type: 'text', id: 'sha-in', value: 'abc', style: { width: '100%' } });
    let tr, blockIx = 0, round = 64, playing = false;
    const bytesEl = h('div', { class: 'bytes' }), blockSel = h('div'), wCanvas = h('canvas', { class: 'wmap', width: 64, height: 32 });
    const roundInfo = h('p', { class: 'note' }), regsEl = h('div', { class: 'regs' }), finalEl = h('div');
    const rs = slider({ min: 0, max: 64, value: 64, id: 'sha-round', oninput: v => { round = v; stopPlay(); drawRound(); } });
    const roundLbl = h('b', { class: 'mono' });
    const play = btn('▶ Play rounds', () => playing ? stopPlay() : startPlay(), 'primary');
    let stopLoop = null;
    function stopPlay() { playing = false; play.textContent = '▶ Play rounds'; stopLoop && stopLoop(); }
    function startPlay() {
      playing = true; play.textContent = '❚❚ Pause'; if (round >= 64) round = 0;
      let last = 0;
      stopLoop = frameLoop(ms => { if (ms - last > 160) { last = ms; round++; rs.value = round; drawRound(); if (round >= 64) { stopPlay(); return false; } } });
    }
    const regRows = 'abcdefgh'.split('').map(n => ({ nm: h('div', { class: 'nm' }, n), bits: h('div'), hx: h('div', { class: 'hx' }) }));
    regRows.forEach(r => regsEl.append(r.nm, r.bits, r.hx));
    const hex8 = w => (w >>> 0).toString(16).padStart(8, '0');

    function compute() {
      tr = sha256Trace(input.value);
      blockIx = Math.min(blockIx, tr.blocks.length - 1);
      blockSel.replaceChildren(tr.blocks.length > 1 ? h('div', { class: 'row' }, h('span', { class: 'note', style: { margin: 0 } }, `This text needs ${tr.blocks.length} blocks of 64 bytes. Showing block:`),
        seg(tr.blocks.map((_, i) => [i, String(i + 1)]), blockIx, v => { blockIx = v; drawAll(); })) : '');
      drawAll();
    }
    function drawAll() {
      const L = tr.msg.length, total = tr.padded.length;
      bytesEl.replaceChildren(...Array.from(tr.padded.subarray(blockIx * 64, blockIx * 64 + 64), (v, j) => {
        const i = blockIx * 64 + j, cls = i < L ? 'm' : i === L ? 'p' : i >= total - 8 ? 'l' : '';
        const ch = i < L && v >= 32 && v < 127 ? ` '${String.fromCharCode(v)}'` : '';
        return h('span', { class: cls, title: `byte ${i}: 0x${v.toString(16).padStart(2, '0')}${ch}` }, v.toString(16).padStart(2, '0'));
      }));
      // message schedule as an image: 64 columns (words) × 32 rows (bits)
      const ctx = wCanvas.getContext('2d'), img = ctx.createImageData(64, 32), W = tr.blocks[blockIx].W;
      const rgb = n => cssColor(n).match(/\d+/g).slice(0, 3).map(Number), blue = rgb('--blue'), orange = rgb('--orange'), off = rgb('--panel2');
      for (let c = 0; c < 64; c++) for (let r = 0; r < 32; r++) {
        const bit = W[c] >>> (31 - r) & 1, o = (r * 64 + c) * 4;
        const on = c < 16 ? blue : orange;
        const col = bit ? on : off; img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      drawRound();
    }
    function drawRound() {
      const B = tr.blocks[blockIx], st = B.rounds[round];
      roundLbl.textContent = round === 0 ? 'start' : `${round} / 64`;
      regRows.forEach((r, i) => {
        const word = st[i], fresh = round > 0 && (i === 0 || i === 4);
        r.nm.className = 'nm' + (fresh ? ' new' : ''); r.bits.className = fresh ? 'new' : '';
        r.bits.replaceChildren(bitGrid(Uint8Array.of(word >>> 24, word >>> 16 & 255, word >>> 8 & 255, word & 255), { cols: 32 }));
        r.hx.textContent = hex8(word);
      });
      const t = round - 1;
      roundInfo.replaceChildren(round === 0
        ? 'Before round 1 the registers hold the starting values (for block 1: fractions of the square roots of the first 8 primes).'
        : h('span', {}, `Round ${round} mixed in K[${t}] = `, h('code', {}, '0x' + hex8(SHA_K[t])), ` and W[${t}] = `, h('code', {}, '0x' + hex8(B.W[t])),
          '. Only a and e are newly computed (orange); b, c, d and f, g, h are the previous a, b, c and e, f, g shifted down one place.'));
      const done = round === 64;
      finalEl.replaceChildren(
        h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'start value'), h('th', {}, '+ after 64 rounds'), h('th', {}, '= result'))),
          h('tbody', {}, ...'abcdefgh'.split('').map((n, i) => h('tr', {}, h('td', { class: 'mono' }, 'H' + i), h('td', { class: 'mono' }, hex8(B.Hin[i])), h('td', { class: 'mono' }, hex8(B.rounds[64][i])), h('td', { class: 'mono', style: { color: 'var(--blue)', fontWeight: 600 } }, hex8(B.Hout[i]))))))),
        blockIx === tr.blocks.length - 1
          ? h('div', { style: { marginTop: '12px' } }, h('span', { class: 'label' }, 'SHA-256 = H0 … H7 written one after another'), hexGroups(toHex(tr.digest), 'hash'),
              h('p', { class: 'note' }, toHex(tr.digest) === toHex(sha256(input.value)) ? h('span', { class: 'pill ok' }, '✓ same as the fast implementation') : '', done ? '' : ' (drag the round slider to 64 to finish the block)'))
          : h('p', { class: 'note' }, `These eight words become the start values for block ${blockIx + 2}.`));
    }
    input.addEventListener('input', () => { stopPlay(); compute(); });
    stage.append(
      card(null, field('Text to hash (short text fits in one 64-byte block)', input),
        h('div', { class: 'presets', style: { marginTop: '10px' } }, ...['abc', 'Alice pays Bob 1 BTC', 'The Times 03/Jan/2009 Chancellor on brink of second bailout for banks'].map(s => btn(s.length > 24 ? s.slice(0, 22) + '…' : `“${s}”`, () => { input.value = s; stopPlay(); compute(); }, 'small'))), blockSel),
      card('1 · Turn the text into bytes and pad it to a 64-byte block', bytesEl,
        h('div', { class: 'legend' }, h('span', {}, h('i', { style: { background: 'var(--blue-soft)', outline: '1px solid var(--blue)' } }), 'your text (UTF-8)'), h('span', {}, h('i', { style: { background: 'var(--orange)' } }), 'a single 1-bit (0x80)'),
          h('span', {}, h('i', { style: { background: 'var(--panel2)' } }), 'zeros'), h('span', {}, h('i', { style: { background: 'var(--green)' } }), 'text length in bits'))),
      card('2 · Stretch the 16 words of the block into 64 words', wCanvas,
        h('p', { class: 'note' }, 'Each column is one 32-bit word (top = highest bit). The first 16 (blue) are your block; each later word (orange) is mixed from four earlier ones: W[t] = σ1(W[t−2]) + W[t−7] + σ0(W[t−15]) + W[t−16].')),
      card('3 · Run 64 rounds over eight registers a … h',
        h('div', { class: 'row', style: { marginBottom: '10px' } }, play, h('div', { style: { flex: '1 1 200px' } }, rs), roundLbl),
        regsEl, roundInfo,
        h('p', { class: 'note' }, h('code', {}, 'T1 = h + Σ1(e) + Ch(e,f,g) + K[t] + W[t]'), ' · ', h('code', {}, 'T2 = Σ0(a) + Maj(a,b,c)'), ' · new a = T1 + T2 · new e = d + T1')),
      card('4 · Add the start values back: that is the hash', finalEl));
    compute();
  },
  explain: `
    <h2>What actually happens</h2>
    <ol><li><b>Pad:</b> the text becomes bytes, then a 1-bit, zeros, and the length, so it fills whole 512-bit blocks.</li>
    <li><b>Expand:</b> each block's 16 words are stretched into 64, so every input bit influences many rounds.</li>
    <li><b>Compress:</b> 64 rounds churn eight 32-bit registers. Each round uses one word and one constant.</li>
    <li><b>Add:</b> the result is added to the starting values. For longer text this repeats block by block.</li></ol>
    <h3>The operations</h3>
    <p><b>Σ0, Σ1</b> rotate a word three ways and XOR the copies. <b>Ch</b> ("choose") uses e's bits to pick bits from f or g. <b>Maj</b> ("majority") takes the majority vote of a, b and c. Everything is added modulo 2<sup>32</sup>.</p>
    <p>Each operation is easy to undo alone. Combined over 64 rounds, with the input added back at the end, nobody knows how to reverse them.</p>
    <h3>Try this</h3>
    <p>Press <b>Play rounds</b>, then change one letter of the text and watch how quickly the registers become completely different.</p>
    <div class="real"><b>Nothing up my sleeve:</b> the 64 constants K are the first 32 bits of the fractional parts of the cube roots of the first 64 primes, so nobody could have hidden a back door in them.</div>`,
});

/* ================================================================== 3 · keys and addresses */
step({
  id: 'keys', group: 'The cryptography', name: 'Keys and addresses',
  title: 'A private key is a random number; everything else is derived from it',
  lede: 'Multiply a fixed point on an elliptic curve by your secret number to get your public key, then hash that into an address. Each arrow is easy to follow forwards and impossible to reverse.',
  render(stage) {
    let d = randomScalar();
    const pipe = h('div', { class: 'pipe' });
    const draw = () => {
      const t0 = performance.now(), mc = ecMulCount(d), ms = performance.now() - t0, P = mc.point;
      const comp = pubCompressed(P), a = p2pkh(comp), db = bigToBytes(d);
      const dec = d.toString();
      pipe.replaceChildren(
        h('div', { class: 'stage-box' }, h('span', { class: 'label' }, '1 · Private key: 256 random bits (keep secret)'),
          h('div', { class: 'keygrid' }, h('div', { style: { maxWidth: '150px' } }, bitGrid(db, { cls: 'secret' })),
            h('div', {}, hexGroups(bigHex(d), 'secret'),
              h('p', { class: 'note' }, dec.length > 12 ? `As a decimal number it has ${dec.length} digits. There are about 1.16 × 10⁷⁷ possible keys (the observable universe has roughly 10⁸⁰ atoms), so guessing someone's key is hopeless.` : `Key = ${dec}. Tiny keys like this are found instantly: real keys must be random.`)))),
        h('div', { class: 'arrow' }, h('b', {}, '× G'), ` elliptic-curve multiplication: ${mc.dbl} doublings + ${mc.add} additions on secp256k1 (${ms.toFixed(1)} ms). Reversing it is the "discrete logarithm problem": no known method short of ~2¹²⁸ steps.`),
        h('div', { class: 'stage-box' }, h('span', { class: 'label' }, '2 · Public key: the point (x, y) = key × G (safe to share)'),
          kv([['x', h('code', {}, bigHex(P.x))], ['y', h('code', {}, bigHex(P.y))],
            ['compressed', h('code', {}, h('b', { style: { color: 'var(--orange-ink)' } }, toHex(comp.slice(0, 1))), toHex(comp.slice(1)))]]),
          h('p', { class: 'note' }, `Compressed form: 02 if y is even, 03 if odd, then x. y can be recomputed from x because the point is on the curve.`)),
        h('div', { class: 'arrow' }, h('b', {}, 'SHA-256, then RIPEMD-160'), ' (two different hash functions; if one were ever broken, the other still protects you)'),
        h('div', { class: 'stage-box' }, h('span', { class: 'label' }, '3 · Public key hash: 20 bytes'),
          h('div', { class: 'hexline' }, toHex(a.pkh)), h('p', { class: 'note' }, 'SHA-256 of the key: ', h('code', {}, toHex(a.sha)))),
        h('div', { class: 'arrow' }, h('b', {}, 'Add version byte 00 and a 4-byte checksum, write in Base58'), ' (the checksum is the start of a double SHA-256, so a typo in an address is caught before money is sent)'),
        h('div', { class: 'stage-box' }, h('span', { class: 'label' }, '4 · Bitcoin address (P2PKH, starts with 1)'),
          h('div', { class: 'hexline' }, h('span', { style: { color: 'var(--orange-ink)', fontWeight: 700 } }, '00'), toHex(a.pkh), h('span', { style: { color: 'var(--green)', fontWeight: 700 } }, toHex(a.checksum))),
          h('div', { class: 'addr', style: { marginTop: '6px' } }, a.address),
          h('p', { class: 'note' }, 'Base58 leaves out 0, O, I and l so addresses cannot be misread. This key was made on this page and is shown on screen: never send real money to it.')));
    };
    const pick = v => () => { d = v ?? randomScalar(); draw(); };
    stage.append(
      h('div', { class: 'row' }, btn('New random key', pick(), 'primary'), btn('Key = 1', pick(1n), 'small'), btn('Key = 2', pick(2n), 'small'), btn('Key = 3', pick(3n), 'small'),
        h('span', { class: 'note', style: { margin: 0 } }, 'Key 1 gives the curve\'s generator point G itself; its address is well known and was emptied long ago.')),
      pipe,
      h('div', { class: 'grid2' }, curveCard(), fieldCard()));
    draw();
  },
  explain: `
    <h2>Three layers of identity</h2>
    <ol><li><b>Private key:</b> a random number from 1 to about 1.16 × 10<sup>77</sup>. Whoever knows it controls the coins. Wallet "seed phrases" are just a human-friendly way to back up such numbers.</li>
    <li><b>Public key:</b> the point you reach by "multiplying" the fixed generator point G by the private key on the curve <code>y² = x³ + 7</code>, with all arithmetic done modulo a 256-bit prime p.</li>
    <li><b>Address:</b> a hash of the public key, with a checksum. It's what you give people to pay you.</li></ol>
    <h3>Why the curve?</h3>
    <p>On an elliptic curve you can "add" two points (draw a line, find the third point it hits, mirror it). Adding G to itself k times, done fast by doubling, is quick. Given only the result, finding k is believed to be infeasible. That one-way street is what makes signatures possible.</p>
    <h3>Try this</h3>
    <p>Drag P and Q on the real-number curve, then step through k × G on the small finite curve: the points jump around with no visible pattern.</p>
    <div class="real"><b>In real Bitcoin:</b> newer address types (starting with bc1q, or bc1p for Taproot) encode the same idea differently, but every one comes from a secp256k1 key.</div>`,
});

function curveCard() {
  let mode = 'add', px = -1.2, qx = 1.0, anim = 1;
  const f = x => x ** 3 + 7, X0 = -Math.cbrt(7);
  const fig = figure('', (svg, W, H) => {
    svg.replaceChildren();
    const yp = Math.sqrt(f(px)), Pp = { x: px, y: yp };
    const Q = mode === 'add' ? { x: qx, y: -Math.sqrt(f(qx)) } : Pp;
    let lam;
    if (mode === 'double') lam = 3 * px * px / (2 * yp);
    else if (Math.abs(Q.x - Pp.x) < 1e-9) lam = Infinity; else lam = (Q.y - Pp.y) / (Q.x - Pp.x);
    const x3 = lam * lam - Pp.x - Q.x, y3 = Pp.y + lam * (x3 - Pp.x), R = { x: x3, y: -y3 };
    const xmax = clamp(Math.max(4, x3 + 1, Q.x + 1), 4, 14), ymax = Math.max(Math.sqrt(f(xmax)) * 0.9, Math.abs(y3) + 2, 10);
    const pad = 30, sx = x => pad + (x + 3) / (xmax + 3) * (W - 2 * pad), sy = y => H / 2 - y / ymax * (H / 2 - pad);
    const add = (t, a) => svg.appendChild(svgEl(t, a));
    add('line', { x1: pad, x2: W - pad, y1: sy(0), y2: sy(0), stroke: 'var(--line)' });
    add('line', { x1: sx(0), x2: sx(0), y1: pad / 2, y2: H - pad / 2, stroke: 'var(--line)' });
    let up = '', dn = '';
    for (let i = 0; i <= 240; i++) {
      const x = X0 + (xmax - X0) * (i / 240) ** 1.6, y = Math.sqrt(Math.max(0, f(x)));
      up += (i ? 'L' : 'M') + sx(x).toFixed(1) + ',' + sy(y).toFixed(1); dn += (i ? 'L' : 'M') + sx(x).toFixed(1) + ',' + sy(-y).toFixed(1);
    }
    add('path', { d: up, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2 }); add('path', { d: dn, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2 });
    const k1 = clamp(anim / 0.6, 0, 1), k2 = clamp((anim - 0.6) / 0.4, 0, 1);
    if (isFinite(lam)) {
      const xa = -3, xb = xmax, ya = Pp.y + lam * (xa - Pp.x), yb = Pp.y + lam * (xb - Pp.x);
      add('line', { x1: sx(xa), y1: sy(ya), x2: sx(xa + (xb - xa) * k1), y2: sy(ya + (yb - ya) * k1), stroke: 'var(--blue)', 'stroke-width': 1.6 });
      if (k1 >= 1) {
        add('line', { x1: sx(x3), y1: sy(y3), x2: sx(x3), y2: sy(y3 + (R.y - y3) * k2), stroke: 'var(--orange)', 'stroke-width': 1.6, 'stroke-dasharray': '5 4' });
        add('circle', { cx: sx(x3), cy: sy(y3), r: 5, fill: 'var(--bg)', stroke: 'var(--blue)', 'stroke-width': 2 });
        add('text', { x: sx(x3) + 9, y: sy(y3) + (y3 > 0 ? -8 : 16), 'font-size': 13, fill: 'var(--blue)' }).textContent = '3rd hit';
      }
      if (k2 >= 1) { add('circle', { cx: sx(R.x), cy: sy(R.y), r: 7, fill: 'var(--orange)' }); add('text', { x: sx(R.x) + 10, y: sy(R.y) + (R.y > 0 ? -8 : 18), 'font-size': 14, 'font-weight': 700, fill: 'var(--orange-ink)' }).textContent = mode === 'add' ? 'P + Q' : '2P'; }
    } else add('text', { x: W / 2, y: pad, 'text-anchor': 'middle', 'font-size': 13, fill: 'var(--muted)' }).textContent = 'Vertical line: P + Q is the "point at infinity" (zero)';
    add('circle', { cx: sx(Pp.x), cy: sy(Pp.y), r: 7, fill: 'var(--blue)' });
    add('text', { x: sx(Pp.x) - 10, y: sy(Pp.y) - 10, 'font-size': 14, 'font-weight': 700, 'text-anchor': 'end' }).textContent = 'P';
    if (mode === 'add') { add('circle', { cx: sx(Q.x), cy: sy(Q.y), r: 7, fill: 'var(--blue)' }); add('text', { x: sx(Q.x) + 10, y: sy(Q.y) + 18, 'font-size': 14, 'font-weight': 700 }).textContent = 'Q'; }
  }, 330);
  const animate = () => { if (reduced) { anim = 1; fig.redraw(); return; } frameLoop(ms => { anim = ms / 900; fig.redraw(); return anim < 1; }); };
  const pS = slider({ min: -1.85, max: 3, step: 0.01, value: px, id: 'curve-p', oninput: v => { px = v; anim = 1; fig.redraw(); } });
  const qS = slider({ min: -1.85, max: 3, step: 0.01, value: qx, id: 'curve-q', oninput: v => { qx = v; anim = 1; fig.redraw(); } });
  const qField = field('Q position', qS);
  return card('Adding points: draw a line, take the third hit, mirror it',
    h('div', { class: 'row', style: { marginBottom: '8px' } }, seg([['add', 'P + Q'], ['double', 'P + P (doubling)']], mode, v => { mode = v; qField.style.display = v === 'add' ? '' : 'none'; animate(); }), btn('Replay', animate, 'small')),
    fig, h('div', { class: 'grid2', style: { gap: '10px' } }, field('P position', pS), qField),
    h('p', { class: 'note' }, 'Shown over ordinary real numbers so you can see the geometry: y² = x³ + 7. Bitcoin uses the same rule with arithmetic modulo a prime.'));
}

function fieldCard() {
  const p = 97n, pts = [];
  for (let x = 0n; x < p; x++) for (let y = 0n; y < p; y++) if ((y * y - x * x * x - 7n) % p === 0n) pts.push({ x, y });
  let G = null, order = 0;
  for (const P of pts) { let Q = P, n = 1; while (Q) { Q = ecAdd(Q, P, p); n++; } if (n > order) { order = n; G = P; } }
  const multiples = [null]; { let Q = null; for (let k = 1; k < order; k++) { Q = ecAdd(Q, G, p); multiples.push(Q); } }
  let k = 7;
  const info = h('p', { class: 'note', style: { minHeight: '44px' } });
  const fig = figure('', (svg, W, H) => {
    svg.replaceChildren();
    const pad = 22, s = Math.min((W - 2 * pad) / 97, (H - 2 * pad) / 97), ox = (W - s * 97) / 2, oy = (H - s * 97) / 2;
    const X = x => ox + Number(x) * s + s / 2, Y = y => oy + (96 - Number(y)) * s + s / 2;
    const add = (t, a) => svg.appendChild(svgEl(t, a));
    add('rect', { x: ox, y: oy, width: s * 97, height: s * 97, fill: 'none', stroke: 'var(--line)' });
    pts.forEach(P => add('circle', { cx: X(P.x), cy: Y(P.y), r: 2.4, fill: 'var(--muted)', opacity: 0.55 }));
    let d = '';
    for (let i = Math.max(1, k - 6); i <= k; i++) d += (i === Math.max(1, k - 6) ? 'M' : 'L') + X(multiples[i].x) + ',' + Y(multiples[i].y);
    add('path', { d, fill: 'none', stroke: 'var(--orange)', 'stroke-width': 1.4, opacity: 0.7 });
    for (let i = Math.max(1, k - 6); i < k; i++) add('circle', { cx: X(multiples[i].x), cy: Y(multiples[i].y), r: 3.5, fill: 'var(--orange)', opacity: 0.35 + 0.1 * (i - k + 6) });
    add('circle', { cx: X(G.x), cy: Y(G.y), r: 6, fill: 'var(--blue)' });
    add('text', { x: X(G.x) + 8, y: Y(G.y) - 8, 'font-size': 13, 'font-weight': 700, fill: 'var(--blue)' }).textContent = 'G';
    const K = multiples[k];
    add('circle', { cx: X(K.x), cy: Y(K.y), r: 8, fill: 'var(--orange)', stroke: 'var(--bg)', 'stroke-width': 2 });
    add('text', { x: X(K.x) + 11, y: Y(K.y) + 5, 'font-size': 13, 'font-weight': 700, fill: 'var(--orange-ink)' }).textContent = k + 'G';
    info.replaceChildren(`${k} × G = (${K.x}, ${K.y}). The last few steps are traced in orange: each “+G” lands somewhere unrelated. Given only the point (${K.x}, ${K.y}), finding k = ${k} means walking the hops one by one.`);
  }, 330);
  const kS = slider({ min: 1, max: order - 1, value: k, id: 'field-k', oninput: v => { k = v; fig.redraw(); } });
  let stopHop = null;
  const hop = btn('▶ Hop through k × G', () => {
    if (stopHop) { stopHop(); stopHop = null; hop.textContent = '▶ Hop through k × G'; return; }
    hop.textContent = '❚❚ Pause'; let last = 0;
    stopHop = frameLoop(ms => { if (ms - last > 350) { last = ms; k = k % (order - 1) + 1; kS.value = k; fig.redraw(); } });
  }, 'small');
  return card(`The same curve over whole numbers mod 97: ${pts.length} points`,
    h('div', { class: 'row', style: { marginBottom: '8px' } }, hop, h('span', { class: 'note', style: { margin: 0 } }, `G repeats after ${order} steps (its order).`)),
    fig, field('Private key k', kS), info,
    h('p', { class: 'note' }, 'Bitcoin\'s prime p is about 1.16 × 10⁷⁷ instead of 97, so the curve has that many points, and walking the hops would take longer than the age of the universe.'));
}

/* ================================================================== 4 · signatures */
step({
  id: 'signatures', group: 'The cryptography', name: 'Signatures, not encryption',
  title: 'Signatures prove who approved a payment; nothing is hidden',
  lede: 'Alice signs with her private key. Anyone can check the signature with her public key. Change one character of the message, or use the wrong key, and the check fails.',
  render(stage) {
    const A = Ledger.W.alice, M = Ledger.W.mallory;
    const msg = h('textarea', { id: 'sig-msg', rows: 2 }, 'Alice pays Bob 0.5 BTC');
    const vmsg = h('textarea', { id: 'sig-vmsg', rows: 2 }, 'Alice pays Bob 0.5 BTC');
    let vkey = 'alice', flip = false, sig = null;
    const signOut = h('ul', { class: 'math' }), verOut = h('ul', { class: 'math' }), verdict = h('div', { style: { minHeight: '52px', marginTop: '10px' } });
    const sigLine = h('div', { class: 'note' });
    const li = (label, value) => h('li', {}, h('span', {}, label), h('code', {}, value));
    const sign = () => {
      const z = sha256d(utf8(msg.value));
      sig = ecdsaSign(A.d, z);
      signOut.replaceChildren(
        li('z = SHA-256(SHA-256(message))', bigHex(sig.z)),
        li('k = one-time secret number (RFC 6979: derived from key + message)', bigHex(sig.k)),
        li('R = k × G, and r = x-coordinate of R', bigHex(sig.r)),
        li(`s = k⁻¹ · (z + r · private key) mod n${sig.flipped ? '  (then n − s, Bitcoin\'s “low s” rule)' : ''}`, bigHex(sig.s)));
      vmsg.value = msg.value; flip = false; flipBtn.textContent = 'Flip one bit of s';
      verify();
    };
    const verify = () => {
      const z = sha256d(utf8(vmsg.value)), Q = vkey === 'alice' ? A.P : M.P, s = flip ? sig.s ^ 1n : sig.s;
      const v = ecdsaVerify(Q, z, sig.r, s);
      sigLine.replaceChildren('Sent along with the message: r = ', h('code', {}, bigHex(sig.r).slice(0, 16) + '…'), ', s = ', h('code', {}, bigHex(s).slice(0, 16) + '…'), flip ? ' (one bit changed)' : '');
      verOut.replaceChildren(
        li('z = SHA-256(SHA-256(message as received))', bigHex(v.z)),
        li('w = s⁻¹ mod n', bigHex(v.w)),
        li('u₁ = z · w,  u₂ = r · w', bigHex(v.u1).slice(0, 24) + '…,  ' + bigHex(v.u2).slice(0, 24) + '…'),
        li(`X = u₁ × G + u₂ × (${vkey === 'alice' ? 'Alice' : 'Mallory'}'s public key); x-coordinate of X`, v.X ? bigHex(mod(v.X.x, EC.n)) : '∞'),
        li('must equal r', bigHex(sig.r)));
      verdict.replaceChildren(stamp(v.valid), h('p', { class: 'note' },
        v.valid ? 'The numbers match: only the holder of Alice\'s private key could have produced this (r, s) for this exact message.'
          : vmsg.value !== msg.value ? 'The message changed, so z changed, so X lands somewhere else.'
          : vkey !== 'alice' ? 'Wrong public key: the signature was made with Alice\'s key, not Mallory\'s.' : 'The signature was altered.'));
    };
    const flipBtn = btn('Flip one bit of s', () => { flip = !flip; flipBtn.textContent = flip ? 'Restore s' : 'Flip one bit of s'; verify(); }, 'small');
    msg.addEventListener('input', sign); vmsg.addEventListener('input', verify);
    stage.append(
      card('Three tools that are often confused',
        h('div', { class: 'scroll' }, h('table', { class: 'cmp' },
          h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Hash'), h('th', {}, 'Digital signature'), h('th', {}, 'Encryption'))),
          h('tbody', {},
            h('tr', {}, h('th', {}, 'What it does'), h('td', {}, 'Fingerprints data'), h('td', {}, 'Proves who approved a message'), h('td', {}, 'Hides a message')),
            h('tr', {}, h('th', {}, 'Who can create it'), h('td', {}, 'Anyone'), h('td', {}, 'Only the private-key holder'), h('td', {}, 'Anyone with the key')),
            h('tr', {}, h('th', {}, 'Who can check / read'), h('td', {}, 'Anyone'), h('td', {}, 'Anyone, with the public key'), h('td', {}, 'Only the key holder')),
            h('tr', {}, h('th', {}, 'Is the data secret?'), h('td', { class: 'no' }, 'No'), h('td', { class: 'no' }, 'No: the message stays public'), h('td', { class: 'yes' }, 'Yes')),
            h('tr', {}, h('th', {}, 'Used in the Bitcoin ledger?'), h('td', { class: 'yes' }, 'Everywhere'), h('td', { class: 'yes' }, 'In every payment'), h('td', { class: 'no' }, 'No'))))),
        h('p', { class: 'note' }, 'Encryption does appear around Bitcoin, just not in the ledger: wallet apps encrypt your key file with your password, and since 2024 Bitcoin Core encrypts the connections between nodes by default (BIP 324). The blockchain itself is fully public.')),
      h('div', { class: 'sigflow' },
        card('Alice signs (needs her private key)',
          h('span', { class: 'label' }, 'Message'), msg,
          h('p', { class: 'note' }, 'Private key: ', h('code', { class: 'secretbox' }, bigHex(A.d).slice(0, 20) + '…'), ' (never leaves her wallet)'), signOut),
        h('div', { class: 'mid', 'aria-hidden': 'true' }, '→'),
        card('Anyone verifies (needs only public information)',
          h('span', { class: 'label' }, 'Message as received (try editing it)'), vmsg,
          h('div', { class: 'row', style: { margin: '10px 0 4px' } },
            seg([['alice', 'Alice\'s public key'], ['mallory', 'Mallory\'s public key']], vkey, v => { vkey = v; verify(); }),
            btn('Tamper: 0.5 → 5.0', () => { vmsg.value = vmsg.value.replace('0.5', '5.0'); verify(); }, 'small'), flipBtn),
          sigLine, verOut, verdict)),
      nonceReuseCard(A));
    sign();
  },
  explain: `
    <h2>Why signatures, not encryption</h2>
    <p>Bitcoin needs every node to check every payment. If payments were encrypted, nobody could check them. So the ledger is public, and <b>signatures</b> prove authorisation instead.</p>
    <h3>ECDSA in one paragraph</h3>
    <p>To sign, Alice picks a secret one-time number k, computes the curve point R = k × G and keeps its x-coordinate as r. Then she mixes the message hash z with her private key: <code>s = (z + r·key) / k mod n</code>. The verifier never learns the key, but a little algebra shows that <code>(z/s) × G + (r/s) × PublicKey</code> lands exactly on R, and only when the message and key match.</p>
    <h3>Try this</h3>
    <ul><li>Edit Alice's message: a new signature appears instantly.</li>
    <li>Edit only the received message, or press <b>Tamper</b>: invalid.</li>
    <li>Switch to Mallory's public key: invalid.</li>
    <li>Reuse k (bottom card) and watch the private key leak.</li></ul>
    <div class="real"><b>In real Bitcoin:</b> the message signed is the transaction itself (which coins, to whom, how much). Since the 2021 Taproot upgrade Bitcoin also accepts <b>Schnorr signatures</b> on the same curve; they're simpler and can be combined, but the idea is identical.</div>`,
});

function nonceReuseCard(A) {
  const out = h('div', { style: { marginTop: '10px' } });
  const run = () => {
    const k = randomScalar(), m1 = 'Alice pays Bob 0.1 BTC', m2 = 'Alice pays Carol 0.2 BTC';
    const z1 = sha256d(utf8(m1)), z2 = sha256d(utf8(m2));
    const s1 = ecdsaSign(A.d, z1, { k, lowS: false }), s2 = ecdsaSign(A.d, z2, { k, lowS: false });
    const kr = mod((s1.z - s2.z) * invMod(s1.s - s2.s, EC.n), EC.n), dr = mod((s1.s * kr - s1.z) * invMod(s1.r, EC.n), EC.n);
    out.replaceChildren(
      h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Signed message'), h('th', {}, 'r'), h('th', {}, 's'))),
        h('tbody', {}, h('tr', {}, h('td', {}, m1), h('td', {}, h('code', {}, bigHex(s1.r).slice(0, 14) + '…')), h('td', {}, h('code', {}, bigHex(s1.s).slice(0, 14) + '…'))),
          h('tr', {}, h('td', {}, m2), h('td', {}, h('code', {}, bigHex(s2.r).slice(0, 14) + '…')), h('td', {}, h('code', {}, bigHex(s2.s).slice(0, 14) + '…')))))),
      h('p', { class: 'note' }, 'Same r twice: that gives away that k was reused. Anyone watching the public blockchain can now solve two equations for two unknowns:'),
      h('ul', { class: 'math' }, h('li', {}, h('span', {}, 'k = (z₁ − z₂) / (s₁ − s₂) mod n'), h('code', {}, bigHex(kr))),
        h('li', {}, h('span', {}, 'private key = (s₁ · k − z₁) / r mod n'), h('code', { class: 'secretbox' }, bigHex(dr)))),
      h('p', {}, dr === A.d ? h('span', { class: 'pill bad' }, '✗ This is Alice\'s real private key. Her coins can now be stolen.') : 'Recovery failed.'));
  };
  return card('What if a wallet reuses the one-time number k?',
    h('p', { style: { margin: 0 } }, 'Signatures are only safe if k is never reused. In August 2013 a bug in Android\'s random number generator made some Bitcoin wallets repeat k, and coins were stolen exactly this way. That\'s why modern wallets derive k deterministically (RFC 6979).'),
    h('div', { class: 'row', style: { marginTop: '10px' } }, btn('Sign two payments with the same k', run, 'danger')), out);
}
