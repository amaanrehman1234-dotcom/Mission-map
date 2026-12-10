import { dist } from './geom.js';
// F3 classify (device-local day), F4 icons/initials, F5 sort. Pure.
const dayStart = (ms, plus = 0) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus).getTime(); };
const ICONS = [['dumbbell', /\b(gym|workout|run)/i], ['briefcase', /\b(meeting|work|call|office)/i], ['people', /\b(dinner|party|lunch|friends|drinks)/i]];

export const iconFor = title => ICONS.find(([, re]) => re.test(title || ''))?.[0] || null;

export function initials(title) {
  const w = (title || '').match(/[\p{L}\p{N}]+/gu) || [];
  return w.slice(0, 2).map(x => Array.from(x)[0].toUpperCase()).join('') || '?';
}

// coords: Map keyed by event id or location string -> [lon,lat]
export function classify(events, places, now, coords) {
  const d0 = dayStart(now), d1 = dayStart(now, 1), d8 = dayStart(now, 8);
  const out = { main: [], side: [], other: [], places: [] };
  for (const e of [...events].sort((a, b) => a.start - b.start)) {
    if ((e.end <= d0 && e.start < d0) || e.start >= d8) continue; // past or beyond +7d
    const lonlat = coords?.get(e.id) || (e.location && coords?.get(e.location)) || null;
    if (!lonlat) { out.other.push(e); continue; }
    const kind = e.start < d1 ? 'main' : 'side'; // all-day/multi-day overlapping today = main
    out[kind].push({ id: e.id, title: e.title, start: e.start, end: e.end, allDay: e.allDay, location: e.location, lonlat, kind, icon: iconFor(e.title), initials: initials(e.title) });
  }
  out.places = (places || []).map(p => ({ id: p.id, title: p.name, location: p.name, lonlat: p.lonlat, kind: 'place', icon: 'bookmark', initials: initials(p.name) }));
  return out;
}

export const sortByDistance = (ms, lonlat) => ms.map(m => ({ ...m, dist: dist(lonlat, m.lonlat) })).sort((a, b) => a.dist - b.dist);
// F5 label: straight-line at 40 km/h, minutes
export const etaMin = m => Math.max(1, Math.round(m / 40000 * 60));
