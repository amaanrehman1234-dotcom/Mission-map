// Overlays: TomTom raster flow + incidents, Toronto GIS cameras / red-light cams / RoDARS closures, cam sheet. No speed cams (Ontario ASE ban, Bill 56), no police.
import * as bus from './bus.js';
const GIS = 'https://gis.toronto.ca/arcgis/rest/services/cot_geospatial2/MapServer/', TT = 'https://api.tomtom.com/traffic/map/4/tile/';
const OGL = '© City of Toronto (Open Government Licence – Toronto)', EMPTY = { type: 'FeatureCollection', features: [] };
const C = { fg: '#F4F6F8', dim: '#A9B3BF', ground: '#0B0F14', warn: '#F5A623' }; // mirrors style.css tokens: map paint/images can't read CSS vars
const tc = (s) => (s || '').toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const okImg = (u) => { try { const x = new URL(u); return /(^|\.)toronto\.ca$/.test(x.hostname) ? (x.protocol = 'https:', x.href) : ''; } catch { return ''; } }; // data URL host allow-list
const tile = (c, d) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="1.5" y="1.5" width="21" height="21" rx="6" fill="${C.ground}" stroke="${c}" stroke-width="2"/>${d}</svg>`;
const ICON = { 'ov-cams': tile(C.fg, `<path fill="${C.fg}" d="M5.5 8.5h8v7h-8zM13.5 11l5-2.5v7l-5-2.5z"/>`), 'ov-rlc': tile(C.dim, `<g fill="${C.dim}"><circle cx="12" cy="6.5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="17.5" r="2"/></g>`) }; // camera vs traffic light: shape, not hue
export const LAYERS = {
  cams: { id: 3, min: 13, f: 'MAINROAD,CROSSROAD,IMAGEURL', name: (p) => [p.MAINROAD, p.CROSSROAD].map(tc).filter(Boolean).join(' & ') },
  rlc: { id: 25, min: 13, f: 'NAME', name: (p) => p.NAME || 'Red-light camera' },
  closures: { id: 77, min: 11, f: 'CLOSURE_LOCATION,MAIN_ROAD,START_DATE,END_DATE', name: (p) => p.CLOSURE_LOCATION || p.MAIN_ROAD || 'Road closure' },
};
// GeoJSON -> clean FeatureCollection {name,img?}. Drops bad geometry, cams without a trusted image, closures not active at `now`.
export function norm(kind, gj, now = Date.now()) {
  const L = LAYERS[kind];
  const features = (gj?.features || []).flatMap((f) => {
    const g = f?.geometry, p = f?.properties || {}, c = g?.coordinates, img = okImg(p.IMAGEURL);
    const ok = kind === 'closures' ? /^(Multi)?LineString$/.test(g?.type) && c?.length && !(p.START_DATE > now || p.END_DATE < now) : g?.type === 'Point' && c?.length >= 2 && c.every(Number.isFinite);
    return ok && (kind !== 'cams' || img) ? [{ type: 'Feature', geometry: g, properties: { name: L.name(p), ...(img && { img }) } }] : [];
  });
  return { type: 'FeatureCollection', features };
}
// Rounded-out bbox: cache key + privacy (never send exact view).
export const bbox = (m) => { const b = m.getBounds(), r = (n, f) => Math[f](n * 100) / 100; return [r(b.getWest(), 'floor'), r(b.getSouth(), 'floor'), r(b.getEast(), 'ceil'), r(b.getNorth(), 'ceil')]; };
export function loader(fetchFn, now, ttl = 600000) { // 10 min cache per kind+bbox
  const cache = new Map();
  return async (kind, bb) => {
    const k = `${kind}|${bb}`, hit = cache.get(k);
    if (hit && now() - hit.t < ttl) return hit.d;
    const q = new URLSearchParams({ where: '1=1', outFields: LAYERS[kind].f, geometry: bb.join(','), geometryType: 'esriGeometryEnvelope', inSR: 4326, spatialRel: 'esriSpatialRelIntersects', outSR: 4326, f: 'geojson', resultRecordCount: 2000 });
    const r = await fetchFn(`${GIS}${LAYERS[kind].id}/query?${q}`);
    if (!r.ok) throw new Error(`GIS ${r.status}`);
    const d = norm(kind, await r.json(), now());
    cache.set(k, { t: now(), d });
    return d;
  };
}
export function throttle(fn, ms, now = Date.now, st = setTimeout) { // leading + one trailing call
  let last = -Infinity, t = 0;
  return () => { const w = last + ms - now(); if (w <= 0) { last = now(); fn(); } else if (!t) t = st(() => { t = 0; last = now(); fn(); }, w); };
}
export const trafficState = (key, on) => ({ disabled: !key, label: key ? 'Traffic' : 'Add TomTom key', on: !!(key && on) });
export const ago = (ms) => { const m = Math.floor(ms / 60000); return m < 1 ? 'just now' : `${m} min ago`; };
const RASTER = { flow: 'flow/relative0-dark', inc: 'incidents/s1' }; // TomTom raster: CORS ok, dark flow for dark UI
export function init(map, deps = {}) {
  const f = deps.fetch || globalThis.fetch?.bind(globalThis), now = deps.now || Date.now, b = deps.bus || bus, doc = deps.document || globalThis.document;
  const load = loader(f, now), on = {}, data = {};
  let key = deps.key || '', wantTr = false, sh, iv, prev;
  const add = (k) => {
    const id = `ov-${k}`, L = LAYERS[k];
    if (map.getSource(id)) return;
    const before = map.getLayer('road-label') ? 'road-label' : undefined;
    if (RASTER[k]) {
      map.addSource(id, { type: 'raster', tileSize: 256, maxzoom: 14, attribution: '© TomTom', tiles: [`${TT}${RASTER[k]}/{z}/{x}/{y}.png?key=${encodeURIComponent(key)}`] });
      map.addLayer({ id, type: 'raster', source: id, maxzoom: 16 }, before); // hidden z > 15 (F21.4)
      return;
    }
    map.addSource(id, { type: 'geojson', data: data[k] || EMPTY, attribution: OGL });
    if (k === 'closures') return map.addLayer({ id, type: 'line', source: id, minzoom: L.min, paint: { 'line-color': C.warn, 'line-width': 4, 'line-dasharray': [2, 1.5] } }, before);
    const ic = k === 'cams' ? 'ov-cams' : 'ov-rlc';
    if (!map.hasImage(ic)) { const im = new (deps.Image || globalThis.Image)(48, 48); im.onload = () => map.hasImage(ic) || map.addImage(ic, im, { pixelRatio: 2 }); im.src = `data:image/svg+xml,${encodeURIComponent(ICON[ic])}`; }
    map.addLayer({ id, type: 'symbol', source: id, minzoom: L.min, layout: { 'icon-image': ic, 'icon-allow-overlap': true } });
  };
  const drop = (k) => { try { map.getLayer(`ov-${k}`) && map.removeLayer(`ov-${k}`); map.getSource(`ov-${k}`) && map.removeSource(`ov-${k}`); } catch { /* style gone */ } };
  const sync = () => Object.keys(on).forEach((k) => { if (!on[k]) return drop(k); try { add(k); } catch { /* style loading: styledata retries */ } });
  const set = (ks, v) => { ks.forEach((k) => { on[k] = v; }); sync(); if (v) refresh(); return v; };
  const refresh = async () => {
    const bb = bbox(map), z = map.getZoom();
    await Promise.all(['cams', 'rlc', 'closures'].filter((k) => on[k] && z >= LAYERS[k].min).map(async (k) => {
      try { const d = await load(k, bb); if (d !== data[k]) map.getSource(`ov-${k}`)?.setData(data[k] = d); } catch { /* offline/5xx: keep last data */ }
    }));
  };
  const tr = () => set(['flow', 'inc'], trafficState(key, wantTr).on);
  const close = () => { clearInterval(iv); doc.removeEventListener('keydown', esc); sh?.remove(); sh = null; prev?.focus?.(); };
  const esc = (e) => e.key === 'Escape' && close();
  const open = ({ name, img }) => { // sheet: textContent only; img refresh 60s while open
    close(); prev = doc.activeElement;
    const el = (t, c, x = '') => Object.assign(doc.createElement(t), { className: c, textContent: x });
    const h = el('div', 'sh'), x = el('button'), im = el('img'), meta = el('p', 'meta', 'Loading…'); let t0;
    sh = el('section', 'sheet'); sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-label', name); sh.tabIndex = -1;
    x.type = 'button'; x.setAttribute('aria-label', 'Close camera'); x.innerHTML = '<svg class="i" aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>'; x.onclick = close;
    h.append(el('h2', '', name), x);
    im.alt = name; im.style.cssText = 'width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:var(--r2);background:var(--hair);margin-bottom:var(--s3)';
    const upd = () => { meta.textContent = `Updated ${ago(now() - t0)} · city snapshot`; };
    const ld = () => { im.src = `${img}${img.includes('?') ? '&' : '?'}t=${now()}`; };
    im.onload = () => { t0 = now(); upd(); }; im.onerror = () => { meta.textContent = 'Image unavailable'; };
    ld(); iv = setInterval(() => { if (!(now() - t0 < 60000)) ld(); else upd(); }, 10000);
    sh.append(h, im, meta); (doc.getElementById('hud') || doc.body).append(sh); doc.addEventListener('keydown', esc); sh.focus();
  };
  b.on('cam:open', open);
  const tick = throttle(refresh, 5000, now);
  map.on('moveend', tick);
  map.on('styledata', sync); // re-add after setStyle
  map.on('click', (e) => {
    if (!map.getLayer('ov-cams')) return;
    const { x, y } = e.point, p = map.queryRenderedFeatures([[x - 12, y - 12], [x + 12, y + 12]], { layers: ['ov-cams'] })[0]?.properties; // 24px hit area
    if (p?.img) b.emit('cam:open', { name: p.name, img: p.img });
  });
  return {
    setTraffic: (v) => { wantTr = !!v; return tr(); }, // false when no key: UI shows trafficState()
    setCams: (v) => set(['cams', 'rlc'], !!v),
    setClosures: (v) => set(['closures'], !!v),
    setKey: (k) => { set(['flow', 'inc'], false); key = k || ''; tr(); },
    refresh, close, state: () => trafficState(key, wantTr),
  };
}
