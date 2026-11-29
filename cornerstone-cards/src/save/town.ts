// TownStore implementations. Everything read from a store is untrusted: validate, clamp, reject unknown shapes.
import { SNAPSHOT_VERSION, TOWN_FORMAT_VERSION, GAME_LENGTHS, REALISM } from '../data/config';
import type { Snapshot, TownRecord, TownSlot } from '../sim/types';
import type { RemoteKV, TownStore, TownSummary } from './types';
import { attempt } from './util';

const clamp = (v: unknown, lo: number, hi: number, d = lo): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').slice(0, max) : '');
const idOk = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);

export function validateSnapshot(x: unknown): Snapshot | null {
  if (!x || typeof x !== 'object') return null;
  const s = x as Record<string, any>;
  if (s.v !== SNAPSHOT_VERSION || !idOk(s.townId) || !idOk(s.shopId)) return null;
  const ev = s.events && typeof s.events === 'object' ? s.events : {};
  return {
    v: SNAPSHOT_VERSION, townId: s.townId, shopId: s.shopId, name: str(s.name, 40) || 'A rival shop', emblem: Math.round(clamp(s.emblem, 0, 5)),
    color: Math.round(clamp(s.color, 0, 0xffffff)), month: Math.round(clamp(s.month, 0, 120)),
    priceIndex: clamp(s.priceIndex, 0.3, 3, 1), selection: clamp(s.selection, 0, 100, 50), appeal: clamp(s.appeal, 0, 100, 50),
    service: clamp(s.service, 0, 100, 50), reputation: clamp(s.reputation, 0, 100, 50),
    events: { gameNightFee: Math.round(clamp(ev.gameNightFee, 0, 100_000)), gameNights: Math.round(clamp(ev.gameNights, 0, 31)), tournament: !!ev.tournament },
    cumProfit: Math.round(clamp(s.cumProfit, -1e10, 1e10, 0)), netWorth: Math.round(clamp(s.netWorth, -1e10, 1e10, 0)), savedAt: clamp(s.savedAt, 0, 1e15, 0),
  };
}

export function validateTown(x: unknown): TownRecord | null {
  if (!x || typeof x !== 'object') return null;
  const t = x as Record<string, any>;
  if (t.v !== TOWN_FORMAT_VERSION || !idOk(t.townId) || typeof t.seed !== 'string' || t.seed.length > 64) return null;
  if (!(t.length in GAME_LENGTHS) || !(t.realism in REALISM) || !Array.isArray(t.slots) || t.slots.length < 1 || t.slots.length > 3) return null;
  const slots: TownSlot[] = [];
  for (const s of t.slots) {
    if (!s || typeof s !== 'object' || (s.kind !== 'human' && s.kind !== 'computer') || !idOk(s.shopId)) return null;
    const diff = ['easy', 'normal', 'sharp'].includes(s.difficulty) ? s.difficulty : undefined;
    slots.push({ kind: s.kind, name: str(s.name, 40) || 'Shop', emblem: Math.round(clamp(s.emblem, 0, 5)), color: Math.round(clamp(s.color, 0, 0xffffff)), difficulty: diff, claimedBy: typeof s.claimedBy === 'string' ? s.claimedBy.slice(0, 64) : undefined, shopId: s.shopId });
  }
  return {
    v: TOWN_FORMAT_VERSION, townId: t.townId, seed: t.seed, length: t.length, realism: t.realism, shops: slots.length, slots,
    startMonth: Math.round(clamp(t.startMonth, 1, 12, 9)), createdAt: clamp(t.createdAt, 0, 1e15, 0), name: str(t.name, 60) || 'A town',
  };
}

export function summarize(t: TownRecord): TownSummary {
  return { townId: t.townId, name: t.name, shops: t.shops, open: t.slots.filter((s) => s.kind === 'human' && !s.claimedBy).length, length: t.length, realism: t.realism, createdAt: t.createdAt };
}

/** Town store over RemoteKV, for the hosted page. Paths: towns/<townId> and towns/<townId>/snapshots/<shopId>. */
export class ClaudeArtifactTownStore implements TownStore {
  constructor(private kv: RemoteKV, private userId: string) {}
  async listTowns(): Promise<TownSummary[]> {
    const keys = await attempt(() => this.kv.list('towns/'));
    if (!keys.ok || !Array.isArray(keys.v)) return [];
    const out: TownSummary[] = [];
    for (const k of keys.v) {
      if (typeof k !== 'string' || k.split('/').length !== 2) continue;
      const r = await attempt(() => this.kv.get(k));
      const t = r.ok ? validateTown(r.v) : null;
      if (t && (t.slots.some((s) => s.claimedBy === this.userId) || t.slots.some((s) => s.kind === 'human' && !s.claimedBy))) out.push(summarize(t));
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }
  async createTown(t: TownRecord): Promise<void> { await attempt(() => this.kv.set('towns/' + t.townId, t)); }
  async getTown(id: string): Promise<TownRecord | null> {
    if (!idOk(id)) return null;
    const r = await attempt(() => this.kv.get('towns/' + id));
    return r.ok ? validateTown(r.v) : null;
  }
  async claimSlot(townId: string, slot: number): Promise<boolean> {
    const t = await this.getTown(townId);
    if (!t || !t.slots[slot] || t.slots[slot].kind !== 'human') return false;
    if (t.slots[slot].claimedBy && t.slots[slot].claimedBy !== this.userId) return false;
    t.slots[slot].claimedBy = this.userId;
    const w = await attempt(() => this.kv.set('towns/' + townId, t));
    if (!w.ok) return false;
    const check = await this.getTown(townId); // read back: last writer wins, so confirm the claim stuck
    return check?.slots[slot]?.claimedBy === this.userId;
  }
  async putSnapshot(townId: string, shopId: string, s: Snapshot): Promise<void> {
    if (!idOk(townId) || !idOk(shopId) || s.shopId !== shopId) return;
    const r = await attempt(() => this.kv.set(`towns/${townId}/snapshots/${shopId}`, s));
    if (!r.ok) throw new Error('offline');
  }
  async getSnapshots(townId: string): Promise<Snapshot[]> {
    if (!idOk(townId)) return [];
    const keys = await attempt(() => this.kv.list(`towns/${townId}/snapshots/`));
    if (!keys.ok || !Array.isArray(keys.v)) throw new Error('offline');
    const out: Snapshot[] = [];
    for (const k of keys.v.slice(0, 8)) {
      if (typeof k !== 'string') continue;
      const r = await attempt(() => this.kv.get(k));
      const s = r.ok ? validateSnapshot(r.v) : null;
      if (s && s.townId === townId) out.push(s);
    }
    return out;
  }
}

/** In-memory town store: solo play, tests and offline. Optionally shared between two "devices" in tests. */
export class LocalTownStore implements TownStore {
  constructor(private shared: { towns: Map<string, unknown>; snaps: Map<string, unknown> } = { towns: new Map(), snaps: new Map() }, private userId = 'me') {}
  async listTowns(): Promise<TownSummary[]> {
    return [...this.shared.towns.values()].map(validateTown).filter((t): t is TownRecord => !!t).map(summarize);
  }
  async createTown(t: TownRecord): Promise<void> { this.shared.towns.set(t.townId, JSON.parse(JSON.stringify(t))); }
  async getTown(id: string): Promise<TownRecord | null> { return validateTown(this.shared.towns.get(id)); }
  async claimSlot(townId: string, slot: number): Promise<boolean> {
    const t = await this.getTown(townId);
    if (!t || !t.slots[slot] || t.slots[slot].kind !== 'human') return false;
    if (t.slots[slot].claimedBy && t.slots[slot].claimedBy !== this.userId) return false;
    t.slots[slot].claimedBy = this.userId;
    this.shared.towns.set(townId, t);
    return true;
  }
  async putSnapshot(townId: string, shopId: string, s: Snapshot): Promise<void> { this.shared.snaps.set(`${townId}/${shopId}`, JSON.parse(JSON.stringify(s))); }
  async getSnapshots(townId: string): Promise<Snapshot[]> {
    const out: Snapshot[] = [];
    for (const [k, v] of this.shared.snaps) if (k.startsWith(townId + '/')) { const s = validateSnapshot(v); if (s && s.townId === townId) out.push(s); }
    return out;
  }
}

export interface RivalSync { snapshots: Snapshot[]; fromMonth: number; offline: boolean }

/** Fetch rival snapshots without ever throwing. Falls back to the cached list. */
export async function fetchRivals(store: TownStore, townId: string, myShopId: string, cached: Snapshot[]): Promise<RivalSync> {
  const r = await attempt(() => store.getSnapshots(townId));
  if (!r.ok) {
    const others = cached.filter((s) => s.shopId !== myShopId && !s.bot);
    return { snapshots: others, fromMonth: others.length ? Math.min(...others.map((s) => s.month)) : -1, offline: true };
  }
  const others = r.v.filter((s) => s.shopId !== myShopId);
  // keep the newest per shop, and never go backwards from the cache
  const by = new Map<string, Snapshot>();
  for (const s of [...cached.filter((c) => !c.bot), ...others]) { const cur = by.get(s.shopId); if (!cur || s.month > cur.month || (s.month === cur.month && s.savedAt >= cur.savedAt)) by.set(s.shopId, s); }
  by.delete(myShopId);
  const list = [...by.values()];
  return { snapshots: list, fromMonth: list.length ? Math.min(...list.map((s) => s.month)) : -1, offline: false };
}
