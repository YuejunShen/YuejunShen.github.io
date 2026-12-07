/* App state, server calls, navigation, generation loop. */
'use strict';

const S = {
  trace: null, st: null, lens: null, lensP: null, details: new Map(),
  step: 0, layer: 0, head: 0, pos: 0, temp: 0.8,
  playing: false, busy: false, stop: false, history: [], genStart: Infinity, show144: false, relTraj: false, onTemp: null,
};

/* ---------------------------------------------------------------- server */
async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json().catch(() => ({ error: `Server error ${r.status}` }));
  if (!r.ok || j.error) throw new Error(j.error || `Server error ${r.status}`);
  return j;
}

function setTrace(t, { fresh }) {
  for (const k of ['tok_emb', 'pos_emb', 'resid', 'attn']) t[k] = dec(t[k]);
  S.trace = t;
  S.lens = null; S.lensP = null; S.details.clear();
  S.pos = t.ids.length - 1;
  if (fresh) { S.history = []; S.genStart = Infinity; }
  getLens().catch(() => {});          // warm the logit lens in the background
  renderTokens();
  $('#run-info').innerHTML = `${t.ids.length} tokens · forward pass <b>${t.ms} ms</b><br>next: <b>${esc(tokText(vt(t.next.ids[0])))}</b> ${pct(t.next.probs[0])}`;
}

function getLens() {
  if (S.lens) return Promise.resolve(S.lens);
  if (!S.lensP) {
    const id = S.trace.trace;
    S.lensP = api('/api/lens?trace=' + id).then(l => { if (S.trace?.trace === id) S.lens = l; return l; });
    S.lensP.catch(() => { S.lensP = null; });
  }
  return S.lensP;
}

async function getDetail(layer, pos) {
  const key = `${S.trace.trace}:${layer}:${pos}`;
  if (!S.details.has(key)) {
    const p = api(`/api/detail?trace=${S.trace.trace}&layer=${layer}&pos=${pos}`).then(d => {
      for (const k in d) if (d[k] && d[k].b64) d[k] = dec(d[k]);
      return d;
    });
    p.catch(() => S.details.delete(key));
    S.details.set(key, p);
  }
  return S.details.get(key);
}

async function runText() {
  const text = $('#prompt').value;
  if (!text.trim()) return toast('Type a sentence first.');
  busy(true);
  try {
    setTrace(await api('/api/trace', { text, bos: $('#bos').checked }), { fresh: true });
    await render();
  } catch (e) { toast(e.message); } finally { busy(false); }
}

/* ---------------------------------------------------------------- generation */
function sampleIndex(T) {
  const P = tempered(T);
  let r = Math.random(), k = 0;
  for (; k < P.length - 1; k++) { r -= P[k]; if (r <= 0) break; }
  return k;
}

async function generate(count, firstIndex) {
  if (S.busy) return;
  S.stop = false; busy(true);
  try {
    for (let c = 0; c < count && !S.stop; c++) {
      const t = S.trace;
      if (t.ids.length >= t.config.max_tokens) { toast(`Reached the ${t.config.max_tokens}-token limit of this visualizer.`); break; }
      const fixed = window.STATIC_NEXT ? STATIC_NEXT(t.ids) : undefined;
      if (fixed === null) { toast('That is the end of the pre-generated continuation for this example.'); break; }
      const j = fixed !== undefined ? t.next.ids.indexOf(fixed) : c === 0 && firstIndex != null ? firstIndex : sampleIndex(S.temp);
      const P = tempered(S.temp), id = t.next.ids[j];
      const alts = t.next.ids.slice(0, 4).map((a, k) => [vt(a), P[k]]).filter(([s]) => s !== vt(id)).slice(0, 3);
      const entry = { id, text: vt(id), p: P[j], alts };
      if (S.genStart === Infinity) S.genStart = t.ids.length;
      setTrace(await api('/api/trace', { ids: [...t.ids, id] }), { fresh: false });
      S.history.push(entry);
      $('#prompt').value = S.trace.text;
      const chip = $('#tokens').lastElementChild; chip && chip.classList.add('new');
      await render({ instant: true });
    }
  } catch (e) { toast(e.message); } finally { busy(false); }
}

function busy(on) {
  S.busy = on;
  ['#run', '#gen1', '#gen10'].forEach(s => $(s).disabled = on);
}

/* ---------------------------------------------------------------- token bar */
function renderTokens() {
  const t = S.trace;
  $('#tokens').replaceChildren(...t.ids.map((id, i) => h('div', {
    class: 'chip' + (i === S.pos ? ' sel' : '') + (id === 50256 ? ' special' : '') + (i >= S.genStart ? ' gen' : ''),
    title: `position ${i} · token id ${id}`, onclick: () => selectPos(i),
  }, tokEl(vt(id)), h('small', {}, i))));
}

function selectPos(i) {
  if (!S.trace || i === S.pos) return;
  S.pos = i; stopPlay(); renderTokens(); render({ instant: true });
}
function setHead(hd) { S.head = hd; stopPlay(); render({ instant: true }); }
function setLayer(l) { S.layer = l; stopPlay(); render({ instant: true }); }
function setTemp(v) {
  S.temp = v; $('#temp').value = v; $('#temp-val').textContent = v.toFixed(2);
}

/* ---------------------------------------------------------------- rendering */
function renderNav() {
  const ol = $('#steps'); ol.replaceChildren();
  let group = null;
  STEPS.forEach((s, k) => {
    if (s.group !== group) {
      group = s.group;
      ol.append(h('li', { class: 'group' + (group === 'Inside one block' ? ' block-group' : '') }, group === 'Inside one block' ? 'Inside one block (×12)' : group));
    }
    ol.append(h('li', { class: (k === S.step ? 'active' : '') + (k < S.step ? ' done' : ''), onclick: () => { stopPlay(); go(k); } }, h('span', { class: 'dot' }), s.name));
  });
}

function picker(label, cls, count, cur, fn, fmtLabel = k => k + 1) {
  return h('div', { class: 'picker ' + cls }, h('span', {}, label),
    ...Array.from({ length: count }, (_, k) => h('button', { class: k === cur ? 'on' : '', onclick: () => fn(k), title: `${label} ${fmtLabel(k)}` }, fmtLabel(k))));
}

async function render({ instant = false } = {}) {
  G.gen++; G.instant = instant || G.speed === 0; tip.hide(); S.onTemp = null;
  const step = STEPS[S.step];
  renderNav();
  const head = $('#stage-head'); head.replaceChildren(h('h2', { html: step.title }));
  if (step.layer) head.append(picker('block', 'layer', 12, S.layer, setLayer));
  if (step.head) head.append(picker('head', 'head', 12, S.head, setHead));
  const body = $('#stage-body'); body.replaceChildren(); body.scrollTop = 0;
  if (!S.trace) { body.append(loadingEl('Loading GPT-2')); return; }
  $('#explain').innerHTML = step.explain();
  try { await step.render(body); }
  catch (e) { console.error(e); body.append(h('div', { class: 'empty' }, '⚠ ' + e.message)); }
}

function go(k, opts) { S.step = clamp(k, 0, STEPS.length - 1); return render(opts); }
function goId(id) { stopPlay(); go(STEPS.findIndex(s => s.id === id)); }

/* ---------------------------------------------------------------- tour */
async function play() {
  if (S.playing) return stopPlay();
  S.playing = true; $('#play').textContent = '❚❚ Pause';
  if (S.step === STEPS.length - 1) S.step = 0;
  while (S.playing) {
    await render();
    if (!S.playing) break;
    const gen = G.gen;
    await new Promise(r => setTimeout(r, 4500 * Math.max(G.speed, 0.4)));
    if (!S.playing || gen !== G.gen) break;
    if (S.step >= STEPS.length - 1) { stopPlay(); break; }
    S.step++;
  }
}
function stopPlay() { S.playing = false; $('#play').textContent = '▶ Play tour'; }

/* ---------------------------------------------------------------- wiring */
$('#prompt-form').addEventListener('submit', e => { e.preventDefault(); stopPlay(); runText(); });
$('#gen1').addEventListener('click', () => generate(1));
$('#gen10').addEventListener('click', () => generate(10));
$('#temp').addEventListener('input', e => { setTemp(+e.target.value); S.onTemp?.(S.temp); });
$('#bos').addEventListener('change', () => runText());
$('#play').addEventListener('click', play);
$('#prev').addEventListener('click', () => { stopPlay(); go(S.step - 1); });
$('#next').addEventListener('click', () => { stopPlay(); go(S.step + 1); });
$('#speed').addEventListener('change', e => { G.speed = +e.target.value; });
document.addEventListener('keydown', e => {
  if (e.target.closest('input, textarea, select')) return;
  if (e.key === 'ArrowRight') { stopPlay(); go(S.step + 1); }
  else if (e.key === 'ArrowLeft') { stopPlay(); go(S.step - 1); }
  else if (e.key === ' ') { e.preventDefault(); play(); }
});

(async function init() {
  setTemp(S.temp);
  renderNav(); render();
  try {
    const st = await api('/api/static');
    st.words.xy = dec(st.words.xy); st.wpe = dec(st.wpe);
    S.st = st;
    await runText();
  } catch (e) {
    toast('Could not load the precomputed data. Check your connection and reload the page.');
  }
})();
