/* A small working Bitcoin ledger that lives in this page: real keys, real signatures,
   real double-SHA-256 proof-of-work. Simplified on purpose in one way: transactions are
   written as JSON text instead of Bitcoin's binary format with scripts. The checks are the same. */
'use strict';

const COIN = 100_000_000;                 // 1 BTC = 100,000,000 satoshis
const REWARD = 312_500_000;               // 3.125 BTC, the real block subsidy since April 2024
const btc = sats => (sats / COIN).toLocaleString('en-US', { maximumFractionDigits: 8 });
const toSats = v => Math.round(parseFloat(v) * COIN);

const PEOPLE = [
  { id: 'alice', name: 'Alice', color: '#d9480f' },
  { id: 'bob', name: 'Bob', color: '#1c7ed6' },
  { id: 'carol', name: 'Carol', color: '#2b8a3e' },
  { id: 'dave', name: 'Dave', color: '#7048e8', miner: true },
  { id: 'mallory', name: 'Mallory', color: '#495057', thief: true },
];

function makeWallet(p) {
  const d = randomScalar(), P = ecMul(d), pub = pubCompressed(P), a = p2pkh(pub);
  return { ...p, d, P, pub, pubHex: toHex(pub), pkh: a.pkh, pkhHex: toHex(a.pkh), address: a.address };
}

/* ------------------------------------------------------------------ transactions */
// What gets signed: which coins are spent and where the money goes (not the signatures themselves).
const sighash = tx => sha256d(utf8(JSON.stringify({ inputs: tx.inputs.map(i => ({ txid: i.txid, vout: i.vout })), outputs: tx.outputs })));
const serialize = tx => JSON.stringify({
  ...(tx.coinbase != null ? { coinbase: tx.coinbase } : {}),
  inputs: tx.inputs.map(i => ({ txid: i.txid, vout: i.vout, pub: i.pub, sig: i.sig && { r: bigHex(i.sig.r), s: bigHex(i.sig.s) } })),
  outputs: tx.outputs,
});
const txHashBytes = tx => sha256d(utf8(serialize(tx)));
const txid = tx => hashHex(txHashBytes(tx));

function signTx(tx, wallet) {
  const z = sighash(tx);
  for (const i of tx.inputs) { const s = ecdsaSign(wallet.d, z); i.pub = wallet.pubHex; i.sig = { r: s.r, s: s.s }; }
  return tx;
}

/* ------------------------------------------------------------------ the ledger */
const Ledger = {
  W: {}, chain: [], mempool: [], bits: 20, tampered: false, snapshot: null, listeners: new Set(),
  ready: null,
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit() { this.listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); },
  who(address) { return Object.values(this.W).find(w => w.address === address); },
  nameOf(address) { return this.who(address)?.name ?? address.slice(0, 8) + '…'; },
};

function header(block) {
  return { version: block.version, prev: block.prev, merkle: merkleRoot(block.txs.map(txHashBytes)), time: block.time,
           bits: targetToBits(2n ** BigInt(256 - block.zbits)), nonce: block.nonce };
}
const blockHashBytes = b => sha256d(headerBytes(header(b)));

/** Every check a node runs on a transaction, given the set of unspent coins. */
function checkTx(tx, utxo, { coinbaseMax = 0 } = {}) {
  const checks = [];
  const outSum = tx.outputs.reduce((s, o) => s + o.value, 0);
  const amountsOk = tx.outputs.every(o => Number.isInteger(o.value) && o.value > 0 && addressValid(o.address));
  if (tx.coinbase != null) {
    checks.push({ id: 'amounts', ok: amountsOk, label: 'Amounts are positive and addresses are well-formed' });
    checks.push({ id: 'reward', ok: outSum <= coinbaseMax, label: `New coins ≤ block reward + fees (${btc(coinbaseMax)} BTC)`, detail: `claims ${btc(outSum)} BTC` });
    return { ok: checks.every(c => c.ok), checks, fee: 0, inSum: 0, outSum };
  }
  const z = sighash(tx), seen = new Set();
  let inSum = 0, exist = true, keyOk = true, sigOk = true, dup = false;
  for (const i of tx.inputs) {
    const key = i.txid + ':' + i.vout, coin = utxo.get(key);
    if (seen.has(key)) dup = true; seen.add(key);
    if (!coin) { exist = false; continue; }
    inSum += coin.value;
    const pubPoint = i.pub ? pointOf(i.pub) : null;
    if (!pubPoint || toHex(hash160(fromHex(i.pub))) !== coin.pkhHex) keyOk = false;
    if (!pubPoint || !i.sig || !verifyCached(pubPoint, i.pub, z, i.sig)) sigOk = false;
  }
  checks.push({ id: 'exists', ok: exist && !dup && tx.inputs.length > 0, label: 'Every coin it spends exists and is still unspent' });
  const dep = v => exist ? v : null;          // can't be checked without the coin
  checks.push({ id: 'owner', ok: dep(keyOk), label: 'The public key matches the address that owns each coin' });
  checks.push({ id: 'sig', ok: dep(sigOk), label: 'The signature is valid for exactly this transaction' });
  checks.push({ id: 'amounts', ok: amountsOk, label: 'Amounts are positive and addresses are well-formed' });
  checks.push({ id: 'sum', ok: dep(outSum <= inSum), label: 'It spends no more than its inputs hold', detail: exist ? `in ${btc(inSum)} · out ${btc(outSum)}` : null });
  return { ok: checks.every(c => c.ok === true), checks, fee: inSum - outSum, inSum, outSum, exist };
}

/** Recover a full public-key point from its 33-byte compressed form (y² = x³ + 7, pick the right root). */
function decompress(b) {
  if (b.length !== 33 || (b[0] !== 2 && b[0] !== 3)) throw new Error('bad key');
  const x = bytesToBig(b.slice(1)), p = EC.p;
  if (x >= p) throw new Error('bad key');
  const y2 = mod(x ** 3n + 7n), y0 = modPow(y2, (p + 1n) / 4n, p);
  if (mod(y0 * y0) !== y2) throw new Error('not on curve');
  const y = (y0 & 1n) === BigInt(b[0] & 1) ? y0 : p - y0;
  return { x, y };
}
// Signature checks are the slow part (two curve multiplications), so remember results.
const _points = new Map(), _verified = new Map();
function pointOf(pubHex) {
  if (!_points.has(pubHex)) { let P = null; try { P = decompress(fromHex(pubHex)); } catch { P = null; } _points.set(pubHex, P); }
  return _points.get(pubHex);
}
function verifyCached(P, pubHex, z, sig) {
  const key = pubHex + toHex(z) + sig.r.toString(16) + ':' + sig.s.toString(16);
  if (!_verified.has(key)) _verified.set(key, ecdsaVerify(P, z, sig.r, sig.s).valid);
  return _verified.get(key);
}
function modPow(b, e, m) { let r = 1n; b = mod(b, m); while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; } return r; }

function applyTx(tx, utxo) {
  for (const i of tx.inputs) utxo.delete(i.txid + ':' + i.vout);
  const id = txid(tx);
  tx.outputs.forEach((o, k) => {
    const w = Ledger.who(o.address);
    utxo.set(id + ':' + k, { txid: id, vout: k, value: o.value, address: o.address, pkhHex: w ? w.pkhHex : toHex(base58Decode(o.address).slice(1, 21)) });
  });
}

/** Replays the whole chain like a fresh node would, and reports what is valid. */
function validateChain(chain = Ledger.chain) {
  const utxo = new Map(), out = [];
  let prevHash = new Uint8Array(32);
  chain.forEach((b, i) => {
    const hb = blockHashBytes(b), zb = zeroBits(hb);
    const linkOk = toHex(b.prev) === toHex(prevHash);
    let fees = 0, sigOk = true;
    const txs = [];
    for (const tx of b.txs.slice(1)) {
      const r = checkTx(tx, utxo); txs.push(r);
      if (!r.ok) sigOk = false;
      if (r.exist && r.fee > 0) fees += r.fee;
      if (r.checks.find(c => c.id === 'exists').ok) applyTx(tx, utxo);
    }
    // A block whose payments are already invalid is rejected anyway; judge its coinbase by the fees it was mined with.
    const cb = checkTx(b.txs[0], utxo, { coinbaseMax: REWARD + (sigOk ? fees : (b.fees ?? fees)) });
    applyTx(b.txs[0], utxo);
    out.push({ hash: hashHex(hb), hashBytes: hb, zb, powOk: zb >= b.zbits, linkOk, txOk: sigOk && cb.ok, txs: [cb, ...txs], fees,
               ok: zb >= b.zbits && linkOk && sigOk && cb.ok && (i === 0 || out[i - 1].ok) });
    prevHash = hb;
  });
  return { blocks: out, utxo };
}

/** The coins a new transaction may spend: confirmed coins minus those already used by the mempool, plus mempool change. */
function spendable() {
  const { utxo } = validateChain();
  for (const tx of Ledger.mempool) applyTx(tx, utxo);
  return utxo;
}
function balances() {
  const conf = validateChain().utxo, pend = spendable(), b = {};
  for (const w of Object.values(Ledger.W)) b[w.id] = { confirmed: 0, pending: 0, coins: [] };
  for (const c of conf.values()) { const w = Ledger.who(c.address); if (w) { b[w.id].confirmed += c.value; b[w.id].coins.push({ ...c, state: pend.has(c.txid + ':' + c.vout) ? 'ok' : 'spending' }); } }
  for (const [k, c] of pend) if (!conf.has(k)) { const w = Ledger.who(c.address); if (w) { b[w.id].pending += c.value; b[w.id].coins.push({ ...c, state: 'incoming' }); } }
  return b;
}

/** Picks coins (largest first), pays the recipient, returns change, signs. */
function buildPayment(from, toAddress, amount, fee) {
  const confirmed = validateChain().utxo, key = c => c.txid + ':' + c.vout;
  const coins = [...spendable().values()].filter(c => c.address === from.address)
    .sort((a, b) => (confirmed.has(key(b)) - confirmed.has(key(a))) || b.value - a.value);   // confirmed coins first, then largest
  const inputs = [], need = amount + fee; let sum = 0;
  for (const c of coins) { if (sum >= need) break; inputs.push({ txid: c.txid, vout: c.vout }); sum += c.value; }
  if (sum < need) return { error: `${from.name} only has ${btc(sum)} BTC to spend.` };
  const outputs = [{ value: amount, address: toAddress }];
  if (sum - need > 0) outputs.push({ value: sum - need, address: from.address });
  const tx = signTx({ inputs, outputs }, from); tx.from = from.name;
  return { tx };
}
const describeTx = tx => {
  if (tx.coinbase != null) return `New coins → ${tx.outputs.map(o => Ledger.nameOf(o.address)).join(', ')}`;
  const payTo = tx.outputs.filter(o => !tx.inputs.length || Ledger.nameOf(o.address) !== tx.from);
  return `${tx.from ?? '?'} → ${payTo.map(o => `${Ledger.nameOf(o.address)} ${btc(o.value)}`).join(', ')}`;
};

function candidateBlock(miner, zbits = Ledger.bits) {
  const tipInfo = validateChain();
  const tip = tipInfo.blocks[tipInfo.blocks.length - 1];
  let fees = 0;
  const utxo = tipInfo.utxo, txs = [];
  for (const tx of Ledger.mempool) { const r = checkTx(tx, utxo); if (r.ok) { fees += r.fee; applyTx(tx, utxo); txs.push(tx); } }
  const height = Ledger.chain.length;
  const coinbase = { coinbase: `block ${height} · mined by ${miner.name} · ${Math.random().toString(36).slice(2, 8)}`, inputs: [], outputs: [{ value: REWARD + fees, address: miner.address }], from: null };
  return { height, version: 0x20000000, prev: tip ? tip.hashBytes : new Uint8Array(32), time: Math.floor(Date.now() / 1000), zbits, nonce: 0, txs: [coinbase, ...txs], fees };
}

/** Searches nonces in short slices so the page stays responsive. opts: onTick(state), stop(), slow (hashes per second). */
function mine(block, { onTick, stop, slow = 0, startNonce = 0 } = {}) {
  return new Promise(resolve => {
    const hh = headerHasher(headerBytes(header(block)));
    let nonce = startNonce, tries = 0, best = -1, bestNonce = 0, last = null;
    const t0 = performance.now();
    const finish = found => { if (found) block.nonce = nonce; resolve({ found, nonce, tries, ms: performance.now() - t0 }); };
    const step = () => {
      if (stop && stop()) return finish(false);
      const until = performance.now() + (slow ? 0 : 14), batch = slow ? 1 : Infinity;
      let n = 0;
      do {
        const H = hh(nonce); tries++; n++;
        const zb = zeroBitsOfWords(H);
        if (zb > best) { best = zb; bestNonce = nonce; }
        if (zb >= block.zbits) { last = { words: H.slice(), zb, nonce }; onTick && onTick({ nonce, tries, last, best, bestNonce, found: true, ms: performance.now() - t0 }); return finish(true); }
        if (slow || (n & 1023) === 0 || n < 2) last = { words: H.slice(), zb, nonce };
        nonce = (nonce + 1) >>> 0;
        if ((n & 255) === 0 && performance.now() > until) break;
      } while (n < batch);
      onTick && onTick({ nonce, tries, last, best, bestNonce, found: false, ms: performance.now() - t0 });
      slow ? setTimeout(step, 1000 / slow) : setTimeout(step, 0);
    };
    step();
  });
}

function addBlock(block) {
  Ledger.chain.push(block);
  const confirmed = new Set(block.txs.map(txid));
  Ledger.mempool = Ledger.mempool.filter(t => !confirmed.has(txid(t)));
  Ledger.emit();
}
function broadcast(tx) { Ledger.mempool.push(tx); Ledger.emit(); }

function markTampered() {
  if (!Ledger.tampered) { Ledger.snapshot = structuredClone({ chain: Ledger.chain, mempool: Ledger.mempool }); Ledger.tampered = true; Ledger.emit(); }
}
function restoreChain() {
  if (!Ledger.snapshot) return;
  Ledger.chain = Ledger.snapshot.chain; Ledger.mempool = Ledger.snapshot.mempool;
  Ledger.snapshot = null; Ledger.tampered = false; Ledger.emit();
}

/** Builds a short history so every step has something real to show: 3 mined blocks and one waiting payment. */
Ledger.init = function (onProgress) {
  for (const p of PEOPLE) Ledger.W[p.id] = makeWallet(p);
  const { alice, bob, carol, dave } = Ledger.W;
  const pay = (from, to, amt) => buildPayment(from, to.address, toSats(amt), 10_000).tx;
  const plan = [
    { miner: alice, txs: () => [] },
    { miner: bob, txs: () => [pay(alice, carol, 1.2)] },
    { miner: dave, txs: () => [pay(bob, alice, 0.75), pay(carol, bob, 0.4)] },
  ];
  Ledger.ready = (async () => {
    const now = Math.floor(Date.now() / 1000);
    for (let i = 0; i < plan.length; i++) {
      onProgress && onProgress(i, plan.length);
      Ledger.mempool = plan[i].txs();
      const b = candidateBlock(plan[i].miner);
      b.time = now - (plan.length - i) * 600;
      await mine(b);
      Ledger.chain.push(b);
      Ledger.mempool = [];
    }
    Ledger.mempool = [pay(alice, bob, 0.3)];
    onProgress && onProgress(plan.length, plan.length);
    Ledger.emit();
  })();
  return Ledger.ready;
};
