// Wave 3 nav e2e: location follow, route card, transit hand-off, nav + reroute + arrival, Google reconnect, clear data.
import { test, expect } from '@playwright/test';
import { open, geo, step, center, longPress, TRACK } from './mocks.js';
test.use({ serviceWorkers: 'block', timezoneId: 'America/Toronto' });
const btn = (p, name, o) => p.getByRole('button', { name, ...o });
const lon = (p) => center(p).then((c) => c[0]);
const allow = async (p) => { await geo(p, TRACK.drive[0].lonlat); await btn(p, 'Allow location').click(); }; // route origin = this session's fix
const link = (p) => p.getByRole('link', { name: 'Open transit in Maps' });

test('arrow follows fixes; drag breaks follow; RECENTER restores; compass perm asked on tap', async ({ page }) => {
  await open(page);
  await allow(page);
  await expect(page.locator('.user-arrow')).toBeVisible();
  await expect.poll(() => lon(page), { timeout: 5000 }).toBeCloseTo(TRACK.drive[0].lonlat[0], 3);
  await step(page, TRACK.drive.slice(1, 3)); // later fixes: centre follows
  await expect.poll(() => lon(page), { timeout: 5000 }).toBeCloseTo(TRACK.drive[2].lonlat[0], 3);
  await btn(page, 'Enable compass').click(); expect(await page.evaluate(() => window.__perm)).toBe(1);
  await page.mouse.move(200, 400); await page.mouse.down(); await page.mouse.move(80, 300, { steps: 6 }); await page.mouse.up();
  await expect(btn(page, 'Recenter')).toHaveClass(/alert/);
  await btn(page, 'Recenter').click(); await expect(btn(page, 'Recenter')).not.toHaveClass(/alert/);
  await expect.poll(() => lon(page), { timeout: 5000 }).toBeCloseTo(TRACK.drive[2].lonlat[0], 3);
});

test('long-press -> Route card DRIVE/WALK ETAs + Google transit hand-off', async ({ page }) => {
  await open(page); await allow(page); await longPress(page);
  const rc = page.getByRole('dialog', { name: 'Route' });
  await expect(rc).toContainText('Dropped pin'); await expect(rc).toContainText('No delay');
  await expect(rc.locator('.rc-eta')).toHaveText('4 min');
  await rc.getByRole('tab', { name: 'Walk' }).click();
  await expect(rc.locator('.rc-eta')).toHaveText('11 min');
  await rc.getByRole('tab', { name: 'Transit' }).click();
  await expect(link(rc)).toHaveAttribute('href', /google\.com\/maps\/dir\/\?api=1&origin=43\.6532,-79\.3832&destination=.*travelmode=transit/);
});

test.describe('iPhone UA', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' });
  test('transit hand-off is Apple Maps', async ({ page }) => {
    await open(page); await allow(page); await longPress(page); await page.getByRole('tab', { name: 'Transit' }).click();
    await expect(link(page)).toHaveAttribute('href', /maps\.apple\.com\/\?saddr=.*&daddr=.*&dirflg=r/);
  });
});

test('START -> turn tile + voice; detour -> REROUTING + 1 route call; arrival splash', async ({ page }) => {
  const c = await open(page);
  await allow(page);
  await btn(page, 'Site visit').click(); await btn(page, 'Route', { exact: true }).click(); await btn(page, 'START').click();
  await expect(page.locator('.nv-st')).toHaveText('Yonge St');
  expect(await page.evaluate(() => window.__say[0])).toBe(''); // silent prime ran inside the START tap
  expect(c.rt).toHaveLength(2);
  await step(page, TRACK.drive.slice(1, 3));
  await expect.poll(() => page.evaluate(() => window.__say.filter(Boolean).join('|'))).toMatch(/turn left onto Yonge St/);
  c.slow = 1500; // hold the reroute reply so REROUTING is observable
  await step(page, TRACK.detour); await expect(page.locator('.nv-rr')).toBeVisible(); await expect(page.locator('.nv-rr')).toBeHidden({ timeout: 5000 });
  expect(c.rt).toHaveLength(3);
  await step(page, TRACK.drive.slice(3));
  await expect(page.locator('.nv-splash')).toContainText('YOU MADE IT');
  expect(await page.evaluate(() => [window.__wl, window.__say.includes('You have arrived')])).toEqual([['req', 'rel'], true]);
});

test('expired token -> Reconnect Google -> back with token; Clear data wipes mm.*', async ({ page }) => {
  const c = await open(page, { token: 'expired' });
  await btn(page, 'Reconnect Google').click(); await expect(btn(page, 'Reconnect Google')).toBeHidden();
  expect(c.oauth[0]).toContain('prompt=none');
  await expect.poll(() => c.gc).toContain('Bearer newtok');
  expect(page.url()).not.toContain('#');
  await page.keyboard.press('s');
  const clr = page.locator('.btn--danger'); await clr.click(); await clr.click(); // label changes after the first tap
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('mm.')).length), { timeout: 8000 }).toBe(0);
});
