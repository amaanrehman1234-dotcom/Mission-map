// User arrow, follow, nav camera, route + traffic layers. Map paint can't read CSS vars: tokens mirrored in C. Class: .user-arrow
import { on, emit } from './bus.js'; import { fitRoute, token } from './map.js';
const C = { route: '#2E8BFF', casing: '#FFFFFF', done: '#7C8794', ground: '#0B0F14', lvl: ['#2FBF71', '#F5A623', '#E5484D', '#7A1F2B'] };
const FC = features => ({ type: 'FeatureCollection', features }), LS = (coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
const W = (n, m = n / 2) => ['interpolate', ['linear'], ['zoom'], 10, m, 16, n];
const LVL = ['to-number', ['get', 'traffic_level']]; // TomTom relative flow: current/free-flow speed [?] pin in wave 0
const ROUTE = ['route-casing', 'route-line', 'route-done'], TRAFFIC = ['traffic-closed', 'traffic-flow'];
export function init(map) {
  let fix, um, acc, arrow, cur, rd, key = '', trOn = false, follow = true, nav = false, first = true, hd = 0, rot = 0, prevI = 0;
  const ready = f => { try { f(); } catch { map.once('load', f); } };
  const show = (ids, v) => ids.forEach(id => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none'));
  const vis = () => show(TRAFFIC, trOn && key && navigator.onLine !== false); // F21.4 hidden offline
  const cam = c => ({ center: c, duration: 300, ...(first && { zoom: Math.max(map.getZoom(), 15) }), ...(nav && { bearing: hd, pitch: 55, padding: { top: map.getContainer().clientHeight / 3 } }) });
  const paint = () => {
    if (!fix) return;
    rot += ((hd - map.getBearing() - rot) % 360 + 540) % 360 - 180; // shortest turn, no 359->1 spin
    const mpp = 78271.517 * Math.cos(fix.lonlat[1] * Math.PI / 180) / 2 ** map.getZoom();
    arrow.style.transform = `rotate(${rot}deg)`;
    acc.style.width = acc.style.height = `${Math.max(24, 2 * (fix.acc || 0) / mpp)}px`;
  };
  const setFollow = v => { if (v !== follow) { follow = v; emit('follow:change', { on: v }); if (v && fix) map.easeTo(cam(fix.lonlat)); } };
  const setDone = n => map.getSource('done')?.setData(FC(cur && n > 0 ? [LS(cur.poly.slice(0, n + 1))] : []));
  const apply = () => { map.getSource('route')?.setData(rd || FC([])); setDone(0); show(ROUTE, rd); };
  const traffic = () => {
    TRAFFIC.forEach(id => map.getLayer(id) && map.removeLayer(id));
    if (map.getSource('tt')) map.removeSource('tt');
    if (!key) return;
    map.addSource('tt', { type: 'vector', maxzoom: 22, attribution: '© TomTom', tiles: [`https://api.tomtom.com/traffic/map/4/tile/flow/relative/{z}/{x}/{y}.pbf?key=${encodeURIComponent(key)}`] });
    const b = { type: 'line', source: 'tt', 'source-layer': 'Traffic flow', maxzoom: 16, layout: { visibility: 'none' } }; // hidden at z > 15
    map.addLayer({ ...b, id: 'traffic-flow', paint: { 'line-color': ['step', LVL, C.lvl[3], 0.05, C.lvl[2], 0.4, C.lvl[1], 0.7, C.lvl[0]], 'line-width': W(5) } }, 'road-label');
    map.addLayer({ ...b, id: 'traffic-closed', filter: ['<', LVL, 0.05], paint: { 'line-color': C.ground, 'line-width': 2, 'line-dasharray': [1.5, 1.5] } }, 'road-label'); // dashed: not hue alone
    vis();
  };
  ready(() => {
    map.addSource('route', { type: 'geojson', data: FC([]), attribution: '© TomTom' });
    map.addSource('done', { type: 'geojson', data: FC([]) });
    const L = (id, source, color) => map.addLayer({ id, source, type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' }, paint: { 'line-color': color, 'line-width': id === 'route-casing' ? W(10, 9) : W(6, 5) } }); // 2px white casing each side, line 5-6px
    L('route-casing', 'route', C.casing);
    L('route-line', 'route', ['match', ['get', 'lvl'], 0, C.lvl[0], 1, C.lvl[1], 2, C.lvl[2], 3, C.lvl[3], token('--route', C.route)]); // style.css token, read at load
    L('route-done', 'done', C.done);
    apply();
    traffic();
  });
  ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'].forEach(n => map.on(n, e => e.originalEvent && setFollow(false)));
  map.on('rotate', paint);
  map.on('zoom', paint);
  for (const n of ['online', 'offline']) globalThis.addEventListener?.(n, vis);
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
      if (follow && !(f.acc > 50)) { map.easeTo(cam(f.lonlat)); first = false; }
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
    setTraffic(v) { trOn = !!v; vis(); },
    setTileKey(k) { key = k || ''; ready(traffic); },
  };
}
