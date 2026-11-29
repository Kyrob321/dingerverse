// Stock with average cost. The ledger's inventory account always equals the sum of costs here.
import type { ShopState, StockItem, SingleItem } from './types';

export function units(it: StockItem | undefined): number {
  return it ? it.shelf + it.back : 0;
}

export function getItem(shop: ShopState, sku: string): StockItem {
  let it = shop.stock[sku];
  if (!it) { it = { shelf: 0, back: 0, cost: 0 }; shop.stock[sku] = it; }
  return it;
}

/** Add units to the back room at a total cost. */
export function addStock(shop: ShopState, sku: string, qty: number, totalCost: number): void {
  const it = getItem(shop, sku);
  it.back += qty;
  it.cost += totalCost;
}

/** Remove units, taking from shelf first (or back first), returning the cost removed. */
export function removeStock(shop: ShopState, sku: string, qty: number, from: 'shelf' | 'back' | 'any' = 'any'): number {
  const it = shop.stock[sku];
  if (!it || qty <= 0) return 0;
  const total = it.shelf + it.back;
  const take = Math.min(qty, total);
  if (take <= 0) return 0;
  const cost = take === total ? it.cost : Math.round((it.cost * take) / total);
  let left = take;
  if (from === 'back') {
    const b = Math.min(it.back, left); it.back -= b; left -= b;
    it.shelf -= left;
  } else {
    const s = Math.min(it.shelf, left); it.shelf -= s; left -= s;
    it.back -= left;
  }
  it.cost -= cost;
  if (it.shelf + it.back === 0) { it.cost = 0; }
  return cost;
}

export function restockShelf(shop: ShopState, sku: string, cap: number): number {
  const it = shop.stock[sku];
  if (!it) return 0;
  const move = Math.max(0, Math.min(it.back, cap - it.shelf));
  it.shelf += move;
  it.back -= move;
  return move;
}

export function addSingle(map: Record<string, SingleItem>, id: string, q: number, c: number): void {
  const it = map[id] ?? (map[id] = { q: 0, c: 0 });
  it.q += q;
  it.c += c;
}

export function removeSingle(map: Record<string, SingleItem>, id: string, q: number): number {
  const it = map[id];
  if (!it || it.q <= 0) return 0;
  const take = Math.min(q, it.q);
  const cost = take === it.q ? it.c : Math.round((it.c * take) / it.q);
  it.q -= take;
  it.c -= cost;
  if (it.q === 0) delete map[id];
  return cost;
}

export function removeBulk(bulk: SingleItem, q: number): number {
  const take = Math.min(q, bulk.q);
  if (take <= 0) return 0;
  const cost = take === bulk.q ? bulk.c : Math.round((bulk.c * take) / bulk.q);
  bulk.q -= take;
  bulk.c -= cost;
  return cost;
}

export function inventoryCost(shop: ShopState): number {
  let s = shop.bulk.c;
  for (const k in shop.stock) s += shop.stock[k].cost;
  for (const k in shop.singles) s += shop.singles[k].c;
  return s;
}

export function singlesCount(shop: ShopState): number {
  let n = 0;
  for (const k in shop.singles) n += shop.singles[k].q;
  return n;
}
