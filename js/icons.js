// Category blips: white 24-grid glyph (2px stroke) on a coloured disc with a dark outline. Pure strings; DOM only in rasterise().
// c = disc colour (white glyph >= 3:1 on it, dark map reads it); g = stroke path on the 24 grid. Original glyphs.
export const CATS = {
  gym: { n: 'Gym', c: '#D9530B', g: 'M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11' },
  work: { n: 'Work', c: '#2F6FE4', g: 'M3 8h18v12H3zM9 8V5h6v3M3 13h18' },
  food: { n: 'Food', c: '#B7791F', g: 'M6 3v6a3 3 0 006 0V3M9 3v18M17 21V3c-2.5 1.5-3 5-3 8h3' },
  coffee: { n: 'Coffee', c: '#8A5A2B', g: 'M4 9h12v6a5 5 0 01-5 5H9a5 5 0 01-5-5zM16 11h2a2 2 0 010 4h-2M8 3v3M12 3v3' },
  bar: { n: 'Bar', c: '#7A4FD6', g: 'M4 4h16l-8 9zM12 13v7M8 20h8' },
  social: { n: 'Social', c: '#B829C9', g: 'M3 20v-1a5 5 0 015-5h2a5 5 0 015 5v1M6 8a3 3 0 106 0 3 3 0 10-6 0M16 5.2a3 3 0 010 5.6M21 20v-1a5 5 0 00-3-4.6' },
  home: { n: 'Home', c: '#0E8A7B', g: 'M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6' },
  study: { n: 'Study', c: '#4A40C8', g: 'M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14' },
  medical: { n: 'Medical', c: '#D12C3C', g: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z' },
  shop: { n: 'Shop', c: '#B8472F', g: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2' },
  grocery: { n: 'Grocery', c: '#6B8E23', g: 'M3 4h3l2.5 11h9L20 7H7M9.5 20h.01M17 20h.01' },
  transit: { n: 'Transit', c: '#52708F', g: 'M6 3h12a2 2 0 012 2v10a3 3 0 01-3 3H7a3 3 0 01-3-3V5a2 2 0 012-2zM4 11h16M8 21l1.5-3M16 21l-1.5-3M8 15h.01M16 15h.01' },
  travel: { n: 'Travel', c: '#0A82A8', g: 'M7 7h10a2 2 0 012 2v9a2 2 0 01-2 2H7a2 2 0 01-2-2V9a2 2 0 012-2zM10 7V4h4v3M9 21v1M15 21v1M9 11v5M15 11v5' },
  park: { n: 'Park', c: '#2D8A4E', g: 'M12 21v-6M12 3l6 8h-3l4 6H5l4-6H6z' },
  fun: { n: 'Fun', c: '#CF3F86', g: 'M9 18V5l11-2v13M3 18a3 3 0 106 0 3 3 0 10-6 0M14 16a3 3 0 106 0 3 3 0 10-6 0' },
  other: { n: 'Other', c: '#5F6E80', g: 'M7 3h10v18l-5-3.5L7 21z' },
};
export const KEYS = Object.keys(CATS);
export const PX = 48; // blip canvas (CSS px): disc r17 + 2px dark outline, ring r20-23
const INK = '#0B0F14', PINK = '#F0599B', WHITE = '#FFFFFF'; // INK = --ground, PINK = --accent (MAIN missions), WHITE ring = selected

// SVG markup for one blip. o.ring: 'main' (pink) | 'sel' (white); o.px: rendered size (default PX)
export function blip(cat, o = {}) {
  const k = CATS[cat] || CATS.other, ring = o.ring === 'sel' ? WHITE : o.ring === 'main' ? PINK : null, s = o.px || PX;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${PX} ${PX}">`
    + (ring ? `<circle cx="24" cy="24" r="21.5" fill="none" stroke="${ring}" stroke-width="3"/>` : '')
    + `<circle cx="24" cy="24" r="18" fill="${k.c}" stroke="${INK}" stroke-width="2"/>`
    + `<path transform="translate(13 13) scale(.9167)" d="${k.g}" fill="none" stroke="${WHITE}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

// SVG -> ImageData at devicePixelRatio (map.addImage takes it with pixelRatio). Browser only.
export async function rasterise(cat, ring, dpr = 1) {
  const s = PX * dpr, im = new Image(s, s);
  im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(blip(cat, { ring, px: s }))}`;
  await im.decode();
  const cv = Object.assign(document.createElement('canvas'), { width: s, height: s }), g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0, s, s);
  return g.getImageData(0, 0, s, s);
}
