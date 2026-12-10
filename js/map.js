// Map + pins. maplibregl is a global (vendor/maplibre-gl.js); nothing touches the DOM at import.
// Pins = ONE geojson source 'pins' + symbol layers (no DOM markers): blip images from icons.js, anchor centre = coordinate. Selected = 'pins-sel' layer (1.25x, white ring).
import { rasterise } from './icons.js';
// HOME may be [lon,lat], {lonlat,zoom} or {lat,lon|lng,zoom}
const ll = h => (Array.isArray(h) ? h : h.lonlat || [h.lon ?? h.lng, h.lat]);
const lastFix = () => { try { return JSON.parse(localStorage.getItem('mm.lastfix')).lonlat; } catch { return null; } };
const FC = features => ({ type: 'FeatureCollection', features });
const sz = k => ['interpolate', ['linear'], ['zoom'], 10, 0.55 * k, 14, 0.85 * k];
const SEL = (id, eq) => [eq ? '==' : '!=', ['get', 'id'], id == null ? '' : String(id)];
const TAP = 22; // px hit tolerance around a tap (44 px target)
const LAYOUT = { 'icon-anchor': 'center', 'icon-allow-overlap': true, 'text-font': ['Noto Sans Bold'], 'text-anchor': 'top', 'text-offset': [0, 1.7], 'text-max-width': 8, 'text-optional': true };
const LABEL = { 'text-color': '#FFFFFF', 'text-halo-color': '#0B0F14', 'text-halo-width': 2 }; // paint can't read CSS vars (--text, --ground)

export const token = (n, d) => (typeof document !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue(n).trim()) || d; // CSS token for map paint
// frame a route above the route card; MapLibre jumps instead of animating under reduced-motion
export const fitRoute = (map, poly, bottom = 360) => map.fitBounds(poly.reduce((b, p) => b.extend(p), new globalThis.maplibregl.LngLatBounds(poly[0], poly[0])), { padding: { top: 96, bottom, left: 24, right: 24 }, duration: 1000 });

export function createMap(el, home) {
  const fix = lastFix();
  const map = new globalThis.maplibregl.Map({
    container: el, style: new URL('./mapstyle.json', import.meta.url).href,
    center: fix || ll(home), zoom: fix ? 15 : home.zoom || 11, maxPitch: 70, pixelRatio: Math.min(devicePixelRatio || 1, 2), fadeDuration: 0, canvasContextAttributes: { antialias: false }, attributionControl: { compact: true },
  });
  map.once('load', () => map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')); // start as the collapsed (i)
  const cb = {}, sets = { m: [], p: [] }, imgs = new Map(), loaded = new Promise(r => map.once('load', r)), dpr = Math.min(3, Math.round(globalThis.devicePixelRatio) || 1);
  let sel = null, d3 = false, lp = false, byId = new Map(), cur = FC([]), last = '', ver = 0, queued = false;

  const ensure = keys => Promise.all([...keys].map(k => { // rasterise each blip image once (cached), at devicePixelRatio
    if (!imgs.has(k)) { const [, cat, ring] = k.split('-'); imgs.set(k, rasterise(cat, ring === 'n' ? '' : ring, dpr).then(d => map.addImage(k, d, { pixelRatio: dpr }))); }
    return imgs.get(k);
  }));
  const layer = (id, layout, paint, filter) => map.addLayer({ id, type: 'symbol', source: 'pins', filter, layout: { 'icon-image': ['get', id === 'pins' ? 'img' : 'imgSel'], 'icon-size': sz(id === 'pins' ? 1 : 1.25), 'text-field': ['get', 't'], 'text-size': ['step', ['zoom'], 0, 15, 12], ...LAYOUT, ...layout }, paint });
  const setSelection = id => {
    sel = id;
    if (map.getLayer('pins')) { map.setFilter('pins', SEL(id, false)); map.setFilter('pins-sel', SEL(id, true)); }
  };
  loaded.then(() => {
    map.addSource('pins', { type: 'geojson', data: cur });
    layer('pins', { 'symbol-sort-key': ['get', 'o'] }, LABEL, SEL(sel, false));
    layer('pins-sel', { 'text-allow-overlap': true }, LABEL, SEL(sel, true));
    setSelection(sel);
  });
  const flush = async () => { // setData only when the pin set really changed; coalesces setMissions + setPlaces
    queued = false;
    const list = [...sets.m, ...sets.p], key = JSON.stringify(list.map(m => [m.id, m.lonlat, m.icon, m.kind, m.title]));
    if (key === last) return;
    last = key; const v = ++ver;
    const fs = list.map((m, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: ll(m) }, properties: { id: String(m.id), t: m.title || '', o: i,
      img: `b-${m.icon || 'other'}-${m.kind === 'main' ? 'main' : 'n'}`, imgSel: `b-${m.icon || 'other'}-sel` } }));
    await loaded; await ensure(new Set(fs.flatMap(f => [f.properties.img, f.properties.imgSel])));
    if (v !== ver) return; // a newer set superseded this one
    byId = new Map(list.map(m => [String(m.id), m])); cur = FC(fs); map.getSource('pins')?.setData(cur);
  };
  const draw = (key, list) => { sets[key] = list; if (!queued) { queued = true; queueMicrotask(flush); } };
  const hit = pt => { // nearest pin within TAP px of a point, or null
    if (!map.getLayer('pins')) return null;
    const f = map.queryRenderedFeatures([[pt.x - TAP, pt.y - TAP], [pt.x + TAP, pt.y + TAP]], { layers: ['pins-sel', 'pins'] });
    const d = x => { const p = map.project(x.geometry.coordinates); return Math.hypot(p.x - pt.x, p.y - pt.y); };
    return byId.get(f.sort((a, b) => d(a) - d(b))[0]?.properties.id) || null;
  };

  const set3D = () => map.getLayer('buildings') && map.setLayoutProperty('buildings', 'visibility', d3 ? 'visible' : 'none');
  map.on('load', set3D);
  map.on('click', e => { if (lp) { lp = false; return; } const m = hit(e.point); if (m) cb.pin?.(m); else cb.tap?.(e.lngLat.toArray()); });

  // long-press: >= 500 ms, moved < 8 px, single pointer, not on a pin (checked when it fires)
  const box = map.getCanvasContainer();
  let t, x0, y0;
  const stop = () => clearTimeout(t);
  box.addEventListener('pointerdown', e => {
    lp = false; stop();
    if (!e.isPrimary) return;
    x0 = e.clientX; y0 = e.clientY;
    t = setTimeout(() => {
      const r = box.getBoundingClientRect(), pt = { x: x0 - r.left, y: y0 - r.top };
      if (hit(pt)) return;
      lp = true; cb.long?.(map.unproject([pt.x, pt.y]).toArray());
    }, 500);
  });
  box.addEventListener('pointermove', e => Math.hypot(e.clientX - x0, e.clientY - y0) >= 8 && stop());
  ['pointerup', 'pointercancel'].forEach(n => box.addEventListener(n, stop));

  return {
    getMap: () => map,
    setMissions: l => draw('m', l),
    setPlaces: l => draw('p', l.map(m => ({ ...m, kind: 'place' }))),
    flyTo: (lonlat, o = {}) => map.flyTo({ center: lonlat, zoom: Math.max(map.getZoom(), 14), duration: 1000, ...o }), // MapLibre jumps under reduced-motion
    toggle3D(on) {
      d3 = on ?? !d3;
      set3D();
      map.easeTo({ pitch: d3 ? 60 : 0, bearing: d3 ? -20 : 0, duration: 600 });
      return d3;
    },
    // road name near lonlat (default map centre) via invisible 'road-hit' line layer; null if none
    streetAt(lonlat) {
      if (!map.getLayer('road-hit')) return null;
      const p = map.project(lonlat || map.getCenter());
      const f = map.queryRenderedFeatures([[p.x - 12, p.y - 12], [p.x + 12, p.y + 12]], { layers: ['road-hit'] });
      return f.find(x => x.properties.name)?.properties.name || null;
    },
    onTap: f => { cb.tap = f; },
    onPin: f => { cb.pin = f; },
    onLongPress: f => { cb.long = f; },
    setSelection,
  };
}
