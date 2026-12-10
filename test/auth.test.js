import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/auth.js';
const mem = () => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const setup = (now = 1000, fetch) => A.init('cid.apps', D = { location: { origin: 'https://u.github.io', pathname: '/mission-map/', assign(u) { this.url = u; } }, storage: mem(), session: mem(), now: () => now, fetch }) ?? D;
let D;
const q = (d) => new URL(d.location.url).searchParams;
test('signIn builds the F16 URL; state kept in sessionStorage', () => {
  const d = setup(); A.signIn(); const p = q(d);
  assert.match(d.location.url, /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  assert.deepEqual([p.get('client_id'), p.get('redirect_uri'), p.get('response_type'), p.get('include_granted_scopes'), p.get('prompt')],
    ['cid.apps', 'https://u.github.io/mission-map/', 'token', 'true', null]);
  assert.equal(p.get('scope'), 'https://www.googleapis.com/auth/calendar.readonly');
  assert.equal(p.get('state'), d.session.m.get('mm.gstate'));
  A.signIn('none'); assert.equal(q(d).get('prompt'), 'none');
});
test('handleReturn: state check, expiry, error forces consent', () => {
  const d = setup(); A.signIn(); const st = d.session.m.get('mm.gstate');
  assert.equal(A.handleReturn('#access_token=x&expires_in=3600&state=nope'), false);
  A.signIn(); const ok = d.session.m.get('mm.gstate'), hash = `#access_token=T1&expires_in=3600&state=${ok}`;
  assert.equal(A.handleReturn(hash), true); assert.equal(A.token(), 'T1'); assert.notEqual(st, ok);
  assert.equal(A.handleReturn(hash), false); // replay
  A.init('cid.apps', { ...d, now: () => 1000 + 3600e3 }); assert.equal(A.token(), null);
  A.init('cid.apps', d); A.handleReturn('#error=interaction_required'); A.signIn('none'); assert.equal(q(d).get('prompt'), 'consent');
});
test('signOut: revoke POST, token + events deleted', async () => {
  const calls = [], d = setup(1000, async (u, o) => calls.push([u, o.method]));
  d.storage.setItem('mm.gtoken', '{"token":"T 1","exp":9e9}'); d.storage.setItem('mm.events', '[]'); await A.signOut();
  assert.deepEqual(calls, [['https://oauth2.googleapis.com/revoke?token=T%201', 'POST']]); assert.equal(d.storage.m.size, 0);
});
