import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { start } from '../js/nav.js';
import { on } from '../js/bus.js';
import { normalise } from '../js/route.js';
const rd = (f) => JSON.parse(readFileSync(new URL(`./fixtures/${f}.json`, import.meta.url)));
const fx = rd('tomtom'), tr = rd('track'), route = normalise(fx.drive.routes[0], 'drive', 'd0'), dest = { name: 'X', lonlat: [-79.379, 43.6566] };
const tick = () => new Promise((r) => setImmediate(r));
let ev, T, calls, said;
for (const n of ['nav:step', 'nav:progress', 'nav:offroute', 'nav:reroute', 'nav:arrive', 'nav:end']) on(n, (d) => ev.push([n, d]));
const names = (n) => ev.filter((e) => e[0] === n).map((e) => e[1]);
const mk = (o = {}) => {
  ev = []; T = 0; calls = 0; said = [];
  const d = { now: () => T, key: 'K', fetch: async () => { calls++; return { ok: true, status: 200, json: async () => fx.drive }; },
    voice: { announce: (s, dm) => said.push(['a', s.man, dm]), say: (t) => said.push(['s', t]) }, doc: null, wakeLock: null, ...o };
  return start(route, dest, d);
};
const feed = (nav, f) => { T = f.t; nav.feed(f); };
const fix = (lonlat, t, acc = 5) => ({ lonlat, acc, speed: 10, heading: 0, t });
test('jitter 5-15 m: no offroute, no reroute, steps+progress emitted, voice announced', () => {
  const nav = mk(); [[0.00007, 0], [-0.00013, 5000], [0.00009, 10000], [-0.00005, 15000]].forEach(([dy, t], k) => feed(nav, fix([-79.3832 + k * 0.0008, 43.6532 + dy], t)));
  assert.equal(names('nav:offroute').length + calls, 0);
  assert.equal(names('nav:step').at(-1).step.man, 'left');
  assert.ok(names('nav:progress').at(-1).remM < 714 && said.some((s) => s[0] === 'a'));
});
test('60 m detour: offroute once, one reroute, route replaced, then back on', async () => {
  const nav = mk(); tr.drive.slice(0, 3).forEach((f) => feed(nav, f)); tr.detour.forEach((f) => feed(nav, f));
  assert.deepEqual(names('nav:offroute'), [{ on: true }]);
  assert.equal(calls, 1);
  assert.ok(said.some((s) => s[1] === 'Rerouting'));
  await tick();
  assert.equal(names('nav:reroute').length, 1);
  assert.deepEqual(names('nav:offroute').at(-1), { on: false });
  feed(nav, tr.drive[3]); assert.deepEqual([names('nav:offroute').length, calls], [2, 1]); // on new route: stays on, no 2nd request
});
test('off-route also on >5 s continuous (2 fixes)', () => {
  const nav = mk(); feed(nav, fix([-79.3798, 43.65374], 0)); feed(nav, fix([-79.3798, 43.65428], 6000));
  assert.equal(names('nav:offroute').length, 1);
});
test('acc > 50 ignored for off-route', () => {
  const nav = mk();
  for (let k = 0; k < 6; k++) feed(nav, fix([-79.3798, 43.6540], k * 5000, 80));
  assert.equal(ev.length + calls, 2); // only initial step+progress
});
test('throttle: failures retry at 20 s then 40 s; one in flight', async () => {
  let n = 0;
  const nav = mk({ fetch: async () => { n++; throw new TypeError('down'); } });
  const off = (t) => { feed(nav, fix([-79.3798, 43.6540], t)); return tick(); };
  for (const t of [0, 5000, 10000]) await off(t); // 3rd fix arms offroute + 1st request
  for (const t of [15000, 19000]) await off(t);
  assert.equal(n, 1); // 1 request, rest < 20 s
  await off(31000); assert.equal(n, 2); // fail 1 -> retry after 20 s; 31 s - 10 s
  await off(60000); assert.equal(n, 2); // 29 s < 40 s backoff after 2nd fail
  await off(71000); assert.equal(n, 3);
  const slow = mk({ fetch: () => { calls++; return new Promise(() => {}); } });
  for (const t of [0, 1000, 2000, 30000, 60000]) feed(slow, fix([-79.3798, 43.6540], t));
  assert.equal(calls, 1); // in-flight blocks
});
test('arrive < 30 m: nav:arrive{deltaMin}, voice, nav:end, then inert', () => {
  const nav = mk(); tr.drive.forEach((f) => feed(nav, f));
  assert.deepEqual(names('nav:arrive'), [{ deltaMin: -3 }]); // 50 s taken vs 240 s planned
  assert.ok(said.some((s) => s[1] === 'You have arrived') && names('nav:end').length === 1);
  const n = ev.length; nav.feed(fix([-79.3832, 43.6532], 1)); assert.equal(ev.length, n); // inert
});
test('wake lock + guards: acquire/re-acquire/release, toasts, no steps', async () => {
  let acq = 0, rel = 0, toasts = [], cb, s;
  const wl = { request: async () => { acq++; return (s = { released: false, release: async () => { rel++; } }); } };
  const doc = { visibilityState: 'visible', addEventListener: (_, f) => { cb = f; }, removeEventListener: () => { cb = null; } };
  const nav = mk({ wakeLock: wl, doc });
  await tick(); s.released = true; cb(); await tick(); assert.equal(acq, 2); // start + re-acquire
  nav.end(); assert.deepEqual([rel, cb], [1, null]);
  mk({ wakeLock: { request: async () => { throw new Error('no'); } }, toast: (m) => toasts.push(m), doc });
  await tick(); cb(); await tick(); assert.deepEqual(toasts, ['Keep screen on manually']);
  let rel2 = 0, go; mk({ wakeLock: { request: () => new Promise((r) => { go = r; }) } }).end(); // end before acquire resolves
  go({ release: async () => { rel2++; } }); await tick(); assert.equal(rel2, 1);
  mk({ toast: (m) => toasts.push(m) }); assert.equal(toasts.length, 2); // no API -> toast at start
  assert.doesNotThrow(() => start({ ...route, steps: [] }, dest, { now: () => 0 }).feed(fix([-79.3832, 43.6532], 0))); // no guidance
});
