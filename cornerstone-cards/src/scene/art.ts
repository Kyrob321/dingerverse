// All art is drawn in code at boot. Flat-vector isometric style with one palette.
import { HW, HH } from './iso';
import { PAL, hex, shade } from './palette';
import { FACTIONS } from '../data/cards';
import type { FixtureKind } from '../sim/types';

export function makeCanvas(w: number, h: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  const g = c.getContext('2d')!;
  return { c, g };
}

function poly(g: CanvasRenderingContext2D, pts: [number, number][], fill: number, stroke?: number, lw = 1): void {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
  g.fillStyle = hex(fill);
  g.fill();
  if (stroke !== undefined) { g.strokeStyle = hex(stroke); g.lineWidth = lw; g.stroke(); }
}

// ---------- Floor and walls ----------
export function floorTile(alt: boolean): HTMLCanvasElement {
  const { c, g } = makeCanvas(HW * 2, HH * 2);
  poly(g, [[HW, 0], [HW * 2, HH], [HW, HH * 2], [0, HH]], alt ? PAL.floorB : PAL.floorA, PAL.floorLine);
  return c;
}

export const WALL_H = 96;
export function wallTile(side: 'L' | 'R', window = false): HTMLCanvasElement {
  // L: wall along the x axis edge (top-right side of the room); R: along the y axis (top-left side)
  const { c, g } = makeCanvas(HW, WALL_H + HH);
  const col = side === 'L' ? PAL.wallR : PAL.wallL;
  if (side === 'L') {
    poly(g, [[0, WALL_H], [HW, WALL_H + HH], [HW, HH], [0, 0]], col, shade(col, 0.85));
    poly(g, [[0, WALL_H - 10], [HW, WALL_H + HH - 10], [HW, WALL_H + HH], [0, WALL_H]], PAL.trim);
    if (window) poly(g, [[8, 26], [HW - 8, 26 + (HW - 16) / 2], [HW - 8, 62 + (HW - 16) / 2], [8, 62]], PAL.glass, shade(PAL.glass, 0.7), 2);
  } else {
    poly(g, [[HW, WALL_H], [0, WALL_H + HH], [0, HH], [HW, 0]], col, shade(col, 0.85));
    poly(g, [[HW, WALL_H - 10], [0, WALL_H + HH - 10], [0, WALL_H + HH], [HW, WALL_H]], PAL.trim);
    if (window) poly(g, [[HW - 8, 26], [8, 26 + (HW - 16) / 2], [8, 62 + (HW - 16) / 2], [HW - 8, 62]], PAL.glass, shade(PAL.glass, 0.7), 2);
  }
  return c;
}

// ---------- Iso boxes ----------
interface Box { c: HTMLCanvasElement; g: CanvasRenderingContext2D; ox: number; oy: number; w: number; h: number; H: number }

/** Canvas sized for a w x h footprint box of height H. Returns helpers in local coords where (0,0) is tile corner A raised by H. */
function boxCanvas(w: number, h: number, H: number): Box {
  const width = (w + h) * HW;
  const height = (w + h) * HH + H + 4;
  const { c, g } = makeCanvas(width, height);
  return { c, g, ox: h * HW, oy: H, w, h, H };
}

/** iso point at footprint coords (u along x, v along y) and height z, in canvas pixels */
function P(b: Box, u: number, v: number, z: number): [number, number] {
  return [b.ox + (u - v) * HW, b.oy + (u + v) * HH - z];
}

function drawBox(b: Box, u0: number, v0: number, u1: number, v1: number, z0: number, z1: number, top: number, left?: number, right?: number): void {
  const L = left ?? shade(top, 0.78);
  const R = right ?? shade(top, 0.9);
  const o = shade(top, 0.55);
  // front-left face (v = v1)
  poly(b.g, [P(b, u0, v1, z0), P(b, u1, v1, z0), P(b, u1, v1, z1), P(b, u0, v1, z1)], L, o);
  // front-right face (u = u1)
  poly(b.g, [P(b, u1, v1, z0), P(b, u1, v0, z0), P(b, u1, v0, z1), P(b, u1, v1, z1)], R, o);
  // top
  poly(b.g, [P(b, u0, v0, z1), P(b, u1, v0, z1), P(b, u1, v1, z1), P(b, u0, v1, z1)], top, o);
}

function shadowUnder(b: Box): void {
  b.g.globalAlpha = 0.12;
  poly(b.g, [P(b, 0, 0, 0), P(b, b.w, 0, 0), P(b, b.w, b.h, 0), P(b, 0, b.h, 0)], PAL.shadow);
  b.g.globalAlpha = 1;
}

const FACTION_COLS = FACTIONS.map((f) => f.color);

export interface FixtureArt { canvas: HTMLCanvasElement; ox: number; oy: number }

/** Draw a fixture for a footprint w x h (already rotated). */
export function fixtureArt(kind: FixtureKind, w: number, h: number, accent: number): FixtureArt {
  const H = ({ sealed: 58, singles: 40, accessories: 72, snacks: 42, till: 40, table: 22, demo: 30, clearance: 26, backroom: 92, entrance: 4 } as Record<FixtureKind, number>)[kind] + 30;
  const b = boxCanvas(w, h, H);
  if (kind !== 'entrance' && kind !== 'backroom') shadowUnder(b);
  const g = b.g;
  switch (kind) {
    case 'sealed': {
      drawBox(b, 0.05, 0.1, w - 0.05, h - 0.1, 0, 58, PAL.woodDark, PAL.wood, PAL.woodLight);
      // shelves with packs
      for (let s = 0; s < 3; s++) {
        const z = 10 + s * 16;
        for (let i = 0; i < Math.max(w, h) * 4; i++) {
          const t = (i + 0.5) / (Math.max(w, h) * 4);
          const col = FACTION_COLS[(i + s) % 5];
          const u = w >= h ? 0.1 + t * (w - 0.2) : w - 0.08;
          const v = w >= h ? h - 0.08 : 0.1 + t * (h - 0.2);
          const p = P(b, u, v, z);
          g.fillStyle = hex(col);
          g.fillRect(p[0] - 3, p[1] - 11, 6, 11);
          g.fillStyle = hex(shade(col, 1.3));
          g.fillRect(p[0] - 3, p[1] - 11, 6, 3);
        }
      }
      break;
    }
    case 'singles': {
      drawBox(b, 0.05, 0.1, w - 0.05, h - 0.1, 0, 30, PAL.woodDark, PAL.wood, PAL.woodLight);
      g.globalAlpha = 0.75;
      drawBox(b, 0.1, 0.15, w - 0.1, h - 0.15, 30, 40, PAL.glass);
      g.globalAlpha = 1;
      for (let i = 0; i < 10; i++) {
        const u = 0.25 + ((i % 5) / 5) * (w - 0.5), v = 0.3 + Math.floor(i / 5) * (h - 0.6) * 0.6;
        const p = P(b, u, v, 31);
        g.fillStyle = hex(FACTION_COLS[i % 5]);
        g.fillRect(p[0] - 3, p[1] - 2, 6, 4);
      }
      break;
    }
    case 'accessories': {
      drawBox(b, 0.1, 0.05, w - 0.1, h - 0.05, 0, 72, PAL.wallTop, shade(PAL.wallTop, 0.9), shade(PAL.wallTop, 1.1));
      for (let i = 0; i < 12; i++) {
        const t = ((i % 4) + 0.5) / 4;
        const z = 14 + Math.floor(i / 4) * 18;
        const u = w >= h ? 0.15 + t * (w - 0.3) : w - 0.1;
        const v = w >= h ? h - 0.1 : 0.15 + t * (h - 0.3);
        const p = P(b, u, v, z);
        g.fillStyle = hex(i % 2 ? 0x2e2e38 : FACTION_COLS[(i * 2) % 5]);
        g.fillRect(p[0] - 4, p[1] - 10, 8, 10);
      }
      break;
    }
    case 'snacks': {
      drawBox(b, 0.08, 0.08, w - 0.08, h - 0.08, 0, 34, 0xe6e1d6, 0xcfc8b9, 0xddd6c8);
      drawBox(b, 0.08, 0.08, w - 0.08, h - 0.08, 34, 38, PAL.rug);
      for (let i = 0; i < 4; i++) {
        const p = P(b, 0.25 + (i % 2) * 0.45, 0.25 + Math.floor(i / 2) * 0.45, 38);
        g.fillStyle = hex([0xd9533b, 0x3b7bd9, 0xd9a63b, 0x4f9e4a][i]);
        g.fillRect(p[0] - 3, p[1] - 9, 6, 9);
      }
      break;
    }
    case 'till': {
      drawBox(b, 0.05, 0.1, w - 0.05, h - 0.1, 0, 34, PAL.woodDark, PAL.wood, PAL.woodLight);
      drawBox(b, 0.05, 0.1, w - 0.05, h - 0.1, 34, 37, 0x3a3f4a);
      // register
      const cu = w >= h ? 0.35 : w / 2, cv = w >= h ? h / 2 : 0.35;
      drawBox(b, cu - 0.22, cv - 0.22, cu + 0.22, cv + 0.22, 37, 50, 0x2b2f38, 0x23262d, 0x30353f);
      const p = P(b, cu, cv, 50);
      g.fillStyle = '#8fe3a4';
      g.fillRect(p[0] - 6, p[1] - 9, 12, 6);
      break;
    }
    case 'table': {
      const legs = [[0.25, 0.25], [w - 0.25, 0.25], [0.25, h - 0.25], [w - 0.25, h - 0.25]];
      for (const [u, v] of legs) drawBox(b, u - 0.06, v - 0.06, u + 0.06, v + 0.06, 0, 18, PAL.woodDark);
      drawBox(b, 0.12, 0.12, w - 0.12, h - 0.12, 18, 22, PAL.felt, PAL.woodDark, PAL.wood);
      // play mats
      for (const [u, v] of [[w * 0.3, h * 0.5], [w * 0.7, h * 0.5]]) {
        const p = P(b, u, v, 22);
        g.fillStyle = hex(PAL.feltDark);
        g.beginPath(); g.ellipse(p[0], p[1], 12, 6, 0, 0, Math.PI * 2); g.fill();
      }
      break;
    }
    case 'demo': {
      drawBox(b, 0.15, 0.15, w - 0.15, h - 0.15, 0, 26, 0x6fb3a0, 0x4f8f7d, 0x5fa08d);
      drawBox(b, 0.15, 0.15, w - 0.15, h - 0.15, 26, 28, PAL.paper);
      const p = P(b, w / 2, h / 2, 28);
      g.fillStyle = hex(PAL.ink);
      g.font = 'bold 10px sans-serif';
      g.textAlign = 'center';
      g.fillText('?', p[0], p[1] + 3);
      // sign post
      drawBox(b, w / 2 - 0.04, 0.12, w / 2 + 0.04, 0.2, 28, 58, PAL.woodDark);
      const s = P(b, w / 2, 0.16, 60);
      g.fillStyle = hex(0x6fb3a0);
      g.fillRect(s[0] - 14, s[1] - 10, 28, 12);
      g.fillStyle = hex(PAL.paper);
      g.font = 'bold 8px sans-serif';
      g.fillText('LEARN', s[0], s[1]);
      break;
    }
    case 'clearance': {
      drawBox(b, 0.1, 0.1, w - 0.1, h - 0.1, 0, 24, 0xd9a63b, 0xb8862a, 0xc99733);
      for (let i = 0; i < 6; i++) {
        const p = P(b, 0.25 + (i % 3) * 0.25, 0.3 + Math.floor(i / 3) * 0.35, 24);
        g.fillStyle = hex(FACTION_COLS[(i + 2) % 5]);
        g.fillRect(p[0] - 3, p[1] - 6 - (i % 2) * 2, 6, 6);
      }
      const p = P(b, w / 2, h / 2, 44);
      g.fillStyle = hex(0xd9533b);
      g.beginPath(); g.arc(p[0], p[1], 9, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.fillText('%', p[0], p[1] + 3);
      break;
    }
    case 'backroom': {
      // a door set into the left wall
      const door = 0x6b4a32;
      poly(g, [P(b, 0.02, 0.15, 0), P(b, 0.02, 0.85, 0), P(b, 0.02, 0.85, 84), P(b, 0.02, 0.15, 84)], door, shade(door, 0.6), 2);
      const k = P(b, 0.02, 0.72, 40);
      g.fillStyle = '#d9c36b';
      g.beginPath(); g.arc(k[0] + 1, k[1], 3, 0, Math.PI * 2); g.fill();
      const s = P(b, 0.02, 0.5, 94);
      g.fillStyle = hex(PAL.paper);
      g.fillRect(s[0] - 18, s[1] - 8, 36, 12);
      g.fillStyle = hex(PAL.ink); g.font = 'bold 8px sans-serif'; g.textAlign = 'center'; g.fillText('OFFICE', s[0], s[1] + 1);
      break;
    }
    case 'entrance': {
      g.globalAlpha = 0.9;
      poly(g, [P(b, 0.1, 0.1, 1), P(b, 0.9, 0.1, 1), P(b, 0.9, 0.9, 1), P(b, 0.1, 0.9, 1)], accent, shade(accent, 0.6), 2);
      g.globalAlpha = 1;
      const p = P(b, 0.5, 0.5, 1);
      g.fillStyle = '#fff'; g.font = 'bold 8px sans-serif'; g.textAlign = 'center'; g.fillText('WELCOME', p[0], p[1] + 3);
      break;
    }
  }
  return { canvas: b.c, ox: b.ox, oy: b.oy };
}

// ---------- Characters ----------
export interface CharStyle { shirt: number; pants: number; skin: number; hair: number; apron?: number; scale: number; hat?: number }

export const CHAR_W = 32;
export const CHAR_H = 48;

/** Two walk frames side by side. Feet at bottom center. */
export function characterSheet(s: CharStyle): HTMLCanvasElement {
  const { c, g } = makeCanvas(CHAR_W * 2, CHAR_H);
  for (let f = 0; f < 2; f++) {
    g.save();
    g.translate(f * CHAR_W + CHAR_W / 2, CHAR_H);
    g.scale(s.scale, s.scale);
    // shadow
    g.globalAlpha = 0.18; g.fillStyle = '#000'; g.beginPath(); g.ellipse(0, -2, 9, 4, 0, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
    const step = f === 0 ? 2 : -2;
    // legs
    g.fillStyle = hex(s.pants);
    g.fillRect(-6, -16 + Math.max(0, step), 5, 14 - Math.max(0, step));
    g.fillRect(1, -16 + Math.max(0, -step), 5, 14 - Math.max(0, -step));
    g.fillStyle = hex(shade(s.pants, 0.5));
    g.fillRect(-6, -3, 5, 2); g.fillRect(1, -3, 5, 2);
    // body
    g.fillStyle = hex(s.shirt);
    g.fillRect(-8, -30, 16, 15);
    g.fillStyle = hex(shade(s.shirt, 0.8));
    g.fillRect(-8, -17, 16, 2);
    if (s.apron !== undefined) { g.fillStyle = hex(s.apron); g.fillRect(-6, -27, 12, 13); }
    // arms
    g.fillStyle = hex(shade(s.shirt, 0.9));
    g.fillRect(-11, -29 - step / 2, 3, 11);
    g.fillRect(8, -29 + step / 2, 3, 11);
    g.fillStyle = hex(s.skin);
    g.fillRect(-11, -19 - step / 2, 3, 3);
    g.fillRect(8, -19 + step / 2, 3, 3);
    // head
    g.fillStyle = hex(s.skin);
    g.fillRect(-6, -42, 12, 12);
    g.fillStyle = hex(s.hair);
    g.fillRect(-7, -44, 14, 5);
    g.fillRect(-7, -41, 2, 5);
    g.fillStyle = hex(PAL.ink);
    g.fillRect(-3, -37, 2, 2); g.fillRect(2, -37, 2, 2);
    if (s.hat !== undefined) { g.fillStyle = hex(s.hat); g.fillRect(-8, -47, 16, 5); g.fillRect(-4, -50, 8, 3); }
    g.restore();
  }
  return c;
}

/** Little mood bubble icons: shape plus color, so color is never the only signal. */
export function moodIcon(kind: 'happy' | 'ok' | 'annoyed' | 'bag' | 'star'): HTMLCanvasElement {
  const { c, g } = makeCanvas(18, 18);
  const bg = { happy: 0x4f9e4a, ok: 0xd9a63b, annoyed: 0xd9533b, bag: 0x3b7bd9, star: 0x8a5bd9 }[kind];
  g.fillStyle = hex(bg);
  g.beginPath(); g.arc(9, 9, 8, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 2; g.lineCap = 'round';
  if (kind === 'happy') { g.beginPath(); g.arc(9, 8, 4, 0.2, Math.PI - 0.2); g.stroke(); }
  if (kind === 'ok') { g.beginPath(); g.moveTo(5, 11); g.lineTo(13, 11); g.stroke(); }
  if (kind === 'annoyed') { g.beginPath(); g.moveTo(5, 5); g.lineTo(13, 13); g.moveTo(13, 5); g.lineTo(5, 13); g.stroke(); }
  if (kind === 'bag') { g.fillRect(5, 7, 8, 7); g.beginPath(); g.arc(9, 7, 2.5, Math.PI, 0); g.stroke(); }
  if (kind === 'star') { g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.fillText('★', 9, 13); }
  return c;
}

// ---------- Emblems, packs and cards (shared with the DOM panels) ----------
export const EMBLEM_NAMES = ['Lantern', 'Flame', 'Wave', 'Leaf', 'Gem', 'Fin'];

export function drawEmblem(g: CanvasRenderingContext2D, kind: number, cx: number, cy: number, r: number, color: number, light = 0xffffff): void {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = hex(color);
  g.strokeStyle = hex(light);
  g.lineWidth = Math.max(1, r / 8);
  switch (((kind % 6) + 6) % 6) {
    case 0: // lantern
      g.fillRect(-r * 0.45, -r * 0.55, r * 0.9, r * 1.1);
      g.fillStyle = hex(light);
      g.globalAlpha = 0.85;
      g.fillRect(-r * 0.28, -r * 0.38, r * 0.56, r * 0.76);
      g.globalAlpha = 1;
      g.fillStyle = hex(color);
      g.fillRect(-r * 0.6, -r * 0.7, r * 1.2, r * 0.18);
      g.fillRect(-r * 0.6, r * 0.52, r * 1.2, r * 0.18);
      g.beginPath(); g.arc(0, -r * 0.75, r * 0.25, Math.PI, 0); g.stroke();
      break;
    case 1: // flame
      g.beginPath();
      g.moveTo(0, -r);
      g.bezierCurveTo(r * 0.8, -r * 0.2, r * 0.7, r * 0.9, 0, r * 0.9);
      g.bezierCurveTo(-r * 0.7, r * 0.9, -r * 0.8, -r * 0.2, 0, -r);
      g.fill();
      g.fillStyle = hex(light);
      g.beginPath(); g.ellipse(0, r * 0.35, r * 0.25, r * 0.4, 0, 0, Math.PI * 2); g.fill();
      break;
    case 2: // wave
      g.beginPath(); g.arc(0, 0, r * 0.9, 0, Math.PI * 2); g.fill();
      g.beginPath();
      for (let i = -1; i <= 1; i++) { g.moveTo(-r * 0.6, i * r * 0.35); g.quadraticCurveTo(-r * 0.3, i * r * 0.35 - r * 0.2, 0, i * r * 0.35); g.quadraticCurveTo(r * 0.3, i * r * 0.35 + r * 0.2, r * 0.6, i * r * 0.35); }
      g.stroke();
      break;
    case 3: // leaf
      g.beginPath();
      g.moveTo(0, -r);
      g.quadraticCurveTo(r, -r * 0.1, 0, r);
      g.quadraticCurveTo(-r, -r * 0.1, 0, -r);
      g.fill();
      g.beginPath(); g.moveTo(0, -r * 0.8); g.lineTo(0, r * 0.8); g.stroke();
      break;
    case 4: // gem
      g.beginPath();
      g.moveTo(0, -r); g.lineTo(r * 0.85, -r * 0.2); g.lineTo(0, r); g.lineTo(-r * 0.85, -r * 0.2); g.closePath();
      g.fill();
      g.beginPath(); g.moveTo(-r * 0.85, -r * 0.2); g.lineTo(r * 0.85, -r * 0.2); g.moveTo(0, -r); g.lineTo(0, r); g.stroke();
      break;
    case 5: // fin / crescent
      g.beginPath(); g.arc(0, 0, r * 0.9, 0, Math.PI * 2); g.fill();
      g.fillStyle = hex(light);
      g.beginPath(); g.arc(r * 0.35, -r * 0.2, r * 0.65, 0, Math.PI * 2); g.fill();
      g.fillStyle = hex(color);
      g.beginPath(); g.arc(r * 0.5, -r * 0.3, r * 0.5, 0, Math.PI * 2); g.fill();
      break;
  }
  g.restore();
}

export function emblemCanvas(kind: number, color: number, size = 48): HTMLCanvasElement {
  const { c, g } = makeCanvas(size, size);
  g.fillStyle = hex(shade(color, 0.35));
  g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2); g.fill();
  drawEmblem(g, kind, size / 2, size / 2, size * 0.32, color, shade(color, 1.6));
  return c;
}

/** Procedural packaging: pack, box or starter deck for a set. */
export function productArt(kind: 'pack' | 'box' | 'starter' | 'sleeves' | 'deckbox' | 'drink' | 'snack', faction: number, emblem: number, setName: string, size = 64): HTMLCanvasElement {
  const f = FACTIONS[((faction % 5) + 5) % 5];
  const { c, g } = makeCanvas(size, size);
  const s = size;
  g.clearRect(0, 0, s, s);
  const bodyGrad = (x: number, y: number, w: number, h: number) => {
    const gr = g.createLinearGradient(x, y, x + w, y + h);
    gr.addColorStop(0, hex(f.light)); gr.addColorStop(0.5, hex(f.color)); gr.addColorStop(1, hex(f.dark));
    return gr;
  };
  if (kind === 'pack') {
    const x = s * 0.22, y = s * 0.08, w = s * 0.56, h = s * 0.84;
    g.fillStyle = bodyGrad(x, y, w, h); g.fillRect(x, y, w, h);
    g.fillStyle = hex(f.dark);
    for (let i = 0; i < 8; i++) { g.fillRect(x + (i * w) / 8, y, w / 16, 4); g.fillRect(x + (i * w) / 8, y + h - 4, w / 16, 4); }
    drawEmblem(g, emblem, s / 2, s * 0.45, s * 0.16, f.dark, f.light);
    g.fillStyle = '#fff'; g.font = `bold ${Math.round(s * 0.09)}px sans-serif`; g.textAlign = 'center';
    g.fillText(setName.split(' ')[0].slice(0, 8).toUpperCase(), s / 2, s * 0.8);
  } else if (kind === 'box') {
    const x = s * 0.08, y = s * 0.2, w = s * 0.84, h = s * 0.62;
    g.fillStyle = hex(f.dark); g.fillRect(x + 4, y - 6, w, h);
    g.fillStyle = bodyGrad(x, y, w, h); g.fillRect(x, y, w, h);
    g.fillStyle = hex(f.dark); g.fillRect(x, y + h * 0.75, w, h * 0.25);
    drawEmblem(g, emblem, s * 0.3, y + h * 0.38, s * 0.14, f.dark, f.light);
    g.fillStyle = '#fff'; g.font = `bold ${Math.round(s * 0.09)}px sans-serif`; g.textAlign = 'left';
    g.fillText('24 PACKS', x + s * 0.47, y + h * 0.45);
    g.textAlign = 'center'; g.font = `bold ${Math.round(s * 0.08)}px sans-serif`;
    g.fillText(setName.slice(0, 16).toUpperCase(), s / 2, y + h * 0.92);
  } else if (kind === 'starter') {
    const x = s * 0.18, y = s * 0.12, w = s * 0.64, h = s * 0.76;
    g.fillStyle = bodyGrad(x, y, w, h); g.fillRect(x, y, w, h);
    g.fillStyle = hex(PAL.paper); g.fillRect(x + 4, y + 4, w - 8, h * 0.18);
    g.fillStyle = hex(f.dark); g.font = `bold ${Math.round(s * 0.09)}px sans-serif`; g.textAlign = 'center';
    g.fillText('STARTER', s / 2, y + h * 0.15);
    drawEmblem(g, emblem, s / 2, y + h * 0.55, s * 0.17, f.dark, f.light);
  } else {
    const col = { sleeves: 0x3b7bd9, deckbox: 0x2e2e38, drink: 0xd9533b, snack: 0xd9a63b }[kind];
    g.fillStyle = hex(col);
    if (kind === 'drink') { g.fillRect(s * 0.34, s * 0.2, s * 0.32, s * 0.68); g.fillStyle = '#eee'; g.fillRect(s * 0.34, s * 0.14, s * 0.32, s * 0.08); g.fillStyle = '#fff'; g.fillRect(s * 0.34, s * 0.45, s * 0.32, s * 0.14); }
    else if (kind === 'snack') { g.beginPath(); g.moveTo(s * 0.2, s * 0.25); g.lineTo(s * 0.8, s * 0.25); g.lineTo(s * 0.75, s * 0.8); g.lineTo(s * 0.25, s * 0.8); g.closePath(); g.fill(); g.fillStyle = '#fff'; g.font = `bold ${Math.round(s * 0.14)}px sans-serif`; g.textAlign = 'center'; g.fillText('MUNCH', s / 2, s * 0.58); }
    else if (kind === 'deckbox') { g.fillRect(s * 0.25, s * 0.25, s * 0.5, s * 0.6); g.fillStyle = hex(0x5a5a6a); g.fillRect(s * 0.25, s * 0.25, s * 0.5, s * 0.15); drawEmblem(g, 0, s / 2, s * 0.6, s * 0.12, 0x8a96a3); }
    else { g.fillRect(s * 0.28, s * 0.15, s * 0.44, s * 0.7); g.fillStyle = '#fff'; g.globalAlpha = 0.4; g.fillRect(s * 0.32, s * 0.2, s * 0.12, s * 0.6); g.globalAlpha = 1; g.fillStyle = '#fff'; g.font = `bold ${Math.round(s * 0.11)}px sans-serif`; g.textAlign = 'center'; g.fillText('100', s / 2, s * 0.55); }
  }
  return c;
}

/** A small card face: frame shape and color by rarity, faction emblem, name. */
export function cardFace(name: string, rarity: 'C' | 'U' | 'R' | 'M', faction: number, w = 60, h = 84): HTMLCanvasElement {
  const f = FACTIONS[((faction % 5) + 5) % 5];
  const { c, g } = makeCanvas(w, h);
  const frame = { C: 0x9aa0a8, U: 0x7fb8d0, R: 0xd9b44a, M: 0xd96a3b }[rarity];
  g.fillStyle = hex(frame);
  roundRect(g, 0, 0, w, h, 5); g.fill();
  g.fillStyle = hex(f.dark);
  roundRect(g, 3, 3, w - 6, h - 6, 3); g.fill();
  const gr = g.createLinearGradient(0, 8, 0, h * 0.6);
  gr.addColorStop(0, hex(f.light)); gr.addColorStop(1, hex(f.color));
  g.fillStyle = gr; g.fillRect(6, 15, w - 12, h * 0.46);
  drawEmblem(g, faction, w / 2, 15 + h * 0.23, w * 0.17, f.dark, f.light);
  g.fillStyle = hex(PAL.paper); g.fillRect(6, 4, w - 12, 10);
  g.fillStyle = hex(PAL.ink); g.font = `bold ${Math.max(6, Math.round(w / 9))}px sans-serif`; g.textAlign = 'center';
  g.fillText(name.length > 14 ? name.slice(0, 13) + '…' : name, w / 2, 12);
  g.fillStyle = hex(PAL.paper); g.fillRect(6, h * 0.66, w - 12, h * 0.26);
  // rarity mark: shape differs per rarity (not color alone)
  g.fillStyle = hex(frame);
  const mx = w - 12, my = h - 12;
  if (rarity === 'C') { g.beginPath(); g.arc(mx, my, 4, 0, Math.PI * 2); g.fill(); }
  if (rarity === 'U') g.fillRect(mx - 4, my - 4, 8, 8);
  if (rarity === 'R') { g.beginPath(); g.moveTo(mx, my - 5); g.lineTo(mx + 5, my + 4); g.lineTo(mx - 5, my + 4); g.closePath(); g.fill(); }
  if (rarity === 'M') { g.font = 'bold 11px sans-serif'; g.fillText('★', mx, my + 4); }
  g.fillStyle = hex(PAL.ink); g.font = `${Math.max(5, Math.round(w / 11))}px sans-serif`; g.textAlign = 'left';
  g.fillText(f.name, 9, h * 0.66 + 10);
  return c;
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

/** The Old Shopkeeper's portrait. */
export function shopkeeperPortrait(size = 120): HTMLCanvasElement {
  const { c, g } = makeCanvas(size, size);
  const s = size / 120;
  g.scale(s, s);
  g.fillStyle = '#2f3a4a'; g.beginPath(); g.arc(60, 60, 58, 0, Math.PI * 2); g.fill();
  // lantern glow
  const gr = g.createRadialGradient(92, 40, 2, 92, 40, 40);
  gr.addColorStop(0, 'rgba(255,214,120,0.9)'); gr.addColorStop(1, 'rgba(255,214,120,0)');
  g.fillStyle = gr; g.fillRect(40, 0, 80, 90);
  // shoulders / cardigan
  g.fillStyle = '#7d5332'; g.beginPath(); g.moveTo(18, 120); g.quadraticCurveTo(20, 84, 60, 82); g.quadraticCurveTo(100, 84, 102, 120); g.fill();
  g.fillStyle = '#e8dcc4'; g.beginPath(); g.moveTo(50, 84); g.lineTo(60, 104); g.lineTo(70, 84); g.fill();
  // head
  g.fillStyle = '#e0b48e'; g.beginPath(); g.ellipse(60, 56, 24, 28, 0, 0, Math.PI * 2); g.fill();
  // white hair and beard
  g.fillStyle = '#f2efe8';
  g.beginPath(); g.ellipse(60, 34, 25, 12, 0, Math.PI, 0); g.fill();
  g.beginPath(); g.moveTo(38, 60); g.quadraticCurveTo(40, 92, 60, 94); g.quadraticCurveTo(80, 92, 82, 60); g.quadraticCurveTo(70, 74, 60, 72); g.quadraticCurveTo(50, 74, 38, 60); g.fill();
  g.fillRect(34, 40, 6, 18); g.fillRect(80, 40, 6, 18);
  // glasses
  g.strokeStyle = '#3a3f4a'; g.lineWidth = 2;
  g.beginPath(); g.arc(50, 54, 7, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(70, 54, 7, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(57, 54); g.lineTo(63, 54); g.stroke();
  g.fillStyle = '#22262e'; g.fillRect(48, 53, 3, 3); g.fillRect(68, 53, 3, 3);
  // smile
  g.strokeStyle = '#9c5a3c'; g.beginPath(); g.arc(60, 70, 6, 0.3, Math.PI - 0.3); g.stroke();
  // little lantern
  g.fillStyle = '#d9a63b'; g.fillRect(86, 30, 14, 18); g.fillStyle = '#fff3c4'; g.fillRect(89, 33, 8, 12);
  g.fillStyle = '#7a5a16'; g.fillRect(84, 28, 18, 3); g.fillRect(84, 47, 18, 3);
  return c;
}
