/* Steps 5–11: transactions, Merkle trees, mining, the chain, the network, attacks, supply. */
'use strict';

const REASON = { exists: 'spends a coin that no longer exists', owner: 'wrong key for this coin', sig: 'signature no longer matches', amounts: 'bad amount', sum: 'spends more than it has', reward: 'claims too many new coins' };
const shortAddr = a => a.slice(0, 7) + '…' + a.slice(-4);
const people = ['alice', 'bob', 'carol', 'dave'];
const personSelect = (id, value) => h('select', { id }, ...people.map(p => h('option', { value: p, selected: p === value }, Ledger.W[p].name)));

/* ================================================================== 5 · transactions */
step({
  id: 'transactions', group: 'The ledger', name: 'Transactions and coins', needsChain: true,
  title: 'A payment spends old coins and creates new ones',
  lede: 'Bitcoin has no account balances. It tracks unspent coins (UTXOs), each locked to an address. A transaction unlocks some with signatures and locks new ones to the recipients.',
  render(stage) {
    const walletsEl = h('div', { class: 'wallets' }), mempoolEl = h('div', { class: 'mempool' }), docEl = h('div');
    const from = personSelect('tx-from', 'alice'), to = personSelect('tx-to', 'bob');
    const amount = h('input', { type: 'number', id: 'tx-amount', value: '0.25', step: '0.01', min: '0.0001' });
    const fee = h('input', { type: 'number', id: 'tx-fee', value: '0.0002', step: '0.0001', min: '0' });
    let draft = null;
    const drawWallets = () => {
      const b = balances();
      walletsEl.replaceChildren(...people.map(id => {
        const w = Ledger.W[id], x = b[id];
        const out = x.coins.filter(c => c.state === 'spending').reduce((s, c) => s + c.value, 0), inc = x.pending;
        return h('div', { class: 'wallet', style: { '--c': w.color } },
          h('h4', {}, w.name, h('span', { class: 'bal' }, btc(x.confirmed))),
          h('div', { class: 'hc', title: w.address }, h('code', {}, shortAddr(w.address))),
          out || inc ? h('div', { class: 'pend' }, `pending: ${out ? '−' + btc(out) : ''}${out && inc ? ', ' : ''}${inc ? '+' + btc(inc) : ''}`) : null,
          h('div', { class: 'coins' }, x.coins.length ? x.coins.map(c => h('span', { class: 'coin ' + c.state, title: `coin ${c.txid.slice(0, 10)}…:${c.vout}${c.state === 'spending' ? ' (being spent by a pending payment)' : c.state === 'incoming' ? ' (pending, not yet in a block)' : ''}` }, btc(c.value))) : h('span', { class: 'note', style: { margin: 0 } }, 'no coins')));
      }));
      mempoolEl.replaceChildren(...(Ledger.mempool.length ? Ledger.mempool.map(t => h('div', { class: 'item' }, h('span', {}, describeTx(t)), hashChip(txid(t), { label: 'txid' }))) : [h('p', { class: 'note', style: { margin: 0 } }, 'Empty: every payment is in a block.')]));
    };
    const showDraft = (tx, title) => {
      draft = tx;
      const r = checkTx(tx, spendable());
      docEl.replaceChildren(txDoc(tx, r, title, () => { broadcast(tx); draft = null; docEl.replaceChildren(h('p', { class: 'found' }, '✓ Broadcast. Every node checked it and added it to its mempool, the waiting room for the next block.')); drawWallets(); }));
    };
    const create = () => {
      const f = Ledger.W[from.value], t = Ledger.W[to.value], a = toSats(amount.value), fe = toSats(fee.value || 0);
      if (!(a > 0)) return toast('Enter an amount above zero.');
      if (f === t) return toast('Pick two different people.');
      const r = buildPayment(f, t.address, a, fe);
      if (r.error) return toast(r.error);
      showDraft(r.tx, `${f.name} pays ${t.name} ${btc(a)} BTC`);
    };
    const cheat = kind => {
      const { alice, mallory, carol } = Ledger.W, pool = spendable();
      const aliceCoin = [...pool.values()].find(c => c.address === alice.address);
      if (kind === 'double') {
        const victim = Ledger.mempool.find(t => t.inputs.length);
        if (!victim) return toast('Create and broadcast a payment first, then try to spend the same coin again.');
        const owner = Ledger.who(validateChain().utxo.get(victim.inputs[0].txid + ':' + victim.inputs[0].vout)?.address ?? '') ?? alice;
        const tx = signTx({ inputs: [{ txid: victim.inputs[0].txid, vout: victim.inputs[0].vout }], outputs: [{ value: 10_000_000, address: carol.address }] }, owner);
        tx.from = owner.name;
        return showDraft(tx, `${owner.name} tries to spend a coin that a pending payment already spends`);
      }
      if (!aliceCoin) return toast('Alice has no coins to target right now.');
      if (kind === 'steal' || kind === 'forge') {
        const tx = signTx({ inputs: [{ txid: aliceCoin.txid, vout: aliceCoin.vout }], outputs: [{ value: aliceCoin.value - 10_000, address: mallory.address }] }, mallory);
        if (kind === 'forge') tx.inputs[0].pub = alice.pubHex;
        tx.from = 'Mallory';
        return showDraft(tx, kind === 'steal' ? 'Mallory signs Alice\'s coin with her own key' : 'Mallory attaches Alice\'s public key but can only sign with her own private key');
      }
      if (kind === 'overspend') {
        const coins = [...pool.values()].filter(c => c.address === alice.address), sum = coins.reduce((s, c) => s + c.value, 0);
        const tx = signTx({ inputs: coins.map(c => ({ txid: c.txid, vout: c.vout })), outputs: [{ value: sum + COIN, address: Ledger.W.bob.address }] }, alice);
        tx.from = 'Alice';
        return showDraft(tx, `Alice tries to send 1 BTC more than she owns`);
      }
    };
    stage.append(
      walletsEl,
      card('Make a payment',
        h('div', { class: 'row' }, field('From', from), field('To', to), field('Amount (BTC)', amount), field('Fee for the miner (BTC)', fee),
          h('div', { style: { alignSelf: 'end' } }, btn('Create and sign', create, 'primary'))),
        h('div', { class: 'row', style: { marginTop: '12px' } }, h('span', { class: 'note', style: { margin: 0 } }, 'Or try to cheat:'),
          btn('Steal Alice\'s coin', () => cheat('steal'), 'small danger'), btn('Forge Alice\'s signature', () => cheat('forge'), 'small danger'),
          btn('Spend more than you have', () => cheat('overspend'), 'small danger'), btn('Double-spend a coin', () => cheat('double'), 'small danger'))),
      docEl,
      card('Mempool: payments waiting for a block', mempoolEl, h('p', { class: 'note' }, 'Miners pick from here. ', link('mining', 'Mine them into a block →'))));
    const gen = App.gen;
    drawWallets();
    create();
    const off = Ledger.on(() => { if (alive(gen)) drawWallets(); else off(); });
  },
  explain: `
    <h2>Coins, not accounts</h2>
    <p>Each orange chip in a wallet is an <b>unspent transaction output</b> (UTXO): an amount locked to an address. A wallet's balance is just the sum of its chips.</p>
    <p>Coins can't be split in place. To pay 0.25 from a 1.9 coin, the transaction spends the whole coin and creates two outputs: <b>0.25 to the recipient</b> and <b>the change back to the sender</b>. Whatever is left over (inputs − outputs) is the <b>fee</b> the miner collects.</p>
    <h3>What every node checks</h3>
    <ul><li>The coins exist and haven't been spent.</li>
    <li>The public key hashes to the address the coin is locked to.</li>
    <li>The signature is valid for this exact transaction.</li>
    <li>Outputs don't exceed inputs.</li></ul>
    <p>Fail any check and the transaction is dropped; it never reaches a block. Try the four cheating buttons.</p>
    <div class="real"><b>Simplified here:</b> real transactions are compact binary with small programs (scripts) that state the unlocking conditions, and each input is signed separately. The checks above are what those scripts enforce for a standard payment.</div>`,
});

function txDoc(tx, r, title, onBroadcast) {
  const lookup = new Map([...validateChain().utxo, ...spendable()]);
  const checks = h('ul', { class: 'checks' });
  r.checks.forEach((c, i) => setTimeout(() => checks.append(check(c.ok, c.label, c.detail)), reduced ? 0 : 140 * i));
  const raw = h('details', {}, h('summary', { class: 'note' }, 'Show the raw transaction (simplified JSON form)'), h('pre', { class: 'scroll', style: { fontSize: '12px', margin: '8px 0 0' } }, JSON.stringify(JSON.parse(serialize(tx)), null, 1)));
  return h('div', { class: 'txdoc' },
    h('header', {}, h('b', {}, title), h('span', { class: 'row' }, hashChip(txid(tx), { label: 'txid = double SHA-256 of the transaction' }), h('span', { class: 'pill ' + (r.ok ? 'ok' : 'bad') }, r.ok ? 'valid' : 'rejected'))),
    h('div', { class: 'cols' },
      h('div', {}, h('h5', {}, 'Inputs: coins being spent'), ...tx.inputs.map(i => {
        const c = lookup.get(i.txid + ':' + i.vout);
        return h('div', { class: 'io' }, h('span', { class: 'amt' }, c ? btc(c.value) + ' BTC' : 'unknown coin'),
          h('span', {}, 'coin ', h('code', {}, i.txid.slice(0, 10) + '…:' + i.vout), c ? ` owned by ${Ledger.nameOf(c.address)}` : ''),
          h('span', { class: 'note', style: { margin: 0 } }, 'public key ', h('code', {}, (i.pub || '').slice(0, 12) + '…'), ' · signature r ', h('code', {}, i.sig ? bigHex(i.sig.r).slice(0, 8) + '…' : '—')));
      })),
      h('div', {}, h('h5', {}, 'Outputs: new coins'), ...tx.outputs.map((o, k) => h('div', { class: 'io' }, h('span', { class: 'amt' }, btc(o.value) + ' BTC'),
        h('span', {}, `to ${Ledger.nameOf(o.address)}`, tx.from && Ledger.nameOf(o.address) === tx.from && k > 0 ? ' (change)' : ''), h('code', { class: 'note', style: { margin: 0 } }, o.address))),
        h('p', { class: 'note' }, r.inSum ? `Fee to the miner: ${btc(Math.max(0, r.fee))} BTC (inputs − outputs)` : ''))),
    h('div', { style: { padding: '12px 14px', borderTop: '1px solid var(--line)' } },
      h('h5', { style: { margin: '0 0 6px', fontSize: '13px', color: 'var(--muted)' } }, 'Checks every node runs'), checks,
      h('div', { class: 'row', style: { marginTop: '10px' } }, r.ok ? btn('Broadcast to the network', onBroadcast, 'orange') : h('span', { class: 'note', style: { margin: 0 } }, 'Every honest node rejects this. It never reaches a miner.')),
      raw));
}

/* ================================================================== 6 · merkle */
step({
  id: 'merkle', group: 'The ledger', name: 'Merkle tree', needsChain: true,
  title: 'A Merkle tree squeezes every transaction into one 32-byte root',
  lede: 'Hash the transactions in pairs, then hash the pairs, until one hash is left. The block header stores only that root, yet changing any transaction changes it.',
  render(stage) {
    let mode = 'sample', sel = 2, prevHex = null, changedAt = 0;
    let texts = ['Alice → Bob 0.5', 'Bob → Carol 0.2', 'Carol → Dave 0.1', 'Dave → Alice 0.05', 'Erin → Frank 1.3', 'Frank → Grace 0.7', 'Grace → Heidi 0.02', 'Heidi → Ivan 2.4'];
    const leavesEl = h('div'), proofEl = h('div', { class: 'proof' });
    let blockTxs = null;
    const data = () => {
      if (mode === 'block') { blockTxs = blockTxs || candidateBlock(Ledger.W.dave).txs; return blockTxs.map(t => ({ label: t.coinbase != null ? 'coinbase (new coins)' : describeTx(t), hash: txHashBytes(t) })); }
      return texts.map(t => ({ label: t, hash: sha256d(utf8(t)) }));
    };
    let D = data(), levels = merkleLevels(D.map(d => d.hash));
    const fig = figure('merkle-fig', (svg, W, H) => {
      svg.replaceChildren();
      const L = levels.length, pad = 24, nw = clamp((W - 2 * pad) / (levels[0].length + (levels[0].length % 2 && L > 1 ? 1 : 0)) - 8, 54, 120), nh = 34;
      const Y = i => L === 1 ? H / 2 : H - pad - nh / 2 - i * (H - 2 * pad - nh) / (L - 1);
      const pos = [];
      levels.forEach((lv, i) => {
        const slots = lv.length + (lv.length % 2 && i < L - 1 ? 1 : 0);
        if (i === 0) pos.push(Array.from({ length: slots }, (_, j) => pad + (j + 0.5) * (W - 2 * pad) / slots));
        else { const below = pos[i - 1]; pos.push(Array.from({ length: slots }, (_, j) => j < lv.length ? (below[2 * j] + below[2 * j + 1]) / 2 : below[below.length - 1] + (below[1] - below[0]))); }
      });
      const path = new Set(), sib = new Set();
      for (let i = 0, ix = sel; i < L; i++, ix >>= 1) { path.add(i + ':' + ix); if (i < L - 1) sib.add(i + ':' + (ix ^ 1)); }
      const add = (t, a) => svg.appendChild(svgEl(t, a));
      levels.forEach((lv, i) => { if (i === L - 1) return; pos[i].forEach((_, j) => add('line', { x1: pos[i][j], y1: Y(i) - nh / 2, x2: pos[i + 1][j >> 1], y2: Y(i + 1) + nh / 2, stroke: path.has(i + ':' + j) ? 'var(--blue)' : 'var(--line)', 'stroke-width': path.has(i + ':' + j) ? 2.5 : 1.5 })); });
      const recent = performance.now() - changedAt < 1600;
      levels.forEach((lv, i) => {
        const slots = pos[i].length;
        for (let j = 0; j < slots; j++) {
          const ghost = j >= lv.length, hb = ghost ? lv[lv.length - 1] : lv[j], hx = hashHex(hb), x = pos[i][j] - nw / 2, y = Y(i) - nh / 2;
          const onPath = path.has(i + ':' + j), isSib = sib.has(i + ':' + j) || (ghost && sib.has(i + ':' + j));
          const changed = recent && prevHex && prevHex[i] && prevHex[i][j] !== undefined && prevHex[i][j] !== hx;
          const g = add('g', { style: i === 0 && !ghost ? 'cursor:pointer' : '' });
          if (i === 0 && !ghost) g.addEventListener('click', () => { sel = j; draw(); });
          g.appendChild(svgEl('rect', { x, y, width: nw, height: nh, rx: 7, fill: changed ? 'var(--red-soft)' : isSib ? 'var(--orange-soft)' : onPath ? 'var(--blue-soft)' : 'var(--bg)',
            stroke: changed ? 'var(--red)' : isSib ? 'var(--orange)' : onPath ? 'var(--blue)' : 'var(--line)', 'stroke-width': onPath || isSib || changed ? 2 : 1.2, 'stroke-dasharray': ghost ? '4 3' : null }));
          g.appendChild(svgEl('rect', { x: x + 6, y: y + nh / 2 - 5, width: 10, height: 10, rx: 2, fill: hashColor(hx) }));
          const tx = svgEl('text', { x: x + 21, y: y + nh / 2 + 4, 'font-size': 12, 'font-family': 'JetBrains Mono, monospace', class: 'plain', fill: 'var(--ink)' });
          tx.textContent = hx.slice(0, Math.max(3, Math.floor((nw - 26) / 7.4)));
          g.appendChild(tx);
          g.appendChild(svgEl('title', {})).textContent = ghost ? 'odd count: the last hash is paired with a copy of itself' : (i === 0 ? D[j].label + '\n' : '') + hx;
        }
      });
      add('text', { x: pos[L - 1][0] + nw / 2 + 10, y: Y(L - 1) + 5, 'font-size': 14, 'font-weight': 700, fill: 'var(--blue)' }).textContent = 'root';
      if (L > 1) add('text', { x: pad, y: H - 4, 'font-size': 12, fill: 'var(--muted)' }).textContent = 'transactions (click one)';
    }, 330);
    function draw() {
      D = data(); sel = Math.min(sel, D.length - 1);
      const newLevels = merkleLevels(D.map(d => d.hash));
      const oldHex = levels.map(l => l.map(hashHex)), newHex = newLevels.map(l => l.map(hashHex));
      if (JSON.stringify(oldHex) !== JSON.stringify(newHex)) { prevHex = oldHex; changedAt = performance.now(); if (!reduced) frameLoop(ms => { fig.redraw(); return ms < 1700; }); }
      levels = newLevels;
      fig.redraw();
      // proof
      const steps = []; let ix = sel, cur = levels[0][sel];
      for (let i = 0; i < levels.length - 1; i++) {
        const sIx = ix ^ 1, sibH = levels[i][sIx] ?? levels[i][ix], left = ix % 2 === 0;
        cur = sha256d(left ? concatBytes(cur, sibH) : concatBytes(sibH, cur));
        steps.push({ sibH, left });
        ix >>= 1;
      }
      const ok = toHex(cur) === toHex(levels[levels.length - 1][0]);
      proofEl.replaceChildren(
        h('p', { style: { margin: '0 0 4px' } }, h('b', {}, `Proof that “${D[sel].label}” is in the block: `), `${steps.length} hash${steps.length === 1 ? '' : 'es'} (orange) instead of all ${D.length} transactions.`),
        h('ol', {}, ...steps.map((s, i) => h('li', {}, `hash with the ${s.left ? 'right' : 'left'} neighbour `, hashChip(hashHex(s.sibH))))),
        h('p', { style: { margin: '4px 0 0' } }, 'Recomputed root: ', hashChip(hashHex(cur)), ' ', h('span', { class: 'pill ' + (ok ? 'ok' : 'bad') }, ok ? '✓ matches the block header' : '✗ mismatch')));
      leavesEl.replaceChildren(mode === 'sample'
        ? h('div', {}, h('div', { class: 'leaves' }, ...texts.map((t, i) => h('input', { type: 'text', value: t, 'aria-label': 'Transaction ' + (i + 1), oninput: e => { texts[i] = e.target.value; draw(); } }))),
            h('div', { class: 'row', style: { marginTop: '8px' } }, btn('+ transaction', () => { if (texts.length < 12) { texts.push(`Payment ${texts.length + 1}`); draw(); } }, 'small'),
              btn('− transaction', () => { if (texts.length > 1) { texts.pop(); draw(); } }, 'small'), h('span', { class: 'note', style: { margin: 0 } }, 'Edit any payment and watch which hashes change (red).')))
        : h('p', { class: 'note', style: { margin: 0 } }, `The next block would contain ${D.length} transaction${D.length === 1 ? '' : 's'}: the miner's coinbase plus the mempool. `, link('transactions', 'Add payments →')));
    }
    stage.append(
      card(null, h('div', { class: 'row', style: { marginBottom: '10px' } }, seg([['sample', 'Example: 8 payments'], ['block', 'The next sandbox block']], mode, v => { mode = v; sel = 0; blockTxs = null; levels = merkleLevels(data().map(d => d.hash)); prevHex = null; draw(); })), fig),
      h('div', { class: 'grid2' }, card('Change a transaction', leavesEl), card('Merkle proof', proofEl)),
      card('Why this matters: proofs stay tiny',
        h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Transactions in a block'), h('th', { class: 'num' }, 'Hashes in a proof'), h('th', { class: 'num' }, 'Proof size'))),
          h('tbody', {}, ...[8, 500, 4000, 1_000_000].map(n => h('tr', {}, h('td', {}, num(n)), h('td', { class: 'num' }, Math.ceil(Math.log2(n))), h('td', { class: 'num' }, Math.ceil(Math.log2(n)) * 32 + ' bytes')))))),
        h('p', { class: 'note' }, 'A phone wallet can check that its payment is in a block by downloading only the 80-byte header and a few hashes. This is “simplified payment verification” (SPV), section 8 of the Bitcoin whitepaper.')));
    draw();
  },
  explain: `
    <h2>A tree of hashes</h2>
    <p>Each transaction is hashed (that's its transaction ID). Neighbouring hashes are joined and hashed again, level by level, until only the <b>Merkle root</b> is left. With an odd number at a level, Bitcoin pairs the last hash with a copy of itself (dashed).</p>
    <h3>Two superpowers</h3>
    <ul><li><b>Tamper evidence:</b> change any transaction and every hash on its path to the root changes (red), so the block header no longer matches.</li>
    <li><b>Short proofs:</b> to prove one transaction is included, you need only one neighbour hash per level (orange): about 12 hashes for a block of 4,000 transactions.</li></ul>
    <h3>Try this</h3>
    <p>Click different transactions in the tree to see their proofs, then edit one payment's text.</p>
    <div class="real"><b>Named after</b> Ralph Merkle, who patented the idea in 1979. Git, IPFS and certificate-transparency logs use the same structure.</div>`,
});

/* ================================================================== 7 · mining */
step({
  id: 'mining', group: 'The ledger', name: 'Mining (proof of work)', needsChain: true,
  title: 'Mining: guess a nonce until the block\'s hash is small enough',
  lede: 'The only way to find a valid block is trial and error with SHA-256. That makes blocks expensive to produce but instant for anyone to check.',
  render(stage) {
    const gen = App.gen;
    let zbits = Ledger.bits, slow = false, minerId = 'dave', running = false, stopFlag = false, cand = candidateBlock(Ledger.W[minerId], zbits);
    const samples = [];
    const anat = h('div'), nonceEl = h('div', { class: 'nonce' }, '0'), hashEl = h('div', { class: 'tryhash' }), statsEl = h('div', { class: 'stats' }), resultEl = h('div');
    const strip = h('canvas', { class: 'strip' }), expEl = h('p', { class: 'note' });
    const go = btn('Start mining', () => running ? (stopFlag = true) : start(), 'orange');
    const hexOf = words => hashHex(wordsToBytes(words));
    const showHash = (hex, zb) => {
      const need = Math.ceil(zbits / 4);
      hashEl.replaceChildren(...hex.split('').map((c, i) => i < need ? h('span', { class: i * 4 < zb ? 'z' : 'need' }, c) : c),
        h('div', { class: 'note' }, `${zb} leading zero bits; this block needs at least ${zbits}.`));
    };
    const drawAnatomy = () => {
      const hd = header(cand), parts = [
        ['version', 4, (hd.version >>> 0).toString(16), 'var(--panel2)'], ['previous block hash', 32, hashHex(hd.prev), 'var(--blue-soft)'],
        ['Merkle root', 32, hashHex(hd.merkle), 'var(--green-soft)'], ['time', 4, fmtTime(hd.time).slice(11, 19), 'var(--panel2)'],
        ['target', 4, hd.bits.toString(16), 'var(--violet-soft)'], ['nonce', 4, num(cand.nonce), 'var(--orange-soft)']];
      anat.replaceChildren(h('div', { class: 'hbar' }, ...parts.map(([n, b, v, bg]) => h('div', { style: { flex: `${Math.max(b, 7)} 1 0`, background: bg }, title: `${n} · ${b} bytes · ${v}` }, h('b', {}, n), h('code', {}, v)))),
        h('p', { class: 'note' }, `Block #${cand.height} for the sandbox chain: ${cand.txs.length} transaction${cand.txs.length === 1 ? '' : 's'} (coinbase pays ${Ledger.W[minerId].name} ${btc(cand.txs[0].outputs[0].value)} BTC = reward ${btc(REWARD)} + fees ${btc(cand.fees)}). The header is 80 bytes; only the nonce changes between guesses.`));
    };
    const drawExp = () => {
      const exp = 2 ** zbits, secs = exp / (App.rate || 1.5e6) * (slow ? 0 : 1);
      expEl.replaceChildren(`Need ≥ ${zbits} leading zero bits: a random hash qualifies with probability 1 in 2`, h('sup', {}, zbits), ` = 1 in ${num(exp)}. `,
        slow ? 'Slow motion shows every guess (8 per second).' : `At your browser's speed (≈${((App.rate || 1.5e6) / 1e6).toFixed(1)} million hashes/s) that takes about ${ago(secs * 1000)} on average, but it's pure luck: sometimes far longer.`);
    };
    const drawStrip = () => {
      const dpr = devicePixelRatio || 1, W = strip.clientWidth, H = strip.clientHeight; if (!W) return;
      strip.width = W * dpr; strip.height = H * dpr;
      const ctx = strip.getContext('2d'); ctx.scale(dpr, dpr);
      const col = { blue: cssColor('--blue'), green: cssColor('--green'), orange: cssColor('--orange'), ink: cssColor('--orange-ink') }, top = Math.max(zbits + 4, 12), n = 120, bw = W / n;
      ctx.clearRect(0, 0, W, H);
      samples.slice(-n).forEach((zb, i) => { const bh = zb / top * (H - 18); ctx.fillStyle = zb >= zbits ? col.green : col.blue; ctx.fillRect(i * bw + 1, H - bh, Math.max(1, bw - 2), bh); });
      const ty = H - zbits / top * (H - 18);
      ctx.strokeStyle = col.orange; ctx.setLineDash([5, 4]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, ty); ctx.lineTo(W, ty); ctx.stroke();
      ctx.fillStyle = col.ink; ctx.font = '12px Inter, sans-serif'; ctx.fillText(`target: ${zbits} zero bits`, 6, ty - 6);
    };
    const stats = (s, ms) => statsEl.replaceChildren(
      h('div', { class: 'stat' }, h('b', {}, num(s.tries)), h('span', {}, 'hashes tried')),
      h('div', { class: 'stat' }, h('b', {}, ms > 50 ? (s.tries / ms / 1000).toFixed(2) + ' M/s' : '…'), h('span', {}, 'speed')),
      h('div', { class: 'stat' }, h('b', {}, ago(ms)), h('span', {}, 'time')),
      h('div', { class: 'stat' }, h('b', {}, s.best < 0 ? '–' : s.best), h('span', {}, 'best so far (zero bits)')));
    async function start() {
      cand = candidateBlock(Ledger.W[minerId], zbits); drawAnatomy();
      running = true; stopFlag = false; go.textContent = 'Stop'; resultEl.replaceChildren(); samples.length = 0;
      const r = await mine(cand, {
        slow: slow ? 8 : 0, stop: () => stopFlag || !alive(gen),
        onTick: s => {
          if (!alive(gen) || !s.last) return;
          samples.push(s.last.zb);
          nonceEl.textContent = num(s.last.nonce); showHash(hexOf(s.last.words), s.last.zb); stats(s, s.ms); drawStrip();
        },
      });
      running = false; go.textContent = 'Start mining';
      if (!alive(gen) || !r.found) return;
      cand.nonce = r.nonce; drawAnatomy();
      const hx = hashHex(blockHashBytes(cand));
      addBlock(cand);
      resultEl.replaceChildren(h('div', { class: 'found' },
        h('b', {}, `Block #${cand.height} found after ${num(r.tries)} guesses (${ago(r.ms)}).`), ' Hash ', hashChip(hx, { full: true }),
        h('p', { style: { margin: '6px 0 0' } }, `It is now part of the sandbox chain. ${Ledger.W[minerId].name} earned ${btc(cand.txs[0].outputs[0].value)} BTC, and ${cand.txs.length - 1} waiting payment${cand.txs.length === 2 ? ' is' : 's are'} confirmed. `,
          link('chain', 'See it in the chain →'))));
      cand = candidateBlock(Ledger.W[minerId], zbits); drawAnatomy();
    }
    const zS = slider({ min: 8, max: 28, value: zbits, id: 'mine-bits', oninput: v => { zbits = v; zLbl.textContent = v + ' bits'; drawExp(); if (!running) { cand = candidateBlock(Ledger.W[minerId], zbits); drawAnatomy(); } drawStrip(); } });
    const zLbl = h('b', { class: 'mono' }, zbits + ' bits');
    stage.append(
      card('The block header being mined', anat),
      h('div', { class: 'miner' },
        card(null, h('span', { class: 'label' }, 'Current nonce'), nonceEl, h('span', { class: 'label', style: { marginTop: '10px' } }, 'Double SHA-256 of the header (as Bitcoin displays it)'), hashEl,
          h('span', { class: 'label', style: { marginTop: '10px' } }, 'Leading zero bits of recent guesses'), strip, statsEl),
        card('Controls',
          field('Difficulty', h('div', { class: 'row' }, h('div', { style: { flex: '1 1 140px' } }, zS), zLbl)), expEl,
          h('div', { class: 'row', style: { margin: '10px 0' } }, seg([[false, 'Full speed'], [true, 'Slow motion']], slow, v => { slow = v; drawExp(); })),
          field('Reward goes to', seg(people.map(p => [p, Ledger.W[p].name]), minerId, v => { minerId = v; if (!running) { cand = candidateBlock(Ledger.W[minerId], zbits); drawAnatomy(); } })),
          h('div', { class: 'row', style: { marginTop: '14px' } }, go))),
      resultEl,
      genesisCard());
    drawAnatomy(); drawExp(); { const hb = blockHashBytes(cand); showHash(hashHex(hb), zeroBits(hb)); } stats({ tries: 0, best: -1 }, 0);
    requestAnimationFrame(drawStrip);
  },
  explain: `
    <h2>A lottery you enter by hashing</h2>
    <p>A block is valid only if the double SHA-256 of its 80-byte header, read as a number, is below a <b>target</b>. Because hashes are unpredictable, miners just try nonce 0, 1, 2, … and hash each time. Fewer zero bits allowed? Fewer guesses needed.</p>
    <h3>Why it works</h3>
    <ul><li><b>Costly to make, cheap to check:</b> finding the nonce took you a million guesses; checking it takes one hash.</li>
    <li><b>Can't be reused:</b> the header includes the previous block's hash and the Merkle root, so the work is tied to exactly this history and these payments.</li>
    <li><b>Fair:</b> your chance of winning is proportional to your share of all hashing power.</li></ul>
    <h3>The prize</h3>
    <p>The first transaction in each block (the <b>coinbase</b>) pays the miner the block reward plus all fees. That's how new bitcoins are created.</p>
    <div class="real"><b>Real scale:</b> your browser does ~2 million hashes a second. In 2025 the Bitcoin network did roughly 10<sup>21</sup> per second, on specialised chips (ASICs), and a block needed about 78 leading zero bits.</div>`,
});

function genesisCard() {
  const G = GENESIS.header;
  let nonce = G.nonce;
  const out = h('div');
  const cbBytes = fromHex(GENESIS.coinbaseHex), i0 = GENESIS.coinbaseHex.indexOf('5468652054696d6573') / 2;
  const msg = new TextDecoder().decode(cbBytes.slice(i0, i0 + 69));
  const draw = () => {
    const hb = sha256d(headerBytes({ ...G, nonce })), hx = hashHex(hb), ok = hashValue(hb) <= bitsToTarget(G.bits);
    out.replaceChildren(
      h('div', { class: 'row' }, btn('nonce − 1', () => { nonce = (nonce - 1) >>> 0; draw(); }, 'small'), btn('Real nonce', () => { nonce = G.nonce; draw(); }, 'small'), btn('nonce + 1', () => { nonce = (nonce + 1) >>> 0; draw(); }, 'small'),
        h('span', { class: 'mono' }, 'nonce = ' + num(nonce))),
      h('div', { style: { marginTop: '10px' } }, h('span', { class: 'label' }, 'Double SHA-256 computed right now in your browser'), hexGroups(hx, 'hash')),
      h('p', {}, ok ? h('span', { class: 'pill ok' }, '✓ below the target: a valid block') : h('span', { class: 'pill bad' }, '✗ above the target: not a valid block'), ' ',
        hx === GENESIS.hash ? h('span', { class: 'pill ok' }, '✓ identical to the famous block 0 hash') : h('span', { class: 'note' }, 'One nonce away and the hash is random again.')));
  };
  draw();
  return card('Check the real thing: Bitcoin\'s first block, mined 3 January 2009',
    h('div', { class: 'grid2' },
      kv([['version', '1'], ['previous hash', h('code', {}, '0000…0000 (there was no earlier block)')], ['Merkle root', h('code', {}, hashHex(G.merkle).slice(0, 24) + '…')],
        ['time', fmtTime(G.time)], ['target (bits)', h('code', {}, '1d00ffff')], ['real nonce', num(G.nonce)]]),
      h('div', {}, h('span', { class: 'label' }, 'Text hidden in its coinbase transaction'), h('blockquote', { style: { margin: '0 0 8px', fontFamily: 'var(--serif)', fontSize: '18px', lineHeight: 1.3 } }, '“' + msg + '”'),
        h('p', { class: 'note', style: { marginTop: 0 } }, 'A newspaper headline from that day, proving the block wasn\'t mined earlier. Its only transaction\'s hash ', hashChip(hashHex(sha256d(cbBytes))), ' is the Merkle root, as it should be with one transaction.'))),
    out);
}

/* ================================================================== 8 · the chain */
step({
  id: 'chain', group: 'The ledger', name: 'The chain', needsChain: true,
  title: 'Each block carries the hash of the one before: change one, break them all',
  lede: 'Edit an amount in an old block and watch the damage spread. Re-mining can repair the hashes, but not the signatures, and never faster than the whole network.',
  render(stage) {
    const gen = App.gen;
    const row = h('div', { class: 'chainrow' }), info = h('div'), bar = h('div', { class: 'row' });
    let busy = false, spent = 0;
    const draw = () => {
      const v = validateChain();
      row.replaceChildren(...Ledger.chain.map((b, i) => {
        const r = v.blocks[i], prevHex = hashHex(b.prev);
        const blk = h('div', { class: 'blk ' + (r.ok ? 'ok' : 'bad') + (i && !r.linkOk ? ' brokenlink' : '') },
          h('h4', {}, `Block #${i}`, h('span', { class: 'pill ' + (r.ok ? 'ok' : 'bad') }, r.ok ? 'valid' : 'invalid')),
          h('div', {}, h('span', { class: 'label' }, 'previous block\'s hash'), i ? hashChip(prevHex) : h('code', {}, '0000…0000')),
          ...b.txs.map((tx, k) => {
            const tr = r.txs[k], o = tx.outputs[0];
            const input = h('input', { type: 'number', step: '0.01', value: o.value / COIN, 'aria-label': `Amount in block ${i} transaction ${k + 1}`,
              onchange: e => { const s = toSats(e.target.value); if (!(s > 0)) { e.target.value = o.value / COIN; return; } markTampered(); o.value = s; draw(); } });
            return h('div', { class: 'tx' + (tr.ok ? '' : ' badtx') }, h('span', { class: 'who' }, tx.coinbase != null ? `New coins → ${Ledger.nameOf(o.address)}` : `${tx.from} → ${Ledger.nameOf(o.address)}`), input, h('span', {}, 'BTC'), tr.ok ? '' : h('small', {}, REASON[tr.checks.find(c => c.ok === false).id]));
          }),
          h('div', {}, h('span', { class: 'label' }, 'Merkle root'), hashChip(hashHex(header(b).merkle))),
          h('div', {}, h('span', { class: 'label' }, 'nonce'), h('code', {}, num(b.nonce))),
          h('div', {}, h('span', { class: 'label' }, 'this block\'s hash'), hashChip(r.hash)),
          h('div', { class: 'flags' },
            h('span', { class: 'pill ' + (r.powOk ? 'ok' : 'bad') }, r.powOk ? `✓ ${r.zb} zero bits` : `✗ ${r.zb} zero bits, needs ${b.zbits}`),
            i ? h('span', { class: 'pill ' + (r.linkOk ? 'ok' : 'bad') }, r.linkOk ? '✓ link' : '✗ link') : null,
            h('span', { class: 'pill ' + (r.txOk ? 'ok' : 'bad') }, r.txOk ? '✓ transactions' : '✗ transactions')),
          !r.powOk || !r.linkOk ? btn('Re-mine this block', e => remine(i, e.currentTarget), 'small orange') : null);
        return blk;
      }));
      const bad = v.blocks.findIndex(x => !x.ok);
      info.replaceChildren(bad < 0
        ? h('p', { class: 'note', style: { margin: 0 } }, `All ${Ledger.chain.length} blocks are valid. Matching colour swatches show each block pointing at its parent's hash. Try changing an amount in block #1.`)
        : h('p', { style: { margin: 0 } }, h('b', { style: { color: 'var(--red)' } }, `Block #${bad} and every block after it are now rejected by every node. `),
          v.blocks.some(x => !x.txOk) ? 'The edited payment no longer matches its signature, and only the sender\'s private key could fix that. ' : '',
          spent ? `You've spent ${num(spent)} hashes re-mining. ` : '', 'Meanwhile the honest network keeps extending the real chain, which nodes prefer because it has the most work.'));
      bar.replaceChildren(...[Ledger.tampered ? btn('Restore the original chain', () => { restoreChain(); spent = 0; draw(); }, 'primary') : null,
        btn('Mine a new block on top', async e => { if (busy) return; busy = true; const b = candidateBlock(Ledger.W.dave); e.currentTarget.textContent = 'Mining…'; await mine(b, { stop: () => !alive(gen) }); busy = false; if (!alive(gen)) return; addBlock(b); draw(); requestAnimationFrame(() => row.scrollTo({ left: row.scrollWidth, behavior: reduced ? 'auto' : 'smooth' })); }, 'small')].filter(Boolean));
    };
    async function remine(i, el) {
      if (busy) return; busy = true;
      const b = Ledger.chain[i];
      if (i) b.prev = validateChain().blocks[i - 1].hashBytes;
      b.nonce = 0; markTampered();
      const r = await mine(b, { stop: () => !alive(gen), onTick: s => { if (alive(gen)) el.textContent = `Mining… ${num(s.tries)}`; } });
      busy = false; spent += r.tries;
      if (alive(gen)) draw();
    }
    stage.append(h('div', { class: 'row', style: { justifyContent: 'space-between' } }, bar), card(null, row, info));
    draw();
    requestAnimationFrame(() => row.scrollTo({ left: 0 }));
  },
  explain: `
    <h2>Why the past is safe</h2>
    <p>Each block header contains the hash of the previous block. That makes the blocks a chain: block #3 commits to #2, which commits to #1, and so on back to the very first block.</p>
    <h3>What happens when you edit an old payment</h3>
    <ol><li>The transaction's hash changes, so the <b>Merkle root</b> changes.</li>
    <li>The header changes, so the block's <b>hash</b> changes and almost certainly no longer meets the target.</li>
    <li>The next block still points at the <b>old</b> hash, so its link breaks, and so on down the chain.</li>
    <li>The edited payment's <b>signature</b> no longer matches, and no amount of mining can fix that.</li></ol>
    <h3>Try this</h3>
    <p>Change an amount in block #1, re-mine it, then re-mine every later block. Count the hashes. Then think of doing it against ~10<sup>23</sup> hashes per block while the rest of the world keeps adding blocks.</p>
    <div class="real"><b>The real chain</b> has over 900,000 blocks. Changing a payment from a week ago would mean redoing about 1,000 blocks' worth of the world's mining.</div>`,
});

/* ================================================================== 9 · network */
step({
  id: 'network', group: 'The network', name: 'Forks and consensus',
  title: 'When two miners win at once, the chain forks, then heals',
  lede: 'Blocks take time to cross the network. Sometimes two valid blocks appear at the same height. Every node follows the chain with the most work, so one branch wins and the other is dropped.',
  render(stage) {
    const pools = [{ name: 'Pool A', share: 0.42, color: '#f7931a' }, { name: 'Pool B', share: 0.33, color: '#2350d8' }, { name: 'Pool C', share: 0.25, color: '#0d7d3c' }];
    let delay = 30, speed = 60, running = !reduced;
    const sim = { t: 0, blocks: [{ id: 0, parent: -1, h: 0, pool: -1, t: 0 }], known: pools.map(() => new Map([[0, 0]])), next: 0, queue: [] };
    const drawNext = () => { sim.next = sim.t + -Math.log(1 - Math.random()) * 600; };
    drawNext();
    const tipOf = pi => { let best = null; for (const [id, at] of sim.known[pi]) { const b = sim.blocks[id]; if (!best || b.h > best.b.h || (b.h === best.b.h && at < best.at)) best = { b, at }; } return best.b; };
    const statsEl = h('div', { class: 'stats' }), tipsEl = h('div', { class: 'pools' });
    const fig = figure('', (svg, W, H) => drawTree(svg, W, H), 230);
    function advance(dt) {
      const end = sim.t + dt;
      for (;;) {
        const nq = sim.queue.length ? sim.queue.reduce((a, b) => (b.at < a.at ? b : a)) : null;
        const tNext = Math.min(sim.next, nq ? nq.at : Infinity);
        if (tNext > end) break;
        sim.t = tNext;
        if (nq && nq.at === tNext) { sim.queue.splice(sim.queue.indexOf(nq), 1); if (!sim.known[nq.pool].has(nq.id)) sim.known[nq.pool].set(nq.id, sim.t); continue; }
        let r = Math.random(), pi = 0; while (pi < pools.length - 1 && r > pools[pi].share) { r -= pools[pi].share; pi++; }
        const parent = tipOf(pi), b = { id: sim.blocks.length, parent: parent.id, h: parent.h + 1, pool: pi, t: sim.t };
        sim.blocks.push(b); sim.known[pi].set(b.id, sim.t);
        pools.forEach((_, j) => { if (j !== pi) sim.queue.push({ pool: j, id: b.id, at: sim.t + delay * (0.5 + Math.random()) }); });
        drawNext();
      }
      sim.t = end;
    }
    function mainChain() {
      let best = sim.blocks[0];
      for (const b of sim.blocks) if (b.h > best.h || (b.h === best.h && b.t < best.t)) best = b;
      const set = new Set(); for (let b = best; b; b = sim.blocks[b.parent]) set.add(b.id);
      return { set, tip: best };
    }
    function drawTree(svg, W, H) {
      svg.replaceChildren();
      const { set, tip } = mainChain(), cols = Math.max(6, Math.floor((W - 40) / 74)), h0 = Math.max(0, tip.h - cols + 1);
      const lanes = new Map(); let maxLane = 0;
      const sorted = sim.blocks.filter(b => b.h >= h0 - 1).sort((a, b) => a.t - b.t);
      for (const b of sorted) {
        if (set.has(b.id)) { lanes.set(b.id, 0); continue; }
        const pl = lanes.get(b.parent);
        let lane = pl && pl > 0 && !sorted.some(o => o.parent === b.parent && o.id !== b.id && lanes.get(o.id) === pl && o.t < b.t) ? pl : 0;
        if (!lane) { lane = 1; while (sorted.some(o => lanes.get(o.id) === lane && o.h === b.h)) lane++; }
        lanes.set(b.id, lane); maxLane = Math.max(maxLane, lane);
      }
      const colW = (W - 40) / cols, laneH = Math.min(58, (H - 50) / (maxLane + 1)), bw = Math.min(58, colW - 16), bh = 34;
      const X = b => 20 + (b.h - h0) * colW + colW / 2, Y = b => 30 + lanes.get(b.id) * laneH + bh / 2;
      const add = (t, a) => svg.appendChild(svgEl(t, a));
      add('text', { x: 20, y: 18, 'font-size': 12, fill: 'var(--muted)' }).textContent = 'height →';
      for (const b of sorted) {
        if (b.h < h0 || b.parent < 0) continue;
        const p = sim.blocks[b.parent]; if (!lanes.has(p.id)) continue;
        const px = p.h < h0 ? 4 : X(p) + bw / 2;
        add('path', { d: `M${px},${Y(p)} C${(px + X(b) - bw / 2) / 2},${Y(p)} ${(px + X(b) - bw / 2) / 2},${Y(b)} ${X(b) - bw / 2},${Y(b)}`, fill: 'none', stroke: set.has(b.id) ? 'var(--ink)' : 'var(--muted)', 'stroke-width': set.has(b.id) ? 2 : 1.2, 'stroke-dasharray': set.has(b.id) ? null : '4 3' });
      }
      for (const b of sorted) {
        if (b.h < h0) continue;
        const main = set.has(b.id), stale = !main && b.h < tip.h;
        const g = add('g', { opacity: stale ? 0.45 : 1 });
        g.appendChild(svgEl('rect', { x: X(b) - bw / 2, y: Y(b) - bh / 2, width: bw, height: bh, rx: 6, fill: b.pool < 0 ? 'var(--panel2)' : pools[b.pool].color, stroke: main ? 'var(--ink)' : 'none', 'stroke-width': 1.5 }));
        const t = svgEl('text', { x: X(b), y: Y(b) + 4, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: b.pool < 0 ? 'var(--ink)' : '#fff', class: 'plain' });
        t.textContent = '#' + b.h; g.appendChild(t);
        if (stale) { const s = svgEl('text', { x: X(b), y: Y(b) + bh / 2 + 14, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }); s.textContent = 'stale'; g.appendChild(s); }
      }
    }
    function drawStats() {
      const { set, tip } = mainChain(), mined = sim.blocks.length - 1, stale = sim.blocks.filter(b => !set.has(b.id) && b.h < tip.h).length;
      statsEl.replaceChildren(
        h('div', { class: 'stat' }, h('b', {}, num(tip.h)), h('span', {}, 'chain height')),
        h('div', { class: 'stat' }, h('b', {}, num(mined)), h('span', {}, 'blocks mined')),
        h('div', { class: 'stat' }, h('b', {}, num(stale)), h('span', {}, 'stale (orphaned) blocks')),
        h('div', { class: 'stat' }, h('b', {}, mined ? (stale / mined * 100).toFixed(1) + '%' : '–'), h('span', {}, 'wasted work')));
      tipsEl.replaceChildren(...pools.map((p, i) => { const t = tipOf(i); return h('span', {}, h('i', { style: { background: p.color } }), `${p.name} (${Math.round(p.share * 100)}% of hashing) is mining on top of #${t.h}${set.has(t.id) ? '' : ' (a losing branch)'}`); }));
    }
    let lastMs = 0, acc = 0;
    frameLoop(ms => {
      const dt = Math.min(100, ms - lastMs); lastMs = ms;
      if (!running) return;
      advance(dt / 1000 * speed);
      acc += dt; if (acc > 120) { acc = 0; fig.redraw(); drawStats(); }
    });
    const runBtn = btn(running ? '❚❚ Pause' : '▶ Run', () => { running = !running; runBtn.textContent = running ? '❚❚ Pause' : '▶ Run'; }, 'primary');
    stage.append(
      card(null, h('div', { class: 'row', style: { marginBottom: '10px' } }, runBtn,
          field('Network delay (time for a block to reach other pools)', seg([[2, '2 s (realistic)'], [30, '30 s'], [120, '2 min'], [300, '5 min']], delay, v => { delay = v; })),
          field('Simulation speed', seg([[60, '1 min/s'], [300, '5 min/s']], speed, v => { speed = v; })),
          btn('Restart', () => { sim.t = 0; sim.blocks = [{ id: 0, parent: -1, h: 0, pool: -1, t: 0 }]; sim.known = pools.map(() => new Map([[0, 0]])); sim.queue = []; drawNext(); fig.redraw(); drawStats(); }, 'small')),
        fig, tipsEl),
      statsEl,
      card('The rule every node follows',
        h('p', { style: { margin: 0 } }, 'Accept only valid blocks, and treat the valid chain with the ', h('b', {}, 'most accumulated work'), ' as the truth (usually just “the longest”). When two branches tie, keep the one you saw first and switch as soon as the other gets longer. Payments in a stale block go back to the mempool and are usually included again in the next block.')));
    advance(600 * 10); fig.redraw(); drawStats();
  },
  explain: `
    <h2>Agreement without a leader</h2>
    <p>There's no central server deciding which block is next. Each pool mines on top of the best chain it knows. If two pools find blocks a few seconds apart, the network briefly splits.</p>
    <h3>How the split heals</h3>
    <p>The next block is built on one of the two branches, and that branch is now longer. Every node switches to it, and the other block becomes <b>stale</b>: its reward is lost and its payments return to the mempool.</p>
    <h3>Try this</h3>
    <p>Set the network delay to 2 minutes or 5 minutes. Forks become common and more work is wasted. This is one reason Bitcoin targets 10-minute blocks: much longer than the few seconds a block takes to spread.</p>
    <h3>Confirmations</h3>
    <p>A payment with 1 confirmation is in the newest block, which could still be orphaned. Each block on top makes reversing it exponentially harder. Many services wait for <b>6 confirmations</b> (about an hour). The next step shows the maths.</p>
    <div class="real"><b>Simulated:</b> unlike the other steps, this one doesn't hash. Blocks are found at random times with the real statistics (an exponential distribution averaging 10 minutes), so you can watch hours of network time in seconds.</div>`,
});

/* ================================================================== 10 · attack */
step({
  id: 'attack', group: 'The network', name: 'Double-spend attack',
  title: 'Rewriting a confirmed payment means outrunning everyone else',
  lede: 'An attacker pays a merchant, secretly mines a chain where the payment never happened, and releases it if it ever gets longer. The Bitcoin whitepaper calculated the odds of success.',
  render(stage) {
    let q = 0.1, z = 6;
    const wp = (q, z) => { const p = 1 - q, lam = z * q / p; let s = 1, po = Math.exp(-lam); for (let k = 0; k <= z; k++) { if (k) po *= lam / k; s -= po * (1 - (q / p) ** (z - k)); } return q >= 0.5 ? 1 : Math.max(0, s); };
    const resEl = h('div'), tableEl = h('div');
    const fig = figure('', (svg, W, H) => {
      svg.replaceChildren();
      const pad = { l: 56, r: 16, t: 14, b: 30 }, zs = Array.from({ length: 13 }, (_, i) => i), lo = -8;
      const X = i => pad.l + i / 12 * (W - pad.l - pad.r), Y = p => pad.t + (Math.max(lo, Math.log10(Math.max(p, 1e-12))) / lo) * (H - pad.t - pad.b);
      const add = (t, a) => svg.appendChild(svgEl(t, a));
      for (let e = 0; e >= lo; e -= 2) { add('line', { x1: pad.l, x2: W - pad.r, y1: Y(10 ** e), y2: Y(10 ** e), stroke: 'var(--line)' }); add('text', { x: pad.l - 6, y: Y(10 ** e) + 4, 'text-anchor': 'end', 'font-size': 12, fill: 'var(--muted)' }).textContent = e === 0 ? '100%' : e === -2 ? '1%' : `10${String(e).replace('-', '⁻').replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d])}`; }
      zs.forEach(i => { if (W > 520 || i % 2 === 0) add('text', { x: X(i), y: H - 12, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)' }).textContent = i; });
      [[0.1, 'var(--muted)'], [0.3, 'var(--muted)'], [q, 'var(--orange)']].forEach(([qq, col], k) => {
        let d = ''; zs.forEach(i => { d += (i ? 'L' : 'M') + X(i) + ',' + Y(wp(qq, i)); });
        add('path', { d, fill: 'none', stroke: col, 'stroke-width': k === 2 ? 3 : 1.4, 'stroke-dasharray': k === 2 ? null : '5 4' });
        if (k < 2 && Math.abs(qq - q) > 0.02) add('text', { x: X(12) - 4, y: Y(wp(qq, 12)) - 6, 'text-anchor': 'end', 'font-size': 12, fill: 'var(--muted)' }).textContent = `${qq * 100}%`;
      });
      add('circle', { cx: X(z), cy: Y(wp(q, z)), r: 6, fill: 'var(--orange)', stroke: 'var(--bg)', 'stroke-width': 2 });
    }, 300);
    const update = () => {
      const p = wp(q, z);
      resEl.replaceChildren(h('span', { class: 'label' }, `Attacker with ${(q * 100).toFixed(0)}% of all hashing, merchant waits ${z} confirmation${z === 1 ? '' : 's'}`),
        h('div', { class: 'result' }, q >= 0.5 ? '100%' : p < 1e-6 ? p.toExponential(1) : (p * 100).toPrecision(3) + '%'),
        h('p', { class: 'note' }, q >= 0.5 ? 'With half or more of all hashing power, the attacker eventually outpaces everyone: the “51% attack”. No number of confirmations helps.' : `chance of ever catching up. That's about 1 in ${num(Math.round(1 / Math.max(p, 1e-15)))}.`));
      tableEl.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Confirmations z'), h('th', { class: 'num' }, `P (q = ${q.toFixed(2)})`))),
        h('tbody', {}, ...[0, 1, 2, 3, 4, 5, 6, 8, 10].map(i => h('tr', { style: i === z ? { background: 'var(--orange-soft)' } : {} }, h('td', {}, i), h('td', { class: 'num mono' }, wp(q, i).toFixed(7)))))));
      fig.redraw();
    };
    const qS = slider({ min: 0.01, max: 0.5, step: 0.01, value: q, id: 'atk-q', oninput: v => { q = v; update(); } });
    const zS = slider({ min: 0, max: 12, value: z, id: 'atk-z', oninput: v => { z = v; update(); } });
    stage.append(
      h('div', { class: 'grid2' },
        card(null, field('Attacker\'s share of all hashing power (q)', qS), field('Confirmations the merchant waits for (z)', zS), resEl, tableEl,
          h('p', { class: 'note' }, 'Same formula as section 11 of the whitepaper. For q = 0.10 it prints 0.2045873, 0.0509779, 0.0131722 for z = 1, 2, 3, as here.')),
        card('Attacker\'s chance vs. confirmations z (log scale)', fig, h('p', { class: 'note' }, 'Horizontal axis: confirmations the merchant waits, 0 to 12. Orange: your q. Dashed: 10% and 30% attackers, the two cases tabulated in the whitepaper.'))),
      raceCard(() => q, () => z));
    update();
  },
  explain: `
    <h2>The double-spend</h2>
    <ol><li>The attacker pays a merchant; the payment gets into a block.</li>
    <li>In secret, the attacker mines an alternative chain where that coin goes back to themselves.</li>
    <li>The merchant waits for z confirmations, then ships the goods.</li>
    <li>If the secret chain ever becomes longer than the public one, the attacker publishes it. Nodes switch to it, and the payment vanishes.</li></ol>
    <h3>Why waiting works</h3>
    <p>Each block is a race the attacker wins with probability q. Falling behind by z blocks and catching up is like a gambler down z bets trying to break even against the house: the odds shrink <b>exponentially</b> with z, as long as q &lt; 50%.</p>
    <h3>Try this</h3>
    <p>Keep q at 10% and move z: each confirmation cuts the risk about 4×. Then push q to 50%.</p>
    <div class="real"><b>Note:</b> the whitepaper approximates the attacker's progress with a Poisson distribution. Exact calculations (Rosenfeld, 2012) give slightly higher numbers. The simulated races below use the exact block-by-block model.</div>`,
});

function raceCard(getQ, getZ) {
  const lanes = h('div', { class: 'race' }), msg = h('p', { class: 'note' }), mc = h('p', { class: 'note' });
  const runOne = async () => {
    const gen = App.gen, q = getQ(), z = getZ();
    let honest = 0, atk = 0, phase = 'wait', steps = 0, verdict = '';
    const draw = () => lanes.replaceChildren(
      h('div', { class: 'lane' }, h('span', {}, 'Public chain'), h('div', { class: 'blocks' }, ...Array.from({ length: honest }, (_, i) => h('i', { class: i === 0 ? 'tx' : '' })))),
      h('div', { class: 'lane atk' }, h('span', {}, 'Attacker'), h('div', { class: 'blocks' }, ...Array.from({ length: atk }, () => h('i')))));
    while (alive(gen) && steps < 400) {
      steps++;
      if (Math.random() < q) atk++; else honest++;
      if (phase === 'wait' && honest >= z) phase = 'race';
      draw();
      msg.textContent = phase === 'wait' ? `Merchant waiting: ${honest} of ${z} confirmations…` : `Goods shipped. Public chain ${honest}, attacker ${atk}.`;
      if (phase === 'race' && atk >= honest) { verdict = `Attacker caught up after ${steps} blocks: the payment is reversed.`; break; }
      if (phase === 'race' && honest - atk > 25) { verdict = 'Attacker fell 25 blocks behind and gave up. The payment is final.'; break; }
      await sleep(reduced ? 0 : 160);
    }
    if (alive(gen)) msg.textContent = verdict || 'Still racing after 400 blocks; stopping.';
  };
  const runMany = () => {
    const q = getQ(), z = getZ(), N = 20000; let wins = 0;
    for (let n = 0; n < N; n++) {
      let honest = 0, atk = 0;
      while (honest < z) { if (Math.random() < q) atk++; else honest++; }
      let deficit = honest - atk, guard = 0;
      while (deficit > 0 && deficit < 60 && guard++ < 5000) deficit += Math.random() < q ? -1 : 1;
      if (deficit <= 0) wins++;
    }
    mc.replaceChildren(`${num(N)} simulated attacks with q = ${q.toFixed(2)}, z = ${z}: the attacker won `, h('b', {}, num(wins)), ` (${(wins / N * 100).toFixed(2)}%).`);
  };
  return card('Watch a race', h('div', { class: 'row', style: { marginBottom: '10px' } }, btn('Run one race', runOne, 'primary'), btn('Simulate 20,000 attacks', runMany, 'small')), lanes, msg, mc);
}

/* ================================================================== 11 · supply */
step({
  id: 'supply', group: 'The network', name: 'Supply and difficulty',
  title: 'Never more than 21 million: the reward halves every 210,000 blocks',
  lede: 'The coinbase reward started at 50 BTC and halves about every four years. Separately, every 2,016 blocks the difficulty retargets so blocks keep arriving about every 10 minutes.',
  render(stage) {
    const eras = []; let total = 0, reward = 50 * COIN;
    for (let e = 0; reward > 0; e++) { total += reward * 210000; eras.push({ e, start: e * 210000, reward, total }); reward = Math.floor(reward / 2); }
    const H0 = 840000, T0 = Date.UTC(2024, 3, 20) / 1000, est = Math.round(H0 + (Date.now() / 1000 - T0) / 600);
    const supplyAt = h => { let s = 0; for (const er of eras) { const n = Math.max(0, Math.min(210000, h - er.start)); s += n * er.reward; } return s; };
    const yearOf = h => 2009 + h * 10 / 60 / 24 / 365.25;
    const real = [[210000, '28 Nov 2012'], [420000, '9 Jul 2016'], [630000, '11 May 2020'], [840000, '20 Apr 2024']];
    const fig = figure('', (svg, W, H) => {
      svg.replaceChildren();
      const pad = { l: 52, r: 18, t: 18, b: 34 }, maxH = 210000 * 12, X = h => pad.l + h / maxH * (W - pad.l - pad.r), Y = s => H - pad.b - s / (21e6 * COIN) * (H - pad.t - pad.b);
      const add = (t, a) => svg.appendChild(svgEl(t, a));
      [0, 5, 10, 15, 20].forEach(m => { add('line', { x1: pad.l, x2: W - pad.r, y1: Y(m * 1e6 * COIN), y2: Y(m * 1e6 * COIN), stroke: 'var(--line)' }); add('text', { x: pad.l - 6, y: Y(m * 1e6 * COIN) + 4, 'text-anchor': 'end', 'font-size': 12, fill: 'var(--muted)' }).textContent = m + 'M'; });
      add('line', { x1: pad.l, x2: W - pad.r, y1: Y(21e6 * COIN), y2: Y(21e6 * COIN), stroke: 'var(--orange)', 'stroke-dasharray': '5 4' });
      add('text', { x: W - pad.r, y: Y(21e6 * COIN) - 6, 'text-anchor': 'end', 'font-size': 12, fill: 'var(--orange-ink)' }).textContent = '21 million cap';
      let d = `M${X(0)},${Y(0)}`; for (let h = 0; h <= maxH; h += 10500) d += `L${X(h).toFixed(1)},${Y(supplyAt(h)).toFixed(1)}`;
      add('path', { d: d + `L${X(maxH)},${Y(0)}Z`, fill: 'var(--orange-soft)' });
      add('path', { d, fill: 'none', stroke: 'var(--orange)', 'stroke-width': 3 });
      for (let e = 0; e <= 12; e += W > 600 ? 1 : 2) add('text', { x: X(e * 210000), y: H - 12, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--muted)' }).textContent = Math.round(yearOf(e * 210000));
      add('line', { x1: X(est), x2: X(est), y1: pad.t, y2: H - pad.b, stroke: 'var(--ink)', 'stroke-width': 1.5 });
      add('circle', { cx: X(est), cy: Y(supplyAt(est)), r: 6, fill: 'var(--ink)' });
      add('text', { x: X(est) + 9, y: Y(supplyAt(est)) + 18, 'font-size': 13, 'font-weight': 600 }).textContent = `today ≈ ${(supplyAt(est) / COIN / 1e6).toFixed(2)}M BTC`;
    }, 300);
    let days = 14;
    const adjEl = h('div');
    const drawAdj = () => {
      const raw = 14 / days, f = clamp(raw, 0.25, 4);
      adjEl.replaceChildren(h('div', { class: 'result' }, `× ${f.toFixed(2)}`),
        h('p', { class: 'note' }, `new difficulty = old × (2 weeks ÷ ${days} days)${raw !== f ? ', capped at ×4 / ÷4 per adjustment' : ''}. `,
          days < 14 ? 'Blocks came too fast (more miners joined), so the puzzle gets harder.' : days > 14 ? 'Blocks came too slowly (miners left), so the puzzle gets easier.' : 'Right on schedule: no change.'));
    };
    const dS = slider({ min: 3, max: 60, step: 0.5, value: days, id: 'adj-days', oninput: v => { days = v; dLbl.textContent = v + ' days'; drawAdj(); } });
    const dLbl = h('b', { class: 'mono' }, days + ' days');
    stage.append(
      card('Bitcoins in existence by year (computed from the reward schedule)', fig,
        h('p', { class: 'note' }, `The exact final total is ${btc(total)} BTC, slightly under 21 million because rewards are rounded down to whole satoshis. The last satoshi of reward is due around the year 2140. “Today” is estimated from block 840,000 (20 April 2024) at 10 minutes per block: about block ${num(est)}.`)),
      h('div', { class: 'grid2' },
        card('The halvings so far',
          h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'From block'), h('th', {}, 'Date'), h('th', { class: 'num' }, 'Reward (BTC)'))),
            h('tbody', {}, h('tr', {}, h('td', {}, '0'), h('td', {}, '3 Jan 2009'), h('td', { class: 'num' }, '50')),
              ...real.map(([b, dt], i) => h('tr', {}, h('td', {}, num(b)), h('td', {}, dt), h('td', { class: 'num' }, btc(eras[i + 1].reward)))),
              h('tr', {}, h('td', {}, num(1050000)), h('td', {}, 'about 2028'), h('td', { class: 'num' }, btc(eras[5].reward))))))),
        card('Difficulty adjustment',
          field('The last 2,016 blocks took', h('div', { class: 'row' }, h('div', { style: { flex: '1 1 140px' } }, dS), dLbl)), adjEl)),
      card('The whole system in one paragraph',
        h('p', { style: { margin: 0 } }, 'Coins are outputs locked to ', link('keys', 'addresses'), ' and unlocked by ', link('signatures', 'signatures'), '. Signed ', link('transactions', 'transactions'), ' are gathered into blocks, summarised by a ', link('merkle', 'Merkle root'), ', and sealed by ', link('mining', 'proof of work'), '. Each block commits to the previous one, forming ', link('chain', 'a chain'), ' that every node checks for itself. Nodes follow the chain with the most work, which ', link('network', 'heals forks'), ' and makes ', link('attack', 'rewriting history'), ' exponentially expensive. Nothing is encrypted; everything is verifiable.')));
    drawAdj();
  },
  explain: `
    <h2>Where new bitcoins come from</h2>
    <p>Only one way: the coinbase transaction in each block. Its maximum size is fixed by the rules, so every node can check it. A miner who claims too much makes the block invalid (try it in <a href="#chain">the chain step</a>: edit a "New coins" amount).</p>
    <h3>Halvings</h3>
    <p>Every 210,000 blocks (about four years) the subsidy halves: 50 → 25 → 12.5 → 6.25 → 3.125 BTC. Over time miners will rely more on fees.</p>
    <h3>Difficulty</h3>
    <p>If more people mine, blocks would come faster. So every 2,016 blocks (about two weeks) each node recalculates the target from the timestamps, aiming for 10 minutes per block. It's the same "number of zero bits" idea as the slider in the mining step, but with fine-grained steps.</p>
    <div class="real"><b>Source:</b> the schedule above is computed from the consensus rule <code>reward = 50 BTC &gt;&gt; (height ÷ 210,000)</code>, in satoshis, as in Bitcoin Core.</div>`,
});
