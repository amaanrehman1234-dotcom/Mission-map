// F28: mm.settings store (keys stay in localStorage only), key test, clear-all.
import { emit } from './bus.js';
const K = 'mm.settings';
const DEF = { tomtomKey: '', googleClientId: '' };
const store = (d) => d?.storage || globalThis.localStorage;

export function get(d) {
  try { return { ...DEF, ...JSON.parse(store(d).getItem(K)) }; } catch { return { ...DEF }; }
}

export function set(patch, d) {
  const cur = get(d), next = { ...cur };
  for (const k of Object.keys(DEF)) if (k in patch) next[k] = String(patch[k] ?? '').trim();
  store(d).setItem(K, JSON.stringify(next));
  for (const k of Object.keys(DEF)) if (next[k] !== cur[k]) emit('settings:change', { key: k });
}

// One minimal Routing call, ?key= query only (no custom headers = no preflight).
export async function testKey(d = {}) {
  const key = d.key ?? get(d).tomtomKey;
  if (!key) return { ok: false, status: 0, msg: 'Add TomTom key' };
  const url = 'https://api.tomtom.com/routing/1/calculateRoute/43.6532,-79.3832:43.6532,-79.3832/json?key=' + encodeURIComponent(key);
  try {
    const { status } = await (d.fetch || globalThis.fetch)(url);
    if (status >= 200 && status < 300) return { ok: true, status, msg: 'OK' };
    if (status === 401 || status === 403) return { ok: false, status, msg: 'Key rejected or domain not whitelisted' };
    if (status === 429) return { ok: false, status, msg: 'Quota used up' };
    return { ok: false, status, msg: 'TomTom error ' + status };
  } catch { return { ok: false, status: 0, msg: 'No network' }; }
}

// revoke = auth.signOut (injected; needs token still stored, so it runs first).
export async function clearAll(d = {}) {
  const c = d.caches ?? globalThis.caches;
  try { await d.revoke?.(); } catch {}
  for (const s of [store(d), d.session ?? globalThis.sessionStorage]) for (const k of Object.keys(s ?? {})) if (k.startsWith('mm.')) s.removeItem(k);
  if (c) for (const n of await c.keys()) await c.delete(n);
  emit('settings:change', { key: '*' });
}
