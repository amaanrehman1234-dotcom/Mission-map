// NAV HUD (F22, F25): turn tile, lanes, bottom bar, offroute, arrival splash. DOM via textContent only.
// init(root,h) h (all optional): onEnd() onRecenter() onMute(on)
// Bus in: nav:start->show, nav:step, nav:progress, nav:offroute, nav:arrive(+dest from nav:start), nav:end->hide,
//   follow:change, voice:mute. All idempotent, so app.js may also call the methods.
import { on } from './bus.js';
import { icon } from './maneuvers.js';
import { fmtTime, fmtDist } from './hud.js';
export const turnDist = (m) => fmtDist(m).split(' ');
export const left = ({ remS, remM }) => [String(Math.max(1, Math.ceil(remS / 60))), (remM / 1000).toFixed(1)];
export const onTime = (d) => (d > 0 ? `+${Math.round(d)} min` : 'On time');
const $ = (t, c, x, a) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; for (const k in a) e.setAttribute(k, a[k]); return e; };
const ic = (n) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', `#i-${n}`); s.append(u); return s; };
const SPK = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zM17 9a4 4 0 010 6M19.5 6.5a8 8 0 010 11"/></svg>';
const dat = (c, n, u) => { const d = $('p', `nv-d ${c}`), v = $('b', '', n); d.append(v, $('span', '', u)); return [d, v]; };

export function init(root, h = {}) {
  let dest = null, armed = 0, held = 0, auto = 0;
  const nv = $('div', 'nv'), tile = $('section', 'nv-tile'), ico = $('div', 'nv-ico'), num = $('b'), unit = $('span'), street = $('p', 'nv-st'), then = $('p', 'nv-then');
  const dist = $('p', 'nv-dist'); dist.append(num, unit);
  const col = $('div', 'nv-col'); col.append(dist, street, then); tile.append(ico, col);
  const lanes = $('div', 'nv-lanes', null, { role: 'img', 'aria-label': 'Lane guidance' }), rr = $('p', 'nv-rr', 'REROUTING', { role: 'status' }), top = $('div', 'nv-top');
  lanes.hidden = rr.hidden = true; top.append(tile, lanes, rr);
  const bar = $('footer', 'nv-bar'), data = $('div', 'nv-data');
  const [aD, aV] = dat('nv-arr', '--', ''), [mD, mV] = dat('', '--', 'min'), [kD, kV] = dat('', '--', 'km');
  data.append(aD, mD, kD);
  const cb = (c, l, fn, ...k) => { const b = $('button', `nv-btn ${c}`, null, { type: 'button' }); b.append(...k, $('span', '', l)); b.onclick = fn; return b; };
  const rec = cb('', 'Recenter', () => h.onRecenter?.(), ic('recenter')), mute = cb('', 'Mute', () => h.onMute?.(mute.getAttribute('aria-pressed') !== 'true'));
  mute.setAttribute('aria-pressed', 'false'); mute.insertAdjacentHTML('afterbegin', SPK);
  const end = cb('nv-end', 'END', () => {
    if (held) { held = 0; return; }
    if (armed) return finish();
    end.lastChild.textContent = 'TAP AGAIN'; end.classList.add('is-armed');
    armed = setTimeout(disarm, 3000);
  }, ic('x'));
  function disarm() { clearTimeout(armed); armed = 0; end.lastChild.textContent = 'END'; end.classList.remove('is-armed'); }
  function finish() { disarm(); h.onEnd?.(); hide(); }
  let hold = 0;
  end.onpointerdown = () => { held = 0; hold = setTimeout(() => { held = 1; finish(); }, 600); };
  end.onpointerup = end.onpointerleave = end.onpointercancel = () => clearTimeout(hold);
  const ctl = $('div', 'nv-ctl'); ctl.append(rec, mute, end); bar.append(data, ctl);

  const sp = $('button', 'nv-splash', null, { type: 'button', 'aria-label': 'Dismiss' }), spW = $('span', 'nv-band'), spP = $('span', 'nv-place'), spT = $('span', 'nv-late');
  const chk = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  spW.insertAdjacentHTML('afterbegin', chk); spW.append($('span', 'nv-made', 'YOU MADE IT'));
  sp.append(spW, spP, spT); sp.hidden = true; sp.onclick = () => dismiss();
  nv.append(top, bar, sp); nv.hidden = true; root.append(nv);

  function step(s, d) {
    if (!s) return;
    ico.innerHTML = icon(s.man);
    const [n, u] = turnDist(d ?? s.len ?? 0); num.textContent = n; unit.textContent = u;
    street.textContent = s.road || (s.man === 'arrive' ? 'Destination' : ''); then.textContent = s.then || ''; then.hidden = !s.then;
    lanes.replaceChildren(...(s.lanes || []).map((l) => { const c = $('span', 'nv-lane' + (l.on ? ' is-on' : '')); c.innerHTML = icon(l.dir); return c; }));
    lanes.hidden = !s.lanes?.length;
  }
  function progress(p) { if (!p) return; const [m, k] = left(p); aV.textContent = fmtTime(p.etaMs); mV.textContent = m; kV.textContent = k; }
  function show(_r, d) {
    if (d) dest = d;
    nv.hidden = false; sp.hidden = true; nv.classList.remove('is-off'); rr.hidden = true; disarm();
    ico.replaceChildren(); num.textContent = '--'; unit.textContent = street.textContent = then.textContent = ''; then.hidden = lanes.hidden = true;
    aV.textContent = mV.textContent = kV.textContent = '--'; // live nav:step / nav:progress fill these
  }
  function hide() { clearTimeout(auto); disarm(); nv.hidden = true; sp.hidden = true; }
  function offroute(v) { rr.hidden = !v; nv.classList.toggle('is-off', !!v); }
  function dismiss() { if (sp.hidden) return; clearTimeout(auto); hide(); }
  function arrive(d, delta) {
    if (!sp.hidden) return;
    spP.textContent = (d || dest)?.name || 'Destination'; spT.textContent = onTime(delta || 0);
    nv.hidden = false; sp.hidden = false; sp.focus(); auto = setTimeout(dismiss, 4000);
  }
  on('nav:start', (d) => show(d.route, d.dest)); on('nav:step', (d) => step(d.step, d.dist)); on('nav:progress', progress);
  on('nav:offroute', (d) => offroute(d.on)); on('nav:arrive', (d) => arrive(null, d?.deltaMin)); on('nav:end', () => { if (sp.hidden) hide(); });
  on('follow:change', (d) => rec.classList.toggle('alert', !d.on)); on('voice:mute', (d) => { mute.setAttribute('aria-pressed', !!d.on); mute.lastChild.textContent = d.on ? 'Muted' : 'Mute'; });
  return { show, step, progress, offroute, arrive, hide };
}
