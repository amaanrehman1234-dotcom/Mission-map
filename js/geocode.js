// F15 Photon event geocode (cached, serial, capped) + TomTom search w/ Photon fallback.
const PHOTON = 'https://photon.komoot.io/api/';
const HOME = [-79.3832, 43.6532], GAP = 1100, MAX = 20, NEG_MS = 7 * 864e5;
let chain = Promise.resolve(), last = -Infinity, used = 0;

// Call at start of each refresh: resets 20-call budget only (queue stays serial, >=1.1s apart).
export function newRefresh() { used = 0; }

const store = d => d.storage ?? globalThis.localStorage;
const read = d => { try { return JSON.parse(store(d)?.getItem('mm.geo')) || {}; } catch { return {}; } };
const fetchJson = async (d, url) => { const r = await (d.fetch ?? globalThis.fetch)(url); if (!r.ok) throw r.status; return r.json(); };
const photonUrl = (q, near, n) => `${PHOTON}?q=${encodeURIComponent(q)}&lat=${near[1]}&lon=${near[0]}&limit=${n}`;

export function geocode(q, deps = {}) {
  const key = (q || '').trim().toLowerCase(), now = deps.now ?? Date.now, sleep = deps.sleep ?? (ms => new Promise(r => setTimeout(r, ms)));
  if (!key) return Promise.resolve(null);
  const hit = read(deps)[key];
  if (hit && (hit.ll || now() - hit.t < NEG_MS)) return Promise.resolve(hit.ll);
  const run = chain.then(async () => {
    if (used >= MAX) return null; // not cached: retried next refresh
    used++;
    const wait = last + GAP - now();
    if (wait > 0) await sleep(wait);
    last = now();
    try {
      const f = (await fetchJson(deps, photonUrl(q.trim(), deps.near || HOME, 1))).features?.[0];
      const ll = f ? f.geometry.coordinates.slice(0, 2) : null;
      const c = read(deps); c[key] = { ll, t: now() };
      try { store(deps)?.setItem('mm.geo', JSON.stringify(c)); } catch {}
      return ll;
    } catch { return null; } // transient: don't cache
  });
  chain = run;
  return run;
}

const fromTomTom = j => (j.results || []).map(r => ({ name: r.poi?.name || r.address?.freeformAddress || '', addr: r.address?.freeformAddress || '', lonlat: [r.position.lon, r.position.lat] }));
const fromPhoton = j => (j.features || []).map(f => {
  const p = f.properties || {};
  return { name: p.name || p.street || '', addr: [[p.housenumber, p.street].filter(Boolean).join(' '), p.city, p.state].filter(Boolean).join(', '), lonlat: f.geometry.coordinates.slice(0, 2) };
});

export async function search(q, near, deps = {}) {
  q = (q || '').trim();
  if (q.length < 3) return [];
  near = near || deps.near || HOME;
  let key = deps.key;
  if (typeof key === 'function') key = key();
  if (key) {
    try {
      const u = `https://api.tomtom.com/search/2/search/${encodeURIComponent(q)}.json?key=${encodeURIComponent(key)}&countrySet=CA&lat=${near[1]}&lon=${near[0]}&typeahead=true&limit=5`;
      return fromTomTom(await fetchJson(deps, u)); // 403/429/5xx/net throw -> Photon
    } catch {}
  }
  try { return fromPhoton(await fetchJson(deps, photonUrl(q, near, 5))); } catch { return []; }
}
