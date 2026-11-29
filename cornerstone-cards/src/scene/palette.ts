// One calm base palette plus the five faction accents. Colors are never the only signal: shapes and labels go with them.
export const PAL = {
  bg: 0x1d2330,
  floorA: 0xe9dcc4,
  floorB: 0xdfd0b5,
  floorLine: 0xcbb995,
  wallL: 0x8fa3b8,
  wallR: 0xa9bacb,
  wallTop: 0x6d8197,
  trim: 0x5a4a3a,
  wood: 0xb07a4a,
  woodDark: 0x7d5332,
  woodLight: 0xd29b67,
  glass: 0xbfe3ef,
  metal: 0x8a96a3,
  felt: 0x3f7f5f,
  feltDark: 0x2c5c44,
  rug: 0xc06a4f,
  ink: 0x22262e,
  paper: 0xfaf6ee,
  shadow: 0x000000,
  skin: [0xf1c9a5, 0xd9a47c, 0xa8704a, 0x7a4b2e],
  hair: [0x2b1d14, 0x6b4426, 0xc9a25a, 0x9c3d2a, 0x3d3d46],
};

export function hex(c: number): string { return '#' + c.toString(16).padStart(6, '0'); }
export function shade(c: number, f: number): number {
  const r = Math.min(255, Math.max(0, Math.round(((c >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((c >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((c & 255) * f)));
  return (r << 16) | (g << 8) | b;
}
