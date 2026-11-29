import { CHOICE_SHARPNESS, CUSTOMERS, CustomerType, OUTSIDE_OPTION_UTILITY, PRODUCTS, PriceCategory, SNAPSHOT_VERSION } from '../data/config';
import { newestSetOn, monthIndex } from './calendar';
import { units, singlesCount } from './inventory';
import { layoutAppeal } from './layout';
import { sealedMarket, sku } from './market';
import { netWorth, REV_ACCTS, COGS_ACCTS, OPEX_ACCTS, balance } from './ledger';
import type { GameState, Metrics, ShopState, Snapshot } from './types';

/** Effective shelf price for a sealed or accessory SKU, after any clearance markdown. */
export function effectivePrice(shop: ShopState, cat: PriceCategory, set: number | null, day: number): number {
  const base = shop.prices.cat[cat];
  if (set === null) return base;
  const newest = newestSetOn(day);
  const off = shop.prices.clearancePct[String(set)] ?? 0;
  // Older sets are priced from their own market value, so the base price follows the market down.
  const ratio = base / PRODUCTS[cat].retail;
  const market = sealedMarket(cat, set, day);
  const price = set === newest ? base : Math.round(market * ratio);
  return Math.max(1, Math.round((price * (100 - off)) / 100));
}

export function priceIndex(shop: ShopState, day: number): number {
  const newest = newestSetOn(day);
  const w: [number, number][] = [];
  const add = (cat: PriceCategory, weight: number) => {
    const s = cat === 'pack' || cat === 'box' || cat === 'starter' ? newest : null;
    const m = sealedMarket(cat, s, day);
    if (m > 0) w.push([effectivePrice(shop, cat, s, day) / m, weight]);
  };
  add('pack', 4); add('box', 2); add('starter', 1.5); add('sleeves', 1); add('deckbox', 0.6); add('drink', 0.6); add('snack', 0.6);
  const sp = shop.prices.singlesPct;
  w.push([(sp.U + sp.R * 2 + sp.M) / 400, 2]);
  let num = 0, den = 0;
  for (const [r, k] of w) { num += r * k; den += k; }
  return den ? num / den : 1;
}

export function selectionScore(shop: ShopState, day: number): number {
  const newest = newestSetOn(day);
  let pts = 0, max = 0;
  const has = (s: string, weight: number) => { max += weight; if (units(shop.stock[s]) > 0) pts += weight; };
  has(sku('pack', newest), 20);
  has(sku('box', newest), 10);
  has(sku('starter', newest), 10);
  if (newest > 0) { has(sku('pack', newest - 1), 6); }
  has('sleeves', 8); has('deckbox', 5); has('drink', 6); has('snack', 5);
  max += 30;
  pts += Math.min(30, (singlesCount(shop) / 220) * 30);
  return Math.round((pts / max) * 100);
}

export function serviceScore(state: GameState): number {
  const h = state.serviceHistory;
  if (!h.length) return 60;
  const recent = h.slice(-7);
  return Math.round(recent.reduce((a, b) => a + b, 0) / recent.length);
}

export function computeMetrics(state: GameState): Metrics {
  const shop = state.shop;
  return {
    priceIndex: priceIndex(shop, state.day),
    selection: selectionScore(shop, state.day),
    appeal: layoutAppeal(shop.layout).score,
    service: serviceScore(state),
  };
}

export interface ShopView { id: string; priceIndex: number; selection: number; appeal: number; service: number; reputation: number }

export function utility(type: CustomerType, v: ShopView): number {
  const t = CUSTOMERS[type].taste;
  return (
    -t.price * (v.priceIndex - 1) * 4 +
    t.selection * (v.selection / 100 - 0.8) * 2 +
    t.appeal * (v.appeal / 100 - 0.7) * 1.2 +
    t.service * (v.service / 100 - 0.8) * 1.5 +
    t.rep * (v.reputation / 100 - 0.5) * 1.5
  );
}

/** Probabilities that a customer of this type picks each shop (last entry = stays home / buys online). */
export function choiceProbs(type: CustomerType, views: ShopView[], outside = OUTSIDE_OPTION_UTILITY): number[] {
  const u = views.map((v) => utility(type, v) * CHOICE_SHARPNESS);
  u.push(outside * CHOICE_SHARPNESS);
  const mx = Math.max(...u);
  const e = u.map((x) => Math.exp(x - mx));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
}

export function cumulativeProfit(state: GameState): number {
  let s = 0;
  for (const a of [...REV_ACCTS, ...COGS_ACCTS, ...OPEX_ACCTS, 'exp:interest', 'exp:incomeTax'] as const) s += balance(state.ledger, a);
  return -s;
}

export function makeSnapshot(state: GameState, now: number): Snapshot {
  const m = state.lastMetrics;
  const month = monthIndex(Math.max(0, state.day - (state.phase === 'plan' ? 1 : 0)));
  let gn = 0;
  for (const d of state.dayLog) if (monthIndex(d.d) === month && d.note?.includes('game night')) gn++;
  return {
    v: SNAPSHOT_VERSION, townId: state.town.townId, shopId: state.shopId, name: state.shop.name, emblem: state.shop.emblem, color: state.shop.color,
    month, priceIndex: round3(m.priceIndex), selection: m.selection, appeal: m.appeal, service: m.service, reputation: Math.round(state.shop.reputation),
    events: { gameNightFee: state.shop.plan.gameNight.fee, gameNights: gn, tournament: state.shop.plan.tournament.on },
    cumProfit: cumulativeProfit(state), netWorth: netWorth(state.ledger), savedAt: now,
  };
}

function round3(x: number): number { return Math.round(x * 1000) / 1000; }

export function stars(rep: number): number { return Math.max(1, Math.min(5, 1 + rep / 25)); }
