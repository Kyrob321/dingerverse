import { TILE_W, TILE_H } from '../data/config';

export const HW = TILE_W / 2;
export const HH = TILE_H / 2;

/** Tile corner (tx, ty) to screen pixels. Tile centers are at (tx + 0.5, ty + 0.5). */
export function isoToScreen(tx: number, ty: number): { x: number; y: number } {
  return { x: (tx - ty) * HW, y: (tx + ty) * HH };
}

export function screenToIso(sx: number, sy: number): { x: number; y: number } {
  const tx = (sx / HW + sy / HH) / 2;
  const ty = (sy / HH - sx / HW) / 2;
  return { x: tx, y: ty };
}

/** Depth for something standing on tile (tx, ty). Bigger is closer to the viewer. */
export function depthAt(tx: number, ty: number, bias = 0): number {
  return (tx + ty) * 10 + bias;
}
