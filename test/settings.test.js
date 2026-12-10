import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/settings.js';
import { on } from '../js/bus.js';
const mem = (o = {}) => Object.assign(Object.create({ getItem(k) { return this[k] ?? null; }, setItem(k, v) { this[k] = String(v); }, removeItem(k) { delete this[k]; } }), o);
const res = (status) => async () => ({ status });

test('store: defaults, persist, trim, change events', () => {
  const storage = mem(), seen = [];
  on('settings:change', (d) => seen.push(d.key));
  assert.deepEqual(S.get({ storage }), { tomtomKey: '', googleClientId: '' });
  S.set({ tomtomKey: ' abc ' }, { storage });
  assert.equal(JSON.parse(storage['mm.settings']).tomtomKey, 'abc');
  S.set({ tomtomKey: 'abc' }, { storage });
  assert.deepEqual(seen, ['tomtomKey']);
});

test('testKey: states, ?key= only, no headers', async () => {
  let url, opts; const f = async (u, o) => { url = u; opts = o; return { status: 200 }; };
  assert.deepEqual(await S.testKey({ key: 'k&1', fetch: f }), { ok: true, status: 200, msg: 'OK' });
  assert.match(url, /^https:\/\/api\.tomtom\.com\/routing\/1\/calculateRoute\/43\.6532,-79\.3832:43\.6532,-79\.3832\/json\?key=k%261$/);
  assert.equal(opts, undefined); // no custom headers
  for (const s of [401, 403]) assert.match((await S.testKey({ key: 'k', fetch: res(s) })).msg, /rejected or domain/);
  assert.equal((await S.testKey({ key: 'k', fetch: res(429) })).msg, 'Quota used up');
  assert.equal((await S.testKey({ key: 'k', fetch: async () => { throw new Error('x'); } })).msg, 'No network');
  assert.equal((await S.testKey({ storage: mem(), fetch: f })).msg, 'Add TomTom key');
});

test('clearAll: mm.* removed, caches wiped, revoke runs first', async () => {
  const storage = mem({ 'mm.settings': '{}', 'mm.events': '[]', other: '1' }), session = mem({ 'mm.gstate': 'x', keep: '1' }), log = [];
  const caches = { keys: async () => ['a', 'b'], delete: async (n) => log.push('del ' + n) };
  await S.clearAll({ storage, session, caches, revoke: async () => log.push('revoke:' + storage['mm.events']) });
  assert.deepEqual(log, ['revoke:[]', 'del a', 'del b']);
  assert.deepEqual(Object.keys(storage), ['other']); assert.deepEqual(Object.keys(session), ['keep']);
});
