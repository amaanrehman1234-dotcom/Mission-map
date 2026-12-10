// App wiring (PRD §5, §7.1): glue only. Modules talk via callbacks + bus; no business logic lives here.
import * as bus from './bus.js'; import * as S from './settings.js'; import * as auth from './auth.js'; import * as calendar from './calendar.js';
import * as missions from './missions.js'; import * as geocode from './geocode.js'; import * as loc from './location.js'; import * as route from './route.js';
import * as nav from './nav.js'; import * as voice from './voice.js'; import { dist } from './geom.js'; import { createMap } from './map.js';
import { init as ovInit } from './overlays.js'; import * as navmap from './navmap.js'; import { initHUD } from './hud.js'; import * as routecard from './routecard.js'; import * as navhud from './navhud.js';
const CFG = { HOME: { lonlat: [-79.3832, 43.6532], zoom: 11 }, DECL: -10.5, GOOGLE_CLIENT_ID: '' };
const ls = localStorage, $ = (id) => document.getElementById(id);
const json = (k, d) => { try { return JSON.parse(ls.getItem(k)) ?? d; } catch { return d; } };
const cid = () => S.get().googleClientId || CFG.GOOGLE_CLIENT_ID;
const here = () => fix?.lonlat || CFG.HOME.lonlat; // this session's fix only (never stale mm.lastfix) for sort/search/geocode bias
const pref = () => ls.getItem('mm.traffic') !== 'false'; // F21.3: ON by default, user toggle persists
const authState = () => (auth.token() && !rej ? 'in' : ls.getItem('mm.gtoken') || sessionStorage.getItem('mm.gfail') ? 'expired' : 'out');
const ST = { main: true, side: true, places: true };
let events = json('mm.events', []), places = json('mm.places', []), M = {}, coords = new Map(), rej = false, busy = false, pend = new Map();
let navRun = null, dest = null, mk = null, rid = 0, hd = 0, fix = null, pick = null, ti = 0, started = false, sortT = 0, sortP = null;
auth.init(cid());
const hash = location.hash; // F16.3: hash cleared right away, parsed below once the HUD can toast
if (hash) history.replaceState(null, '', location.pathname + location.search);
const map = createMap($('map'), CFG.HOME), gm = map.getMap(), nm = navmap.init(gm);
const ov = ovInit(gm, { key: S.get().tomtomKey }); // re-adds its layers on styledata
const hud = initHUD($('hud'), {
  onLayer: (k, on) => { ST[k] = on; apply(); },
  onOther: () => hud.showList('Other events', M.other.map((e) => ({ title: e.title, sub: e.location || 'No location' }))),
  onRecenter: () => { start_(); nm.setFollow(true); const f = loc.last(); if (f) map.flyTo(f.lonlat); else { map.flyTo(CFG.HOME.lonlat, { zoom: CFG.HOME.zoom }); hud.toast('No location yet'); } },
  on3D: (on) => !navRun && map.toggle3D(on),
  onTour: () => {
    const n = M.main.length;
    if (!n) return hud.toast('No missions today');
    const m = [...M.main].sort((a, b) => a.start - b.start)[(ti = (ti % n) + 1) - 1]; // F11: start order
    map.flyTo(m.lonlat); map.setSelection(m.id); hud.showCard(m); hud.setTour(ti, n);
  },
  onRoute: (m) => { hud.close(); setDest({ name: m.title, lonlat: m.lonlat, src: m.kind === 'place' ? 'place' : 'mission' }); },
  onClose: () => map.setSelection(null),
  onSearch: (q) => geocode.search(q, here(), { key: () => S.get().tomtomKey }).then((r) => r.map((x) => ({ ...x, dist: dist(here(), x.lonlat) }))),
  onPick: (cb) => { pick = cb; },
  onSavePlace: (p) => { places.push({ id: 'p' + Date.now(), ...p }); ls.setItem('mm.places', JSON.stringify(places)); apply(); },
  onDest: (r) => setDest({ name: r.name, lonlat: r.lonlat, src: 'search' }),
  getSettings: () => S.get(), setSettings: (p) => S.set(p), testKey: () => S.testKey(), authState,
  signIn: () => auth.signIn(), signOut: () => auth.signOut(), clearAll: () => S.clearAll({ revoke: auth.signOut }),
});
const card = routecard.init($('hud'), {
  onStart: start, onRetry: fetchRoutes, onSettings: () => { card.close(); hud.showSettings(); }, onSelect: (r) => draw(r),
  onClose: () => bus.emit('dest:clear'), handoff: (d) => route.handoffUrl(here(), d.lonlat), hasKey: () => !!S.get().tomtomKey, traffic: pref,
});
navhud.init($('hud'), { onEnd: () => navRun?.end(), onRecenter: () => { nm.setFollow(true); nm.setNavCamera(true, hd); }, onMute: (on) => voice.setMute(on) });
// Extra controls the HUD has no slot for (reuse .ctl: hidden in NAV mode and under sheets).
const ab = Object.assign(document.createElement('div'), { className: 'ctl ctl--top' });
const btn = (t, fn) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: t, onclick: fn }); ab.append(b); return b; };
btn('Go to', () => hud.showSearch({ dest: true }));
const allow = btn('Allow location', () => start_()), cmp = btn('Enable compass', async () => { if (await loc.requestCompass()) cmp.hidden = true; else hud.toast('Compass off'); });
const rc = btn('Reconnect Google', () => auth.signIn('none'));
const tb = btn('Traffic', () => (ov.state().disabled ? hud.showSettings() : bus.emit('traffic:toggle', { on: !ov.state().on })));
const toggle = (label, set) => { const b = btn(label, () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', v); set(v); }); b.setAttribute('aria-pressed', 'true'); set(true); };
toggle('Cams', (v) => ov.setCams(v)); toggle('Closures', (v) => ov.setClosures(v)); // default ON
const syncTr = () => { const t = ov.state(); tb.textContent = t.label; tb.setAttribute('aria-pressed', t.on); };
const tr = (on) => { ov.setTraffic(on); syncTr(); }; // false when no key
cmp.hidden = !globalThis.DeviceOrientationEvent; $('hud').append(ab);
const banner = () => { rc.hidden = !(cid() && (authState() === 'expired' || rej)); };
function start_() { if (!started) { started = true; allow.hidden = true; loc.start({ decl: CFG.DECL }); } } // tap only (F17.1)
function apply() {
  const c = missions.classify(events, places, Date.now(), coords), at = here();
  for (const k of ['main', 'side', 'places']) c[k] = missions.sortByDistance(c[k], at);
  M = c;
  map.setMissions([...(ST.main ? c.main : []), ...(ST.side ? c.side : [])]); map.setPlaces(ST.places ? c.places : []);
  hud.setCounts(c); hud.setTour(ti = Math.min(ti, c.main.length), c.main.length);
}
async function refresh() {
  if (busy) return;
  busy = true; geocode.newRefresh();
  const r = await calendar.loadEvents(Date.now(), { token: auth.token });
  busy = false; events = r.events; rej = r.code === 401; hud.setOffline(navigator.onLine === false ? 'offline' : r.stale && (r.code !== 'noauth' || events.length) && 'stale');
  banner(); apply();
  for (const { location: l } of events) { // one in-flight lookup per location; duplicates await the same promise
    if (!l || coords.has(l)) continue;
    if (!pend.has(l)) pend.set(l, geocode.geocode(l, { near: here() }).finally(() => pend.delete(l)));
    pend.get(l).then((ll) => { if (ll) { coords.set(l, ll); apply(); } });
  }
}
const setDest = (d) => navRun || bus.emit('dest:set', d);
const draw = (r) => { nm.drawRoute(r, { traffic: r.mode === 'drive' }); tr(r.mode === 'drive' && pref()); };
async function fetchRoutes() {
  const id = ++rid;
  let all; card.setRoutes(null);
  if (!fix) { card.setRoutes(null, { code: 'nofix' }); return hud.toast(started ? 'Waiting for your location' : 'Allow location to get a route'); } // never route from a stale fix
  try { all = await route.getAll(here(), dest.lonlat); } catch (e) {
    if (id === rid) { card.setRoutes(null, { code: e.code, status: e.status }); if (e.code === 'cap') hud.toast('TomTom limit reached'); }
    return;
  }
  if (id === rid) { card.setRoutes(all); draw(all.drive[0]); }
}
function start(r, d) { // START tap: voice must be primed inside the gesture; nav:start BEFORE nav.start so the HUD is shown first
  voice.setup({}); voice.prime(); bus.emit('nav:start', { route: r, dest: d });
  navRun = nav.start(r, d, { toast: hud.toast });
}
bus.on('dest:set', (d) => {
  dest = d; mk?.remove();
  mk = new globalThis.maplibregl.Marker({ element: Object.assign(document.createElement('div'), { className: 'pin pin--main' }), anchor: 'bottom' }).setLngLat(d.lonlat).addTo(gm);
  bus.emit('ui:mode', { mode: 'route' }); fetchRoutes();
});
bus.on('dest:clear', () => { rid++; dest = null; mk?.remove(); nm.clearRoute(); tr(false); if (!navRun) bus.emit('ui:mode', { mode: 'browse' }); });
bus.on('traffic:toggle', ({ on }) => { ls.setItem('mm.traffic', on); tr(on); });
bus.on('nav:start', ({ route: r }) => { bus.emit('ui:mode', { mode: 'nav' }); draw(r); nm.setNavCamera(true, hd); });
bus.on('nav:reroute', ({ route: r }) => nm.drawRoute(r, { traffic: r.mode === 'drive' }));
bus.on('nav:end', () => { navRun = null; nm.setNavCamera(false); nm.setFollow(true); bus.emit('dest:clear'); }); // END and arrival both land here
bus.on('loc:fix', (f) => {
  fix = f; nm.setUser(f); navRun?.feed(f);
  const t = Date.now();
  if (!sortP || (t - sortT >= 5000 && dist(sortP, f.lonlat) >= 50)) { sortT = t; sortP = f.lonlat; apply(); } // F17.7 re-sort throttle
});
bus.on('loc:heading', (d) => { hd = d.deg; if (fix) nm.setUser(fix, hd); });
bus.on('loc:error', ({ code }) => code === 1 && hud.toast('Location off. Settings > Privacy > Location'));
bus.on('auth:change', ({ state }) => { if (state === 'out') { events = []; apply(); } else if (state === 'in') refresh(); banner(); });
bus.on('settings:change', ({ key }) => {
  if (key === '*') return setTimeout(() => location.reload(), 900); // clear data = back to first run
  ov.setKey(S.get().tomtomKey); syncTr(); auth.init(cid()); banner();
});
gm.on('moveend', () => hud.setStreet(map.streetAt(nm.isFollow() && fix ? fix.lonlat : undefined)));
map.onPin((m) => { map.setSelection(m.id); hud.showCard(m); });
map.onTap((ll) => { const p = pick; pick = null; if (p) p(ll); else hud.close(); });
map.onLongPress((ll) => setDest({ name: 'Dropped pin', lonlat: ll, src: 'longpress' }));
document.addEventListener('keydown', (e) => e.key === 'Escape' && !navRun && card.close()); // P R V T S handled by hud.keyMap
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh());
for (const n of ['online', 'offline']) addEventListener(n, () => refresh());
setInterval(refresh, 10 * 6e4);
syncTr();
if (/access_token|error=/.test(hash) && !auth.handleReturn(hash) && hash.includes('access_token')) hud.toast('Sign-in failed');
if (!S.get().tomtomKey) hud.showSettings(); // first run
apply(); banner(); refresh();
if ('serviceWorker' in navigator) { const sw = navigator.serviceWorker, had = !!sw.controller; let r = false; sw.register('sw.js', { updateViaCache: 'none' }).catch(() => {}); sw.addEventListener('controllerchange', () => { if (had && !r) { r = true; location.reload(); } }); }
