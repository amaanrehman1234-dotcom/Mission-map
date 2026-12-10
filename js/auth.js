// F16: Google OAuth implicit redirect, no Google script. Token only ever sent to googleapis.com.
import { emit } from './bus.js';
const TOK = 'mm.gtoken', ST = 'mm.gstate', FAIL = 'mm.gfail';
let c = null;

export function init(clientId, d = {}) {
  c = { id: clientId, loc: d.location || globalThis.location, ls: d.storage || globalThis.localStorage,
    ss: d.session || globalThis.sessionStorage, fetch: d.fetch || globalThis.fetch?.bind(globalThis), now: d.now || Date.now };
}
const cfg = () => c || (init(''), c);

export function signIn(prompt) {
  const { id, loc, ss } = cfg();
  if (!id) return;
  const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  ss.setItem(ST, state);
  const p = new URLSearchParams({ client_id: id, redirect_uri: loc.origin + loc.pathname, response_type: 'token',
    scope: 'https://www.googleapis.com/auth/calendar.readonly', include_granted_scopes: 'true', state });
  prompt = ss.getItem(FAIL) ? 'consent' : prompt; // Google refused silent once: next tap asks consent
  if (prompt) p.set('prompt', prompt);
  loc.assign('https://accounts.google.com/o/oauth2/v2/auth?' + p);
}

export function handleReturn(hash) {
  const { ls, ss, now } = cfg(), p = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  if (p.get('error')) { ss.setItem(FAIL, '1'); emit('auth:change', { state: 'expired' }); return false; }
  if (!p.get('access_token')) return false;
  const ok = p.get('state') && p.get('state') === ss.getItem(ST);
  ss.removeItem(ST);
  if (!ok) return false;
  ss.removeItem(FAIL);
  ls.setItem(TOK, JSON.stringify({ token: p.get('access_token'), exp: now() + (Number(p.get('expires_in')) || 3600) * 1000 }));
  emit('auth:change', { state: 'in' });
  return true;
}

export function token() {
  const { ls, now } = cfg();
  try { const t = JSON.parse(ls.getItem(TOK)); return t && now() < t.exp ? t.token : null; } catch { return null; }
}

export async function signOut() {
  const { ls, fetch } = cfg(), t = (() => { try { return JSON.parse(ls.getItem(TOK))?.token; } catch {} })();
  ls.removeItem(TOK); ls.removeItem('mm.events');
  emit('auth:change', { state: 'out' });
  if (t) try { await fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(t), { method: 'POST' }); } catch {}
}
