import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fromApi, loadEvents } from '../js/calendar.js';

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const now = new Date(2026, 11, 10, 8, 0).getTime(), T = iso(new Date(now));
const json = JSON.parse(readFileSync(new URL('./fixtures/google-events.json', import.meta.url), 'utf8').replaceAll('{{TODAY}}', T).replaceAll('{{TOMORROW}}', '2026-12-11'));
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const ok = body => async () => ({ ok: true, status: 200, json: async () => body });

test('fromApi: skips cancelled, timed + all-day + location', () => {
  const ev = fromApi(json), by = id => ev.find(e => e.id === id);
  assert.equal(ev.length, 5);
  assert.ok(!by('evt5'));
  assert.deepEqual([by('evt1').start, by('evt1').allDay, by('evt1').location], [Date.parse(`${T}T09:00:00-05:00`), false, 'Union Station, Toronto']);
  assert.deepEqual([by('evt4').start, by('evt4').end, by('evt4').allDay, 'location' in by('evt4')], [new Date(2026, 11, 10).getTime(), new Date(2026, 11, 11).getTime(), true, false]);
});

test('loadEvents: bearer, local-day window, cache, 2-page cap', async () => {
  const storage = mem(), calls = [];
  const r = await loadEvents(now, { token: () => 'tok', fetch: async (u, o) => (calls.push([u, o]), ok(json)()), storage });
  const u = new URL(calls[0][0]);
  assert.deepEqual([r.stale, r.events.length, JSON.parse(storage.getItem('mm.events')).length], [false, 5, 5]);
  assert.deepEqual([u.searchParams.get('timeMin'), u.searchParams.get('timeMax')], [new Date(2026, 11, 10).toISOString(), new Date(2026, 11, 17).toISOString()]);
  assert.equal(calls[0][1].headers.Authorization, 'Bearer tok');
  let n = 0;
  await loadEvents(now, { token: () => 't', fetch: async () => ok({ items: [], nextPageToken: 'p' + ++n })(), storage: mem() });
  assert.equal(n, 2);
});

test('loadEvents: offline/401/no token -> cached + stale, no retry', async () => {
  const storage = mem(); let n = 0;
  await loadEvents(now, { token: () => 't', fetch: ok(json), storage });
  const net = await loadEvents(now, { token: () => 't', fetch: async () => { throw new Error('x'); }, storage });
  const f401 = async () => (n++, { ok: false, status: 401 });
  const r = await loadEvents(now, { token: () => 't', fetch: f401, storage });
  const none = await loadEvents(now, { token: () => null, fetch: f401, storage });
  assert.deepEqual([net.stale, net.events.length, r.stale, r.code, r.events.length, none.stale, none.events.length, n], [true, 5, true, 401, 5, true, 5, 1]);
});
