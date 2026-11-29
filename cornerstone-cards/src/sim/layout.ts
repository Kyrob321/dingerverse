// Shop floor grid, fixtures, A* pathfinding and layout appeal. Pure functions, used by the sim and the scene.
import { ROOM_W, ROOM_H } from '../data/config';
import type { Fixture, FixtureKind } from './types';

export const FIXTURE_INFO: Record<FixtureKind, { label: string; w: number; h: number; movable: boolean; removable: boolean; max: number }> = {
  entrance: { label: 'Front door', w: 1, h: 1, movable: false, removable: false, max: 1 },
  backroom: { label: 'Back room door', w: 1, h: 1, movable: false, removable: false, max: 1 },
  till: { label: 'Till', w: 2, h: 1, movable: true, removable: false, max: 1 },
  sealed: { label: 'Sealed product shelf', w: 3, h: 1, movable: true, removable: false, max: 2 },
  singles: { label: 'Singles case', w: 2, h: 1, movable: true, removable: false, max: 1 },
  accessories: { label: 'Accessories wall', w: 1, h: 3, movable: true, removable: false, max: 1 },
  snacks: { label: 'Snack counter', w: 1, h: 1, movable: true, removable: true, max: 1 },
  table: { label: 'Game table', w: 2, h: 2, movable: true, removable: true, max: 5 },
  demo: { label: 'Learn-to-play spot', w: 1, h: 1, movable: true, removable: true, max: 1 },
  clearance: { label: 'Clearance bin', w: 1, h: 1, movable: true, removable: true, max: 1 },
};

export function defaultLayout(): Fixture[] {
  const f = (id: string, kind: FixtureKind, x: number, y: number, rot: 0 | 1 = 0): Fixture => {
    const info = FIXTURE_INFO[kind];
    return { id, kind, x, y, w: rot ? info.h : info.w, h: rot ? info.w : info.h, rot };
  };
  return [
    f('entrance', 'entrance', 13, 8),
    f('backroom', 'backroom', 0, 1),
    f('till', 'till', 10, 6),
    f('snacks', 'snacks', 12, 6),
    f('sealed1', 'sealed', 3, 0),
    f('singles', 'singles', 8, 0),
    f('accessories', 'accessories', 0, 4),
    f('table1', 'table', 3, 3),
    f('table2', 'table', 6, 3),
    f('table3', 'table', 3, 7),
    f('table4', 'table', 6, 7),
    f('demo', 'demo', 11, 2),
    f('clearance', 'clearance', 10, 9),
  ];
}

export function occupies(f: Fixture, x: number, y: number): boolean {
  return x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h;
}

/** Blocked grid: true = blocked. Entrance is walkable. */
export function blockedGrid(layout: Fixture[]): boolean[][] {
  const g: boolean[][] = [];
  for (let y = 0; y < ROOM_H; y++) { g.push(new Array(ROOM_W).fill(false)); }
  for (const f of layout) {
    if (f.kind === 'entrance') continue;
    for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) if (y >= 0 && y < ROOM_H && x >= 0 && x < ROOM_W) g[y][x] = true;
  }
  return g;
}

export type P = { x: number; y: number };

export function astar(grid: boolean[][], from: P, to: P): P[] | null {
  const W = grid[0].length, H = grid.length;
  const inb = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
  if (!inb(to.x, to.y) || !inb(from.x, from.y)) return null;
  if (grid[to.y][to.x] && !(to.x === from.x && to.y === from.y)) return null;
  const key = (x: number, y: number) => y * W + x;
  const g = new Map<number, number>();
  const came = new Map<number, number>();
  const open: { k: number; f: number }[] = [];
  const h = (x: number, y: number) => Math.abs(x - to.x) + Math.abs(y - to.y);
  const sk = key(from.x, from.y);
  g.set(sk, 0);
  open.push({ k: sk, f: h(from.x, from.y) });
  const closed = new Set<number>();
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (closed.has(cur.k)) continue;
    closed.add(cur.k);
    const cx = cur.k % W, cy = Math.floor(cur.k / W);
    if (cx === to.x && cy === to.y) {
      const path: P[] = [];
      let k: number | undefined = cur.k;
      while (k !== undefined) { path.push({ x: k % W, y: Math.floor(k / W) }); k = came.get(k); }
      return path.reverse();
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (!inb(nx, ny) || grid[ny][nx]) continue;
      const nk = key(nx, ny);
      const ng = (g.get(cur.k) ?? 0) + 1;
      if (ng < (g.get(nk) ?? Infinity)) {
        g.set(nk, ng);
        came.set(nk, cur.k);
        open.push({ k: nk, f: ng + h(nx, ny) });
      }
    }
  }
  return null;
}

/** Walkable tiles next to a fixture, nearest to the room center first. */
export function accessTiles(layout: Fixture[], f: Fixture, grid = blockedGrid(layout)): P[] {
  if (f.kind === 'entrance') return [{ x: f.x, y: f.y }];
  const out: P[] = [];
  for (let y = f.y - 1; y <= f.y + f.h; y++) {
    for (let x = f.x - 1; x <= f.x + f.w; x++) {
      if (x < 0 || y < 0 || x >= ROOM_W || y >= ROOM_H) continue;
      if (occupies(f, x, y)) continue;
      const side = (x >= f.x && x < f.x + f.w) || (y >= f.y && y < f.y + f.h);
      if (!side) continue;
      if (!grid[y][x]) out.push({ x, y });
    }
  }
  const cx = ROOM_W / 2, cy = ROOM_H / 2;
  out.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
  return out;
}

export function fixtureAt(layout: Fixture[], x: number, y: number): Fixture | null {
  for (const f of layout) if (occupies(f, x, y)) return f;
  return null;
}

export function centerOf(f: Fixture): P { return { x: f.x + (f.w - 1) / 2, y: f.y + (f.h - 1) / 2 }; }
function dist(a: Fixture, b: Fixture): number {
  // gap in tiles between two rectangles
  const dx = Math.max(0, Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w)));
  const dy = Math.max(0, Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h)));
  return dx + dy;
}

export interface LayoutCheck { ok: boolean; problems: string[] }

export function validateLayout(layout: Fixture[]): LayoutCheck {
  const problems: string[] = [];
  const grid: (string | null)[][] = [];
  for (let y = 0; y < ROOM_H; y++) grid.push(new Array(ROOM_W).fill(null));
  for (const f of layout) {
    if (f.x < 0 || f.y < 0 || f.x + f.w > ROOM_W || f.y + f.h > ROOM_H) { problems.push(`${FIXTURE_INFO[f.kind].label} is outside the room.`); continue; }
    for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) {
      if (grid[y][x]) problems.push(`${FIXTURE_INFO[f.kind].label} overlaps another fixture.`);
      grid[y][x] = f.id;
    }
  }
  const blocked = blockedGrid(layout);
  const ent = layout.find((f) => f.kind === 'entrance');
  if (!ent) problems.push('The shop needs a front door.');
  else {
    for (const f of layout) {
      if (f.kind === 'entrance') continue;
      const acc = accessTiles(layout, f, blocked);
      const reach = acc.some((t) => astar(blocked, { x: ent.x, y: ent.y }, t));
      if (!reach) problems.push(`Customers cannot reach the ${FIXTURE_INFO[f.kind].label.toLowerCase()}.`);
    }
  }
  return { ok: problems.length === 0, problems: [...new Set(problems)] };
}

export interface AppealResult { score: number; parts: { label: string; points: number }[]; attachBoost: number; tables: number; walkPenalty: number }

/** Layout appeal 0..100 plus add-on sales hints. */
export function layoutAppeal(layout: Fixture[]): AppealResult {
  const parts: { label: string; points: number }[] = [];
  const find = (k: FixtureKind) => layout.filter((f) => f.kind === k);
  const till = find('till')[0];
  const snacks = find('snacks')[0];
  const acc = find('accessories')[0];
  const ent = find('entrance')[0];
  parts.push({ label: 'A clean, open shop floor', points: 36 });
  let attachBoost = 0;
  if (snacks && till) {
    const d = dist(snacks, till);
    if (d <= 1) { parts.push({ label: 'Snacks right by the till (more add-on sales)', points: 8 }); attachBoost += 0.35; }
    else if (d <= 3) { parts.push({ label: 'Snacks near the till', points: 4 }); attachBoost += 0.15; }
    else parts.push({ label: 'Snacks far from the till (fewer add-ons)', points: 0 });
  } else parts.push({ label: 'No snack counter', points: 0 });
  if (acc && till) {
    const d = dist(acc, till);
    if (d <= 3) { parts.push({ label: 'Sleeves and deck boxes near the till', points: 5 }); attachBoost += 0.15; }
    else parts.push({ label: 'Accessories far from the till', points: 1 });
  }
  const tables = find('table').length;
  parts.push({ label: `${tables} game table${tables === 1 ? '' : 's'} (a place to play)`, points: Math.min(16, tables * 4) });
  if (find('demo').length) parts.push({ label: 'Learn-to-play spot (welcoming for new players)', points: 6 });
  if (find('clearance').length) parts.push({ label: 'Clearance bin (bargain hunters love it)', points: 4 });
  const sealed = find('sealed');
  if (sealed.length && ent) {
    const d = Math.min(...sealed.map((s) => dist(s, ent)));
    parts.push({ label: d <= 6 ? 'New packs easy to see from the door' : 'Sealed shelf tucked away from the door', points: d <= 6 ? 6 : 3 });
  }
  if (find('singles').length) parts.push({ label: 'Singles case', points: 5 });
  // Walking: the trip from the door to the till and the shelves
  let walkPenalty = 0;
  const blocked = blockedGrid(layout);
  if (ent && till) {
    const tAcc = accessTiles(layout, till, blocked);
    let best = Infinity;
    for (const t of tAcc) { const p = astar(blocked, { x: ent.x, y: ent.y }, t); if (p) best = Math.min(best, p.length); }
    if (best === Infinity) walkPenalty = 20;
    else if (best > 9) walkPenalty = Math.min(12, best - 9);
    if (walkPenalty > 0) parts.push({ label: 'Long or blocked walk to the till', points: -walkPenalty });
  }
  // crowding: very few open tiles
  let open = 0;
  for (const row of blocked) for (const b of row) if (!b) open++;
  if (open < ROOM_W * ROOM_H * 0.55) parts.push({ label: 'Crowded floor', points: -6 });
  const score = Math.max(0, Math.min(100, parts.reduce((s, p) => s + p.points, 0)));
  return { score, parts, attachBoost, tables, walkPenalty };
}
