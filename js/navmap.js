// User arrow, follow, nav camera, route layers. Map paint can't read CSS vars: tokens mirrored in C. Class: .user-arrow
import { on, emit } from './bus.js'; import { fitRoute, token } from './map.js'; import { dist } from './geom.js';
const C = { route: '#B77CFF', casing: '#FFFFFF', done: '#7C8794', lvl: ['#2FBF71', '#F5A623', '#E5484D', '#7A1F2B'] };
const FC = features => ({ type: 'FeatureCollection', features }), LS = (coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
const W = (n, m = n / 2) => ['interpolate', ['linear'], ['zoom'], 10, m, 16, n];
const ROUTE = ['route-casing', 'route-line', 'route-done'];
export function init(map) {
  let fix, um, acc, arrow, cur, rd, follow = true, nav = false, first = true, hd = 0, rot = 0, prevI = 0, lastC = null, lastH = 0, busy = 0, qt = 0, aw = 0, lastT = '';
  const ready = f => { try { f(); } catch { map.once('load', f); } };
  const show = (ids, v) => ids.forEach(id => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none'));
  const cam = c => ({ center: c, duration: 250, ...(first && { zoom: Math.max(map.getZoom(), 15) }), ...(nav && { bearing: hd, pitch: 55, padding: { top: map.getContainer().clientHeight / 3 } }) });
  const paint = () => {
    if (!fix) return;
    rot += ((hd - map.getBearing() - rot) % 360 + 540) % 360 - 180; // shortest turn, no 359->1 spin
    const mpp = 78271.517 * Math.cos(fix.lonlat[1] * Math.PI / 180) / 2 ** map.getZoom();
    const t = `rotate(${rot}deg)`, w = Math.round(Math.max(24, 2 * (fix.acc || 0) / mpp));
    if (t !== lastT) arrow.style.transform = lastT = t; // only touch the DOM when it changed
    if (w !== aw) acc.style.width = acc.style.height = `${aw = w}px`;
  };
  // follow camera: skip moves < 3 m, one 250 ms ease at a time (latest target waits for it), no per-fix easeTo stacking
  const glide = c => {
    if (lastC && dist(lastC, c) < 3 && Math.abs(hd - lastH) < 2) return;
    const w = busy - Date.now();
    if (w > 0) { if (!qt) qt = setTimeout(() => { qt = 0; fix && follow && glide(fix.lonlat); }, w); return; }
    lastC = c; lastH = hd; busy = Date.now() + 250; first = false; map.easeTo(cam(c));
  };
  const setFollow = v => { if (v !== follow) { follow = v; emit('follow:change', { on: v }); if (v && fix) { lastC = null; glide(fix.lonlat); } } };
  const setDone = n => map.getSource('done')?.setData(FC(cur && n > 0 ? [LS(cur.poly.slice(0, n + 1))] : []));
  const apply = () => { map.getSource('route')?.setData(rd || FC([])); setDone(0); show(ROUTE, rd); };
  ready(() => {
    map.addSource('route', { type: 'geojson', data: FC([]), attribution: '© TomTom' });
    map.addSource('done', { type: 'geojson', data: FC([]) });
    const L = (id, source, color) => map.addLayer({ id, source, type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' }, paint: { 'line-color': color, 'line-width': id === 'route-casing' ? W(10, 9) : W(6, 5) } }); // 2px white casing each side, line 5-6px
    L('route-casing', 'route', C.casing);
    L('route-line', 'route', ['match', ['get', 'lvl'], 0, C.lvl[0], 1, C.lvl[1], 2, C.lvl[2], 3, C.lvl[3], token('--route', C.route)]); // style.css token, read at load
    L('route-done', 'done', C.done);
    apply();
  });
  ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'].forEach(n => map.on(n, e => e.originalEvent && setFollow(false)));
  map.on('rotate', paint);
  map.on('zoom', paint);
  on('nav:step', ({ step }) => { if (step.i !== prevI) { setDone(prevI); prevI = step.i; } }); // dim passed part
  return {
    setUser(f, h) {
      fix = f;
      if (h != null) hd = h;
      if (!um) {
        const el = Object.assign(document.createElement('div'), { className: 'user-arrow', innerHTML: '<span style="position:absolute;left:50%;top:50%;translate:-50% -50%;border:2px dashed currentColor;border-radius:50%;pointer-events:none"></span><svg class="i" aria-hidden="true" viewBox="0 0 48 48"><path d="M24 4 40 42 24 34 8 42z"/></svg>' });
        [acc, arrow] = el.children;
        um = new globalThis.maplibregl.Marker({ element: el }).setLngLat(f.lonlat).addTo(map);
      }
      um.setLngLat(f.lonlat);
      paint();
      if (follow && !(f.acc > 50)) glide(f.lonlat);
    },
    setFollow,
    isFollow: () => follow,
    drawRoute(r, o = {}) {
      cur = r; prevI = 0; // base line lvl -1 (route blue), traffic spans on top
      if (!nav) { setFollow(false); fitRoute(map, r.poly); } // browse/route: frame whole route above the card
      rd = FC([LS(r.poly, { lvl: -1 }), ...(o.traffic ? r.spans || [] : []).map(s => LS(r.poly.slice(s.i0, s.i1 + 1), { lvl: s.lvl }))]);
      apply();
    },
    clearRoute() { cur = rd = null; apply(); },
    setNavCamera(v, h) {
      const was = nav; nav = v;
      if (h != null) hd = h;
      if (v) setFollow(true);
      map.easeTo(v ? { ...cam(fix ? fix.lonlat : map.getCenter()), duration: was ? 300 : 600, ...(!was && { zoom: Math.max(map.getZoom(), 16) }) } : { pitch: 0, bearing: 0, padding: { top: 0 }, duration: 600 });
    },
    setTraffic() {}, setTileKey() {}, // no-ops: overlays.js owns traffic (app.js still calls these)
  };
}
