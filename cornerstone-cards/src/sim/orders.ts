import { PRODUCTS, REALISM, SUPPLY_RANGE, MAX_ORDER_LINES_QTY } from '../data/config';
import { isReleaseDay, newestSetOn, nextDeliveryDay, releaseDay, weekday } from './calendar';
import { addStock } from './inventory';
import { balance } from './ledger';
import { parseSku, wholesale, sku, orderableSets } from './market';
import { Rng } from './rng';
import type { GameState, Order, OrderLine } from './types';

export function lineCost(s: string, qty: number, day: number): number {
  const info = parseSku(s);
  if (!info) return 0;
  return wholesale(info.cat, info.set, day) * qty;
}

export function orderCost(lines: OrderLine[], day: number): number {
  return lines.reduce((t, l) => t + lineCost(l.sku, l.qty, day), 0);
}

/** Cash not already promised to pending orders. */
export function freeCash(state: GameState, exceptOrderId?: number): number {
  let committed = 0;
  for (const o of state.shop.orders) if (o.status === 'pending' && o.id !== exceptOrderId) committed += orderCost(o.lines, o.arriveDay);
  return balance(state.ledger, 'cash') - committed;
}

/** Which day an order placed now would arrive. The very first order arrives right away. */
export function arrivalFor(state: GameState, s: string): number {
  const info = parseSku(s);
  const day = state.day;
  const firstOrder = day === 0 && state.phase === 'plan' && !state.shop.orders.some((o) => o.status === 'delivered');
  if (info && info.set !== null && info.set > newestSetOn(day)) return releaseDay(info.set);
  if (firstOrder) return 0;
  return nextDeliveryDay(day + 1);
}

/** Sets that can be ordered today: the current two, plus the next set as a pre-order in the 3 weeks before it lands. */
export function orderableSetsWithPreorder(day: number): { set: number; preorder: boolean }[] {
  const out = orderableSets(day).map((s) => ({ set: s, preorder: false }));
  const next = newestSetOn(day) + 1;
  const rd = releaseDay(next);
  if (rd - day <= 21 && rd > day) out.unshift({ set: next, preorder: true });
  return out;
}

export function canOrderSku(state: GameState, s: string): boolean {
  const info = parseSku(s);
  if (!info) return false;
  if (info.set === null) return true;
  return orderableSetsWithPreorder(state.day).some((o) => o.set === info.set);
}

export type OrderResult = { ok: boolean; reason?: string; order?: Order };

/** Set the quantity of one SKU in the pending order that arrives on the matching day. */
export function setOrderQty(state: GameState, s: string, qty: number): OrderResult {
  if (state.phase !== 'plan' && state.phase !== 'run') return { ok: false, reason: 'Orders can be changed during the day only.' };
  const info = parseSku(s);
  if (!info || !canOrderSku(state, s)) return { ok: false, reason: 'The distributor does not carry that.' };
  const lot = PRODUCTS[info.cat].orderLot;
  qty = Math.max(0, Math.min(MAX_ORDER_LINES_QTY, Math.round(qty / lot) * lot));
  const arrive = arrivalFor(state, s);
  let o = state.shop.orders.find((x) => x.status === 'pending' && x.arriveDay === arrive);
  if (!o) {
    if (qty === 0) return { ok: true };
    o = { id: state.shop.orderSeq++, placedDay: state.day, arriveDay: arrive, lines: [], status: 'pending', release: isReleaseDay(arrive) };
    state.shop.orders.push(o);
  }
  const prev = o.lines.find((l) => l.sku === s)?.qty ?? 0;
  const delta = lineCost(s, qty - prev, arrive);
  if (delta > 0 && delta > freeCash(state)) return { ok: false, reason: 'Not enough cash for that. Orders are paid when they arrive.' };
  o.lines = o.lines.filter((l) => l.sku !== s);
  if (qty > 0) o.lines.push({ sku: s, qty });
  if (o.lines.length === 0) state.shop.orders = state.shop.orders.filter((x) => x !== o);
  return { ok: true, order: o };
}

export function pendingQty(state: GameState, s: string): number {
  let q = 0;
  for (const o of state.shop.orders) if (o.status === 'pending') for (const l of o.lines) if (l.sku === s) q += l.qty;
  return q;
}

/** Supply lottery share for a release-day delivery: depends on realism, reputation and the town seed. */
export function supplyShare(state: GameState, set: number): number {
  const [lo, hi] = SUPPLY_RANGE[REALISM[state.realism].supply];
  if (lo >= 1) return 1;
  const r = Rng.from(state.town.seed, state.shopId, 'supply', set);
  const repW = state.shop.reputation / 100; // better reputation, bigger share
  const roll = r.next() * 0.6 + repW * 0.4;
  return Math.min(hi, lo + (hi - lo) * roll);
}

export interface Delivery { asked: OrderLine[]; got: OrderLine[]; paid: number; lottery: boolean }

/** Deliver every pending order due today. Returns what arrived and the cash paid. Posts the ledger entry. */
export function deliverDue(state: GameState, post: (k: string, m: string, lines: [any, number][], x?: any) => void): Delivery | null {
  const day = state.day;
  const due = state.shop.orders.filter((o) => o.status === 'pending' && o.arriveDay <= day);
  if (!due.length) return null;
  const asked: OrderLine[] = [];
  const got: OrderLine[] = [];
  let paid = 0;
  let lottery = false;
  for (const o of due) {
    for (const l of o.lines) {
      asked.push({ ...l });
      const info = parseSku(l.sku)!;
      let qty = l.qty;
      if (info.set !== null && isReleaseDay(day) && info.set === newestSetOn(day) && o.release) {
        const share = supplyShare(state, info.set);
        if (share < 1) {
          lottery = true;
          const lot = PRODUCTS[info.cat].orderLot;
          qty = Math.max(lot, Math.floor((qty * share) / lot) * lot);
          qty = Math.min(qty, l.qty);
        }
      }
      const unit = wholesale(info.cat, info.set, day);
      // If cash ran short since the order was placed, the distributor ships what you can pay for.
      const cash = balance(state.ledger, 'cash') - paid;
      if (unit * qty > cash) qty = Math.max(0, Math.floor(cash / unit));
      if (qty <= 0) continue;
      const cost = unit * qty;
      addStock(state.shop, l.sku, qty, cost);
      paid += cost;
      got.push({ sku: l.sku, qty });
    }
    o.status = 'delivered';
    o.received = got.filter((g) => o.lines.some((l) => l.sku === g.sku));
    o.paid = paid;
  }
  if (paid > 0) {
    const units = got.reduce((t, g) => t + g.qty, 0);
    post('order', `Wholesale delivery: ${units} items paid on arrival`, [['inventory', paid], ['cash', -paid]], { units, lines: got.length });
  }
  // keep the order list short
  state.shop.orders = state.shop.orders.filter((o) => o.status === 'pending' || o.arriveDay > day - 60);
  return { asked, got, paid, lottery };
}

/** "Same as last week": repeat the most recent delivered order as the next pending order. */
export function repeatLastOrder(state: GameState): OrderResult {
  const last = [...state.shop.orders].reverse().find((o) => o.status === 'delivered' && !o.release);
  if (!last) return { ok: false, reason: 'No earlier order to repeat yet.' };
  let res: OrderResult = { ok: true };
  for (const l of last.lines) {
    const info = parseSku(l.sku);
    if (!info) continue;
    // swap old sets for the current set
    const target = info.set === null ? l.sku : sku(info.cat, Math.min(info.set + (newestSetOn(state.day) - newestSetOn(last.placedDay)), newestSetOn(state.day)));
    if (!canOrderSku(state, target)) continue;
    const r = setOrderQty(state, target, l.qty);
    if (!r.ok) res = r;
  }
  return res;
}

export function weekdayOf(day: number): number { return weekday(day); }

/** Top every par item back up to its par level on the next delivery. Returns what was added. */
export function orderToPar(state: GameState): OrderLine[] {
  const shop = state.shop;
  const newest = newestSetOn(state.day);
  const added: OrderLine[] = [];
  for (const [k, par] of Object.entries(shop.par)) {
    if (!(k in PRODUCTS) || par <= 0) continue;
    const cat = k as keyof typeof PRODUCTS;
    const s = cat === 'pack' || cat === 'box' || cat === 'starter' ? sku(cat, newest) : cat;
    const have = (shop.stock[s]?.shelf ?? 0) + (shop.stock[s]?.back ?? 0) + pendingQty(state, s);
    const need = par - have;
    if (need <= 0) continue;
    const lot = PRODUCTS[cat].orderLot;
    const arrive = arrivalFor(state, s);
    const cur = shop.orders.find((o) => o.status === 'pending' && o.arriveDay === arrive)?.lines.find((l) => l.sku === s)?.qty ?? 0;
    const r = setOrderQty(state, s, cur + Math.ceil(need / lot) * lot);
    if (r.ok) added.push({ sku: s, qty: Math.ceil(need / lot) * lot });
  }
  return added;
}
