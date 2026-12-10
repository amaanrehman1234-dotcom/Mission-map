// Turn-by-turn engine (F22.5, F24, F25, F26). Pure of DOM; all deps injectable.
import { emit } from './bus.js';
import { dist, snap } from './geom.js';
import * as R from './route.js';
import * as V from './voice.js';
const MAX_ACC = 50, OFF_M = 40, OFF_N = 3, OFF_MS = 5000, ARRIVE_M = 30, GAP = 20000;

// d={now,fetch,key,voice,wakeLock,doc,toast}
export function start(route, dest, d = {}) {
  const now = d.now || Date.now, voice = d.voice || V, doc = d.doc ?? globalThis.document, wl = d.wakeLock ?? globalThis.navigator?.wakeLock;
  let rt, cum, stepI, idx, along, offN, offSince, off, lastReq, fails, inflight, ended, lock, warned;
  const t0 = now();
  const load = (r) => { // idx=0 on every new route
    rt = r; cum = [0]; stepI = 0; idx = 0; along = 0; offN = 0; offSince = null; off = false;
    r.poly.forEach((p, i) => { if (i) cum[i] = cum[i - 1] + dist(r.poly[i - 1], p); });
    while (stepI < r.steps.length - 1 && cum[r.steps[stepI].i] <= 0) stepI++; // skip depart
  };
  load(route); lastReq = -Infinity; fails = 0; inflight = false; ended = false; lock = null; warned = false;

  const warn = () => { if (!warned) { warned = true; d.toast?.('Keep screen on manually'); } };
  const acquire = async () => {
    try { lock = await wl.request('screen'); } catch { lock = null; return warn(); }
    if (ended) { lock?.release?.()?.catch?.(() => {}); lock = null; } // END raced the request
  };
  const onVis = () => { if (wl && !ended && doc.visibilityState === 'visible' && (!lock || lock.released)) acquire(); };
  if (wl) acquire(); else warn(); // F26.1 (called inside START tap)
  doc?.addEventListener?.('visibilitychange', onVis);

  const publish = (speak, speed) => {
    const step = rt.steps[stepI], dd = step ? Math.max(0, cum[step.i] - along) : 0, tot = cum[cum.length - 1], remM = Math.max(0, tot - along), remS = tot ? rt.dur * remM / tot : 0;
    if (step) emit('nav:step', { step, dist: dd });
    emit('nav:progress', { etaMs: now() + remS * 1000, remS, remM });
    if (speak && step) voice.announce(step, dd, speed);
  };
  const end = () => {
    if (ended) return;
    ended = true; doc?.removeEventListener?.('visibilitychange', onVis);
    lock?.release?.()?.catch?.(() => {}); lock = null; emit('nav:end');
  };
  const reroute = (fix, t) => {
    if (inflight || t - lastReq < (fails >= 2 ? 2 * GAP : GAP)) return;
    inflight = true; lastReq = t;
    R.reroute(fix.lonlat, dest.lonlat, rt.mode, fix.heading, d).then((r) => {
      if (ended) return;
      load(r); fails = 0; emit('nav:offroute', { on: false }); emit('nav:reroute', { route: r }); publish(false);
    }, () => { fails++; }).finally(() => { inflight = false; });
  };

  publish(false);
  return {
    end,
    feed(fix) {
      if (ended || !(fix.acc <= MAX_ACC)) return; // F24.2: bad-accuracy fixes ignored
      const t = now();
      const s = snap(rt.poly, fix.lonlat, idx);
      idx = Math.max(idx, s.idx); along = Math.max(along, s.along);
      if (dist(fix.lonlat, dest.lonlat) < ARRIVE_M) {
        voice.say('You have arrived');
        emit('nav:arrive', { deltaMin: Math.round((t - t0 - route.dur * 1000) / 6e4) });
        return end();
      }
      if (s.dist > OFF_M) {
        offN++; offSince ??= t;
        if (!off && (offN >= OFF_N || t - offSince > OFF_MS)) { off = true; emit('nav:offroute', { on: true }); voice.say('Rerouting'); }
        if (off) reroute(fix, t);
        return;
      }
      offN = 0; offSince = null;
      if (off) { off = false; emit('nav:offroute', { on: false }); }
      while (stepI < rt.steps.length - 1 && along >= cum[rt.steps[stepI].i]) stepI++;
      publish(true, fix.speed);
    },
  };
}
