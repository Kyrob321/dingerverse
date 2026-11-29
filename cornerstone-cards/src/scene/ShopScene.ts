// Phaser scene: iso rendering, walking, customers, staff and fixtures. It only renders and sends actions.
import Phaser from 'phaser';
import { ROOM_W, ROOM_H, CUSTOMERS, CustomerType } from '../data/config';
import { isoToScreen, screenToIso, HW, HH } from './iso';
import { floorTile, wallTile, fixtureArt, characterSheet, moodIcon, CHAR_W, CHAR_H, WALL_H, CharStyle, emblemCanvas } from './art';
import { PAL, shade } from './palette';
import { accessTiles, astar, blockedGrid, fixtureAt, P as Pt } from '../sim/layout';
import { Rng } from '../sim/rng';
import type { Fixture, GameState, CustomerRun } from '../sim/types';
import { onDuty } from '../sim/staff';

export interface SceneHost {
  getState(): GameState | null;
  interact(f: Fixture): void;
  simMinutesPerSecond(): number;
  reduceMotion(): boolean;
  editMode(): { selected: string | null } | null;
  onEditTile?(x: number, y: number): void;
  onReady?(scene: ShopScene): void;
  inputBlocked(): boolean;
}

interface Walker { spr: Phaser.GameObjects.Sprite; x: number; y: number; path: Pt[]; speed: number; icon?: Phaser.GameObjects.Image; goal?: string; frameT: number }

export class ShopScene extends Phaser.Scene {
  host!: SceneHost;
  fixtureLayer: Phaser.GameObjects.Image[] = [];
  layoutKey = '';
  player!: Walker;
  customers = new Map<number, Walker>();
  staff = new Map<string, Walker>();
  grid: boolean[][] = [];
  highlight!: Phaser.GameObjects.Graphics;
  hoverTile: Pt | null = null;
  pendingInteract: Fixture | null = null;
  keys!: Record<string, Phaser.Input.Keyboard.Key>;
  moveCooldown = 0;
  runDay = -1;
  label!: Phaser.GameObjects.Text;
  pinchDist = 0;
  shopColor = -1;
  playerColor = -1;

  constructor() { super('shop'); }

  init(data: { host: SceneHost }): void { this.host = data.host; }

  create(): void {
    this.cameras.main.setBackgroundColor(PAL.bg);
    this.makeTextures();
    this.drawRoom();
    this.highlight = this.add.graphics().setDepth(5);
    this.player = this.makeWalker('player', 7, 9, 5.5);
    this.player.spr.setDepth(1000);
    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,E') as Record<string, Phaser.Input.Keyboard.Key>;
    kb.addCapture([]); // do not swallow keys used by DOM panels
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => { this.hoverTile = this.tileAt(p.worldX, p.worldY); });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onClick(p));
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => this.zoomBy(dy > 0 ? 0.9 : 1.1));
    this.scale.on('resize', () => this.centerCamera());
    this.centerCamera();
    this.host.onReady?.(this);
  }

  zoomBy(f: number): void {
    const cam = this.cameras.main;
    cam.setZoom(Phaser.Math.Clamp(cam.zoom * f, 0.5, 2.2));
  }

  centerCamera(): void {
    const cam = this.cameras.main;
    const c = isoToScreen(ROOM_W / 2, ROOM_H / 2);
    const w = this.scale.width, h = this.scale.height;
    const roomW = (ROOM_W + ROOM_H) * HW + 40;
    const roomH = (ROOM_W + ROOM_H) * HH + WALL_H + 40;
    const z = Phaser.Math.Clamp(Math.min(w / roomW, h / roomH), 0.45, 1.6);
    cam.setZoom(z);
    cam.centerOn(c.x, c.y - WALL_H / 3);
  }

  makeTextures(): void {
    const add = (key: string, canvas: HTMLCanvasElement) => { if (this.textures.exists(key)) this.textures.remove(key); this.textures.addCanvas(key, canvas); };
    add('floorA', floorTile(false));
    add('floorB', floorTile(true));
    add('wallL', wallTile('L'));
    add('wallR', wallTile('R'));
    add('wallLw', wallTile('L', true));
    add('wallRw', wallTile('R', true));
    for (const m of ['happy', 'ok', 'annoyed', 'bag', 'star'] as const) add('mood_' + m, moodIcon(m));
    const r = Rng.from('art');
    for (const t of Object.keys(CUSTOMERS) as CustomerType[]) {
      for (let v = 0; v < 3; v++) {
        const style: CharStyle = {
          shirt: shade(CUSTOMERS[t].color, 0.9 + v * 0.1), pants: [0x3a4a6a, 0x4a3a2a, 0x2e2e38][v], skin: r.pick(PAL.skin), hair: r.pick(PAL.hair),
          scale: t === 'kid' ? 0.68 : 0.82, hat: t === 'collector' && v === 0 ? 0x6b3a5a : undefined,
        };
        this.addSheet(`cust_${t}_${v}`, characterSheet(style));
      }
    }
    for (let i = 0; i < 4; i++) this.addSheet(`staff_${i}`, characterSheet({ shirt: 0xf2efe8, pants: 0x2e2e38, skin: PAL.skin[i % 4], hair: PAL.hair[(i + 2) % 5], apron: 0x3f7f5f, scale: 0.95 }));
  }

  addSheet(key: string, canvas: HTMLCanvasElement): void {
    if (this.textures.exists(key)) this.textures.remove(key);
    const tex = this.textures.addCanvas(key, canvas)!;
    tex.add('0', 0, 0, 0, CHAR_W, CHAR_H);
    tex.add('1', 0, CHAR_W, 0, CHAR_W, CHAR_H);
  }

  setPlayerColor(color: number): void {
    if (this.playerColor === color) return;
    this.playerColor = color;
    this.addSheet('player', characterSheet({ shirt: color, pants: 0x2e3a52, skin: PAL.skin[1], hair: PAL.hair[1], apron: shade(color, 0.6), scale: 1 }));
    this.player?.spr.setTexture('player', '0');
  }

  drawRoom(): void {
    for (let y = 0; y < ROOM_H; y++) {
      for (let x = 0; x < ROOM_W; x++) {
        const p = isoToScreen(x, y);
        this.add.image(p.x, p.y, (x + y) % 2 ? 'floorB' : 'floorA').setOrigin(0.5, 0).setDepth(-1000 + x + y);
      }
    }
    // back walls along y = 0 (right side) and x = 0 (left side)
    for (let x = 0; x < ROOM_W; x++) {
      const p = isoToScreen(x, 0);
      this.add.image(p.x, p.y + HH, x % 4 === 2 ? 'wallLw' : 'wallL').setOrigin(0, 1).setDepth(-2000 + x);
    }
    for (let y = 0; y < ROOM_H; y++) {
      const p = isoToScreen(0, y);
      this.add.image(p.x, p.y + HH, y % 4 === 3 ? 'wallRw' : 'wallR').setOrigin(1, 1).setDepth(-2000 + y);
    }
    this.label = this.add.text(0, 0, '', { fontFamily: 'system-ui, sans-serif', fontSize: '14px', color: '#22262e', backgroundColor: '#faf6ee', padding: { x: 6, y: 3 } }).setDepth(5000).setVisible(false);
  }

  syncFixtures(state: GameState): void {
    const key = JSON.stringify(state.shop.layout) + state.shop.color;
    if (key === this.layoutKey) return;
    this.layoutKey = key;
    for (const im of this.fixtureLayer) im.destroy();
    this.fixtureLayer = [];
    for (const f of state.shop.layout) {
      const tk = `fx_${f.kind}_${f.w}_${f.h}_${state.shop.color}`;
      const art = fixtureArt(f.kind, f.w, f.h, state.shop.color);
      if (!this.textures.exists(tk)) this.textures.addCanvas(tk, art.canvas);
      const a = isoToScreen(f.x, f.y);
      const im = this.add.image(a.x - art.ox, a.y - art.oy, tk).setOrigin(0, 0);
      im.setDepth(f.kind === 'backroom' ? -1500 : f.kind === 'entrance' ? -900 : (f.x + f.y + Math.min(f.w, f.h) - 0.5) * 10);
      this.fixtureLayer.push(im);
    }
    // shop sign on the back wall
    const signKey = `sign_${state.shop.emblem}_${state.shop.color}`;
    if (!this.textures.exists(signKey)) this.textures.addCanvas(signKey, emblemCanvas(state.shop.emblem, state.shop.color, 56));
    const sp = isoToScreen(ROOM_W / 2, 0);
    this.fixtureLayer.push(this.add.image(sp.x, sp.y - WALL_H + 30, signKey).setDepth(-1400));
    this.grid = blockedGrid(state.shop.layout);
    if (this.grid[Math.round(this.player.y)]?.[Math.round(this.player.x)]) { const t = this.nearestFree(Math.round(this.player.x), Math.round(this.player.y)); this.player.x = t.x; this.player.y = t.y; }
  }

  nearestFree(x: number, y: number): Pt {
    for (let r = 0; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < ROOM_W && ny < ROOM_H && !this.grid[ny][nx]) return { x: nx, y: ny };
    }
    return { x: 7, y: 9 };
  }

  makeWalker(tex: string, x: number, y: number, speed: number): Walker {
    if (!this.textures.exists(tex)) this.addSheet(tex, characterSheet({ shirt: 0xd9533b, pants: 0x2e3a52, skin: PAL.skin[1], hair: PAL.hair[1], scale: 1 }));
    const spr = this.add.sprite(0, 0, tex, '0').setOrigin(0.5, 1);
    const w: Walker = { spr, x, y, path: [], speed, frameT: 0 };
    this.placeWalker(w);
    return w;
  }

  placeWalker(w: Walker): void {
    const p = isoToScreen(w.x + 0.5, w.y + 0.5);
    w.spr.setPosition(p.x, p.y + 2);
    w.spr.setDepth((w.x + w.y) * 10 + 6);
    if (w.icon) w.icon.setPosition(p.x, p.y - 44 * (w.spr.scaleY || 1)).setDepth(4000);
  }

  tileAt(wx: number, wy: number): Pt | null {
    const t = screenToIso(wx, wy);
    const x = Math.floor(t.x), y = Math.floor(t.y);
    if (x < 0 || y < 0 || x >= ROOM_W || y >= ROOM_H) return null;
    return { x, y };
  }

  walkTo(w: Walker, to: Pt): boolean {
    const from = { x: Math.round(w.x), y: Math.round(w.y) };
    const path = astar(this.grid, from, to);
    if (!path) return false;
    w.path = path.slice(1);
    return true;
  }

  /** Walk the player to a fixture and interact when there. */
  goToFixture(f: Fixture, interact = true): void {
    const tiles = accessTiles(this.host.getState()!.shop.layout, f, this.grid);
    const px = Math.round(this.player.x), py = Math.round(this.player.y);
    tiles.sort((a, b) => Math.abs(a.x - px) + Math.abs(a.y - py) - (Math.abs(b.x - px) + Math.abs(b.y - py)));
    for (const t of tiles) {
      if (t.x === px && t.y === py) { if (interact) this.host.interact(f); return; }
      if (this.walkTo(this.player, t)) { this.pendingInteract = interact ? f : null; return; }
    }
  }

  adjacentFixture(): Fixture | null {
    const st = this.host.getState();
    if (!st) return null;
    const px = Math.round(this.player.x), py = Math.round(this.player.y);
    let best: Fixture | null = null;
    for (const f of st.shop.layout) {
      const near = px >= f.x - 1 && px <= f.x + f.w && py >= f.y - 1 && py <= f.y + f.h;
      if (near && (!best || f.kind !== 'entrance')) best = f;
    }
    return best;
  }

  onClick(p: Phaser.Input.Pointer): void {
    if (this.host.inputBlocked()) return;
    if (p.getDistance() > 12) return; // a drag, not a tap
    const t = this.tileAt(p.worldX, p.worldY);
    if (!t) return;
    const st = this.host.getState();
    if (!st) return;
    if (this.host.editMode()) { this.host.onEditTile?.(t.x, t.y); return; }
    const f = fixtureAt(st.shop.layout, t.x, t.y);
    if (f) { this.goToFixture(f); return; }
    this.pendingInteract = null;
    this.walkTo(this.player, t);
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.1, deltaMs / 1000);
    const st = this.host.getState();
    if (!st) return;
    this.syncFixtures(st);
    this.setPlayerColor(st.shop.color);
    this.handleKeys(dt);
    this.stepWalker(this.player, dt, true);
    if (this.player.path.length === 0 && this.pendingInteract) { const f = this.pendingInteract; this.pendingInteract = null; this.host.interact(f); }
    this.syncCustomers(st, dt);
    this.syncStaff(st, dt);
    this.drawHighlight(st);
  }

  handleKeys(dt: number): void {
    if (this.host.inputBlocked() || this.host.editMode()) return;
    this.moveCooldown -= dt;
    const k = this.keys;
    let dx = 0, dy = 0;
    // screen-friendly mapping: up/W moves toward the back of the shop
    if (k.W.isDown || k.UP.isDown) { dx = 0; dy = -1; }
    else if (k.S.isDown || k.DOWN.isDown) { dx = 0; dy = 1; }
    else if (k.A.isDown || k.LEFT.isDown) { dx = -1; dy = 0; }
    else if (k.D.isDown || k.RIGHT.isDown) { dx = 1; dy = 0; }
    if ((dx || dy) && this.player.path.length === 0 && this.moveCooldown <= 0) {
      const nx = Math.round(this.player.x) + dx, ny = Math.round(this.player.y) + dy;
      if (nx >= 0 && ny >= 0 && nx < ROOM_W && ny < ROOM_H && !this.grid[ny][nx]) { this.player.path = [{ x: nx, y: ny }]; this.pendingInteract = null; }
      this.moveCooldown = 0.12;
      if (dx) this.player.spr.setFlipX(dx < 0); else this.player.spr.setFlipX(dy > 0);
    }
    if (Phaser.Input.Keyboard.JustDown(k.E)) this.interactHere();
  }

  interactHere(): void {
    const f = this.adjacentFixture();
    if (f) this.host.interact(f);
  }

  stepWalker(w: Walker, dt: number, animate: boolean): boolean {
    if (!w.path.length) { w.spr.setFrame('0'); this.placeWalker(w); return true; }
    const tgt = w.path[0];
    const dx = tgt.x - w.x, dy = tgt.y - w.y;
    const d = Math.hypot(dx, dy);
    const step = w.speed * dt;
    if (d <= step) { w.x = tgt.x; w.y = tgt.y; w.path.shift(); }
    else { w.x += (dx / d) * step; w.y += (dy / d) * step; }
    if (Math.abs(dx) + Math.abs(dy) > 0.01) w.spr.setFlipX(dx - dy < 0);
    if (animate && !this.host.reduceMotion()) {
      w.frameT += dt * w.speed * 2;
      w.spr.setFrame(Math.floor(w.frameT) % 2 ? '1' : '0');
    }
    this.placeWalker(w);
    return w.path.length === 0;
  }

  fixtureOfKind(st: GameState, kind: string, id: number): Fixture | null {
    const list = st.shop.layout.filter((f) => f.kind === kind);
    if (!list.length) return null;
    return list[id % list.length];
  }

  targetFor(st: GameState, c: CustomerRun, minute: number, queueIdx: Map<number, number>): Pt | 'exit' {
    const ent = st.shop.layout.find((f) => f.kind === 'entrance')!;
    if (c.state === 'done' || c.state === 'gone' || (c.leaveAt !== undefined && minute >= c.leaveAt)) return 'exit';
    if (c.event === 'gn' || c.event === 'tour') {
      const tables = st.shop.layout.filter((f) => f.kind === 'table');
      if (!tables.length) return { x: ent.x, y: ent.y };
      const t = tables[c.id % tables.length];
      const tiles = accessTiles(st.shop.layout, t, this.grid);
      return tiles[Math.floor(c.id / tables.length) % Math.max(1, tiles.length)] ?? { x: ent.x, y: ent.y };
    }
    if (c.state === 'queue') {
      const till = st.shop.layout.find((f) => f.kind === 'till');
      if (!till) return { x: ent.x, y: ent.y };
      const tiles = accessTiles(st.shop.layout, till, this.grid);
      const q = queueIdx.get(c.id) ?? 0;
      const base = tiles[0];
      // the line snakes away from the till
      let p = { ...base };
      for (let i = 0; i < q; i++) {
        const cand = [{ x: p.x, y: p.y + 1 }, { x: p.x + 1, y: p.y }, { x: p.x - 1, y: p.y }, { x: p.x, y: p.y - 1 }].find((t) => t.x >= 0 && t.y >= 0 && t.x < ROOM_W && t.y < ROOM_H && !this.grid[t.y][t.x]);
        if (cand) p = cand;
      }
      return p;
    }
    const stops = c.stops.length ? c.stops : ['sealed'];
    const span = Math.max(1, c.pickAt - c.arrive);
    const idx = Math.min(stops.length - 1, Math.floor(((minute - c.arrive) / span) * stops.length));
    const f = this.fixtureOfKind(st, stops[Math.max(0, idx)], c.id);
    if (!f) return { x: ent.x, y: ent.y };
    const tiles = accessTiles(st.shop.layout, f, this.grid);
    return tiles[c.id % Math.max(1, tiles.length)] ?? { x: ent.x, y: ent.y };
  }

  syncCustomers(st: GameState, dt: number): void {
    const run = st.run;
    if (!run || run.day !== this.runDay) {
      for (const w of this.customers.values()) { w.spr.destroy(); w.icon?.destroy(); }
      this.customers.clear();
      this.runDay = run ? run.day : -1;
      if (!run) return;
    }
    const minute = run.minute;
    const spm = this.host.simMinutesPerSecond();
    const snap = spm > 40;
    const ent = st.shop.layout.find((f) => f.kind === 'entrance')!;
    const queueIdx = new Map<number, number>();
    const inQueue = run.customers.filter((c) => c.state === 'queue').sort((a, b) => (a.queueAt ?? 0) - (b.queueAt ?? 0));
    inQueue.forEach((c, i) => queueIdx.set(c.id, i));
    let shown = 0;
    for (const c of run.customers) {
      const have = this.customers.get(c.id);
      if (c.arrive > minute) continue;
      if (c.state === 'gone') { if (have) this.exitCustomer(c.id, have, ent, snap); continue; }
      if (shown > 120) continue; // keep sprite count sane
      shown++;
      let w = have;
      if (!w) {
        const v = c.id % 3;
        w = this.makeWalker(`cust_${c.type}_${v}`, ent.x, ent.y, 6 * Math.max(1, spm / 4.8));
        this.customers.set(c.id, w);
      }
      w.speed = 6 * Math.max(1, spm / 4.8);
      const tgt = this.targetFor(st, c, minute, queueIdx);
      const goal = tgt === 'exit' ? 'exit' : `${tgt.x},${tgt.y}`;
      if (w.goal !== goal) {
        w.goal = goal;
        const to = tgt === 'exit' ? { x: ent.x, y: ent.y } : tgt;
        if (snap) { w.x = to.x; w.y = to.y; w.path = []; }
        else if (!this.walkTo(w, to)) { w.x = to.x; w.y = to.y; w.path = []; }
        const mood = tgt === 'exit' ? (c.basket.length ? 'bag' : c.mood === 'annoyed' ? 'annoyed' : c.mood === 'ok' ? 'ok' : 'happy') : c.state === 'queue' ? null : c.event === 'gn' || c.event === 'tour' ? 'star' : null;
        w.icon?.destroy();
        w.icon = mood ? this.add.image(0, 0, 'mood_' + mood).setDepth(4000) : undefined;
      }
      this.stepWalker(w, dt, !snap);
    }
  }

  exitCustomer(id: number, w: Walker, ent: Fixture, snap: boolean): void {
    if (snap || (Math.round(w.x) === ent.x && Math.round(w.y) === ent.y && !w.path.length)) {
      w.spr.destroy(); w.icon?.destroy(); this.customers.delete(id);
      return;
    }
    if (w.goal !== 'exit') { w.goal = 'exit'; if (!this.walkTo(w, { x: ent.x, y: ent.y })) { w.spr.destroy(); w.icon?.destroy(); this.customers.delete(id); return; } }
    this.stepWalker(w, 1 / 60, true);
  }

  syncStaff(st: GameState, dt: number): void {
    const minute = st.run ? st.run.minute : 8 * 60;
    const seen = new Set<string>();
    st.shop.staff.forEach((s, i) => {
      if (!onDuty(s, st.day, minute) || !st.run) return;
      seen.add(s.id);
      let w = this.staff.get(s.id);
      const kind = s.job === 'till' ? 'till' : s.job === 'events' ? 'table' : s.job === 'demo' ? 'demo' : s.job === 'boxes' ? 'backroom' : (['sealed', 'accessories', 'singles'][Math.floor(minute / 20) % 3]);
      const f = st.shop.layout.find((x) => x.kind === kind);
      if (!f) return;
      const tiles = accessTiles(st.shop.layout, f, this.grid);
      const t = kind === 'till' ? (tiles[tiles.length - 1] ?? tiles[0]) : tiles[i % Math.max(1, tiles.length)];
      if (!t) return;
      if (!w) { w = this.makeWalker(`staff_${i % 4}`, t.x, t.y, 4); this.staff.set(s.id, w); }
      const goal = `${t.x},${t.y}`;
      if (w.goal !== goal) { w.goal = goal; if (!this.walkTo(w, t)) { w.x = t.x; w.y = t.y; } }
      this.stepWalker(w, dt, true);
    });
    for (const [id, w] of this.staff) if (!seen.has(id)) { w.spr.destroy(); this.staff.delete(id); }
  }

  drawHighlight(st: GameState): void {
    const g = this.highlight;
    g.clear();
    const edit = this.host.editMode();
    const diamond = (x: number, y: number, w: number, h: number, color: number, alpha: number) => {
      const a = isoToScreen(x, y), b = isoToScreen(x + w, y), c = isoToScreen(x + w, y + h), d = isoToScreen(x, y + h);
      g.fillStyle(color, alpha);
      g.lineStyle(2, color, Math.min(1, alpha * 3));
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.closePath(); g.fillPath(); g.strokePath();
    };
    if (edit) {
      for (const f of st.shop.layout) diamond(f.x, f.y, f.w, f.h, f.id === edit.selected ? 0xd9a63b : 0x3b7bd9, f.id === edit.selected ? 0.35 : 0.12);
      if (this.hoverTile) diamond(this.hoverTile.x, this.hoverTile.y, 1, 1, 0xffffff, 0.25);
      this.label.setVisible(false);
      return;
    }
    const near = this.adjacentFixture();
    if (near && near.kind !== 'entrance') {
      diamond(near.x, near.y, near.w, near.h, 0xd9a63b, 0.18);
      const c = isoToScreen(near.x + near.w / 2, near.y + near.h / 2);
      this.label.setText(`E: ${fixtureVerb(near.kind)}`).setPosition(c.x - this.label.width / 2, c.y - 110).setVisible(true);
    } else this.label.setVisible(false);
    if (this.hoverTile) {
      const f = fixtureAt(st.shop.layout, this.hoverTile.x, this.hoverTile.y);
      if (f) diamond(f.x, f.y, f.w, f.h, 0xffffff, 0.12);
      else diamond(this.hoverTile.x, this.hoverTile.y, 1, 1, 0xffffff, 0.15);
    }
  }
}

export function fixtureVerb(kind: string): string {
  switch (kind) {
    case 'sealed': return 'Sealed shelf: prices and stock';
    case 'singles': return 'Singles case';
    case 'accessories': return 'Accessories wall';
    case 'snacks': return 'Snack counter';
    case 'till': return 'Till: today so far';
    case 'table': return 'Game tables: events';
    case 'demo': return 'Learn-to-play table';
    case 'clearance': return 'Clearance bin';
    case 'backroom': return 'Back office';
    default: return 'Look';
  }
}
