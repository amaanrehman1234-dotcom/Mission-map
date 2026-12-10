import test from 'node:test';
import assert from 'node:assert/strict';
import { on } from '../js/bus.js';
import { start, stop, last, requestCompass, acceptFix, fuseHeading, lowpass } from '../js/location.js';
const env = (perm) => { const m = new Map(), ls = {}, g = { cleared: 0 };
  return { g, ls, now: () => 5000, doc: { visibilityState: 'visible', addEventListener: (_, f) => (ls.vis = f), removeEventListener() {} },
    store: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) },
    nav: { geolocation: { watchPosition: (ok, er, o) => (Object.assign(g, { ok, er, o }), 7), clearWatch: () => g.cleared++ } },
    win: { addEventListener: (n, f) => (ls[n] = f), removeEventListener() {}, DeviceOrientationEvent: { requestPermission: perm } } }; };
const pos = (acc) => ({ coords: { longitude: -79.38, latitude: 43.65, accuracy: acc, speed: 0, heading: null }, timestamp: 5 });
test('acceptFix / fuseHeading / lowpass', () => {
  assert.ok(acceptFix({ acc: 50 }) && !acceptFix({ acc: 51 }));
  assert.deepEqual(fuseHeading({ speed: 2.5, heading: 90 }, 10), { deg: 90, src: 'gps' });
  assert.deepEqual(fuseHeading({ speed: 2.4, heading: 90 }, 10), { deg: 10, src: 'compass' });
  assert.deepEqual(fuseHeading(null, null, { deg: 5, src: 'gps' }), { deg: 5, src: 'gps' });
  assert.equal(lowpass(100, 200), 120); assert.ok(Math.abs(lowpass(350, 10) - 354) < 1e-9);
});
test('watch: opts, acc filter, mm.lastfix, visibility stop/resume, error', async () => {
  const e = env(), fixes = [], errs = []; on('loc:fix', (d) => fixes.push(d)); on('loc:error', (d) => errs.push(d)); await start(e);
  assert.deepEqual(e.g.o, { enableHighAccuracy: true, maximumAge: 0 });
  e.g.ok(pos(80)); assert.equal(fixes.length, 1); assert.equal(last().acc, 80); e.g.ok(pos(10)); assert.equal(fixes.length, 2);
  assert.deepEqual(JSON.parse(e.store.getItem('mm.lastfix')).lonlat, [-79.38, 43.65]); assert.equal(last().acc, 10);
  e.doc.visibilityState = 'hidden'; e.ls.vis(); assert.equal(e.g.cleared, 1);
  e.g.ok = null; e.doc.visibilityState = 'visible'; e.ls.vis(); assert.ok(e.g.ok);
  e.g.er({ code: 1 }); assert.deepEqual(errs, [{ code: 1 }]); stop();
});
test('compass: denied once no re-prompt; granted -> declination, <=10Hz', async () => {
  let n = 0, e = env(async () => (n++, 'denied'));
  await start(e); assert.equal(await requestCompass(), false); assert.equal(await requestCompass(), false); assert.equal(n, 1); stop();
  e = env(async () => 'granted'); const hs = []; on('loc:heading', (d) => hs.push(d));
  await start(e); assert.equal(await requestCompass(), true);
  e.ls.deviceorientation({ webkitCompassHeading: 100 }); e.ls.deviceorientation({ webkitCompassHeading: 200 });
  assert.deepEqual(hs, [{ deg: 89.5, src: 'compass' }]); stop(); // 100 + decl -10.5; 2nd dropped (10 Hz)
});
