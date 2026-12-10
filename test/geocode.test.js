import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { geocode, search, newRefresh } from '../js/geocode.js';

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const res = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
const photon = (lon, lat) => ({ features: lon == null ? [] : [{ geometry: { coordinates: [lon, lat] }, properties: { name: 'N', street: 'Queen St', housenumber: '1', city: 'Toronto', state: 'Ontario' } }] });
let t;
const clock = { now: () => t, sleep: async ms => { t += ms; } };
beforeEach(() => { newRefresh(); t = 1e9; });
test('geocode: Photon url; positive cached; negative cached 7d', async () => {
  const urls = [], storage = mem(); let miss = false;
  const d = { fetch: async u => (urls.push(u), res(miss ? photon() : photon(-79.4, 43.6))), storage, ...clock };
  assert.deepEqual(await geocode('Union Station', d), [-79.4, 43.6]);
  assert.deepEqual(await geocode(' union station', d), [-79.4, 43.6]);
  assert.match(urls[0], /^https:\/\/photon\.komoot\.io\/api\/\?q=Union%20Station&lat=43\.\d+&lon=-79\.\d+&limit=1$/);
  miss = true; await geocode('nowhere', d); t += 6 * 864e5; await geocode('nowhere', d);
  const n = urls.length; t += 2 * 864e5; await geocode('nowhere', d);
  assert.deepEqual([n, urls.length], [2, 3]);
});
test('geocode: serial >=1.1s, max 20/refresh, errors uncached', async () => {
  const stamps = [];
  const d = { fetch: async () => (stamps.push(t), res(photon(1, 2))), storage: mem(), ...clock };
  const all = await Promise.all(Array.from({ length: 22 }, (_, i) => geocode('q' + i, d)));
  assert.deepEqual([stamps.length, all.filter(Boolean).length], [20, 20]);
  assert.ok(stamps.slice(1).every((s, i) => s - stamps[i] >= 1100));
  newRefresh();
  assert.deepEqual(await geocode('q21', d), [1, 2]);
  assert.ok(stamps[20] - stamps[19] >= 1100); // newRefresh keeps queue spacing
  const bad = { fetch: async () => res({}, 500), storage: mem(), ...clock };
  assert.deepEqual([await geocode('zzz', bad), bad.storage.getItem('mm.geo')], [null, null]);
});
test('search: TomTom url+map, min 3 chars; fallback Photon w/o key leak', async () => {
  const urls = [];
  const tt = { results: [{ poi: { name: 'CN Tower' }, address: { freeformAddress: '290 Bremner' }, position: { lat: 43.64, lon: -79.38 } }] };
  const fetch = mode => async u => { urls.push(u); if (!u.includes('tomtom')) return res(photon(-79.4, 43.6)); if (mode === 'throw') throw new Error('n'); return mode === 200 ? res(tt) : res({}, mode); };
  assert.deepEqual(await search('cn tower', [-79.4, 43.7], { fetch: fetch(200), key: () => 'SECRET' }), [{ name: 'CN Tower', addr: '290 Bremner', lonlat: [-79.38, 43.64] }]);
  assert.equal(urls[0], 'https://api.tomtom.com/search/2/search/cn%20tower.json?key=SECRET&countrySet=CA&lat=43.7&lon=-79.4&typeahead=true&limit=5');
  assert.deepEqual(await search('ab', null, { fetch: fetch(200), key: 'K' }), []);
  for (const [mode, key] of [[200, ''], [403, 'SECRET'], [429, 'SECRET'], ['throw', 'SECRET']]) {
    urls.length = 0; const r = await search('queen st', [-79.4, 43.7], { fetch: fetch(mode), key });
    assert.deepEqual(r, [{ name: 'N', addr: '1 Queen St, Toronto, Ontario', lonlat: [-79.4, 43.6] }]);
    assert.ok(urls.filter(u => u.includes('photon')).length === 1 && !urls.some(u => u.includes('photon') && u.includes('SECRET')));
  }
});
