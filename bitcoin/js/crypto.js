/* Real Bitcoin cryptography written from scratch, so every step can be shown:
   SHA-256 (with a traced version), RIPEMD-160, HMAC-SHA-256, secp256k1 elliptic-curve
   arithmetic, ECDSA with RFC 6979 nonces, Base58Check addresses, block-header hashing.
   Checked against known test vectors in tests/crypto-tests.html. */
'use strict';

/* ------------------------------------------------------------------ bytes */
const enc = new TextEncoder();
const utf8 = s => enc.encode(s);
const toHex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const fromHex = s => { s = s.replace(/\s+/g, ''); const o = new Uint8Array(s.length / 2); for (let i = 0; i < o.length; i++) o[i] = parseInt(s.substr(i * 2, 2), 16); return o; };
const concatBytes = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
const reversed = b => Uint8Array.from(b).reverse();
/** Bitcoin prints hashes byte-reversed (as a little-endian number), so the zeros of a mined hash come first. */
const hashHex = b => toHex(reversed(b));
const bytesToBig = b => b.length ? BigInt('0x' + toHex(b)) : 0n;
const bigToBytes = (n, len = 32) => fromHex(n.toString(16).padStart(len * 2, '0'));
const bigHex = (n, len = 32) => n.toString(16).padStart(len * 2, '0');
const u32le = n => Uint8Array.of(n & 255, n >>> 8 & 255, n >>> 16 & 255, n >>> 24 & 255);
const readU32le = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
const randomBytes = n => crypto.getRandomValues(new Uint8Array(n));

/* ------------------------------------------------------------------ SHA-256 */
// First 32 bits of the fractional parts of the cube roots of the first 64 primes.
const SHA_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
// First 32 bits of the fractional parts of the square roots of the first 8 primes.
const SHA_IV = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
const _W = new Uint32Array(64);

/** One SHA-256 compression: mixes a 64-byte block into the 8-word state H (in place). */
function shaCompress(H, blk, off) {
  const W = _W;
  for (let i = 0; i < 16; i++) { const j = off + i * 4; W[i] = blk[j] << 24 | blk[j + 1] << 16 | blk[j + 2] << 8 | blk[j + 3]; }
  for (let i = 16; i < 64; i++) {
    const x = W[i - 15], y = W[i - 2];
    const s0 = (x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3);
    const s1 = (y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10);
    W[i] = W[i - 16] + s0 + W[i - 7] + s1;
  }
  let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
  for (let i = 0; i < 64; i++) {
    const S1 = (e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7);
    const t1 = (h + S1 + ((e & f) ^ (~e & g)) + SHA_K[i] + W[i]) | 0;
    const S0 = (a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10);
    const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
}

/** Message + 0x80 + zeros + 64-bit big-endian bit length, to a multiple of 64 bytes. */
function shaPad(msg) {
  const L = msg.length, total = Math.ceil((L + 9) / 64) * 64, buf = new Uint8Array(total);
  buf.set(msg); buf[L] = 0x80;
  const bits = L * 8;
  for (let i = 0; i < 8; i++) buf[total - 1 - i] = Math.floor(bits / 2 ** (8 * i)) & 255;
  return buf;
}
const wordsToBytes = H => { const o = new Uint8Array(H.length * 4); H.forEach((w, i) => { o[i * 4] = w >>> 24; o[i * 4 + 1] = w >>> 16; o[i * 4 + 2] = w >>> 8; o[i * 4 + 3] = w; }); return o; };

function sha256(msg) {
  if (typeof msg === 'string') msg = utf8(msg);
  const buf = shaPad(msg), H = SHA_IV.slice();
  for (let o = 0; o < buf.length; o += 64) shaCompress(H, buf, o);
  return wordsToBytes(H);
}
const sha256d = m => sha256(sha256(m));

/** SHA-256 that records everything: padded bytes, message schedule and the 8 registers after every round. */
function sha256Trace(msg) {
  if (typeof msg === 'string') msg = utf8(msg);
  const padded = shaPad(msg), H = SHA_IV.slice(), blocks = [];
  for (let off = 0; off < padded.length; off += 64) {
    const W = new Uint32Array(64);
    for (let i = 0; i < 16; i++) { const j = off + i * 4; W[i] = padded[j] << 24 | padded[j + 1] << 16 | padded[j + 2] << 8 | padded[j + 3]; }
    for (let i = 16; i < 64; i++) {
      const x = W[i - 15], y = W[i - 2];
      W[i] = W[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3)) + W[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10));
    }
    let r = Array.from(H);
    const rounds = [r.slice()];
    for (let i = 0; i < 64; i++) {
      const [a, b, c, d, e, f, g, h] = r;
      const S1 = (e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7);
      const t1 = (h + S1 + ((e & f) ^ (~e & g)) + SHA_K[i] + W[i]) | 0;
      const S0 = (a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10);
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      r = [(t1 + t2) >>> 0, a, b, c, (d + t1) >>> 0, e, f, g];
      rounds.push(r.slice());
    }
    const Hin = Array.from(H);
    for (let i = 0; i < 8; i++) H[i] += r[i];
    blocks.push({ W: Array.from(W), rounds, Hin, Hout: Array.from(H) });
  }
  return { msg, padded, blocks, digest: wordsToBytes(H) };
}

/** Fast double-SHA-256 of an 80-byte block header where only the nonce changes.
    Like real mining hardware it reuses the "midstate" of the first 64 bytes. */
function headerHasher(header80) {
  const mid = SHA_IV.slice(); shaCompress(mid, header80, 0);
  const b2 = new Uint8Array(64); b2.set(header80.subarray(64, 80)); b2[16] = 0x80; b2[62] = 0x02; b2[63] = 0x80; // 640 bits
  const b3 = new Uint8Array(64); b3[32] = 0x80; b3[62] = 0x01;                                                 // 256 bits
  const H = new Uint32Array(8), H2 = new Uint32Array(8);
  return nonce => {
    b2[12] = nonce; b2[13] = nonce >>> 8; b2[14] = nonce >>> 16; b2[15] = nonce >>> 24;
    H.set(mid); shaCompress(H, b2, 0);
    for (let i = 0; i < 8; i++) { const w = H[i], j = i * 4; b3[j] = w >>> 24; b3[j + 1] = w >>> 16; b3[j + 2] = w >>> 8; b3[j + 3] = w; }
    H2.set(SHA_IV); shaCompress(H2, b3, 0);
    return H2;
  };
}
const bswap = w => ((w & 255) << 24 | (w >>> 8 & 255) << 16 | (w >>> 16 & 255) << 8 | w >>> 24) >>> 0;
/** Leading zero bits of a hash as Bitcoin compares it (little-endian number), from the state words. */
function zeroBitsOfWords(H) {
  let n = 0;
  for (let i = 7; i >= 0; i--) { const w = bswap(H[i]); if (w) return n + Math.clz32(w); n += 32; }
  return 256;
}
const zeroBits = digest => { let n = 0; for (let i = 31; i >= 0; i--) { if (digest[i]) return n + Math.clz32(digest[i]) - 24; n += 8; } return 256; };

/* ------------------------------------------------------------------ RIPEMD-160 */
const RMD = {
  r: [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15, 7,4,13,1,10,6,15,3,12,0,9,5,2,14,11,8, 3,10,14,4,9,15,8,1,2,7,0,6,13,11,5,12, 1,9,11,10,0,8,12,4,13,3,7,15,14,5,6,2, 4,0,5,9,7,12,2,10,14,1,3,8,11,6,15,13],
  rp: [5,14,7,0,9,2,11,4,13,6,15,8,1,10,3,12, 6,11,3,7,0,13,5,10,14,15,8,12,4,9,1,2, 15,5,1,3,7,14,6,9,11,8,12,2,10,0,4,13, 8,6,4,1,3,11,15,0,5,12,2,13,9,7,10,14, 12,15,10,4,1,5,8,7,6,2,13,14,0,3,9,11],
  s: [11,14,15,12,5,8,7,9,11,13,14,15,6,7,9,8, 7,6,8,13,11,9,7,15,7,12,15,9,11,7,13,12, 11,13,6,7,14,9,13,15,14,8,13,6,5,12,7,5, 11,12,14,15,14,15,9,8,9,14,5,6,8,6,5,12, 9,15,5,11,6,8,13,12,5,12,13,14,11,8,5,6],
  sp: [8,9,9,11,13,15,15,5,7,7,8,11,14,14,12,6, 9,13,15,7,12,8,9,11,7,7,12,7,6,15,13,11, 9,7,15,11,8,6,6,14,12,13,5,14,13,13,7,5, 15,5,8,11,14,14,6,14,6,9,12,9,12,5,15,8, 8,5,12,9,12,5,14,6,8,13,6,5,15,13,11,11],
  K: [0x00000000, 0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xa953fd4e],
  Kp: [0x50a28be6, 0x5c4dd124, 0x6d703ef3, 0x7a6d76e9, 0x00000000],
};
function ripemd160(msg) {
  const L = msg.length, total = Math.ceil((L + 9) / 64) * 64, buf = new Uint8Array(total);
  buf.set(msg); buf[L] = 0x80;
  const bits = L * 8;
  for (let i = 0; i < 8; i++) buf[total - 8 + i] = Math.floor(bits / 2 ** (8 * i)) & 255;   // little-endian length
  const f = (j, x, y, z) => j < 16 ? x ^ y ^ z : j < 32 ? (x & y) | (~x & z) : j < 48 ? (x | ~y) ^ z : j < 64 ? (x & z) | (y & ~z) : x ^ (y | ~z);
  const rol = (x, n) => x << n | x >>> (32 - n);
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  const X = new Array(16);
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) X[i] = readU32le(buf, o + i * 4);
    let [A, B, C, D, E] = h, [Ap, Bp, Cp, Dp, Ep] = h;
    for (let j = 0; j < 80; j++) {
      const r = j >> 4;
      let T = (rol((A + f(j, B, C, D) + X[RMD.r[j]] + RMD.K[r]) | 0, RMD.s[j]) + E) | 0;
      A = E; E = D; D = rol(C, 10); C = B; B = T;
      T = (rol((Ap + f(79 - j, Bp, Cp, Dp) + X[RMD.rp[j]] + RMD.Kp[r]) | 0, RMD.sp[j]) + Ep) | 0;
      Ap = Ep; Ep = Dp; Dp = rol(Cp, 10); Cp = Bp; Bp = T;
    }
    const T = (h[1] + C + Dp) | 0;
    h[1] = (h[2] + D + Ep) | 0; h[2] = (h[3] + E + Ap) | 0; h[3] = (h[4] + A + Bp) | 0; h[4] = (h[0] + B + Cp) | 0; h[0] = T;
  }
  const out = new Uint8Array(20);
  h.forEach((w, i) => out.set(u32le(w), i * 4));
  return out;
}

/* ------------------------------------------------------------------ HMAC-SHA-256 */
function hmacSha256(key, msg) {
  if (key.length > 64) key = sha256(key);
  const k = new Uint8Array(64); k.set(key);
  const ipad = k.map(x => x ^ 0x36), opad = k.map(x => x ^ 0x5c);
  return sha256(concatBytes(opad, sha256(concatBytes(ipad, msg))));
}

/* ------------------------------------------------------------------ secp256k1:  y² = x³ + 7  (mod p) */
const EC = {
  p: 2n ** 256n - 2n ** 32n - 977n,
  n: 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n,
  G: { x: 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
       y: 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n },
};
const mod = (a, m = EC.p) => { const r = a % m; return r < 0n ? r + m : r; };
function invMod(a, m = EC.p) {          // extended Euclid
  let [r0, r1] = [mod(a, m), m], [s0, s1] = [1n, 0n];
  while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
  if (r0 !== 1n) throw new Error('not invertible');
  return mod(s0, m);
}
/** Point addition with the chord-and-tangent rule; null is the "point at infinity". */
function ecAdd(P, Q, p = EC.p) {
  if (!P) return Q; if (!Q) return P;
  let lam;
  if (P.x === Q.x) {
    if (mod(P.y + Q.y, p) === 0n) return null;
    lam = mod(3n * P.x * P.x * invMod(2n * P.y, p), p);      // tangent (doubling)   (a = 0 for secp256k1)
  } else lam = mod((Q.y - P.y) * invMod(Q.x - P.x, p), p);   // chord through P and Q
  const x = mod(lam * lam - P.x - Q.x, p);
  return { x, y: mod(lam * (P.x - x) - P.y, p) };
}
/** k × P by double-and-add. Returns the point and how many doublings/additions it took. */
function ecMulCount(k, P = EC.G, p = EC.p) {
  let R = null, dbl = 0, add = 0;
  const bits = k.toString(2);
  for (const b of bits) {
    if (R) { R = ecAdd(R, R, p); dbl++; }
    if (b === '1') { R = ecAdd(R, P, p); if (R !== P) add++; }
  }
  return { point: R, dbl, add, bits: bits.length };
}
const ecMul = (k, P, p) => ecMulCount(k, P, p).point;
const onCurve = (P, p = EC.p) => mod(P.y * P.y - P.x ** 3n - 7n, p) === 0n;
const pubCompressed = P => concatBytes(Uint8Array.of(P.y & 1n ? 3 : 2), bigToBytes(P.x));
const pubUncompressed = P => concatBytes(Uint8Array.of(4), bigToBytes(P.x), bigToBytes(P.y));
function randomScalar() { for (;;) { const k = bytesToBig(randomBytes(32)); if (k > 0n && k < EC.n) return k; } }

/* ------------------------------------------------------------------ ECDSA */
/** Deterministic nonce k from the private key and message hash (RFC 6979, as Bitcoin Core uses). */
function rfc6979(d, h32) {
  const x = bigToBytes(d), h = bigToBytes(mod(bytesToBig(h32), EC.n));
  let V = new Uint8Array(32).fill(1), K = new Uint8Array(32);
  K = hmacSha256(K, concatBytes(V, Uint8Array.of(0), x, h)); V = hmacSha256(K, V);
  K = hmacSha256(K, concatBytes(V, Uint8Array.of(1), x, h)); V = hmacSha256(K, V);
  for (;;) {
    V = hmacSha256(K, V);
    const k = bytesToBig(V);
    if (k > 0n && k < EC.n) return k;
    K = hmacSha256(K, concatBytes(V, Uint8Array.of(0))); V = hmacSha256(K, V);
  }
}
/** Sign the 32-byte hash z with private key d. Returns r, s and the intermediate values for display. */
function ecdsaSign(d, z32, { k = null, lowS = true } = {}) {
  const z = bytesToBig(z32);
  k = k ?? rfc6979(d, z32);
  const R = ecMul(k, EC.G), r = mod(R.x, EC.n);
  let s = mod(invMod(k, EC.n) * (z + r * d), EC.n);
  const flipped = lowS && s > EC.n / 2n;
  if (flipped) s = EC.n - s;                      // Bitcoin only accepts the "low" s (BIP 62/146)
  return { r, s, k, R, z, flipped };
}
function ecdsaVerify(Q, z32, r, s) {
  const z = bytesToBig(z32);
  if (!Q || r <= 0n || r >= EC.n || s <= 0n || s >= EC.n) return { valid: false };
  const w = invMod(s, EC.n), u1 = mod(z * w, EC.n), u2 = mod(r * w, EC.n);
  const X = ecAdd(ecMul(u1, EC.G), ecMul(u2, Q));
  return { valid: !!X && mod(X.x, EC.n) === r, w, u1, u2, X, z };
}

/* ------------------------------------------------------------------ addresses */
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58(bytes) {
  let n = bytesToBig(bytes), s = '';
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b) break; s = '1' + s; }
  return s;
}
function base58Decode(str) {
  let n = 0n;
  for (const c of str) { const i = B58.indexOf(c); if (i < 0) throw new Error('bad base58'); n = n * 58n + BigInt(i); }
  let hex = n ? n.toString(16) : ''; if (hex.length % 2) hex = '0' + hex;
  const lead = str.match(/^1*/)[0].length;
  return concatBytes(new Uint8Array(lead), fromHex(hex));
}
const hash160 = b => ripemd160(sha256(b));
/** Pay-to-public-key-hash address: Base58Check(0x00 ‖ RIPEMD-160(SHA-256(compressed pubkey))). Also returns each stage. */
function p2pkh(pub33) {
  const sha = sha256(pub33), pkh = ripemd160(sha), versioned = concatBytes(Uint8Array.of(0), pkh);
  const checksum = sha256d(versioned).slice(0, 4), full = concatBytes(versioned, checksum);
  return { sha, pkh, versioned, checksum, full, address: base58(full) };
}
function addressValid(addr) {
  try { const b = base58Decode(addr); return b.length === 25 && toHex(sha256d(b.slice(0, 21)).slice(0, 4)) === toHex(b.slice(21)); }
  catch { return false; }
}

/* ------------------------------------------------------------------ block headers and targets */
/** 80 bytes: version, previous block hash, merkle root, time, compact target ("bits"), nonce, all little-endian. */
const headerBytes = h => concatBytes(u32le(h.version), h.prev, h.merkle, u32le(h.time), u32le(h.bits), u32le(h.nonce));
const bitsToTarget = bits => BigInt(bits & 0xffffff) * 256n ** BigInt((bits >>> 24) - 3);
function targetToBits(t) {
  let size = Math.ceil(t.toString(16).length / 2), mant;
  if (size <= 3) mant = Number(t << BigInt(8 * (3 - size)));
  else mant = Number(t >> BigInt(8 * (size - 3)));
  if (mant & 0x800000) { mant >>= 8; size++; }
  return ((size << 24) | mant) >>> 0;
}
const hashValue = digest => bytesToBig(reversed(digest));
/** Merkle root the Bitcoin way: pair up double-SHA-256 hashes, duplicating the last one on odd levels. */
function merkleLevels(leaves) {
  const levels = [leaves.slice()];
  while (levels[levels.length - 1].length > 1) {
    const cur = levels[levels.length - 1], next = [];
    for (let i = 0; i < cur.length; i += 2) next.push(sha256d(concatBytes(cur[i], cur[i + 1] ?? cur[i])));
    levels.push(next);
  }
  return levels;
}
const merkleRoot = leaves => { const l = merkleLevels(leaves); return l[l.length - 1][0]; };

/* ------------------------------------------------------------------ the real genesis block (3 January 2009) */
const GENESIS = {
  coinbaseHex: '01000000010000000000000000000000000000000000000000000000000000000000000000ffffffff4d04ffff001d0104455468652054696d65732030332f4a616e2f32303039204368616e63656c6c6f72206f6e206272696e6b206f66207365636f6e64206261696c6f757420666f722062616e6b73ffffffff0100f2052a01000000434104678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5fac00000000',
  header: { version: 1, prev: new Uint8Array(32), merkle: reversed(fromHex('4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b')),
            time: 1231006505, bits: 0x1d00ffff, nonce: 2083236893 },
  hash: '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f',
};
