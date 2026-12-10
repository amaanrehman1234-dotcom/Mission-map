// Map + DOM pins. maplibregl is a global (vendor/maplibre-gl.js); nothing touches the DOM at import.
// Pin markup: button.pin.pin--main|side|icon|place > span (initials) | svg.i > use #i-<icon> (sprite in index.html); selection = .sel-ring marker.
const ICONS = ['dumbbell', 'briefcase', 'people'];
const icon = k => `<svg class="i" aria-hidden="true"><use href="#i-${k}"/></svg>`;
// HOME may be [lon,lat], {lonlat,zoom} or {lat,lon|lng,zoom}
const ll = h => (Array.isArray(h) ? h : h.lonlat || [h.lon ?? h.lng, h.lat]);
const lastFix = () => { try { return JSON.parse(localStorage.getItem('mm.lastfix')).lonlat; } catch { return null; } };

function pin(m) {
  const kind = m.kind === 'place' ? 'place' : ICONS.includes(m.icon) ? 'icon' : m.kind === 'side' ? 'side' : 'main';
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `pin pin--${kind}`;
  el.dataset.kind = m.kind;
  el.setAttribute('aria-label', m.title || m.name || 'Place');
  if (kind === 'icon' || kind === 'place') el.innerHTML = icon(kind === 'place' ? 'bookmark' : m.icon); // constant markup only
  else {
    const s = document.createElement('span');
    s.textContent = String(m.initials || '').slice(0, 2);
    el.append(s);
  }
  return el;
}

export const token = (n, d) => (typeof document !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue(n).trim()) || d; // CSS token for map paint
// frame a route above the route card; MapLibre jumps instead of animating under reduced-motion
export const fitRoute = (map, poly, bottom = 360) => map.fitBounds(poly.reduce((b, p) => b.extend(p), new globalThis.maplibregl.LngLatBounds(poly[0], poly[0])), { padding: { top: 96, bottom, left: 24, right: 24 }, duration: 1000 });

export function createMap(el, home) {
  const fix = lastFix();
  const map = new globalThis.maplibregl.Map({
    container: el, style: new URL('./mapstyle.json', import.meta.url).href,
    center: fix || ll(home), zoom: fix ? 15 : home.zoom || 11, maxPitch: 70, attributionControl: { compact: false },
  });
  const cb = {}, sets = { m: [], p: [] };
  let sel = null, ring = null, d3 = false, lp = false;

  const setSelection = id => {
    sel = id; ring?.remove();
    const p = id != null && Object.values(sets).flat().find(x => x.m.id === id);
    ring = p ? new globalThis.maplibregl.Marker({ element: Object.assign(document.createElement('div'), { className: 'sel-ring' }), offset: [0, -16] }).setLngLat(ll(p.m)).addTo(map) : null;
  };
  const draw = (key, list, force) => {
    sets[key].forEach(p => p.mk.remove());
    sets[key] = list.map(raw => {
      const m = force ? { ...raw, kind: force } : raw, e = pin(m);
      e.onclick = ev => { ev.stopPropagation(); cb.pin?.(m); }; // keep pin taps off map click
      return { m, el: e, mk: new globalThis.maplibregl.Marker({ element: e, anchor: 'bottom' }).setLngLat(ll(m)).addTo(map) };
    });
    setSelection(sel);
  };

  const set3D = () => map.getLayer('buildings') && map.setLayoutProperty('buildings', 'visibility', d3 ? 'visible' : 'none');
  map.on('load', set3D);
  map.on('click', e => { if (lp) lp = false; else cb.tap?.(e.lngLat.toArray()); });

  // long-press: >= 500 ms, moved < 8 px, single pointer, not on a pin
  const box = map.getCanvasContainer();
  let t, x0, y0;
  const stop = () => clearTimeout(t);
  box.addEventListener('pointerdown', e => {
    lp = false; stop();
    if (!e.isPrimary || e.target.closest?.('.pin')) return;
    x0 = e.clientX; y0 = e.clientY;
    t = setTimeout(() => {
      lp = true;
      const r = box.getBoundingClientRect();
      cb.long?.(map.unproject([x0 - r.left, y0 - r.top]).toArray());
    }, 500);
  });
  box.addEventListener('pointermove', e => Math.hypot(e.clientX - x0, e.clientY - y0) >= 8 && stop());
  ['pointerup', 'pointercancel'].forEach(n => box.addEventListener(n, stop));

  return {
    getMap: () => map,
    setMissions: l => draw('m', l),
    setPlaces: l => draw('p', l, 'place'),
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
