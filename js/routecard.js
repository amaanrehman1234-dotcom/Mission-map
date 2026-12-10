// Route card (F20): bottom sheet, tabs DRIVE/WALK/TRANSIT, alternatives, START. DOM via textContent only.
// init(root,h) h (all optional): onStart(route,dest) onRetry() onSettings() onSelect(route) onClose()
//   handoff(dest)->url (transit) hasKey()->bool now()->ms
// Bus in: dest:set->open, route:result->setRoutes, dest:clear->close. Out: route:select.
// setRoutes(null)=loading; setRoutes(all)={drive,walk}; setRoutes(null,{code})=error. No key: routes still show; drive tab gets a muted 'Add TomTom key' line.
import { on, emit } from './bus.js';
import { fmtTime } from './hud.js';
export const TABS = [['drive', 'Drive'], ['walk', 'Walk'], ['transit', 'Transit']];
export const fmtDur = (s) => { const m = Math.max(1, Math.round(s / 60)), h = Math.floor(m / 60) % 24, d = Math.floor(m / 1440);
  return d ? `${d} d${h ? ` ${h} h` : ''}` : m < 60 ? `${m} min` : `${h} h${m % 60 ? ` ${m % 60} min` : ''}`; };
export const km = (m) => `${m >= 1e5 ? Math.round(m / 1000) : (m / 1000).toFixed(1)} km`;
export const trafficText = (r) => (r.dur - r.base >= 120 ? `+${fmtDur(r.dur - r.base)} traffic` : 'No delay');
const errText = (e) => (e.status === 401 || e.status === 403 ? 'Key rejected or domain not whitelisted.' : e.status === 429 ? 'Quota used up.' : MSG[e.code] || 'Could not get a route.');
const MSG = { cap: 'Routing limit reached. Try later.', upstream: 'Routing is unavailable right now.', net: 'No network.' };
const $ = (t, c, x, a) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; for (const k in a) e.setAttribute(k, a[k]); return e; };
const ic = (n) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', `#i-${n}`); s.append(u); return s; };
const btn = (c, x, fn, a) => { const b = $('button', c, x, { type: 'button', ...a }); b.onclick = fn; return b; };

export function init(root, h = {}) {
  const S = { tab: 'drive', all: null, err: null, sel: { drive: 0, walk: 0 }, dest: null };
  const now = () => (h.now ? h.now() : Date.now());
  const card = $('section', 'sheet rc', null, { role: 'dialog', 'aria-label': 'Route', tabindex: '-1' }), title = $('h2'), body = $('div', 'rc-body', null, { 'aria-live': 'polite' });
  const x = btn('', null, () => close(), { 'aria-label': 'Close' }); x.append(ic('x'));
  const hd = $('div', 'sh'); hd.append(title, x);
  const tabs = $('div', 'rc-tabs', null, { role: 'tablist' });
  const tb = Object.fromEntries(TABS.map(([k, l]) => [k, btn('rc-tab', l, () => pick(k), { role: 'tab' })]));
  tabs.append(...Object.values(tb));
  const go = btn('btn btn--primary rc-go', 'START', () => { const r = cur(); if (r) h.onStart?.(r, S.dest); });
  const attr = $('p', 'rc-attr'); card.append(hd, tabs, body, go, attr);
  card.hidden = true; root.append(card);
  const list = () => S.all?.[S.tab] || [], cur = () => list()[S.sel[S.tab]];
  const key = () => h.hasKey?.() !== false;

  function select(i) { S.sel[S.tab] = i; render(); const r = cur(); if (r) { h.onSelect?.(r); emit('route:select', { route: r }); } }
  function pick(k) { S.tab = k; render(); const r = cur(); if (r && k !== 'transit') { h.onSelect?.(r); emit('route:select', { route: r }); } }
  function retry() { S.err = null; S.all = null; render(); h.onRetry?.(); }

  function ready() {
    const r = cur(), fast = Math.min(...list().map((q) => q.dur)), f = $('div', 'rc-main'), drive = S.tab === 'drive';
    f.append($('p', 'rc-eta', fmtDur(r.dur)), $('p', 'meta', `${km(r.len)} · Arrive ${fmtTime(now() + r.dur * 1000)}`));
    if (drive) { const slow = r.dur - r.base >= 120; if (key()) f.lastChild.append($('span', slow ? 'is-slow' : '', ` · ${trafficText(r)}`)); else f.append(btn('rc-nokey', 'No live traffic · Add TomTom key', () => h.onSettings?.())); }
    const alts = $('div', 'list');
    list().forEach((q, i) => {
      if (i === S.sel[S.tab] || alts.children.length >= 2) return;
      const dd = q.dur - fast, t = `${fmtDur(q.dur)} · ${km(q.len)}`, dl = dd >= 60 ? `+${fmtDur(dd)}` : 'Fastest';
      const b = btn('li', null, () => select(i), { 'aria-label': `Use alternative: ${t}, ${dl}` });
      b.append($('span', '', t), $('b', '', dl)); alts.append(b);
    });
    return [f, alts];
  }
  function view() {
    if (S.tab === 'transit') {
      const a = $('a', 'btn btn--primary rc-big', 'Open transit in Maps', { target: '_blank', rel: 'noopener' });
      const u = h.handoff?.(S.dest); if (u) a.href = u; else a.setAttribute('aria-disabled', 'true');
      return [$('p', 'meta', 'Transit times open in your Maps app.'), a];
    }
    if (S.err) return [$('p', 'rc-err', errText(S.err), { role: 'alert' }), btn('btn rc-big', 'Retry', retry)];
    if (!S.all) return [$('div', 'rc-sk', null, { 'aria-busy': 'true', 'aria-label': 'Loading route' }), $('div', 'rc-sk rc-sk--s')];
    if (!cur()) return [$('p', 'meta', 'No route found.'), btn('btn rc-big', 'Retry', retry)];
    return ready();
  }
  function render() {
    for (const [k] of TABS) { tb[k].setAttribute('aria-selected', k === S.tab); tb[k].tabIndex = k === S.tab ? 0 : -1; }
    body.replaceChildren(...view());
    attr.textContent = (cur()?.attr || []).join(' · ');
    go.hidden = S.tab === 'transit'; go.disabled = !cur();
  }
  tabs.onkeydown = (e) => { const i = TABS.findIndex(([k]) => k === S.tab), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { pick(TABS[(i + d + 3) % 3][0]); tb[S.tab].focus(); } };

  function open(dest) {
    S.dest = dest; S.all = null; S.err = null; S.tab = 'drive'; S.sel = { drive: 0, walk: 0 };
    title.textContent = dest?.name || 'Route'; render();
    if (card.hidden) { card.hidden = false; card.focus(); }
  }
  function setRoutes(all, err) { S.all = all || null; S.err = err || null; S.sel = { drive: 0, walk: 0 }; render(); }
  function close() { if (card.hidden) return; card.hidden = true; h.onClose?.(); }
  on('dest:set', (d) => open(d)); on('route:result', (d) => setRoutes(d?.all || d));
  on('dest:clear', () => { if (!card.hidden) { card.hidden = true; } });
  on('nav:start', () => { card.hidden = true; });
  return { open, setRoutes, close };
}
