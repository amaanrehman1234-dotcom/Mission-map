// Geometry. lonlat=[lon,lat], distances m, bearings deg. Pure.
const R = 6371008.8, rad = Math.PI / 180;

export function dist(a, b) { // haversine
  const dLat = (b[1] - a[1]) * rad, dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearing(a, b) { // initial bearing 0-360, 0=N
  const p1 = a[1] * rad, p2 = b[1] * rad, dLon = (b[0] - a[0]) * rad;
  const y = Math.sin(dLon) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLon);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

// Nearest point on path within segments [fromIdx-2, fromIdx+50].
// idx = start vertex of best segment; dist = m to path; along = m from path[0].
export function snap(path, p, fromIdx = 0) {
  const n = path.length;
  if (n < 2) return { idx: 0, dist: n ? dist(path[0], p) : Infinity, along: 0 };
  const lo = Math.max(0, fromIdx - 2), hi = Math.min(n - 2, fromIdx + 50);
  let along = 0;
  for (let i = 0; i < lo; i++) along += dist(path[i], path[i + 1]);
  let best = { idx: lo, dist: Infinity, along: 0 };
  const kx = Math.cos(p[1] * rad);
  for (let i = lo; i <= hi; i++) {
    const a = path[i], b = path[i + 1], len = dist(a, b);
    // local planar frame (degrees scaled by cos lat), p relative to a
    const bx = (b[0] - a[0]) * kx, by = b[1] - a[1], px = (p[0] - a[0]) * kx, py = p[1] - a[1];
    const d2 = bx * bx + by * by;
    const t = d2 ? Math.max(0, Math.min(1, (px * bx + py * by) / d2)) : 0;
    const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const d = dist(q, p);
    if (d < best.dist) best = { idx: i, dist: d, along: along + len * t };
    along += len;
  }
  return best;
}
