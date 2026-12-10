// Live location + heading (F17, F18). Inject nav/doc/win/store/now/decl via start(d).
import { emit } from './bus.js';
const MAX_ACC = 50, MOVING = 2.5, ALPHA = 0.2, MIN_DT = 100; // F17.5, F18.1, F18.3
const g = globalThis;
const defaults = () => ({ nav: g.navigator, doc: g.document, win: g, store: g.localStorage, now: Date.now, decl: -10.5 });
let E = defaults(), watchId = null, want = false, lastFix = null, lastHdg = null, filt = null, lastEmit = 0, compassOn = false, denied = false;

export const acceptFix = (f) => !!f && Number.isFinite(f.acc) && f.acc <= MAX_ACC;
const wrap = (d) => ((d % 360) + 360) % 360;
// circular low-pass: move prev toward deg by alpha along the shortest arc
export const lowpass = (prev, deg, a = ALPHA) =>
  prev == null ? wrap(deg) : wrap(prev + a * (((deg - prev + 540) % 360) - 180));
// GPS heading if moving >= 2.5 m/s, else compass, else keep last
export function fuseHeading(fix, compass, last = null) {
  if (fix && fix.speed >= MOVING && Number.isFinite(fix.heading)) return { deg: fix.heading, src: 'gps' };
  if (Number.isFinite(compass)) return { deg: compass, src: 'compass' };
  return last;
}
const setHeading = (h) => {
  if (!h || (lastHdg && lastHdg.deg === h.deg && lastHdg.src === h.src)) return;
  lastHdg = h; emit('loc:heading', h);
};

function onPos(p) {
  const c = p.coords;
  const f = { lonlat: [c.longitude, c.latitude], acc: c.accuracy, speed: c.speed, heading: c.heading, t: p.timestamp ?? E.now() };
  lastFix = f;
  try { E.store?.setItem('mm.lastfix', JSON.stringify(f)); } catch {}
  emit('loc:fix', f);
  const h = acceptFix(f) && fuseHeading(f, null, null); // GPS heading only from good fixes
  if (h) setHeading(h);
}
const onErr = (e) => emit('loc:error', { code: e.code });

function onOrient(e) {
  const raw = Number.isFinite(e.webkitCompassHeading) ? e.webkitCompassHeading
    : e.absolute && Number.isFinite(e.alpha) ? 360 - e.alpha : null;
  if (raw == null) return;
  const t = E.now();
  if (t - lastEmit < MIN_DT) return; // <= 10 Hz
  lastEmit = t;
  filt = lowpass(filt, wrap(raw + E.decl)); // magnetic -> true; GPS heading is not corrected
  const h = fuseHeading(lastFix, filt, lastHdg);
  if (h && h.src === 'compass') setHeading({ deg: Math.round(h.deg * 10) / 10, src: 'compass' });
}

const begin = () => {
  if (watchId == null && want && E.doc.visibilityState !== 'hidden')
    watchId = E.nav.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 0 });
};
const halt = () => { if (watchId != null) E.nav.geolocation.clearWatch(watchId); watchId = null; };
const onVis = () => (E.doc.visibilityState === 'hidden' ? halt() : begin());

export async function start(d) {
  if (d) { E = { ...defaults(), ...d }; lastFix = lastHdg = filt = null; denied = false; lastEmit = 0; }
  if (want) return;
  want = true;
  E.doc.addEventListener('visibilitychange', onVis);
  begin();
}
export function stop() {
  want = false; halt();
  E.doc.removeEventListener('visibilitychange', onVis);
  if (compassOn) { for (const n of ['deviceorientation', 'deviceorientationabsolute']) E.win.removeEventListener(n, onOrient); compassOn = false; }
}
export function last() {
  if (lastFix) return lastFix;
  try { return JSON.parse(E.store?.getItem('mm.lastfix')) || null; } catch { return null; }
}
// Must run inside a tap on iOS. Denied once -> GPS-only, never re-prompt.
export async function requestCompass() {
  if (denied) return false;
  if (compassOn) return true;
  const DOE = E.win.DeviceOrientationEvent;
  if (!DOE) return false;
  if (typeof DOE.requestPermission === 'function') {
    let r = 'denied';
    try { r = await DOE.requestPermission(); } catch {}
    if (r !== 'granted') { denied = true; return false; }
  }
  for (const n of ['deviceorientation', 'deviceorientationabsolute']) E.win.addEventListener(n, onOrient);
  return (compassOn = true);
}
