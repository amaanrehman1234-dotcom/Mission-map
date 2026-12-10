import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const s = JSON.parse(readFileSync(new URL('../js/mapstyle.json', import.meta.url)));
const ids = s.layers.map(l => l.id);
test('style: v8, OpenFreeMap source + glyphs, unique layers', () => { assert.equal(s.version, 8); assert.equal(s.sources.omt.url, 'https://tiles.openfreemap.org/planet'); assert.match(s.glyphs, /^https:\/\/tiles\.openfreemap\.org\/fonts\/\{fontstack\}\/\{range\}\.pbf$/); assert.equal(new Set(ids).size, ids.length); });
test('style: required layers; 3D hidden; layers use known source; text has font', () => { for (const i of ['water', 'park', 'road-minor', 'road-main', 'buildings', 'road-hit', 'road-label', 'place-label']) assert.ok(ids.includes(i), i); assert.equal(s.layers.find(l => l.id === 'buildings').layout.visibility, 'none'); for (const l of s.layers) { if (l.type !== 'background') assert.ok(s.sources[l.source] && l['source-layer'], l.id); if (l.type === 'symbol') assert.deepEqual(l.layout['text-font'], ['Noto Sans Regular']); } });
test('map.js + navmap.js import in Node (no DOM at top level)', async () => { assert.equal(typeof (await import('../js/map.js')).createMap, 'function'); assert.equal(typeof (await import('../js/navmap.js')).init, 'function'); });
