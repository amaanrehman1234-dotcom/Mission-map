// HUD: legend, top bar, controls, sheet (card/list/search/settings), toast, street tag. DOM via textContent only.
// h callbacks (all optional): onLayer(kind,on) onOther() onRecenter() on3D(on) onTour() onRoute(m) onClose()
//  onSearch(q)->[{name,addr,lonlat,dist?}] onPick(cb(lonlat)) onSavePlace({name,lonlat,cat}) onDest(r)
//  getSettings() setSettings(patch) testKey()->{ok,status} authState()->'in'|'out'|'expired' signIn() signOut() clearAll()
import { on } from './bus.js';
import { etaMin, iconFor } from './missions.js'; import { CATS, KEYS as CK, blip } from './icons.js';
export const fmtTime = (t) => { const d = new Date(t), h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
export const fmtDist = (m) => { m = Math.round(m / 10) * 10; return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`; };
export const fmtEta = (m) => `${etaMin(m)} min`;
const KEYS = { p: 'add', r: 'recenter', v: 'view', t: 'tour', s: 'settings', escape: 'esc' };
export const keyMap = (e) => {
  const a = !(e.metaKey || e.ctrlKey || e.altKey) && KEYS[String(e.key).toLowerCase()];
  return !a || (a !== 'esc' && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) ? null : a;
};
export const mapsUrl = ([lon, lat], ua = '') => /iPhone|iPad|Mac/.test(ua)
  ? `https://maps.apple.com/?daddr=${lat},${lon}` : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;
export const keyMsg = (r) => r?.msg || 'No network'; // settings.testKey returns {ok,status,msg}
const $ = (t, c, x, a) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; for (const k in a) e.setAttribute(k, a[k]); return e; };
const ic = (n) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', `#i-${n}`); s.append(u); return s; };
const btn = (c, label, fn, ...kids) => { const b = $('button', c, label, { type: 'button' }); b.append(...kids); b.onclick = fn; return b; };
const field = (label, a) => { const l = $('label', '', label), i = $('input', '', null, { autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', ...a }); l.append(i); return [l, i]; };
export const range = (s, e, allDay) => { const d = new Date(s); if (allDay) return `${d.toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' })} · All day`;
  const day = d.toDateString() === new Date().toDateString() ? '' : d.toLocaleDateString('en-CA', { weekday: 'short' }) + ' ';
  return `${day}${fmtTime(s)} – ${fmtTime(e)}`; };

export function initHUD(root, h = {}) {
  const call = (k, ...a) => h[k]?.(...a), nums = {}, btns = {}, flip = (b) => { const o = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', o); return o; };
  const clock = $('span'), chip = $('span', 'chip'), cnt = $('span', 'cnt', '0 / 0'), tag = $('div', 'tag'), tip = $('div', 'toast', null, { role: 'status' });
  const sheet = $('section', 'sheet', null, { role: 'dialog', tabindex: '-1' });
  chip.hidden = tag.hidden = tip.hidden = sheet.hidden = true;
  const tick = () => { clock.textContent = fmtTime(Date.now()); }; tick(); setInterval(tick, 15000);
  const lf = $('div', 'lf'); lf.append(clock, chip);
  const top = $('header', 'top'); top.append(lf, $('span', 'mid', 'MAP'), cnt);
  const legend = $('nav', 'legend', null, { 'aria-label': 'Layers' });
  for (const [k, i, l] of [['main', 'star', 'Main missions'], ['side', 'flag', 'Side missions'], ['other', 'dots', 'Other'], ['places', 'bookmark', 'Your places']]) {
    nums[k] = $('b', '', 0);
    const b = btn('row', null, () => k === 'other' ? call('onOther') : call('onLayer', k, flip(b)), ic(i), $('span', '', l), nums[k]);
    if (k !== 'other') b.setAttribute('aria-pressed', 'true');
    legend.append(b);
  }
  const tl = $('div', 'tl'); tl.append(legend, btn('plus', null, () => act.add(), ic('plus'))); tl.lastChild.setAttribute('aria-label', 'Add location');
  const act = {
    add: () => showSearch(), recenter: () => call('onRecenter'), tour: () => call('onTour'), settings: () => showSettings(), esc: () => close(),
    view: () => call('on3D', flip(btns.view)),
  };
  const ctl = $('div', 'ctl');
  for (const [k, l, i, key] of [['add', 'Add location', 'plus', 'P'], ['recenter', 'Recenter', 'recenter', 'R'], ['view', '3D view', 'cube', 'V'], ['tour', 'Tour', 'play', 'T'], ['settings', 'Settings', 'gear', 'S']]) {
    const bub = $('span', 'key'); bub.append($('kbd', '', key), ic(i));
    btns[k] = btn('', null, act[k], $('span', '', l), bub);
    if (k === 'view') btns[k].setAttribute('aria-pressed', 'false');
    ctl.append(btns[k]);
  }
  root.replaceChildren(top, tl, ctl, tag, sheet, tip);
  on('follow:change', (d) => btns.recenter.classList.toggle('alert', !d.on));
  on('ui:mode', (d) => { root.dataset.mode = d.mode; });
  on('auth:change', () => refreshAuth?.());
  document.addEventListener('keydown', (e) => { const a = keyMap(e); if (a) { if (a !== 'esc') e.preventDefault(); act[a](); } });

  let prev, refreshAuth, tt, stop;
  function open(title, ...nodes) {
    if (sheet.hidden) prev = document.activeElement;
    const x = btn('', null, close, ic('x')); x.setAttribute('aria-label', 'Close');
    const hd = $('div', 'sh'); hd.append($('h2', '', title), x);
    sheet.replaceChildren(hd, ...nodes.filter(Boolean)); sheet.setAttribute('aria-label', title); sheet.hidden = false; sheet.focus();
  }
  function close() {
    if (sheet.hidden) return;
    sheet.hidden = true; sheet.replaceChildren(); refreshAuth = null; stop?.(); stop = null; prev?.isConnected && prev.focus(); call('onClose');
  }
  const toast = (s) => { tip.textContent = s; tip.hidden = false; clearTimeout(tt); tt = setTimeout(() => { tip.hidden = true; }, 3200); };
  const rows = (items, tap) => { const ul = $('div', 'list');
    for (const it of items) { const t = $('span'); t.append($('span', '', it.title ?? it.name), ...[it.sub ?? it.addr].filter(Boolean).map((s) => $('small', '', s)));
      const r = btn('li', null, () => tap(it, r), t); if (it.dist != null) r.append($('b', '', tap.eta ? fmtEta(it.dist) : fmtDist(it.dist))); ul.append(r); }
    return ul; };

  function showCard(m) {
    const acts = $('div', 'acts');
    if (m.lonlat) acts.append(btn('btn btn--primary', 'Route', () => call('onRoute', m)),
      $('a', 'btn', 'Open in Maps', { href: mapsUrl(m.lonlat, navigator.userAgent), target: '_blank', rel: 'noopener' }));
    open(m.title, m.start && $('p', 'meta', range(m.start, m.end, m.allDay)), m.location && $('p', 'meta', m.location), acts);
  }
  function showList(title, items) {
    const tap = (it) => it.onTap?.(it); tap.eta = true;
    open(title, items.length ? rows(items, tap) : $('p', 'meta', 'Nothing to show.'));
  }
  function showSearch(o = {}) {
    let sel = o.lonlat ? { name: o.name || '', lonlat: o.lonlat } : null;
    const [ql, q] = field('Search address or place', { type: 'search' }), [nl, nm] = field('Name', { type: 'text', maxlength: '60' });
    const res = $('div', 'list'), save = btn('btn btn--primary', 'Save place', () => {
      call('onSavePlace', { name: nm.value.trim() || sel.name || 'Saved place', lonlat: sel.lonlat, cat }); close(); toast('Place saved'); });
    save.disabled = !sel; nm.value = sel?.name || '';
    let cat, tch = false; // icon picker: 16 category blips (constant markup from icons.js, no user text); auto-suggested from the name until the user taps one
    const picks = $('div', 'picks', null, { role: 'group', 'aria-label': 'Icon' }), mark = (c) => { cat = c; for (const b of picks.children) b.setAttribute('aria-pressed', b.dataset.c === c); }, suggest = () => tch || mark(iconFor(nm.value));
    for (const k of CK) { const b = btn('pick', null, () => { tch = true; mark(k); }, $('span', '', CATS[k].n)); b.dataset.c = k; b.insertAdjacentHTML('afterbegin', blip(k, { px: 36 })); picks.append(b); }
    nm.oninput = suggest; suggest();
    let n = 0, dt; stop = () => { clearTimeout(dt); n++; }; // close(): no stray search
    const run = async () => {
      const id = ++n; res.replaceChildren($('p', 'meta', 'Searching…'));
      const r = await Promise.resolve(h.onSearch?.(q.value.trim())).catch(() => null);
      if (id !== n) return;
      res.replaceChildren(r ? (r.length ? rows(r.slice(0, 5), (it, b) => {
        if (o.dest) { call('onDest', it); close(); return; }
        sel = it; nm.value = it.name; suggest(); save.disabled = false; res.querySelectorAll('.li').forEach((x) => x.setAttribute('aria-pressed', x === b));
      }) : $('p', 'meta', 'No matches.')) : $('p', 'meta', 'Search failed. Try again.'));
    };
    q.onkeydown = (e) => { if (e.key === 'Enter' && !o.dest) run(); };
    q.oninput = () => { if (!o.dest) return; clearTimeout(dt); n++; if (q.value.trim().length < 3) return res.replaceChildren(); dt = setTimeout(run, 300); }; // dest: typeahead, min 3 chars, 300ms debounce
    const pick = btn('btn', 'Pick on map', () => { close(); call('onPick', (lonlat) => showSearch({ lonlat })); });
    const acts = $('div', 'acts'); acts.append(pick, save);
    open(o.dest ? 'Go to' : 'Add location', ql, res, !o.dest && nl, !o.dest && picks, !o.dest && acts);
  }
  function showSettings() {
    const s = h.getSettings?.() || {}, msg = $('p', 'msg', null, { role: 'status' });
    const [kl, key] = field('TomTom key', { type: 'password' }), [cl, cid] = field('Google Client ID (public)', { type: 'text' });
    key.value = s.tomtomKey || ''; cid.value = s.googleClientId || '';
    const store = () => call('setSettings', { tomtomKey: key.value.trim(), googleClientId: cid.value.trim() });
    key.onchange = cid.onchange = store;
    const show = btn('btn', 'Show', () => { const v = key.type === 'password'; key.type = v ? 'text' : 'password'; show.textContent = v ? 'Hide' : 'Show'; show.setAttribute('aria-pressed', v); });
    show.setAttribute('aria-pressed', 'false');
    const kf = $('div', 'fld'); kf.append(key, show); kl.append(kf);
    const test = btn('btn', 'Test key', async () => {
      store(); test.disabled = true; msg.textContent = 'Testing…';
      msg.textContent = keyMsg(await Promise.resolve(h.testKey?.()).catch(() => null)); test.disabled = false; });
    const st = $('span', 'meta'), g = btn('btn', '', async () => {
      store(); const a = h.authState?.();
      if (a === 'in') { await h.signOut?.(); refreshAuth(); } else if (cid.value.trim()) call('signIn'); else msg.textContent = 'Add a Client ID first.'; });
    refreshAuth = () => { const a = h.authState?.() || 'out'; st.textContent = { in: 'Connected', expired: 'Expired', out: 'Not connected' }[a]; g.textContent = a === 'in' ? 'Sign out' : a === 'expired' ? 'Reconnect' : 'Sign in'; };
    refreshAuth();
    const gr = $('div', 'sec'); gr.append($('p', 'meta', 'Google Calendar'), st, $('div', 'acts'));
    gr.lastChild.append(g);
    let armed = 0;
    const clr = btn('btn btn--danger', 'Clear data', async () => {
      if (!armed) { armed = setTimeout(() => { armed = 0; clr.textContent = 'Clear data'; }, 4000); clr.textContent = 'Tap again to erase everything'; return; }
      clearTimeout(armed); await h.clearAll?.(); close(); toast('Data cleared'); });
    const cr = $('div', 'sec'); cr.append($('p', 'meta', 'Keys stay on this device. The TomTom key is sent only to api.tomtom.com.'), $('div', 'acts'));
    cr.lastChild.append(test, clr);
    open('Settings', kl, cl, msg, gr, cr);
  }
  return {
    setCounts: (c) => { for (const k in nums) nums[k].textContent = Array.isArray(c[k]) ? c[k].length : +c[k] || 0; },
    setTour: (i, n) => { cnt.textContent = `${i} / ${n}`; },
    setStreet: (n) => { tag.textContent = n || ''; tag.hidden = !n; },
    setOffline: (v) => { chip.hidden = !v; chip.textContent = v === 'stale' ? 'Stale' : 'Offline'; },
    showCard, showList, showSearch, showSettings, toast, close,
  };
}
