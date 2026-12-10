// Route card (F20): bottom sheet, tabs DRIVE/WALK/TRANSIT, alternatives, START. DOM via textContent only.
// init(root,h) h (all optional): onStart(route,dest) onRetry() onSettings() onSelect(route) onClose() onTraffic(on)
//   handoff(dest)->url (transit) hasKey()->bool traffic()->bool now()->ms
// Bus in: dest:set->open, route:result->setRoutes, dest:clear->close, traffic:toggle. Out: route:select, traffic:toggle.
// setRoutes(null)=loading; setRoutes(all)={drive,walk}; setRoutes(null,{code})=error ('nokey' -> key CTA).
import { on, emit } from './bus.js';
import { fmtTime } from './hud.js';
export const TABS = [['drive', 'Drive'], ['walk', 'Walk'], ['transit', 'Transit']];
export const mins = (s) => Math.max(1, Math.round(s / 60));
export const km = (m) => `${(m / 1000).toFixed(1)} km`;
export const trafficText = (r) => (r.dur - r.base >= 120 ? `+${mins(r.dur - r.base)} min traffic` : 'No delay');
const errText = (e) => (e.status === 401 || e.status === 403 ? 'Key rejected or domain not whitelisted.' : e.status === 429 ? 'Quota used up.' : MSG[e.code] || 'Could not get a route.');
const MSG = { cap: 'TomTom daily limit reached. Try tomorrow.', upstream: 'Routing is unavailable right now.', net: 'No network.' };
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
  const traf = btn('btn rc-traf', null, () => { setTraf(traf.getAttribute('aria-pressed') !== 'true'); h.onTraffic?.(isTraf()); emit('traffic:toggle', { on: isTraf() }); }, { 'aria-pressed': 'false' });
  traf.append(ic('traffic'), $('span', '', 'Traffic'));
  const go = btn('btn btn--primary rc-go', 'START', () => { const r = cur(); if (r) h.onStart?.(r, S.dest); });
  const foot = $('div', 'rc-foot'); foot.append(traf, go);
  card.append(hd, tabs, body, foot, $('p', 'rc-attr', '© TomTom'));
  card.hidden = true; root.append(card);
  const isTraf = () => traf.getAttribute('aria-pressed') === 'true', setTraf = (v) => traf.setAttribute('aria-pressed', !!v);
  const list = () => S.all?.[S.tab] || [], cur = () => list()[S.sel[S.tab]];
  const key = () => h.hasKey?.() !== false;

  function select(i) { S.sel[S.tab] = i; render(); const r = cur(); if (r) { h.onSelect?.(r); emit('route:select', { route: r }); } }
  function pick(k) { S.tab = k; render(); const r = cur(); if (r && k !== 'transit') { h.onSelect?.(r); emit('route:select', { route: r }); } }
  function retry() { S.err = null; S.all = null; render(); h.onRetry?.(); }

  function ready() {
    const r = cur(), fast = Math.min(...list().map((q) => q.dur)), f = $('div', 'rc-main');
    const eta = $('p', 'rc-eta', `${mins(r.dur)} min`), meta = $('p', 'meta', `${km(r.len)} · Arrive ${fmtTime(now() + r.dur * 1000)}`);
    f.append(eta, meta);
    if (S.tab === 'drive') f.append($('p', 'rc-delay' + (r.dur - r.base >= 120 ? ' is-slow' : ''), trafficText(r)));
    const alts = $('div', 'list');
    list().forEach((q, i) => {
      if (i === S.sel[S.tab] || alts.children.length >= 2) return;
      const d = Math.round((q.dur - fast) / 60), t = `${mins(q.dur)} min · ${km(q.len)}`, dl = d > 0 ? `+${d} min` : 'Fastest';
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
    if ((S.err?.code === 'nokey' && !S.err.status) || (!S.all && !key())) return [$('p', 'meta', 'Routing needs a TomTom key.'), btn('btn btn--primary rc-big', 'Add TomTom key', () => h.onSettings?.())];
    if (S.err) return [$('p', 'rc-err', errText(S.err), { role: 'alert' }), btn('btn rc-big', 'Retry', retry)];
    if (!S.all) return [$('div', 'rc-sk', null, { 'aria-busy': 'true', 'aria-label': 'Loading route' }), $('div', 'rc-sk rc-sk--s')];
    if (!cur()) return [$('p', 'meta', 'No route found.'), btn('btn rc-big', 'Retry', retry)];
    return ready();
  }
  function render() {
    for (const [k] of TABS) { tb[k].setAttribute('aria-selected', k === S.tab); tb[k].tabIndex = k === S.tab ? 0 : -1; }
    body.replaceChildren(...view());
    go.hidden = traf.hidden = S.tab === 'transit';
    go.disabled = !cur(); traf.disabled = !key(); traf.hidden ||= S.tab !== 'drive';
  }
  tabs.onkeydown = (e) => { const i = TABS.findIndex(([k]) => k === S.tab), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { pick(TABS[(i + d + 3) % 3][0]); tb[S.tab].focus(); } };

  function open(dest) {
    S.dest = dest; S.all = null; S.err = null; S.tab = 'drive'; S.sel = { drive: 0, walk: 0 };
    title.textContent = dest?.name || 'Route'; setTraf(h.traffic?.()); render();
    if (card.hidden) { card.hidden = false; card.focus(); }
  }
  function setRoutes(all, err) { S.all = all || null; S.err = err || null; S.sel = { drive: 0, walk: 0 }; render(); }
  function close() { if (card.hidden) return; card.hidden = true; h.onClose?.(); }
  on('dest:set', (d) => open(d)); on('route:result', (d) => setRoutes(d?.all || d));
  on('dest:clear', () => { if (!card.hidden) { card.hidden = true; } });
  on('nav:start', () => { card.hidden = true; });
  on('traffic:toggle', (d) => setTraf(d.on));
  return { open, setRoutes, close };
}
