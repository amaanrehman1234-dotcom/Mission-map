// Wave 3 smoke: first run, keys, pins, legend, tour, Other list escaping. All network mocked (mocks.js).
import { test, expect } from '@playwright/test';
import { boot, open } from './mocks.js';
test.use({ serviceWorkers: 'block', timezoneId: 'America/Toronto' });

test('first run opens Settings; key persists, is tested, and only goes to api.tomtom.com', async ({ page }) => {
  const c = await boot(page, { seed: false });
  await page.goto('/');
  const dlg = page.getByRole('dialog', { name: 'Settings' });
  await expect(dlg).toBeVisible();
  await dlg.getByLabel('TomTom key').fill('TESTKEY');
  await dlg.getByLabel('TomTom key').dispatchEvent('change');
  await dlg.getByRole('button', { name: 'Test key' }).click();
  await expect(dlg.getByRole('status')).toHaveText('OK');
  await page.reload();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('mm.settings')).tomtomKey)).toBe('TESTKEY');
  await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0); // key present = not first run
  const keyed = c.urls.filter((u) => u.includes('TESTKEY'));
  expect(keyed.length).toBeGreaterThan(0);
  expect(keyed.every((u) => u.startsWith('https://api.tomtom.com/'))).toBe(true);
});

test('pins, legend counts, tour wraps, Other list escapes event text', async ({ page }) => {
  await open(page);
  await expect(page.locator('.pin--main')).toHaveCount(3, { timeout: 15000 });
  await expect(page.getByRole('button', { name: /Main missions/ })).toHaveText(/3/);
  await expect(page.getByRole('button', { name: /^Other/ })).toHaveText(/2/);
  await page.keyboard.press('t');
  await expect(page.locator('.cnt')).toHaveText('1 / 3');
  await expect(page.getByRole('dialog')).toContainText('Site visit');
  for (const n of [2, 3, 1]) { await page.keyboard.press('t'); await expect(page.locator('.cnt')).toHaveText(`${n} / 3`); }
  await page.getByRole('button', { name: /^Other/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Call with client <b>x</b>');
  await expect(page.locator('.sheet .list b')).toHaveCount(0);
});

test('home is Toronto without a fix; no key -> Route card shows Add TomTom key', async ({ page }) => {
  await boot(page, { key: false });
  await page.goto('/');
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.__map.getCenter().lat)).toBeCloseTo(43.6532, 3);
  expect(await page.evaluate(() => window.__map.getZoom())).toBe(11);
  await page.getByRole('button', { name: 'Site visit' }).click();
  await page.getByRole('button', { name: 'Route', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add TomTom key' })).toBeVisible();
});
