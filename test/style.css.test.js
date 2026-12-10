import { test } from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (f) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), css = rd('../style.css'), nav = rd('../nav.css');
const root = css.match(/:root\s*\{[^}]*\}/)[0], rest = css.replace(root, '') + nav; // nav.css scanned too
const vars = Object.fromEntries([...root.matchAll(/(--[\w-]+):([^;]+);/g)].map((m) => [m[1], m[2]]));
const px = (v) => (/rem$/.test(v) ? parseFloat(v) * 16 : parseFloat(v));
test('no raw hex outside :root (style.css + nav.css)', () => assert.deepEqual(rest.match(/#[0-9a-fA-F]{3,8}\b/g) || [], []));
test('banned patterns (+ font shorthand would hide size floor)', () => {
  for (const re of [/background-clip\s*:\s*text/, /text-fill-color/, /border-(left|right|inline-start)\s*:[^;]*(solid|dashed)/, /\b(Inter|Roboto|Space Grotesk)\b|Arial(?! Narrow)/, /(^|[;{\s])font\s*:/]) assert.doesNotMatch(rest, re);
});
test('font-size floor 12px, tokens resolved; required hooks', () => {
  const sizes = [...rest.matchAll(/font-size\s*:\s*([^;}]+)/g)].map((m) => m[1].trim().replace(/^var\((--[\w-]+)\)$/, (_, k) => vars[k]));
  assert.ok(sizes.length > 10); for (const s of sizes) assert.ok(px(s) >= 12, s);
  for (const s of ['.pin--main', '.pin--side', '.pin--icon', '.pin--place', '.user-arrow', '.sel-ring', 'prefers-reduced-motion', 'safe-area-inset-bottom', '100dvh']) assert.ok(css.includes(s), s);
});
