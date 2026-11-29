// Balance strategies. A strategy only uses the same actions a player has.
import { PRODUCTS, PRICE_CATEGORIES, PriceCategory, DAYS_PER_MONTH } from '../data/config';
import { newestSetOn, weekday, releaseDay, isReleaseWeek } from '../sim/calendar';
import { units } from '../sim/inventory';
import { sku, sealedMarket } from '../sim/market';
import { setOrderQty, pendingQty, orderableSetsWithPreorder, freeCash } from '../sim/orders';
import { hire } from '../sim/staff';
import { boxesInStock } from '../sim/day';
import { singlesCount } from '../sim/inventory';
import { balance } from '../sim/ledger';
import type { GameState } from '../sim/types';

export interface Strategy { name: string; plan(state: GameState): void; observe?(state: GameState): void }

/** Default weekly units at base traffic, a starting guess before the bot has seen real sales. */
const START_WEEKLY: Record<string, number> = { pack: 110, box: 6, starter: 18, sleeves: 22, deckbox: 10, drink: 45, snack: 40, packOld: 35 };

function orderUpTo(state: GameState, s: string, target: number): void {
  const have = units(state.shop.stock[s]) + pendingQty(state, s);
  const need = Math.max(0, target - have);
  if (need <= 0) return;
  const info = s.split(':')[0] as PriceCategory;
  const lot = PRODUCTS[info].orderLot;
  const qty = pendingQtyForNext(state, s) + Math.ceil(need / lot) * lot;
  setOrderQty(state, s, qty);
}

function pendingQtyForNext(state: GameState, s: string): number {
  // quantity already on the order that arrives next (setOrderQty sets the line, so add to it)
  const next = state.shop.orders.filter((o) => o.status === 'pending').sort((a, b) => a.arriveDay - b.arriveDay);
  for (const o of next) { const l = o.lines.find((x) => x.sku === s); if (l && !o.release) return l.qty; }
  return 0;
}

export class ReasonableBot implements Strategy {
  name = 'reasonable';
  weekly: Record<string, number> = { ...START_WEEKLY };
  seen: Record<string, number> = {};
  daysSeen = 0;
  constructor(public cover = 1.5, public hireStaff = true, public openBoxes = true) {}

  observe(state: GameState): void {
    const st = state.lastStats;
    if (!st) return;
    const newest = newestSetOn(state.day);
    for (const [k, q] of Object.entries(st.unitsBySku)) {
      const [cat, set] = k.split(':');
      const key = cat === 'pack' && set !== undefined && Number(set) !== newest ? 'packOld' : cat;
      this.seen[key] = (this.seen[key] ?? 0) + q;
    }
    // stock-outs hide demand; count them too
    for (const [k, n] of Object.entries(st.stockouts)) {
      const [cat] = k.split(':');
      if (cat in this.weekly) this.seen[cat] = (this.seen[cat] ?? 0) + n * 1.5;
    }
    this.daysSeen++;
    if (this.daysSeen >= 7) {
      for (const k of Object.keys(this.weekly)) this.weekly[k] = this.weekly[k] * 0.5 + (this.seen[k] ?? 0) * 0.5;
      this.seen = {};
      this.daysSeen = 0;
    }
  }

  plan(state: GameState): void {
    const day = state.day;
    const shop = state.shop;
    const newest = newestSetOn(day);
    shop.autoOrder = false;
    // prices: list price, clearance on sets two releases old
    for (const c of PRICE_CATEGORIES) shop.prices.cat[c] = PRODUCTS[c].retail;
    for (let s = 0; s <= newest; s++) shop.prices.clearancePct[String(s)] = newest - s >= 2 ? 35 : 0;
    // staff: one part-timer for the busy end of the week once the shop has some cash
    if (this.hireStaff && shop.staff.length === 0 && day >= 10 && balance(state.ledger, 'cash') > 1_200_000) {
      const m = hire(state);
      if (m) { m.days = [false, false, false, false, true, true, true]; m.start = 12; m.end = 20; m.job = 'till'; }
    }
    shop.plan.gameNight.on = true;
    shop.plan.gameNight.fee = 500;
    shop.plan.gameNight.prizePacks = 6;
    shop.plan.tournament.on = true;
    shop.plan.ownerJob = 'till';
    // crack a box on quiet Tuesdays when the singles case runs low
    shop.plan.openBoxes = 0;
    if (this.openBoxes && (weekday(day) === 1 || weekday(day) === 3) && singlesCount(shop) < 400 && boxesInStock(shop) > 3) { shop.plan.openBoxes = 2; shop.plan.ownerJob = 'boxes'; }
    // ordering: every Monday (and the opening order on day 0)
    if (day === 0 || weekday(day) === 0) this.weeklyOrder(state);
  }

  weeklyOrder(state: GameState): void {
    const day = state.day;
    const newest = newestSetOn(day);
    const cover = day === 0 ? 1.4 : this.cover;
    const w = this.weekly;
    const releaseSoon = orderableSetsWithPreorder(day).find((o) => o.preorder);
    // During release week, demand for the new set jumps
    const boost = isReleaseWeek(day + 2) ? 1.3 : 1;
    orderUpTo(state, sku('pack', newest), Math.round(w.pack * cover * boost));
    orderUpTo(state, sku('box', newest), Math.round(w.box * cover * boost + 6));
    orderUpTo(state, sku('starter', newest), Math.round(w.starter * cover));
    if (newest > 0 && releaseDay(newest + 1) - day > 10) orderUpTo(state, sku('pack', newest - 1), Math.round(w.packOld * 1.0));
    for (const c of ['sleeves', 'deckbox', 'drink', 'snack'] as const) orderUpTo(state, c, Math.round(w[c] * cover));
    if (releaseSoon && releaseDay(releaseSoon.set) - day <= 7) {
      const s = releaseSoon.set;
      const want = (k: string, q: number) => { if (pendingQty(state, k) < q) setOrderQty(state, k, q); };
      want(sku('pack', s), Math.round((w.pack * 1.6) / 24) * 24);
      want(sku('box', s), Math.max(6, Math.round(w.box * 2)));
      want(sku('starter', s), Math.round((w.starter * 1.2) / 6) * 6);
    }
  }
}

export class DoNothingBot implements Strategy {
  name = 'do-nothing';
  plan(state: GameState): void {
    state.shop.plan.gameNight.on = false;
    state.shop.plan.tournament.on = false;
  }
}

export class MaxOrderBot implements Strategy {
  name = 'always-max-order';
  plan(state: GameState): void {
    const day = state.day;
    if (!(day === 0 || weekday(day) === 0)) return;
    const newest = newestSetOn(day);
    const cats: [string, number][] = [[sku('pack', newest), 0.4], [sku('box', newest), 0.25], [sku('starter', newest), 0.1], ['sleeves', 0.07], ['deckbox', 0.06], ['drink', 0.06], ['snack', 0.06]];
    const budget = Math.max(0, freeCash(state)) * 0.9;
    for (const [s, share] of cats) {
      const cat = s.split(':')[0] as PriceCategory;
      const unit = PRODUCTS[cat].wholesale;
      const lot = PRODUCTS[cat].orderLot;
      const q = Math.floor((budget * share) / unit / lot) * lot;
      if (q > 0) setOrderQty(state, s, pendingQty(state, s) + q);
    }
  }
}

/** Uses the reasonable bot's ordering, but prices everything as low or as high as it can. */
export class PriceBot extends ReasonableBot {
  constructor(public factor: number, name: string) { super(); this.name = name; }
  plan(state: GameState): void {
    super.plan(state);
    const shop = state.shop;
    for (const c of PRICE_CATEGORIES) {
      const m = sealedMarket(c, c === 'pack' || c === 'box' || c === 'starter' ? newestSetOn(state.day) : null, state.day);
      const floor = Math.round(PRODUCTS[c].wholesale * 1.05);
      shop.prices.cat[c] = Math.max(this.factor < 1 ? floor : 1, Math.round(m * this.factor));
    }
    const pct = Math.round(this.factor * 100);
    shop.prices.singlesPct = { U: pct, R: pct, M: pct };
  }
}

export function strategyByName(name: string): Strategy {
  switch (name) {
    case 'do-nothing': return new DoNothingBot();
    case 'always-max-order': return new MaxOrderBot();
    case 'always-cheapest-price': return new PriceBot(0.7, 'always-cheapest-price');
    case 'always-highest-price': return new PriceBot(1.5, 'always-highest-price');
    default: return new ReasonableBot();
  }
}

export const STRATEGIES = ['do-nothing', 'always-max-order', 'always-cheapest-price', 'always-highest-price', 'reasonable'];
export const DAYS = DAYS_PER_MONTH;
