/* Small DOM, formatting and animation helpers shared by every step. */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => Number(n).toLocaleString('en-US');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const SVGNS = 'http://www.w3.org/2000/svg';
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** h('div', {class: 'x', onclick}, child, 'text', ...) */
function h(tag, attrs = {}, ...kids) {
  const svg = ['svg', 'g', 'path', 'line', 'circle', 'rect', 'text', 'polyline', 'polygon', 'tspan', 'defs', 'marker', 'title'].includes(tag) && attrs.svg !== false;
  const el = svg ? document.createElementNS(SVGNS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false || k === 'svg') continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(c));
  return el;
}
const svgEl = (tag, attrs) => h(tag, attrs);
/** Canvas needs real colours: resolve a CSS custom property (which may use light-dark()) to rgb(). */
function cssColor(name) {
  const probe = h('span', { style: { color: `var(${name})`, display: 'none' } });
  document.body.append(probe);
  const c = getComputedStyle(probe).color; probe.remove(); return c;
}

/** A colour that identifies a hash, from its last hex digits, so matching hashes visibly match. */
function hashColor(hex) {
  const v = parseInt(hex.slice(-6), 16);
  return `hsl(${v % 360} ${55 + (v >> 9) % 30}% ${42 + (v >> 14) % 14}%)`;
}
const shortHash = (hex, n = 8) => {
  const z = hex.match(/^0*/)[0].length;
  return hex.slice(0, Math.max(n, Math.min(z + 4, 20))) + '…' + hex.slice(-4);
};
/** Hash "chip": colour swatch + shortened hash, with the full value on hover. Leading zeros are dimmed. */
function hashChip(hex, { n = 8, full = false, label } = {}) {
  const s = full ? hex : shortHash(hex, n), z = s.match(/^0*/)[0].length;
  return h('span', { class: 'hc', title: (label ? label + ': ' : '') + hex },
    h('i', { style: { background: hashColor(hex) } }),
    h('code', {}, z ? h('span', { class: 'zeros' }, s.slice(0, z)) : null, s.slice(z)));
}
/** Long hex broken into groups of 8 so it wraps cleanly. */
const hexGroups = (hex, cls = '') => h('code', { class: 'hexblock ' + cls }, hex.match(/.{1,8}/g).join(' '));

const fmtTime = t => new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
const ago = ms => ms < 1000 ? `${ms.toFixed(0)} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`;
function sci(x) {
  if (x < 1e6) return num(Math.round(x));
  const e = Math.floor(Math.log10(x)), m = x / 10 ** e;
  return h('span', {}, `${m.toFixed(1)} × 10`, h('sup', {}, e));
}

/* ------------------------------------------------------------------ bit grids */
/** A grid of 256 squares for a 32-byte value; `against` marks bits that differ from another value. */
function bitGrid(bytes, { against = null, cols = 16, cls = '' } = {}) {
  const g = h('div', { class: 'bits ' + cls, style: { gridTemplateColumns: `repeat(${cols}, 1fr)` } });
  for (let i = 0; i < bytes.length * 8; i++) {
    const bit = bytes[i >> 3] >> (7 - (i & 7)) & 1;
    const diff = against && (against[i >> 3] >> (7 - (i & 7)) & 1) !== bit;
    g.append(h('i', { class: (bit ? 'on' : '') + (diff ? ' diff' : '') }));
  }
  return g;
}
const bitDiff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) { let x = a[i] ^ b[i]; while (x) { n += x & 1; x >>= 1; } } return n; };

/* ------------------------------------------------------------------ animation lifetime */
// Every step render bumps App.gen; loops started by an older render stop by themselves.
const App = { gen: 0 };
function frameLoop(fn) {
  const gen = App.gen;
  let start = null, stopped = false;
  const tick = t => {
    if (stopped || gen !== App.gen) return;
    if (start == null) start = t;
    if (fn(t - start) === false) return;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return () => { stopped = true; };
}
const alive = gen => gen === App.gen;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ------------------------------------------------------------------ small widgets */
const card = (title, ...kids) => h('section', { class: 'card' }, title ? h('h3', {}, title) : null, ...kids);
const btn = (label, onclick, cls = '') => h('button', { class: 'btn ' + cls, type: 'button', onclick }, label);
const field = (label, input, note) => h('label', { class: 'field' }, h('span', {}, label), input, note ? h('small', {}, note) : null);
function seg(options, value, onchange) {
  const el = h('div', { class: 'seg', role: 'group' });
  const draw = v => { el.replaceChildren(...options.map(([val, label]) => h('button', { type: 'button', class: val === v ? 'on' : '', 'aria-pressed': String(val === v), onclick: () => { draw(val); onchange(val); } }, label))); };
  draw(value);
  return el;
}
function slider({ min, max, step = 1, value, oninput, id }) {
  return h('input', { type: 'range', min, max, step, value, id, oninput: e => oninput(+e.target.value) });
}
const check = (ok, label, detail) => ok === null
  ? h('li', { class: 'chk skip' }, h('b', {}, '–'), h('span', {}, label, h('small', {}, ' · not checked: the coin is missing')))
  : h('li', { class: 'chk ' + (ok ? 'ok' : 'bad') }, h('b', {}, ok ? '✓' : '✗'), h('span', {}, label, detail ? h('small', {}, ' · ' + detail) : null));
const stamp = ok => h('div', { class: 'stamp ' + (ok ? 'ok' : 'bad') }, ok ? 'Valid' : 'Invalid');
const kv = rows => h('dl', { class: 'kv' }, ...rows.filter(Boolean).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
const goto = id => { location.hash = id; };
const link = (id, label) => h('a', { href: '#' + id, class: 'steplink' }, label);

/** Resize-aware SVG figure: draw(W, H) is called whenever the box changes size. */
function figure(cls, draw, minH = 300) {
  const box = h('div', { class: 'fig ' + cls, style: { minHeight: minH + 'px' } });
  const svg = h('svg', { role: 'img' });
  box.append(svg);
  let last = '';
  const redraw = () => { const W = box.clientWidth, H = box.clientHeight; if (!W || !H) return; last = W + 'x' + H; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); draw(svg, W, H); };
  const ro = new ResizeObserver(() => { if (box.clientWidth + 'x' + box.clientHeight !== last) redraw(); });
  ro.observe(box);
  box.redraw = redraw;
  return box;
}
