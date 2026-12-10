import test from 'node:test';
import assert from 'node:assert/strict';
import { dist, bearing, snap } from '../js/geom.js';

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const T = [-79.3832, 43.6532];

test('dist: 1 deg lat ~ 111.2 km, zero, symmetric', () => {
  const O = [T[0], T[1] + 1];
  near(dist(T, O), 111195, 100);
  assert.equal(dist(T, T), 0);
  assert.equal(dist(T, O), dist(O, T));
});

test('bearing: cardinals 0/90/180/270', () => {
  near(bearing(T, [T[0], T[1] + 0.01]), 0, 0.01);
  near(bearing(T, [T[0] + 0.01, T[1]]), 90, 0.5);
  near(bearing(T, [T[0], T[1] - 0.01]), 180, 0.01);
  near(bearing(T, [T[0] - 0.01, T[1]]), 270, 0.5);
});

const path = Array.from({ length: 200 }, (_, i) => [-79.4 + i * 0.001, 43.65]); // eastbound, ~80 m/seg
const seg = dist(path[0], path[1]);

test('snap: 10 m off path -> idx, dist, along; along monotone', () => {
  const a = snap(path, [path[10][0] + 0.0005, 43.65 + 10 / 111195], 10);
  assert.equal(a.idx, 10);
  near(a.dist, 10, 0.2);
  near(a.along, 10.5 * seg, 0.5);
  assert.ok(snap(path, [path[11][0] + 0.0002, 43.65], a.idx).along > a.along);
});

test('snap: clamps past last vertex', () => {
  const r = snap(path, [path[199][0] + 0.01, 43.65], 198);
  assert.equal(r.idx, 198);
  near(r.along, dist(path[0], path[199]), 0.5);
});

test('snap: window [idx-2, idx+50] only', () => {
  assert.ok(snap(path, path[120], 10).dist > 1000); // beyond idx+50
  assert.equal(snap(path, path[8], 10).idx, 8); // idx-2 included
  assert.ok(snap(path, path[5], 10).dist > 100); // below window
  assert.equal(snap([], T, 0).dist, Infinity);
});
