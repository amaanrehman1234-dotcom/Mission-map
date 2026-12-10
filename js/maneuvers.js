// man enum (PRD §7.1) -> inline SVG string. 48 grid, 4px strokes (>=6px at 72pt), solid heads. Left = mirrored right.
const head = (x, y, a) => `<path d="M-8 0H8L0-12Z" fill="currentColor" transform="translate(${x} ${y}) rotate(${a})"/>`;
const path = (d, o = '') => `<path d="${d}"${o}/>`;
const dim = (d) => path(d, ' opacity=".35"');
const arrow = (d, x, y, a, extra = '') => extra + path(d) + head(x, y, a);
const R = {
  straight: arrow('M24 44V16', 24, 16, 0),
  depart: arrow('M24 38V16', 24, 16, 0) + '<circle cx="24" cy="42" r="3" fill="currentColor"/>',
  right: arrow('M16 44V30Q16 22 24 22H32', 32, 22, 90),
  slight_right: arrow('M20 44V32Q20 26 26 20L30 16', 30, 16, 45),
  sharp_right: arrow('M14 44V20Q14 14 20 16L30 26', 30, 26, 135),
  uturn: arrow('M16 44V20Q16 8 26 8Q36 8 36 20V28', 36, 28, 180),
  merge: arrow('M24 44V16', 24, 16, 0, dim('M12 44Q12 32 22 26')),
  fork_right: arrow('M20 44V32Q20 24 28 20', 28, 20, 60, dim('M20 32V12')),
  ramp_right: arrow('M20 44V32Q20 26 26 20L30 16', 30, 16, 45, dim('M20 32V8')),
  roundabout: path('M24 44V29') + '<circle cx="24" cy="20" r="9" fill="none"/>' + arrow('M31 13L35 9', 35, 9, 45),
  arrive: path('M24 44C24 44 12 31 12 21a12 12 0 0124 0c0 10-12 23-12 23z', ' fill="currentColor"') + '<circle cx="24" cy="21" r="4" style="fill:var(--ground)" stroke="none"/>',
};
const M = { left: 'right', slight_left: 'slight_right', sharp_left: 'sharp_right', fork_left: 'fork_right', ramp_left: 'ramp_right' };
export function icon(man) {
  const body = R[man] ?? (M[man] ? `<g transform="matrix(-1 0 0 1 48 0)">${R[M[man]]}</g>` : R.straight);
  return `<svg viewBox="0 0 48 48" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
