import {
  PRODUCTS, PriceCategory, SINGLE_BASE, POWER_MULT, SINGLES_HYPE, HYPE_DAYS, NEXT_SET_DROP, SINGLES_DECAY_PER_SET,
  SEALED_MARKET_BY_AGE, SEALED_DEAD_AGE, REALISM, Realism, Rarity, SET_POPULARITY_SPREAD, TOWN_DEMAND_SPREAD,
} from '../data/config';
import { cardById, CardDef, getSet } from '../data/cards';
import { newestSetOn, releaseDay, monthIndex } from './calendar';
import { Rng } from './rng';

export type SkuInfo = { cat: PriceCategory; set: number | null };

export function sku(cat: PriceCategory, set?: number): string {
  return set === undefined || set === null ? cat : `${cat}:${set}`;
}

export function parseSku(s: string): SkuInfo | null {
  const [cat, setStr] = s.split(':');
  if (!(cat in PRODUCTS)) return null;
  const isSetted = cat === 'pack' || cat === 'box' || cat === 'starter';
  if (isSetted) {
    const set = Number(setStr);
    if (!Number.isInteger(set) || set < 0 || set > 64) return null;
    return { cat: cat as PriceCategory, set };
  }
  if (setStr !== undefined) return null;
  return { cat: cat as PriceCategory, set: null };
}

export function skuLabel(worldSeed: string, s: string): string {
  const info = parseSku(s);
  if (!info) return s;
  const base = PRODUCTS[info.cat].label;
  if (info.set === null) return base;
  return `${base}, ${getSet(worldSeed, info.set).name}`;
}

/** How many releases behind the newest set this set is, on this day. */
export function setAge(set: number, day: number): number {
  return Math.max(0, newestSetOn(day) - set);
}

/** Sets whose sealed product can still be ordered from the distributor (newest and the one before). */
export function orderableSets(day: number): number[] {
  const n = newestSetOn(day);
  return n >= 1 ? [n, n - 1] : [n];
}

export function sealedMarket(cat: PriceCategory, set: number | null, day: number): number {
  const base = PRODUCTS[cat].retail;
  if (set === null) return base;
  const age = setAge(set, day);
  if (age >= SEALED_DEAD_AGE) return 0;
  return Math.round(base * SEALED_MARKET_BY_AGE[age]);
}

export function isDeadSealed(set: number | null, day: number): boolean {
  return set !== null && setAge(set, day) >= SEALED_DEAD_AGE;
}

/** Wholesale cost from the distributor. Older sets get a small distributor discount. */
export function wholesale(cat: PriceCategory, set: number | null, day: number): number {
  const base = PRODUCTS[cat].wholesale;
  if (set === null) return base;
  const age = setAge(set, day);
  return age >= 1 ? Math.round(base * 0.92) : base;
}

// ---------- Singles ----------
const driftCache = new Map<string, number>();

/** Monthly random price drift per card, the same on every device for the same world. */
function drift(worldSeed: string, card: CardDef, month: number, realism: Realism): number {
  const key = `${worldSeed}:${card.id}:${month}:${realism}`;
  const hit = driftCache.get(key);
  if (hit !== undefined) return hit;
  const vol = REALISM[realism].volatility;
  let f = 1;
  for (let m = 0; m <= month; m++) {
    const r = Rng.from(worldSeed, 'drift', card.id, m);
    f *= Math.exp(r.normal() * vol * 0.18);
  }
  f = Math.min(2.5, Math.max(0.4, f));
  if (driftCache.size > 20000) driftCache.clear();
  driftCache.set(key, f);
  return f;
}

export function singleMarket(worldSeed: string, card: CardDef, day: number, realism: Realism): number {
  const base = SINGLE_BASE[card.rarity] * POWER_MULT[card.power];
  const rel = releaseDay(card.set);
  const since = day - rel;
  let ageF = 1;
  if (since < HYPE_DAYS) ageF = 1 + (SINGLES_HYPE - 1) * (1 - Math.max(0, since) / HYPE_DAYS);
  const behind = setAge(card.set, day);
  if (behind >= 1) ageF *= NEXT_SET_DROP * Math.pow(SINGLES_DECAY_PER_SET, behind - 1);
  // strong cards hold value better
  if (behind >= 1 && card.power >= 4) ageF *= 1.15;
  const v = base * ageF * drift(worldSeed, card, Math.max(0, monthIndex(day)), realism);
  return Math.max(card.rarity === 'C' ? 5 : 10, Math.round(v));
}

export function singleMarketById(worldSeed: string, id: string, day: number, realism: Realism): number {
  const c = cardById(worldSeed, id);
  return c ? singleMarket(worldSeed, c, day, realism) : 0;
}

export function singlePrice(market: number, pct: number): number {
  // round to a friendly price: nearest 5 cents under $5, nearest 25 cents above
  const raw = (market * pct) / 100;
  const step = raw >= 500 ? 25 : 5;
  return Math.max(5, Math.round(raw / step) * step);
}

export type RarityPct = Exclude<Rarity, 'C'>;

// ---------- Luck that lasts: hit sets, flop sets, and how big this town's player base is ----------
const popCache = new Map<string, number>();
/** How popular a set turns out to be (1 = average). Same on every device for the same town. */
export function setPopularity(worldSeed: string, set: number, realism: Realism): number {
  const key = `${worldSeed}:${set}:${realism}`;
  const hit = popCache.get(key);
  if (hit !== undefined) return hit;
  const vol = REALISM[realism].volatility;
  const r = Rng.from(worldSeed, 'setpop', set);
  const v = set === 0 ? 1 : Math.min(1.7, Math.max(0.55, Math.exp(r.normal() * vol * SET_POPULARITY_SPREAD)));
  popCache.set(key, v);
  return v;
}

/** This town's appetite for the game (1 = average). */
export function townDemand(worldSeed: string, realism: Realism): number {
  const vol = REALISM[realism].volatility;
  const r = Rng.from(worldSeed, 'towndemand');
  return Math.min(1.4, Math.max(0.7, Math.exp(r.normal() * vol * TOWN_DEMAND_SPREAD)));
}
