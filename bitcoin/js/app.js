/* Navigation, routing (#step-id), the status bar and start-up. */
'use strict';
{
  let current = -1, chainReady = false;

  function buildNav() {
    const ol = $('#steps'); let group = null;
    STEPS.forEach((s, i) => {
      if (s.group !== group) { group = s.group; ol.append(h('li', { class: 'group' }, group)); }
      ol.append(h('li', {}, h('a', { href: '#' + s.id, id: 'nav-' + s.id }, h('span', { class: 'n' }, i + 1), s.name)));
    });
  }

  function updateStatus() {
    const st = $('#status');
    if (!chainReady) return;
    st.replaceChildren(...[
      h('span', {}, 'Sandbox chain: ', h('b', {}, `${Ledger.chain.length} blocks`)),
      h('span', {}, 'Mempool: ', h('b', {}, `${Ledger.mempool.length} waiting`)),
      h('span', {}, 'Your speed: ', h('b', {}, `${(App.rate / 1e6).toFixed(1)} M hashes/s`)),
      Ledger.tampered ? h('span', { class: 'warn' }, 'Chain tampered ', btn('Restore', () => { restoreChain(); if (STEPS[current]?.id === 'chain') show(current); }, 'small')) : null].filter(Boolean));
  }

  async function show(i) {
    current = i; App.gen++;
    const s = STEPS[i], stage = $('#stage');
    $('#crumb').textContent = `Step ${i + 1} of ${STEPS.length} · ${s.group}`;
    $('#title').textContent = s.title;
    $('#lede').textContent = s.lede;
    $('#explain').innerHTML = s.explain;
    $$('.nav a').forEach(a => { const on = a.id === 'nav-' + s.id; a.classList.toggle('on', on); if (on) { a.setAttribute('aria-current', 'step'); a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } else a.removeAttribute('aria-current'); });
    $('#prev').disabled = i === 0; $('#next').disabled = i === STEPS.length - 1;
    $('#next').textContent = i < STEPS.length - 1 ? `Next: ${STEPS[i + 1].name} →` : 'The end';
    $('#count').textContent = `${i + 1} / ${STEPS.length}`;
    stage.replaceChildren();
    window.scrollTo({ top: 0 });
    if (s.needsChain && !chainReady) {
      stage.append(h('p', { class: 'note', id: 'wait' }, 'Mining the sandbox chain in your browser (real proof of work)…'));
      await Ledger.ready;
      if (current !== i) return;
      stage.replaceChildren();
    }
    try { s.render(stage); }
    catch (e) { console.error(e); stage.append(h('p', { class: 'pill bad' }, 'Something went wrong drawing this step: ' + e.message)); }
  }

  const route = () => { const ix = STEPS.findIndex(s => s.id === location.hash.slice(1)); show(ix < 0 ? 0 : ix); };
  const go = d => { const ix = clamp(current + d, 0, STEPS.length - 1); if (ix !== current) location.hash = STEPS[ix].id; };

  // How fast this browser hashes block headers (used for time estimates).
  { const hh = headerHasher(headerBytes(GENESIS.header)); let n = 0; const t0 = performance.now(); while (performance.now() - t0 < 60) for (let k = 0; k < 2000; k++) hh(n++); App.rate = n / ((performance.now() - t0) / 1000); }

  buildNav();
  $('#prev').addEventListener('click', () => go(-1));
  $('#next').addEventListener('click', () => go(1));
  addEventListener('hashchange', route);
  addEventListener('keydown', e => {
    if (e.target.closest('input, textarea, select, button') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1);
  });
  Ledger.on(updateStatus);
  Ledger.init((done, total) => { if (done < total) $('#status').textContent = `Mining the sandbox chain: block ${done + 1} of ${total}…`; })
    .then(() => { chainReady = true; updateStatus(); })
    .catch(e => { console.error(e); $('#status').textContent = 'Could not build the sandbox chain: ' + e.message; });
  route();
}
