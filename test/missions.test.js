import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, iconFor, initials, sortByDistance, etaMin } from '../js/missions.js';

const L = (d, h = 0, m = 0) => new Date(2026, 11, d, h, m).getTime(); // device-local
const now = L(10, 12);
const ev = (id, start, end, location = 'x', title = id) => ({ id, title, start, end, allDay: false, location });
const coords = new Map([['a', [-79.38, 43.64]], ['b', [-79.40, 43.66]], ['c', [-79.5, 43.7]], ['d', [-79.3, 43.6]], ['e', [-79.2, 43.7]], ['f', [-79.1, 43.7]], ['g', [-79.0, 43.7]]]);

test('classify: today=main, days 1-7=side, no coords=other', () => {
  const r = classify([
    ev('a', L(10, 9), L(10, 10)), ev('b', L(11, 9), L(11, 10)), ev('nocoord', L(10, 13), L(10, 14)),
  ], [], now, coords);
  assert.deepEqual([r.main.map(m => m.id), r.side.map(m => m.id), r.other.map(e => e.id)], [['a'], ['b'], ['nocoord']]);
  assert.equal(r.main[0].kind, 'main');
  assert.deepEqual(r.main[0].lonlat, [-79.38, 43.64]);
});

test('classify: local day boundary (23:59 today vs 00:00 tomorrow; 00:00 today)', () => {
  const r = classify([
    ev('a', L(10, 23, 59), L(11, 0, 30)), ev('b', L(11, 0), L(11, 1)), ev('c', L(10, 0), L(10, 1)),
  ], [], L(10, 0, 0), coords);
  assert.deepEqual([r.main.map(m => m.id), r.side.map(m => m.id)], [['c', 'a'], ['b']]);
});

test('classify: all-day today=main (end exclusive), yesterday all-day dropped, multi-day overlap=main', () => {
  const allDay = (id, s, e) => ({ ...ev(id, s, e), allDay: true });
  const r = classify([allDay('a', L(10), L(11)), allDay('b', L(9), L(10)), allDay('c', L(9), L(12))], [], now, coords);
  assert.deepEqual(r.main.map(m => m.id), ['c', 'a']);
  assert.deepEqual(r.main.map(m => m.allDay), [true, true]);
  assert.equal(r.side.length + r.other.length, 0);
});

test('classify: window ends after day +7; coords by location string; places', () => {
  const byLoc = new Map([['Union', [-79.4, 43.6]]]);
  const r = classify([ev('in', L(17, 9), L(17, 10), 'Union'), ev('out', L(18, 9), L(18, 10), 'Union')], [{ id: 'p1', name: 'Home Depot', lonlat: [-79.5, 43.7] }], now, byLoc);
  assert.deepEqual(r.side.map(m => m.id), ['in']);
  assert.equal(r.places[0].kind, 'place');
  assert.equal(r.places[0].initials, 'HD');
});

test('iconFor keywords', () => {
  const t = { 'Gym session': 'dumbbell', 'Morning Run': 'dumbbell', 'Workout': 'dumbbell', 'Team meeting': 'briefcase', 'Client call': 'briefcase', 'Office day': 'briefcase', 'Dinner with Sam': 'people', 'Drinks': 'people', 'Lunch': 'people', 'Dentist': null, 'Prune trees': null };
  for (const [k, v] of Object.entries(t)) assert.equal(iconFor(k), v, k);
});

test('initials <= 2 chars', () => {
  assert.equal(initials('Site visit'), 'SV');
  assert.equal(initials('dentist'), 'D');
  assert.equal(initials('A B C'), 'AB');
  assert.equal(initials('  '), '?');
});

test('sortByDistance: nearest first, sets dist (m), no mutation; eta', () => {
  const ms = [{ id: 'far', lonlat: [-79.0, 43.65] }, { id: 'near', lonlat: [-79.381, 43.65] }];
  const r = sortByDistance(ms, [-79.38, 43.65]);
  assert.deepEqual(r.map(m => m.id), ['near', 'far']);
  assert.ok(r[0].dist > 50 && r[0].dist < 150);
  assert.equal(ms[0].dist, undefined);
  assert.equal(etaMin(20000), 30);
});
