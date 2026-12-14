/* Visitor count, like button and GitHub star count for this static site.
   Counts are kept by Abacus (https://abacus.jasoncameron.dev), a free keyless counter API.
   Each browser is counted once as a visitor and can like once; both are remembered in localStorage.
   Loaded on every page so visitors are counted site-wide; the buttons only render where #social exists. */
(() => {
  const API = 'https://abacus.jasoncameron.dev', NS = 'ys-site-pages-v1';
  const REPO = 'YuejunShen/YuejunShen.github.io';
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} },
  };
  const count = (op, key) => fetch(`${API}/${op}/${NS}/${key}`)
    .then(r => r.ok ? r.json() : r.status === 404 ? { value: 0 } : Promise.reject(r.status))
    .then(j => j.value);
  const fmt = n => Number(n).toLocaleString('en-US');

  const counted = store.get('ys-visitor');
  const visitors = (counted ? count('get', 'visitors') : count('hit', 'visitors').then(v => { store.set('ys-visitor', '1'); return v; }))
    .catch(() => null);

  const box = document.getElementById('social');
  if (!box) return;
  const $ = id => document.getElementById(id);

  visitors.then(v => {
    if (v) $('visitors').textContent = `${fmt(v)} ${v === 1 ? 'visitor' : 'visitors'} since December 2026`;
  });

  const like = $('like'), likeN = $('like-n');
  let likes = null;
  const showLike = () => {
    const liked = !!store.get('ys-liked');
    like.setAttribute('aria-pressed', liked);
    like.querySelector('.lt').textContent = liked ? 'Liked' : 'Like this site';
    likeN.textContent = likes ? fmt(likes) : '';
  };
  count('get', 'likes').then(v => { likes = v; showLike(); }).catch(showLike);
  showLike();
  like.addEventListener('click', () => {
    if (store.get('ys-liked')) return;
    store.set('ys-liked', '1');
    likes = (likes || 0) + 1;
    showLike();
    count('hit', 'likes').then(v => { likes = v; showLike(); }).catch(() => {});
  });

  fetch(`https://api.github.com/repos/${REPO}`)
    .then(r => r.ok ? r.json() : Promise.reject(r.status))
    .then(j => { if (j.stargazers_count) $('star-n').textContent = fmt(j.stargazers_count); })
    .catch(() => {});
})();
