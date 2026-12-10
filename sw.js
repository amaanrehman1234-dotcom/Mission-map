// F13: precache shell, runtime-cache OpenFreeMap tiles (cap 300). Relative paths = works under a Pages subpath.
const V = 'mm-20261210191533'; // deploy.sh bumps this
const TILES = 'mm-tiles', CAP = 300;
const SHELL = ['./', 'index.html', 'style.css', 'nav.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['app', 'bus', 'map', 'navmap', 'calendar', 'auth', 'settings', 'missions', 'geocode', 'location', 'geom', 'route', 'nav',
    'voice', 'hud', 'maneuvers', 'routecard', 'navhud'].map((n) => `js/${n}.js`), 'js/mapstyle.json',
  'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', ...['condensed-latin-600', 'condensed-latin-700', 'latin-400', 'latin-500', 'latin-600']
    .map((n) => `vendor/fonts/barlow-${n}-normal.woff2`)];
const BYPASS = /(^|\.)(api\.tomtom\.com|googleapis\.com|accounts\.google\.com|photon\.komoot\.io)$/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== TILES).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || BYPASS.test(u.hostname)) return; // network only, never cached
  if (u.origin === location.origin) {
    e.respondWith(caches.match(r, { ignoreSearch: true }).then((hit) => hit || fetch(r)));
  } else if (/(^|\.)openfreemap\.org$/.test(u.hostname)) {
    e.respondWith(caches.open(TILES).then(async (c) => {
      const hit = await c.match(r);
      if (hit) return hit;
      const res = await fetch(r);
      if (res.ok) { await c.put(r, res.clone()); const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - CAP))) await c.delete(k); }
      return res;
    }));
  }
});
