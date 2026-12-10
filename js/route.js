// TomTom Routing v1 client + normalise (F20, F24). Browser -> TomTom direct, ?key= only (no headers, no preflight).
// Verified vs docs.tomtom.com: summary.{lengthInMeters,travelTimeInSeconds,trafficDelayInSeconds,noTrafficTravelTimeInSeconds},
// legs[].points{latitude,longitude}, sections[]{sectionType:'TRAFFIC',startPointIndex,endPointIndex,magnitudeOfDelay 0-4},
// guidance.instructions[]{pointIndex,maneuver,street,roadNumbers[],message,routeOffsetInMeters,travelTimeInSeconds}.
import { get } from './settings.js';
const BASE = 'https://api.tomtom.com/routing/1/calculateRoute/';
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
const fail = (code, status) => Object.assign(new Error('route ' + code), { code, status });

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
  steps.forEach((x, k) => { const n = steps[k + 1]; if (n && n.man !== 'arrive' && x.len < 400) x.then = `Then ${W[n.man] || 'continue straight'}${n.road ? ' onto ' + n.road : ''}`; });
  const spans = (r.sections || []).filter((x) => x.sectionType === 'TRAFFIC' && LVL[x.magnitudeOfDelay] > 0)
    .map((x) => ({ i0: x.startPointIndex, i1: x.endPointIndex, lvl: LVL[x.magnitudeOfDelay] }));
  const dur = s.travelTimeInSeconds;
  return { id, mode, dur, base: s.noTrafficTravelTimeInSeconds ?? dur - (s.trafficDelayInSeconds || 0), len: s.lengthInMeters, poly, steps, spans, attr: ['© TomTom'] };
}

async function call(from, to, mode, extra, d = {}) {
  const key = d.key ?? get(d).tomtomKey;
  if (!key) throw fail('nokey');
  const drive = mode === 'drive';
  const q = new URLSearchParams({ key, travelMode: drive ? 'car' : 'pedestrian', traffic: String(drive), computeTravelTimeFor: 'all',
    instructionsType: 'text', language: 'en-US', sectionType: 'traffic', routeRepresentation: 'polyline', ...extra });
  q.append('sectionType', 'lanes'); // 2nd sectionType; lane data -> Step.lanes (F22.6)
  let res;
  try { res = await (d.fetch || globalThis.fetch)(`${BASE}${ll(from)}:${ll(to)}/json?${q}`); } catch { throw fail('net'); }
  if (!res.ok) throw fail(res.status === 401 ? 'nokey' : res.status === 403 || res.status === 429 ? 'cap' : 'upstream', res.status);
  let j;
  try { j = await res.json(); } catch { throw fail('upstream', res.status); }
  if (!j.routes?.length) throw fail('upstream', res.status);
  return j.routes.map((r, k) => normalise(r, mode, `${mode}${k}`));
}

export async function getAll(from, to, whenMs, d = {}) {
  const at = whenMs > (d.now || Date.now)() + 6e4 ? { departAt: new Date(whenMs).toISOString().replace(/\.\d+Z$/, 'Z') } : {};
  const [drive, walk] = await Promise.all([call(from, to, 'drive', { maxAlternatives: 2, ...at }, d), call(from, to, 'walk', { maxAlternatives: 2 }, d)]);
  return { drive, walk };
}

// Reroute from raw fix; vehicleHeading only meaningful for drive. Single best route.
export async function reroute(from, to, mode, hdg, d = {}) {
  const x = { maxAlternatives: 0 };
  if (mode === 'drive' && Number.isFinite(hdg)) x.vehicleHeading = Math.round(((hdg % 360) + 360) % 360) % 360;
  return (await call(from, to, mode, x, d))[0];
}

export function handoffUrl(from, to, ua = globalThis.navigator?.userAgent || '') {
  return /iPhone|iPad|iPod|Macintosh|Mac OS X/.test(ua)
    ? `https://maps.apple.com/?saddr=${ll(from)}&daddr=${ll(to)}&dirflg=r`
    : `https://www.google.com/maps/dir/?api=1&origin=${ll(from)}&destination=${ll(to)}&travelmode=transit`;
}
