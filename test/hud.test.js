import { test } from 'node:test';
import assert from 'node:assert/strict';
import { range, fmtTime, fmtDist, fmtEta, keyMap, mapsUrl, keyMsg } from '../js/hud.js';
import { icon } from '../js/maneuvers.js';
const at = (h, m) => new Date(2026, 0, 5, h, m).getTime();
test('fmtTime h:mm am/pm; range allDay = All day', () => { assert.equal(fmtTime(at(15, 35)), '3:35 pm'); assert.equal(fmtTime(at(0, 5)), '12:05 am'); assert.equal(fmtTime(at(12, 0)), '12:00 pm'); assert.match(range(at(0, 0), at(0, 0), true), /All day$/); assert.doesNotMatch(range(at(0, 0), at(0, 0), true), /am|pm/); });
test('fmtDist m under 1 km, km 1dp above', () => { assert.equal(fmtDist(284), '280 m'); assert.equal(fmtDist(1000), '1.0 km'); assert.equal(fmtDist(12340), '12.3 km'); });
test('fmtEta 40 km/h, min 1', () => { assert.equal(fmtEta(8000), '12 min'); assert.equal(fmtEta(10), '1 min'); });
test('keyMap P R V T S Esc, ignores inputs and modifiers', () => {
  assert.deepEqual(['p', 'R', 'v', 'T', 's', 'Escape'].map((key) => keyMap({ key })), ['add', 'recenter', 'view', 'tour', 'settings', 'esc']);
  assert.equal(keyMap({ key: 'p', target: { tagName: 'INPUT' } }), null);
  assert.equal(keyMap({ key: 'Escape', target: { tagName: 'INPUT' } }), 'esc');
  assert.equal(keyMap({ key: 'r', metaKey: true }), null);
  assert.equal(keyMap({ key: 'x' }), null);
});
test('mapsUrl Apple on iOS/macOS else Google (lat,lon order)', () => {
  assert.equal(mapsUrl([-79.38, 43.65], 'iPhone'), 'https://maps.apple.com/?daddr=43.65,-79.38');
  assert.equal(mapsUrl([-79.38, 43.65], 'Linux'), 'https://www.google.com/maps/dir/?api=1&destination=43.65,-79.38');
});
test('keyMsg shows testKey msg; falls back to No network', () => { assert.deepEqual([{ msg: 'OK' }, { msg: 'Add TomTom key' }, { msg: 'TomTom error 500' }, { msg: 'Key rejected or domain not whitelisted' }, { msg: 'Quota used up' }, { msg: 'No network' }, null].map(keyMsg), ['OK', 'Add TomTom key', 'TomTom error 500', 'Key rejected or domain not whitelisted', 'Quota used up', 'No network', 'No network']); });
test('maneuvers: every man -> svg, left mirrors right', () => {
  const mans = 'depart arrive straight left right slight_left slight_right sharp_left sharp_right uturn merge fork_left fork_right roundabout ramp_left ramp_right'.split(' ');
  for (const m of mans) assert.match(icon(m), /^<svg .*<\/svg>$/);
  assert.match(icon('left'), /matrix\(-1 0 0 1 48 0\)/); assert.match(icon('bogus'), /<svg/);
});
