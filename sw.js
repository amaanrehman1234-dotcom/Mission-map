// v5 auto-update. Shell network-first (offline fallback); vendor/fonts/icons + map tiles cache-first; live APIs never cached.
// Relative paths = works under a Pages subpath.
const V = 'mm-20261210205644'; // deploy.sh bumps this (timestamp)
const TILES = 'mm-tiles', CAP = 300;
const SHELL = ['./', 'index.html', 'style.css', 'nav.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['app', 'bus', 'map', 'navmap', 'calendar', 'auth', 'settings', 'missions', 'geocode', 'location', 'geom', 'route', 'nav',
    'voice', 'hud', 'maneuvers', 'routecard', 'navhud', 'icons', 'overlays'].map((n) => `js/${n}.js`), 'js/mapstyle.json',
  'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', ...['condensed-latin-600', 'condensed-latin-700', 'latin-400', 'latin-500', 'latin-600']
    .map((n) => `vendor/fonts/barlow-${n}-normal.woff2`)];
const BYPASS = /tomtom|google|photon|valhalla|osrm|gis\.toronto\.ca/; // live data: network only
const CACHE_FIRST = /\/(vendor|fonts|icons)\//;
const TILE_HOST = /(^|\.)(openfreemap\.org|openstreetmap\.org)$/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== TILES).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
const save = (r, res) => { if (res.ok) { const copy = res.clone(); caches.open(V).then((c) => c.put(r, copy)); } return res; };
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || BYPASS.test(u.hostname)) return; // network only, never cached
  if (u.origin === location.origin) {
    e.respondWith(CACHE_FIRST.test(u.pathname)
      ? caches.match(r, { ignoreSearch: true }).then((hit) => hit || fetch(r).then((res) => save(r, res)))
      : fetch(r).then((res) => save(r, res)).catch(() => caches.match(r, { ignoreSearch: true })));
  } else if (TILE_HOST.test(u.hostname)) {
    e.respondWith(caches.open(TILES).then(async (c) => {
      const hit = await c.match(r);
      if (hit) return hit;
      const res = await fetch(r);
      if (res.ok) { await c.put(r, res.clone()); const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - CAP))) await c.delete(k); }
      return res;
    }));
  }
});
