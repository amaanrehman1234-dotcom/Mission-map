// Shared e2e mocks: nothing touches the network. Key + token are fake.
import { readFileSync } from 'node:fs';
const J = (f) => JSON.parse(readFileSync(new URL(`../test/fixtures/${f}`, import.meta.url)));
export const TT = J('tomtom.json'), TRACK = J('track.json');
const day = (d) => new Date(Date.now() + d * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
const LL = { 'union station, toronto': [-79.379, 43.6566], '100 queen st w, toronto, on': [-79.386, 43.6525], 'cn tower, toronto': [-79.3871, 43.6426] };
const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };
const ok = (r, o = {}) => (r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: H }) : r.fulfill({ headers: H, ...o }));
export const open = async (page, o) => { const c = await boot(page, o); await page.goto('/'); return c; };
export const center = (p) => p.evaluate(() => window.__map.getCenter().toArray());
export const longPress = async (p) => { await p.mouse.move(200, 450); await p.mouse.down(); await p.waitForTimeout(700); await p.mouse.up(); };
export const step = async (p, fixes) => { for (const f of fixes) { await geo(p, f.lonlat); await p.waitForTimeout(350); } }; // GPS stepped along a track
export const geo = (p, [longitude, latitude]) => p.context().setGeolocation({ latitude, longitude, accuracy: 5 });

// opts: key (seed TomTom key), token ('ok'|'expired'|null), seed (false = untouched first run). Returns call logs.
export async function boot(page, { key = true, token = 'ok', seed = true } = {}) {
  const c = { urls: [], rt: [], gc: [], oauth: [], slow: 0 };
  await page.addInitScript(([key, token, seed]) => {
    if (seed && !localStorage.getItem('e2e.seeded')) {
      localStorage.setItem('e2e.seeded', '1');
      localStorage.setItem('mm.settings', JSON.stringify({ tomtomKey: key ? 'TESTKEY' : '', googleClientId: 'cid.apps.googleusercontent.com' }));
      if (token) localStorage.setItem('mm.gtoken', JSON.stringify({ token: 'tok', exp: Date.now() + (token === 'ok' ? 36e5 : -1e3) }));
    }
    window.__say = []; window.__wl = []; window.__perm = 0;
    Object.defineProperty(window, 'speechSynthesis', { value: { speak: (u) => __say.push(u.text), cancel() {}, getVoices: () => [] }, configurable: true });
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { __wl.push('req'); return { released: false, release: async () => { __wl.push('rel'); } }; } }, configurable: true });
    DeviceOrientationEvent.requestPermission = async () => { __perm++; return 'granted'; };
    Object.defineProperty(window, 'maplibregl', { configurable: true, set(v) { const M = v.Map; v.Map = class extends M { constructor(o) { super(o); window.__map = this; } }; Object.defineProperty(window, 'maplibregl', { value: v, writable: true }); } });
  }, [key, token, seed]);
  page.on('request', (r) => c.urls.push(r.url()));
  await page.route((u) => u.hostname !== 'localhost', (r) => r.abort());
  await page.route('https://tiles.openfreemap.org/**', (r) => (/planet$/.test(r.request().url())
    ? ok(r, { json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/t/{z}/{x}/{y}.pbf'], maxzoom: 14 } }) : ok(r, { status: 204 })));
  await page.route('https://photon.komoot.io/**', (r) => { const q = new URL(r.request().url()).searchParams.get('q').toLowerCase();
    ok(r, { json: { features: [{ geometry: { coordinates: LL[q] || [-79.38, 43.65] }, properties: { name: q } }] } }); });
  await page.route('https://api.tomtom.com/**', async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.includes('/routing/')) { c.rt.push(u.href); if (c.slow) await new Promise((f) => setTimeout(f, c.slow)); return ok(r, { json: TT[u.searchParams.get('travelMode') === 'car' ? 'drive' : 'walk'] }); }
    ok(r, u.pathname.includes('/search/') ? { json: TT.search } : { status: 204 });
  });
  const ev = JSON.stringify(J('google-events.json')).replaceAll('{{TODAY}}', day(0)).replaceAll('{{TOMORROW}}', day(1));
  await page.route('https://www.googleapis.com/calendar/**', (r) => { c.gc.push(r.request().headers().authorization); ok(r, { contentType: 'application/json', body: ev }); });
  await page.route('https://accounts.google.com/**', (r) => { const u = new URL(r.request().url()); c.oauth.push(u.href);
    r.fulfill({ status: 302, headers: { location: `http://localhost:8000/#access_token=newtok&expires_in=3600&state=${u.searchParams.get('state')}` } }); });
  return c;
}
