/* Small drawing + animation toolkit shared by every step. No dependencies. */
'use strict';

const $ = (s, r = document) => r.querySelector(s);

/** h('div', {class:'x', onclick: fn}, child, 'text', ...) */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/** Decode a {b64, shape} payload from the server into a Float32Array (with .shape). */
function dec(o) {
  if (!o || !o.b64) return o;
  const bin = atob(o.b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const a = new Float32Array(bytes.buffer);
  a.shape = o.shape;
  return a;
}

/** View row `i` of a flattened matrix with `cols` columns. */
const row = (a, i, cols) => a.subarray(i * cols, (i + 1) * cols);

const fmt = (x, d = 3) => (x == null || isNaN(x)) ? '–' : (Math.abs(x) >= 1000 ? x.toFixed(0) : x.toFixed(d));
const pct = p => p >= 0.995 ? (p * 100).toFixed(0) + '%' : p >= 0.1 ? (p * 100).toFixed(1) + '%' : p >= 0.001 ? (p * 100).toFixed(2) + '%' : (p * 100).toExponential(0) + '%';
const norm = v => Math.sqrt(v.reduce((s, x) => s + x * x, 0));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;

/** Show a token with visible whitespace. */
function tokText(t) {
  if (t === '<|endoftext|>') return '⟨start⟩';
  return t.replace(/\n/g, '↵').replace(/\t/g, '⇥').replace(/ /g, '·');
}
function tokEl(t, extra = '') {
  const s = h('span', { class: 'mono ' + extra });
  if (t === '<|endoftext|>') { s.textContent = '⟨start⟩'; s.classList.add('muted'); return s; }
  for (const ch of t.replace(/\n/g, '↵')) s.append(ch === ' ' ? h('span', { class: 'sp' }, '·') : ch);
  return s;
}

/* ---------------------------------------------------------------- colours */
const BG = [20, 26, 34];
const POS = [255, 154, 60];
const NEG = [61, 139, 253];
/** diverging: −1 → blue, 0 → background, +1 → orange */
function divColor(v) {
  const t = Math.pow(Math.min(1, Math.abs(v)), 0.7);
  const c = v >= 0 ? POS : NEG;
  return [lerp(BG[0], c[0], t), lerp(BG[1], c[1], t), lerp(BG[2], c[2], t)];
}
const SEQ = [[0, [20, 26, 34]], [0.25, [62, 44, 110]], [0.55, [160, 70, 170]], [0.8, [245, 120, 80]], [1, [252, 236, 140]]];
/** sequential 0..1 (attention, probabilities) */
function seqColor(p) {
  p = clamp(p, 0, 1);
  for (let i = 1; i < SEQ.length; i++) {
    if (p <= SEQ[i][0]) {
      const [p0, c0] = SEQ[i - 1], [p1, c1] = SEQ[i];
      const t = (p - p0) / (p1 - p0);
      return [lerp(c0[0], c1[0], t), lerp(c0[1], c1[1], t), lerp(c0[2], c1[2], t)];
    }
  }
  return SEQ[SEQ.length - 1][1];
}
const rgb = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const PALETTE = ['#ff9a3c', '#58a6ff', '#3fb950', '#c084fc', '#f472b6', '#2dd4bf', '#facc15', '#fb7185', '#a3e635', '#38bdf8'];
const tokColor = i => PALETTE[i % PALETTE.length];

/** A colour scale that ignores the few giant outlier dimensions GPT-2 is known for. */
function robust(a, q = 0.98) {
  const s = Array.from(a, Math.abs).sort((x, y) => x - y);
  return Math.max(s[Math.floor((s.length - 1) * q)] || 0, 1e-6);
}

/* ---------------------------------------------------------------- tooltip */
const tip = {
  show(html, e) {
    const t = $('#tip');
    t.innerHTML = html;
    t.style.opacity = 1;
    const x = Math.min(e.clientX + 14, innerWidth - t.offsetWidth - 8);
    const y = e.clientY + 16 + t.offsetHeight > innerHeight ? e.clientY - t.offsetHeight - 10 : e.clientY + 16;
    t.style.left = x + 'px'; t.style.top = y + 'px';
  },
  hide() { $('#tip').style.opacity = 0; },
};
function hover(el, fn) {
  el.addEventListener('mousemove', e => { const s = fn(e); s ? tip.show(s, e) : tip.hide(); });
  el.addEventListener('mouseleave', tip.hide);
  return el;
}

/* ---------------------------------------------------------------- heatmaps */
/**
 * Draw numbers as coloured cells.  data: flat array, rows × cols.
 * opts: cell (px), cellH, scale, cmap ('div' | 'seq'), label(i, v) → tooltip, onclick(i)
 * Returns the canvas; canvas.draw(fraction) redraws (used for "reveal" animations).
 */
function heat(data, rows, cols, opts = {}) {
  const cw = opts.cell ?? 7, ch = opts.cellH ?? cw;
  const scale = opts.scale ?? (opts.cmap === 'seq' ? 1 : robust(data));
  const cv = h('canvas', { class: 'heat ' + (opts.class || '') });
  cv.width = cols; cv.height = rows;
  cv.style.width = cols * cw + 'px'; cv.style.height = rows * ch + 'px';
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(cols, rows);
  const colorOf = opts.cmap === 'seq' ? v => seqColor(v / scale) : v => divColor(v / scale);
  cv.draw = (frac = 1, highlight, dimTo = 0.28) => {
    const N = rows * cols, upto = Math.round(N * frac);
    for (let i = 0; i < N; i++) {
      const c = i < upto ? colorOf(data[i]) : BG;
      const dim = highlight && !highlight(i) ? dimTo : 1;
      img.data[i * 4] = c[0] * dim + BG[0] * (1 - dim);
      img.data[i * 4 + 1] = c[1] * dim + BG[1] * (1 - dim);
      img.data[i * 4 + 2] = c[2] * dim + BG[2] * (1 - dim);
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  };
  cv.draw(opts.reveal ? 0 : 1);
  const idxAt = e => {
    const r = cv.getBoundingClientRect();
    const c = Math.floor((e.clientX - r.left) / r.width * cols), rr = Math.floor((e.clientY - r.top) / r.height * rows);
    return (c < 0 || rr < 0 || c >= cols || rr >= rows) ? -1 : rr * cols + c;
  };
  hover(cv, e => {
    const i = idxAt(e);
    if (i < 0) return null;
    return opts.label ? opts.label(i, data[i]) : `dim ${i}: ${fmt(data[i], 4)}`;
  });
  if (opts.onclick) { cv.style.cursor = 'pointer'; cv.addEventListener('click', e => { const i = idxAt(e); if (i >= 0) opts.onclick(i); }); }
  return cv;
}

/** A 768-vector as a 24×32 grid (or any length as a near-square grid). */
function vecGrid(v, opts = {}) {
  const cols = opts.cols ?? (v.length === 768 ? 32 : v.length === 3072 ? 64 : v.length === 64 ? 8 : Math.ceil(Math.sqrt(v.length)));
  const rows = Math.ceil(v.length / cols);
  return heat(v, rows, cols, { cell: 6, ...opts, label: opts.label ?? ((i, x) => `${opts.name || 'dim'} ${i}: ${fmt(x, 4)}`) });
}

function legend(cmap = 'div', scale = 1) {
  const g = cmap === 'div'
    ? `linear-gradient(90deg, ${rgb(NEG)}, ${rgb(BG)}, ${rgb(POS)})`
    : `linear-gradient(90deg, ${SEQ.map(([p, c]) => rgb(c) + ' ' + p * 100 + '%').join(',')})`;
  return h('div', { class: 'legend' },
    h('span', {}, cmap === 'div' ? fmt(-scale, 2) : '0'),
    h('div', { class: 'bar', style: { background: g } }),
    h('span', {}, cmap === 'div' ? '+' + fmt(scale, 2) : fmt(scale, 2)));
}

/* ---------------------------------------------------------------- canvas charts */
function hiDPI(w, hgt) {
  const cv = h('canvas');
  const d = devicePixelRatio || 1;
  cv.width = w * d; cv.height = hgt * d; cv.style.width = w + 'px'; cv.style.height = hgt + 'px';
  const ctx = cv.getContext('2d'); ctx.scale(d, d);
  cv.ctx = ctx; cv.W = w; cv.H = hgt;
  return cv;
}

/** Axes helper: returns mapping functions and draws a light frame. */
function axes(cv, { x0, x1, y0, y1, pad = [14, 12, 26, 40], xlabel, ylabel, yticks = 4, xticks, logY = false }) {
  const [pt, pr, pb, pl] = pad, ctx = cv.ctx;
  const W = cv.W - pl - pr, H = cv.H - pt - pb;
  const ty = v => logY ? Math.log10(Math.max(v, 1e-9)) : v;
  const Y0 = ty(y0), Y1 = ty(y1);
  const X = v => pl + (v - x0) / (x1 - x0 || 1) * W;
  const Y = v => pt + H - (ty(v) - Y0) / (Y1 - Y0 || 1) * H;
  ctx.strokeStyle = '#2a3441'; ctx.fillStyle = '#8b98a8'; ctx.lineWidth = 1; ctx.font = '10.5px -apple-system, sans-serif';
  for (let i = 0; i <= yticks; i++) {
    const v = logY ? Math.pow(10, lerp(Y0, Y1, i / yticks)) : lerp(y0, y1, i / yticks);
    const y = Y(v);
    ctx.beginPath(); ctx.moveTo(pl, y); ctx.lineTo(pl + W, y); ctx.stroke();
    ctx.textAlign = 'right'; ctx.fillText(Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(1) : v.toFixed(2), pl - 5, y + 3);
  }
  if (xticks) {
    ctx.textAlign = 'center';
    xticks.forEach(([v, s]) => ctx.fillText(s, X(v), pt + H + 14));
  }
  if (xlabel) { ctx.textAlign = 'center'; ctx.fillText(xlabel, pl + W / 2, cv.H - 3); }
  if (ylabel) { ctx.save(); ctx.translate(10, pt + H / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillText(ylabel, 0, 0); ctx.restore(); }
  return { X, Y, W, H, pl, pt };
}

/* ---------------------------------------------------------------- animation */
/**
 * Every render bumps G.gen; animations started by an older render stop on their own.
 * G.speed scales all durations (0 = instant).
 */
const G = { gen: 0, speed: 1, instant: false };
const easeInOut = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

function anim(ms, fn, ease = easeInOut) {
  const gen = G.gen;
  const dur = G.instant ? 0 : ms * G.speed;
  return new Promise(res => {
    if (dur <= 0) { fn(1); return res(gen === G.gen); }
    const t0 = performance.now();
    const tick = now => {
      if (gen !== G.gen) return res(false);
      const t = Math.min(1, (now - t0) / dur);
      fn(ease(t));
      t < 1 ? requestAnimationFrame(tick) : res(true);
    };
    requestAnimationFrame(tick);
  });
}
function wait(ms) {
  const gen = G.gen;
  const dur = G.instant ? 0 : ms * G.speed;
  return new Promise(res => (dur <= 0 ? res(gen === G.gen) : setTimeout(() => res(gen === G.gen), dur)));
}
/** Reveal elements one after another (fade/slide in). */
async function reveal(els, gap = 120) {
  for (const el of els) {
    if (!el) continue;
    el.style.opacity = 0;
  }
  for (const el of els) {
    if (!el) continue;
    el.style.transition = 'opacity .45s, transform .45s';
    el.style.transform = 'translateY(6px)';
    requestAnimationFrame(() => { el.style.opacity = 1; el.style.transform = 'none'; });
    if (!(await wait(gap))) { els.forEach(x => x && (x.style.opacity = 1, x.style.transform = 'none')); return false; }
  }
  return true;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 4200);
}
