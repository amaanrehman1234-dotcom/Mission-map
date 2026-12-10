// Routing client (F20, F24). Keyless default: FOSSGIS Valhalla -> FOSSGIS OSRM fallback (research/keyless-routing.md); GET only, no custom headers
// (no preflight; Origin/Referer identifies app, no user data), <=1 req/s queue (ToS). TomTom key => TomTom drive (live traffic, ?key= only).
// TomTom docs: summary.{lengthInMeters,travelTimeInSeconds,trafficDelayInSeconds,noTrafficTravelTimeInSeconds}, legs[].points, sections[], guidance.instructions[].
import { get } from './settings.js';
const BASE = 'https://api.tomtom.com/routing/1/calculateRoute/';
const CFG = { valhalla: 'https://valhalla1.openstreetmap.de/route', osrm: 'https://routing.openstreetmap.de/routed-', gap: 1000, timeout: 8000 };
const OSM = '© OpenStreetMap contributors', COST = { drive: 'auto', walk: 'pedestrian', bike: 'bicycle' }, PROF = { drive: ['car', 'driving'], walk: ['foot', 'foot'], bike: ['bike', 'bike'] };
const VM = {}; // Valhalla maneuver type -> enum; unlisted (0,7,8,17,22,28,29,39-44 ferry/steps/escalator...) = straight
for (const [m, ts] of Object.entries({ depart: [1, 2, 3], arrive: [4, 5, 6], slight_right: [9], right: [10], sharp_right: [11], uturn: [12, 13], sharp_left: [14], left: [15],
  slight_left: [16], ramp_right: [18, 20], ramp_left: [19, 21], fork_right: [23], fork_left: [24], merge: [25, 37, 38], roundabout: [26, 27] })) for (const t of ts) VM[t] = m;
const M = { ARRIVE: 'arrive', ARRIVE_LEFT: 'arrive', ARRIVE_RIGHT: 'arrive', DEPART: 'depart', STRAIGHT: 'straight', FOLLOW: 'straight',
  SWITCH_PARALLEL_ROAD: 'straight', SWITCH_MAIN_ROAD: 'straight', WAYPOINT_REACHED: 'straight', TAKE_FERRY: 'straight',
  KEEP_LEFT: 'fork_left', KEEP_RIGHT: 'fork_right', BEAR_LEFT: 'slight_left', BEAR_RIGHT: 'slight_right',
  TURN_LEFT: 'left', TURN_RIGHT: 'right', WAYPOINT_LEFT: 'left', WAYPOINT_RIGHT: 'right', SHARP_LEFT: 'sharp_left', SHARP_RIGHT: 'sharp_right',
  MAKE_UTURN: 'uturn', TRY_MAKE_UTURN: 'uturn', ENTER_MOTORWAY: 'merge', ENTER_FREEWAY: 'merge', ENTER_HIGHWAY: 'merge', ENTRANCE_RAMP: 'merge',
  TAKE_EXIT: 'ramp_right', MOTORWAY_EXIT_LEFT: 'ramp_left', MOTORWAY_EXIT_RIGHT: 'ramp_right',
  ROUNDABOUT_CROSS: 'roundabout', ROUNDABOUT_RIGHT: 'roundabout', ROUNDABOUT_LEFT: 'roundabout', ROUNDABOUT_BACK: 'roundabout' };
const W = { left: 'turn left', right: 'turn right', slight_left: 'bear left', slight_right: 'bear right', sharp_left: 'turn sharp left', sharp_right: 'turn sharp right',
  uturn: 'make a U-turn', merge: 'merge', fork_left: 'keep left', fork_right: 'keep right', roundabout: 'enter the roundabout', ramp_left: 'take the ramp on the left', ramp_right: 'take the ramp on the right' };
const LD = { STRAIGHT: 'straight', SLIGHT_RIGHT: 'slight_right', RIGHT: 'right', SHARP_RIGHT: 'sharp_right', RIGHT_U_TURN: 'uturn',
  SLIGHT_LEFT: 'slight_left', LEFT: 'left', SHARP_LEFT: 'sharp_left', LEFT_U_TURN: 'uturn' }; // lane direction enum (docs)
const LVL = [0, 1, 2, 3, 3]; // magnitudeOfDelay: 0 unknown, 1 minor, 2 moderate, 3 major, 4 closure/undefined -> lvl 0-3
const ll = (p) => `${p[1]},${p[0]}`;
const hd = (h) => Math.round(((h % 360) + 360) % 360) % 360;
const fail = (code, status) => Object.assign(new Error('route ' + code), { code, status });
const thens = (steps) => { steps.forEach((x, k) => { const n = steps[k + 1]; if (n && n.man !== 'arrive' && x.len < 400) x.then = `Then ${W[n.man] || 'continue straight'}${n.road ? ' onto ' + n.road : ''}`; }); return steps; };
// Polyline (precision 1e6 default = polyline6) -> [[lon,lat]].
export function decode(s, p = 1e6) {
  const out = []; let i = 0, a = 0, o = 0;
  const n = () => { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < s.length) { a += n(); o += n(); out.push([o / p, a / p]); }
  return out;
}
// Valhalla trip -> Route. No traffic: base=dur, spans [], no lanes. Steps' len km->m.
export function fromValhalla(t, mode, id) {
  let poly = [], steps = [];
  for (const l of t.legs) {
    steps.push(...l.maneuvers.map((m) => ({ i: poly.length + m.begin_shape_index, len: Math.round(m.length * 1e3), dur: Math.round(m.time), man: VM[m.type] || 'straight',
      road: m.street_names?.[0] ?? m.sign?.exit_branch_elements?.[0]?.text ?? '' })));
    poly = poly.concat(decode(l.shape));
  }
  const dur = Math.round(t.summary.time);
  return { id, mode, dur, base: dur, len: Math.round(t.summary.length * 1e3), poly, steps: thens(steps), spans: [], attr: [OSM, 'Routing: FOSSGIS Valhalla'] };
}
// OSRM maneuver type+modifier -> enum.
const om = (t, m = '') => {
  if (t === 'depart' || t === 'arrive') return t;
  if (/roundabout|rotary/.test(t)) return 'roundabout';
  if (t === 'merge') return 'merge';
  const lr = /left/.test(m) ? 'left' : /right/.test(m) ? 'right' : '';
  if (t === 'fork') return lr ? 'fork_' + lr : 'straight';
  if (/ramp/.test(t)) return lr === 'left' ? 'ramp_left' : 'ramp_right';
  return m.replace(' ', '_') || 'straight';
};
// OSRM route (steps=true, polyline6) -> Route. Step.i = cumulative vertex offset of step geometries; lanes from intersections[0].
export function fromOsrm(r, mode, id) {
  let off = 0;
  const steps = r.legs.flatMap((l) => l.steps).map((x) => {
    const m = x.maneuver, s = { i: off, len: Math.round(x.distance), dur: Math.round(x.duration), man: om(m.type, m.modifier), road: x.name || x.ref || '' };
    const ln = x.intersections?.[0]?.lanes;
    if (ln?.length) s.lanes = ln.map((l) => { const d = (l.valid && l.indications.includes(m.modifier) ? m.modifier : l.indications[0]) || 'none'; return { dir: d === 'none' ? 'straight' : d.replace(' ', '_'), on: !!l.valid }; });
    off += decode(x.geometry).length - 1;
    return s;
  });
  const dur = Math.round(r.duration);
  return { id, mode, dur, base: dur, len: Math.round(r.distance), poly: decode(r.geometry), steps: thens(steps), spans: [], attr: [OSM, 'Routing: FOSSGIS OSRM'] };
}
// One TomTom route object -> Route (§7.1). Steps: len/dur = to next maneuver.
export function normalise(r, mode, id) {
  const s = r.summary, poly = r.legs.flatMap((l) => l.points.map((p) => [p.longitude, p.latitude]));
  const ins = r.guidance?.instructions || [];
  const steps = ins.map((x, k) => {
    const n = ins[k + 1];
    return { i: x.pointIndex, len: n ? n.routeOffsetInMeters - x.routeOffsetInMeters : 0, dur: n ? n.travelTimeInSeconds - x.travelTimeInSeconds : 0,
      man: M[x.maneuver] || 'straight', road: x.street || x.roadNumbers?.[0] || '' };
  });
  // Lanes live in sections (sectionType LANES, lanes[]{directions[],follow?}), not in instructions. Section covering the maneuver, nearest end.
  const ls = (r.sections || []).filter((x) => x.sectionType === 'LANES' && x.lanes?.length);
  steps.forEach((x) => {
    const sec = ls.filter((l) => l.startPointIndex <= x.i && l.endPointIndex >= x.i).sort((a, b) => a.endPointIndex - b.endPointIndex)[0];
    if (sec) x.lanes = sec.lanes.map((l) => ({ dir: LD[l.follow ?? l.directions?.[0]] || 'straight', on: l.follow != null }));
  });
  thens(steps);
  const spans = (r.sections || []).filter((x) => x.sectionType === 'TRAFFIC' && LVL[x.magnitudeOfDelay] > 0)
    .map((x) => ({ i0: x.startPointIndex, i1: x.endPointIndex, lvl: LVL[x.magnitudeOfDelay] }));
  const dur = s.travelTimeInSeconds;
  return { id, mode, dur, base: s.noTrafficTravelTimeInSeconds ?? dur - (s.trafficDelayInSeconds || 0), len: s.lengthInMeters, poly, steps, spans, attr: ['© TomTom'] };
}
async function tomtom(from, to, mode, o, d, key) { // drive only
  const x = { maxAlternatives: o.alt, ...o.at };
  if (Number.isFinite(o.hdg)) x.vehicleHeading = hd(o.hdg);
  const q = new URLSearchParams({ key, travelMode: 'car', traffic: 'true', computeTravelTimeFor: 'all',
    instructionsType: 'text', language: 'en-US', sectionType: 'traffic', routeRepresentation: 'polyline', ...x });
  q.append('sectionType', 'lanes'); // 2nd sectionType; lane data -> Step.lanes (F22.6)
  let res;
  try { res = await (d.fetch || globalThis.fetch)(`${BASE}${ll(from)}:${ll(to)}/json?${q}`); } catch { throw fail('net'); }
  if (!res.ok) throw fail(res.status === 401 ? 'nokey' : res.status === 403 || res.status === 429 ? 'cap' : 'upstream', res.status);
  const j = await res.json().catch(() => ({}));
  if (!j.routes?.length) throw fail('upstream', res.status);
  return j.routes.map((r, k) => normalise(r, mode, `${mode}${k}`));
}
// FOSSGIS GET: global queue, >= gap between starts (injectable now/sleep), 8s timeout. Errors net|cap|upstream.
let tail = Promise.resolve(), last = -Infinity;
const throttle = (d) => {
  const now = d.now || Date.now, sleep = d.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
  return (tail = tail.then(async () => { const w = Math.min(CFG.gap, last + CFG.gap - now()); if (w > 0) await sleep(w); last = now(); }));
};
async function fossgis(url, d) {
  await throttle(d);
  const c = new AbortController(), t = setTimeout(() => c.abort(), d.timeout ?? CFG.timeout);
  let res;
  try {
    try { res = await (d.fetch || globalThis.fetch)(url, { signal: c.signal }); } catch { throw fail('net'); }
    if (!res.ok) throw fail(res.status === 429 ? 'cap' : 'upstream', res.status);
    return await res.json().catch(() => { throw fail('upstream', res.status); });
  } finally { clearTimeout(t); }
}
async function valhalla(from, to, mode, o, d) {
  const a = { lon: from[0], lat: from[1] };
  if (mode === 'drive' && Number.isFinite(o.hdg)) a.heading = hd(o.hdg);
  const q = { locations: [a, { lon: to[0], lat: to[1] }], costing: COST[mode], directions_options: { units: 'kilometers', language: 'en-US' }, ...(o.alt ? { alternates: o.alt } : {}) };
  const j = await fossgis(`${CFG.valhalla}?json=${encodeURIComponent(JSON.stringify(q))}`, d);
  if (!j.trip?.legs?.length) throw fail('upstream');
  return [j.trip, ...(j.alternates || []).map((x) => x.trip)].slice(0, o.alt + 1).map((t, k) => fromValhalla(t, mode, `${mode}${k}`));
}
async function osrm(from, to, mode, o, d) {
  const [p, v] = PROF[mode];
  const j = await fossgis(`${CFG.osrm}${p}/route/v1/${v}/${from[0]},${from[1]};${to[0]},${to[1]}?overview=full&geometries=polyline6&steps=true&alternatives=${o.alt > 0}`, d);
  if (!j.routes?.length) throw fail('upstream');
  return j.routes.slice(0, o.alt + 1).map((r, k) => fromOsrm(r, mode, `${mode}${k}`));
}
// TomTom (drive, only if key) -> Valhalla -> OSRM; first failure thrown. TomTom 'net' (offline) skips keyless: no doubled requests.
async function go(from, to, mode, o, d) {
  const key = mode === 'drive' ? (d.key ?? get(d).tomtomKey) : '';
  let e;
  for (const f of [key && tomtom, valhalla, osrm]) if (f) try { return await f(from, to, mode, o, d, key); } catch (x) { e ??= x; if (f === tomtom && x.code === 'net') break; }
  throw e;
}
export async function getAll(from, to, whenMs, d = {}) {
  const at = whenMs > (d.now || Date.now)() + 6e4 ? { departAt: new Date(whenMs).toISOString().replace(/\.\d+Z$/, 'Z') } : {};
  const [drive, walk] = await Promise.all([go(from, to, 'drive', { alt: 2, at }, d), go(from, to, 'walk', { alt: 2 }, d)]);
  return { drive, walk };
}
// Reroute from raw fix; heading only used for drive. Single best route.
export const reroute = async (from, to, mode, hdg, d = {}) => (await go(from, to, mode, { alt: 0, hdg }, d))[0];
export function handoffUrl(from, to, ua = globalThis.navigator?.userAgent || '') {
  return /iPhone|iPad|iPod|Macintosh|Mac OS X/.test(ua)
    ? `https://maps.apple.com/?saddr=${ll(from)}&daddr=${ll(to)}&dirflg=r`
    : `https://www.google.com/maps/dir/?api=1&origin=${ll(from)}&destination=${ll(to)}&travelmode=transit`;
}
