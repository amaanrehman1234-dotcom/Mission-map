import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalise, getAll, reroute, handoffUrl } from '../js/route.js';
const fx = JSON.parse(readFileSync(new URL('./fixtures/tomtom.json', import.meta.url)));
const A = [-79.3832, 43.6532], B = [-79.379, 43.6566], calls = [];
const ok = (j) => async (u, o) => { calls.push([u, o]); return { ok: true, status: 200, json: async () => (u.includes('pedestrian') ? fx.walk : j) }; };
const bad = (status) => async () => ({ ok: false, status, json: async () => ({}) });
const code = (p) => p.then(() => assert.fail('no throw'), (e) => e.code);
test('normalise drive: poly lonlat, steps enum, spans, dur/base (F20.3, F20.6)', () => {
  const r = normalise(fx.drive.routes[0], 'drive', 'd0');
  assert.deepEqual(r.poly[0], [-79.3832, 43.6532]);
  assert.equal(r.poly.length, 4);
  assert.deepEqual(r.steps.map((s) => s.man), ['depart', 'left', 'arrive']);
  assert.deepEqual(r.steps.map((s) => s.i), [0, 2, 3]);
  assert.equal(r.steps[1].road, 'Yonge St');
  assert.equal(r.steps[0].len, 600);
  assert.equal(r.steps[1].then, undefined); // next is arrive
  assert.deepEqual(r.spans, [{ i0: 1, i1: 3, lvl: 2 }]);
  assert.equal(r.dur - r.base, 60); // base from noTrafficTravelTimeInSeconds
  assert.deepEqual([r.mode, r.len, r.attr], ['drive', 1000, ['© TomTom']]);
});
test('normalise lanes: LANES section -> Step.lanes [{dir,on}] (F22.6)', () => {
  const r = structuredClone(fx.drive.routes[0]), l = [{ directions: ['STRAIGHT'] }, { directions: ['LEFT', 'STRAIGHT'], follow: 'LEFT' }];
  r.sections.push({ sectionType: 'LANES', startPointIndex: 1, endPointIndex: 2, lanes: l });
  const n = normalise(r, 'drive', 'l'); assert.deepEqual(n.steps[1].lanes, [{ dir: 'straight', on: false }, { dir: 'left', on: true }]);
});
test('normalise walk: no spans, base=dur; unknown maneuver -> straight; closure -> lvl 3', () => {
  const w = normalise(fx.walk.routes[0], 'walk', 'w0');
  assert.deepEqual([w.spans, w.base, w.dur], [[], 650, 650]);
  const r = structuredClone(fx.drive.routes[0]);
  r.guidance.instructions[1].maneuver = 'WEIRD'; r.sections[0].magnitudeOfDelay = 4;
  delete r.summary.noTrafficTravelTimeInSeconds;
  const n = normalise(r, 'drive', 'x');
  assert.equal(n.steps[1].man, 'straight');
  assert.equal(normalise(structuredClone({ ...r, guidance: { instructions: r.guidance.instructions.map((x) => ({ ...x, routeOffsetInMeters: x.routeOffsetInMeters / 4 })) } }), 'drive', 'y').steps[0].then, 'Then continue straight onto Yonge St');
  assert.equal(n.spans[0].lvl, 3);
  assert.equal(n.base, 180); // dur - trafficDelay fallback
});
test('getAll: parallel drive+walk, ?key= only, params (F20.8)', async () => {
  calls.length = 0;
  const all = await getAll(A, B, undefined, { key: 'K', fetch: ok(fx.drive) });
  assert.deepEqual([all.drive.length, all.walk[0].mode, calls.length], [1, 'walk', 2]);
  const u = calls.map((c) => c[0]), dr = u.find((x) => x.includes('travelMode=car')), wk = u.find((x) => x.includes('pedestrian'));
  assert.ok(dr.includes('43.6532,-79.3832:43.6566,-79.379/json?key=K'));
  for (const p of ['traffic=true', 'maxAlternatives=2', 'computeTravelTimeFor=all', 'instructionsType=text', 'language=en-US']) assert.ok(dr.includes(p), p);
  assert.ok(wk.includes('maxAlternatives=2') && wk.includes('traffic=false'));
  assert.ok(calls.every((c) => c[1] === undefined)); // no headers
});
test('errors: nokey / cap (403, 429) / upstream / net', async () => {
  assert.equal(await code(getAll(A, B, 0, { key: '', fetch: ok(fx.drive), storage: { getItem: () => null } })), 'nokey');
  assert.equal(await code(getAll(A, B, 0, { key: 'K', fetch: bad(403) })), 'cap');
  assert.equal(await code(getAll(A, B, 0, { key: 'K', fetch: bad(429) })), 'cap');
  assert.equal(await code(getAll(A, B, 0, { key: 'K', fetch: bad(500) })), 'upstream');
  assert.equal(await code(getAll(A, B, 0, { key: 'K', fetch: async () => { throw new TypeError('x'); } })), 'net');
});
test('reroute: vehicleHeading, single route', async () => {
  calls.length = 0;
  const r = await reroute(A, B, 'drive', 90.4, { key: 'K', fetch: ok(fx.drive) });
  assert.equal(r.mode, 'drive');
  assert.ok(calls[0][0].includes('vehicleHeading=90') && calls[0][0].includes('maxAlternatives=0'));
  await reroute(A, B, 'walk', 90, { key: 'K', fetch: ok(fx.drive) });
  assert.ok(!calls[1][0].includes('vehicleHeading'));
});
test('handoffUrl: Apple on iOS/macOS, else Google transit (F20.4)', () => {
  const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14)', win = 'Mozilla/5.0 (Linux; Android 14)';
  assert.equal(handoffUrl(A, B, ios), 'https://maps.apple.com/?saddr=43.6532,-79.3832&daddr=43.6566,-79.379&dirflg=r');
  assert.ok(handoffUrl(A, B, mac).startsWith('https://maps.apple.com/'));
  assert.equal(handoffUrl(A, B, win), 'https://www.google.com/maps/dir/?api=1&origin=43.6532,-79.3832&destination=43.6566,-79.379&travelmode=transit');
});
