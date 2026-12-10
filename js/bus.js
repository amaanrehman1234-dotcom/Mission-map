// Event bus (PRD §7.1). fn receives detail.
const t = new EventTarget(), ws = new WeakMap();
export function on(name, fn) {
  const w = (e) => fn(e.detail);
  if (!ws.has(fn)) ws.set(fn, new Map());
  ws.get(fn).set(name, w);
  t.addEventListener(name, w);
}
export function off(name, fn) {
  const w = ws.get(fn)?.get(name);
  if (w) { t.removeEventListener(name, w); ws.get(fn).delete(name); }
}
export const emit = (name, detail) => t.dispatchEvent(new CustomEvent(name, { detail }));
