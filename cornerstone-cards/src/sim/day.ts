// One shop day: plan -> run (steppable) -> close. Pure simulation, deterministic from the seed and the inputs.
import {
  BASE_TRAFFIC, SEASON, CUSTOMERS, CUSTOMER_TYPES, CustomerType, OPEN_MINUTE, CLOSE_MINUTE, PRODUCTS, PriceCategory,
  RELEASE_DAY_BOOST, RELEASE_WEEK_BOOST, REP_TRAFFIC_MIN, REP_TRAFFIC_MAX, TOWN_SIZE_FACTOR, AFTER_SCHOOL_BONUS,
  REALISM, PRICE_TOLERANCE, BELOW_MARKET_BONUS, SET_DEMAND_SHARE, FLIPPER_BARGAIN_PCT, SERVE_MINUTES_BASE,
  SERVE_MINUTES_PER_ITEM, OWNER_JUGGLING_SLOWDOWN, RESTOCK_INTERVAL_MIN, BROWSE_MINUTES, GAME_NIGHT_START, GAME_NIGHT_END,
  SEATS_PER_TABLE, GAME_NIGHT_BASE_INTEREST, TOURNAMENT_START, TOURNAMENT_END, TOURNAMENT_BASE_INTEREST,
  TOURNAMENT_PACKS_PER_PLAYER, FOLDING_TABLE_RENTAL, PLAYERS_PER_RUNNER, DEMO_START, DEMO_END, DEMO_NEW_PLAYER_CHANCE,
  DEMO_VISITORS_PER_HOUR, NEW_PLAYER_TRAFFIC, BOX_OPEN_MINUTES, PACKS_PER_BOX, PACK_SLOTS, MYTHIC_IN_RARE_SLOT_BPS,
  UTILITIES_PER_CUSTOMER, MANUAL_RESTOCK_MINUTES, REP_SAT_TARGET, REP_SAT_SPEED, REP_REVERSION, START_REPUTATION, Rarity, SINGLES_DEMAND_SCALE, SINGLES_SUBSTITUTE_CHANCE, DAYS_PER_MONTH, LATE_CLOSE_MINUTE,
  BUYLIST_SELLERS_PER_WEEK, GRADE_MULT, AUTO_ORDER_WEEKDAY, CARD_PAYMENT_SHARE,
} from '../data/config';
import { getSet, cardById, CardDef } from '../data/cards';
import {
  monthIndex, monthOfYear, weekday, isSchoolDay, isReleaseDay, isReleaseWeek, newestSetOn, isGameNight,
  isTournamentDay, dayOfMonth, clockLabel, isMonthEnd,
} from './calendar';
import { Rng } from './rng';
import { post as ledgerPost, balance, Acct } from './ledger';
import { applyBps } from './money';
import { addStock, getItem, removeStock, restockShelf, units, addSingle, removeSingle, removeBulk, singlesCount } from './inventory';
import { parseSku, sealedMarket, sku as mkSku, singleMarket, singlePrice, isDeadSealed, singleMarketById, setPopularity, townDemand } from './market';
import { choiceProbs, computeMetrics, effectivePrice, priceIndex, selectionScore, ShopView } from './metrics';
import { layoutAppeal } from './layout';
import { deliverDue, orderToPar } from './orders';
import { onDuty, ownerEventBusy, runnerAvailable, staffDayCost, workersOn } from './staff';
import type { CustomerRun, DayRun, DayStats, EventResult, GameState, ShopState } from './types';
import { closeMonth } from './month';
import { makeRegulars } from './state';

export function emptyStats(): DayStats {
  return {
    potential: 0, visitors: 0, buyers: 0, items: 0, revenue: {}, cogs: {}, salesTax: 0, unitsBySku: {}, stockouts: {},
    priceWalks: 0, abandons: 0, waitTotal: 0, waitMax: 0, served: 0, happy: 0, ok: 0, annoyed: 0,
    boxesOpened: 0, singlesAdded: 0, wages: 0, payrollTax: 0, thanks: [], restocks: 0,
  };
}

function P(state: GameState) {
  return (k: string, m: string, lines: [Acct, number][], x?: Record<string, number | string>) => ledgerPost(state.ledger, state.day, k, m, lines, x);
}

export function repMult(rep: number): number {
  return REP_TRAFFIC_MIN + (REP_TRAFFIC_MAX - REP_TRAFFIC_MIN) * Math.max(0, Math.min(100, rep)) / 100;
}

/** Expected walk-ins for my shop's slice of town, before shop choice. */
export function expectedTraffic(state: GameState, day: number): number {
  const wd = weekday(day);
  let t = BASE_TRAFFIC[wd] * SEASON[monthOfYear(monthIndex(day))];
  if (isReleaseDay(day)) t *= RELEASE_DAY_BOOST;
  else if (isReleaseWeek(day)) t *= RELEASE_WEEK_BOOST;
  t *= repMult(state.shop.reputation);
  t *= townDemand(state.town.seed, state.realism);
  if (isReleaseWeek(day)) t *= Math.sqrt(setPopularity(state.town.seed, newestSetOn(day), state.realism));
  // The whole town's shoppers; each one then picks a shop (or none) in `arrive`.
  const n = Math.max(1, state.town.shops);
  t *= TOWN_SIZE_FACTOR[Math.min(3, n)];
  return t;
}

function arrivalMinute(r: Rng, day: number): number {
  const wd = weekday(day);
  const w = wd >= 5 ? [0.5, 0.8, 1.1, 1.3, 1.4, 1.3, 1.2, 1.1, 1.0, 0.8, 0.6, 0.4] : [0.3, 0.45, 0.6, 0.8, 1.1, 0.9, 0.8, 1.1, 1.3, 1.2, 0.9, 0.6];
  const hours = w.map((_, i) => i);
  const h = r.weighted(hours, w);
  return OPEN_MINUTE + h * 60 + r.int(0, 59);
}

const viewCache = new WeakMap<DayRun, { t: number; v: ShopView[] }>();
const attachCache = new WeakMap<object, { key: string; v: number }>();
function attachBoost(state: GameState): number {
  const key = JSON.stringify(state.shop.layout);
  const hit = attachCache.get(state.shop);
  if (hit && hit.key === key) return hit.v;
  const v = layoutAppeal(state.shop.layout).attachBoost;
  attachCache.set(state.shop, { key, v });
  return v;
}

function viewsFor(state: GameState): ShopView[] {
  const run = state.run!;
  const hit = viewCache.get(run);
  // recompute every 15 game minutes so live price changes show up quickly
  if (hit && run.minute - hit.t < 15 && run.minute >= hit.t) return hit.v;
  const v = viewsForNow(state);
  viewCache.set(run, { t: run.minute, v });
  return v;
}

function viewsForNow(state: GameState): ShopView[] {
  const shop = state.shop;
  const m = state.lastMetrics;
  const mine: ShopView = { id: shop.id, priceIndex: priceIndex(shop, state.day), selection: selectionScore(shop, state.day), appeal: m.appeal, service: m.service, reputation: shop.reputation };
  return [mine, ...state.rivals.filter((r) => r.shopId !== shop.id).map((r) => ({ id: r.shopId, priceIndex: r.priceIndex, selection: r.selection, appeal: r.appeal, service: r.service, reputation: r.reputation }))];
}

// ---------- Start of day ----------

export function canStartDay(state: GameState): boolean {
  return state.phase === 'plan' && !state.bankrupt && state.day < state.months * DAYS_PER_MONTH;
}

/** Saves a rewind point, pays rent on the 1st, receives deliveries, restocks shelves and schedules today's customers. */
export function startDay(state: GameState): DayRun {
  if (!canStartDay(state)) throw new Error('Cannot start the day now');
  const { rewindPoint: _rp, ...rest } = state;
  state.rewindPoint = JSON.stringify({ ...rest, rewindPoint: null });
  const day = state.day;
  const shop = state.shop;
  const cfg = REALISM[state.realism];
  const post = P(state);
  const stats = emptyStats();
  if (dayOfMonth(day) === 0) {
    post('rent', `Rent for ${monthName(day)}`, [['exp:rent', cfg.rent], ['cash', -cfg.rent]]);
  }
  const del = deliverDue(state, post);
  if (shop.autoOrder && weekday(day) === AUTO_ORDER_WEEKDAY && day > 0) { const added = orderToPar(state); if (added.length) stats.autoOrdered = added; }
  if (del) stats.delivered = del;
  morningRestock(shop);
  state.lastMetrics = computeMetrics(state);

  const r = Rng.from(state.town.seed, state.shopId, 'day', day);
  const vol = cfg.volatility;
  const demandMult = Math.exp(r.normal() * vol * 0.6) * (1 + 0.15 * Math.sin((monthIndex(day) + 1) * 1.7 + state.town.seed.length));
  const run: DayRun = {
    day, minute: OPEN_MINUTE, end: CLOSE_MINUTE, rng: r.state, queue: [], customers: [], pending: [], tillFree: [OPEN_MINUTE, OPEN_MINUTE, OPEN_MINUTE, OPEN_MINUTE],
    stats, ticker: [], boxesLeft: 0, boxMinutesDone: 0, done: false, demandMult, nextCid: 1,
  };
  // walk-ins
  let mean = expectedTraffic(state, day) * demandMult;
  mean += shop.wonPlayers * NEW_PLAYER_TRAFFIC;
  const n = r.poisson(mean);
  const types = CUSTOMER_TYPES;
  const weights = types.map((t) => CUSTOMERS[t].weight);
  for (let i = 0; i < n; i++) run.pending.push({ t: arrivalMinute(r, day), type: r.weighted(types, weights) });
  if (isSchoolDay(day)) {
    const extra = r.poisson(AFTER_SCHOOL_BONUS * demandMult * repMult(shop.reputation));
    for (let i = 0; i < extra; i++) run.pending.push({ t: 15 * 60 + r.int(0, 179), type: r.chance(0.6) ? 'kid' : 'grinder' });
  }
  // named regulars swap in for some walk-ins
  for (const reg of shop.regulars) {
    const p = 0.1 * (1 + reg.mood * 0.12) * (reg.won ? 1.2 : 1);
    if (r.chance(Math.max(0.01, p))) run.pending.push({ t: arrivalMinute(r, day), type: reg.type, reg: reg.id });
  }
  stats.potential = run.pending.length;
  for (let i = 0; i < run.pending.length; i++) pushEvent(run, run.pending[i].t, 'arrive', i);
  // floor restock ticks
  for (let t = OPEN_MINUTE + RESTOCK_INTERVAL_MIN; t < CLOSE_MINUTE; t += RESTOCK_INTERVAL_MIN) pushEvent(run, t, 'restock');
  // events
  if (isGameNight(day) && shop.plan.gameNight.on) { pushEvent(run, GAME_NIGHT_START, 'gn'); run.end = Math.max(run.end, GAME_NIGHT_END); tick(run, GAME_NIGHT_START - 10, 'Game night starts in 10 minutes'); }
  if (isReleaseDay(day)) { const pop = setPopularity(state.town.seed, newestSetOn(day), state.realism); tick(run, OPEN_MINUTE + 30, pop > 1.15 ? 'The new set is a hit! People are buying more than usual.' : pop < 0.87 ? 'The new set is a bit of a flop. Fewer people want it.' : 'The new set is selling about as expected.'); }
  if (isTournamentDay(day) && shop.plan.tournament.on) { pushEvent(run, TOURNAMENT_START, 'tour'); tick(run, TOURNAMENT_START - 15, 'Release tournament check-in is open'); }
  if (shop.plan.demo && workersOnWindow(shop, day, 'demo', DEMO_START, DEMO_END)) {
    const v = r.poisson(DEMO_VISITORS_PER_HOUR * 3 * repMult(shop.reputation));
    for (let i = 0; i < v; i++) { const idx = run.pending.length; run.pending.push({ t: DEMO_START + r.int(0, 170), type: r.chance(0.6) ? 'kid' : 'casual', event: 'demo' }); pushEvent(run, run.pending[idx].t, 'arrive', idx); }
    stats.demo = { visitors: 0, won: 0, staffCost: 0 };
    tick(run, DEMO_START, 'The learn-to-play table is open');
  }
  // box opening
  const boxesWanted = Math.max(0, Math.min(shop.plan.openBoxes, boxesInStock(shop)));
  if (boxesWanted > 0) {
    run.boxesLeft = boxesWanted;
    for (let t = OPEN_MINUTE + 30; t < run.end; t += 30) pushEvent(run, t, 'box');
  }
  // buylist sellers
  if (shop.buylist.on) {
    const sellers = r.poisson((BUYLIST_SELLERS_PER_WEEK / 7) * repMult(shop.reputation) * (weekday(day) >= 5 ? 1.6 : 0.8));
    for (let i = 0; i < sellers; i++) { const idx = run.pending.length; run.pending.push({ t: arrivalMinute(r, day), type: r.chance(0.35) ? 'flipper' : 'collector', event: 'sell' }); pushEvent(run, run.pending[idx].t, 'arrive', idx); }
  }
  pushEvent(run, run.end, 'end');
  run.rng = r.state;
  state.run = run;
  state.phase = 'run';
  return run;
}

function monthName(day: number): string {
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return names[monthOfYear(monthIndex(day)) - 1];
}

function workersOnWindow(shop: ShopState, day: number, job: 'demo' | 'boxes', from: number, to: number): boolean {
  for (let t = from; t < to; t += 30) if (workersOn(shop, day, t, job) > 0) return true;
  return false;
}

export function boxesInStock(shop: ShopState): number {
  let n = 0;
  for (const k in shop.stock) if (k.startsWith('box:')) n += units(shop.stock[k]);
  return n;
}

function pushEvent(run: DayRun, t: number, k: string, c?: number): void {
  const ev = { t, k, c };
  // binary insert keeps the queue sorted by time, stable for equal times
  let lo = 0, hi = run.queue.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (run.queue[mid].t <= t) lo = mid + 1; else hi = mid; }
  run.queue.splice(lo, 0, ev);
}

function tick(run: DayRun, t: number, text: string): void {
  run.ticker.push({ t, text });
}

export function morningRestock(shop: ShopState): number {
  let moved = 0;
  for (const k in shop.stock) {
    const info = parseSku(k);
    if (!info) continue;
    moved += restockShelf(shop, k, PRODUCTS[info.cat].shelfCap);
  }
  return moved;
}

// ---------- Stepping ----------

/** Advance the live day to `toMinute`. Safe to call many times with small steps. */
export function stepDay(state: GameState, toMinute: number): void {
  const run = state.run;
  if (!run || run.done) return;
  const r = new Rng(run.rng);
  while (run.queue.length && run.queue[0].t <= toMinute) {
    const ev = run.queue.shift()!;
    run.minute = Math.max(run.minute, ev.t);
    handle(state, run, ev, r);
    if (run.done) break;
  }
  if (!run.done) run.minute = Math.max(run.minute, Math.min(toMinute, run.end));
  run.rng = r.state;
}

function handle(state: GameState, run: DayRun, ev: { t: number; k: string; c?: number }, r: Rng): void {
  switch (ev.k) {
    case 'arrive': return arrive(state, run, ev.c!, r);
    case 'pick': return pick(state, run, ev.c!, r);
    case 'served': return served(state, run, ev.c!, r);
    case 'leave': { const c = run.customers[ev.c!]; if (c) c.state = 'gone'; return; }
    case 'restock': return floorRestock(state, run);
    case 'gn': return runGameNight(state, run, r);
    case 'tour': return runTournament(state, run, r);
    case 'box': return boxTick(state, run, r);
    case 'end': {
      // doors close, but everyone already in line still gets served
      const busy = run.queue.filter((e) => e.k === 'pick' || e.k === 'served');
      if (busy.length) { pushEvent(run, Math.max(...busy.map((e) => e.t)) + 1, 'end'); return; }
      run.done = true; run.minute = Math.max(run.minute, run.end); return;
    }
  }
}

function arrive(state: GameState, run: DayRun, idx: number, r: Rng): void {
  const p = run.pending[idx];
  if (!p) return;
  const shop = state.shop;
  if (!p.event) {
    // shop choice: my shop, a rival, or nowhere
    const views = viewsFor(state);
    const reg = p.reg ? shop.regulars.find((x) => x.id === p.reg) : undefined;
    const probs = choiceProbs(p.type, views, REALISM[state.realism].onlinePull);
    if (reg) { // regulars are loyal unless unhappy
      probs[0] *= 1.8 + reg.mood * 0.15;
    }
    const choice = r.weighted(probs.map((_, i) => i), probs);
    if (choice !== 0) return;
  }
  const cfg = CUSTOMERS[p.type];
  const c: CustomerRun = {
    id: run.nextCid++, type: p.type, reg: p.reg, arrive: p.t, pickAt: p.t + r.int(BROWSE_MINUTES[0], BROWSE_MINUTES[1]),
    stops: [], basket: [], wantedMissing: 0, priceWalk: 0, state: 'browse', mood: 'happy', budget: r.int(cfg.budget[0], cfg.budget[1]), event: p.event,
  };
  run.stats.visitors++;
  if (p.event === 'demo') { c.stops = ['demo']; c.pickAt = p.t + 25; }
  if (p.event === 'sell') { c.stops = ['till']; c.pickAt = p.t + 3; }
  const ci = run.customers.push(c) - 1;
  pushEvent(run, c.pickAt, 'pick', ci);
}

function fixtureFor(cat: string): string {
  switch (cat) {
    case 'pack': case 'box': case 'starter': return 'sealed';
    case 'sleeves': case 'deckbox': return 'accessories';
    case 'drink': case 'snack': return 'snacks';
    case 'single': case 'bulk': return 'singles';
    case 'clear': return 'clearance';
    default: return 'sealed';
  }
}

function tolerance(r: Rng, sens: number): number {
  return Math.max(-0.05, (PRICE_TOLERANCE * (1 + 0.6 * r.normal())) / sens);
}

/** Try to take `qty` of a sku off the shelf (or have floor staff fetch from the back). Returns qty taken. */
function takeFromShelf(state: GameState, run: DayRun, s: string, qty: number): { got: number; cost: number } {
  const shop = state.shop;
  const it = shop.stock[s];
  if (!it) return { got: 0, cost: 0 };
  if (it.shelf < qty && it.back > 0 && workersOn(shop, state.day, run.minute, 'floor') > 0) {
    const info = parseSku(s)!;
    restockShelf(shop, s, PRODUCTS[info.cat].shelfCap);
  }
  const got = Math.min(qty, it.shelf);
  if (got <= 0) return { got: 0, cost: 0 };
  const cost = removeStock(shop, s, got, 'shelf');
  return { got, cost };
}

function setChoice(r: Rng, day: number, shop: ShopState): number {
  const newest = newestSetOn(day);
  const sets: number[] = [];
  const w: number[] = [];
  for (let a = 0; a < SET_DEMAND_SHARE.length; a++) {
    const s = newest - a;
    if (s < 0) break;
    sets.push(s);
    const off = shop.prices.clearancePct[String(s)] ?? 0;
    w.push(SET_DEMAND_SHARE[a] * (1 + off / 25));
  }
  return r.weighted(sets, w);
}

function pick(state: GameState, run: DayRun, ci: number, r: Rng): void {
  const c = run.customers[ci];
  const shop = state.shop;
  const day = state.day;
  const cfg = CUSTOMERS[c.type];
  const stats = run.stats;
  let budget = c.budget;
  let wanted = 0;
  const stops = new Set<string>(c.stops);
  const releaseLimit = isReleaseWeek(day) ? shop.plan.releaseLimit : 0;
  let releaseUnits = 0;
  const attach = attachBoost(state);

  if (c.event === 'demo') {
    if (stats.demo) {
      stats.demo.visitors++;
      if (r.chance(DEMO_NEW_PLAYER_CHANCE)) {
        stats.demo.won++;
        shop.wonPlayers += 1;
        if (shop.regulars.length < 30) {
          const reg = makeRegulars(state.town.seed, shop.id + day + ci, 1, day, r)[0];
          reg.type = c.type === 'kid' ? 'kid' : 'grinder';
          reg.won = true;
          shop.regulars.push(reg);
          tick(run, run.minute, `${reg.name} loved the demo and wants to come back`);
        }
      }
    }
    // some demo visitors buy a starter deck
    if (r.chance(0.3)) tryBuySealed(state, run, c, 'starter', newestSetOn(day), 1, r, cfg.priceSens);
    finishPick(state, run, ci, r);
    return;
  }
  if (c.event === 'sell') {
    sellToShop(state, run, c, r);
    finishPick(state, run, ci, r);
    return;
  }

  const add = (s: string, qty: number, price: number, cost: number) => {
    c.basket.push({ sku: s, qty, price, cost });
    budget -= price * qty;
  };

  for (const [k, p0] of Object.entries(cfg.wants) as [string, number][]) {
    let p = p0;
    if (k === 'drink' || k === 'snack') p *= 1 + attach;
    if (k === 'sleeves' || k === 'deckbox') p *= 1 + attach * 0.5;
    if (k === 'box' && isReleaseWeek(day)) p *= 2;
    if (k === 'pack' || k === 'box' || k === 'starter') p *= setPopularity(state.town.seed, newestSetOn(day), state.realism);
    if (!r.chance(Math.min(0.98, p))) continue;
    if (k === 'single') {
      if (c.type === 'flipper') { flip(state, run, c, r, budget, (s, q, pr, co) => add(s, q, pr, co)); stops.add('singles'); continue; }
      const nWant = c.type === 'collector' ? r.int(1, 3) : r.int(1, 2);
      for (let i = 0; i < nWant; i++) {
        wanted++;
        stops.add('singles');
        const res = wantSingle(state, c, r, budget);
        if (res === 'missing') { c.wantedMissing += 0.5; stats.stockouts['singles'] = (stats.stockouts['singles'] ?? 0) + 1; }
        else if (res === 'price') { c.priceWalk++; stats.priceWalks++; }
        else if (res) add(res.id, 1, res.price, res.cost);
      }
      continue;
    }
    if (k === 'bulk') {
      if (shop.bulk.q > 0 && shop.prices.bulk <= 15 + r.int(0, 10)) {
        const q = Math.min(shop.bulk.q, r.int(10, 40), Math.floor(budget / Math.max(1, shop.prices.bulk)));
        if (q > 0) { const cost = removeBulk(shop.bulk, q); add('bulk', q, shop.prices.bulk, cost); stops.add('singles'); }
      }
      continue;
    }
    const cat = k as PriceCategory;
    stops.add(fixtureFor(cat));
    wanted++;
    if (cat === 'pack' || cat === 'box' || cat === 'starter') {
      let set = cat === 'pack' ? setChoice(r, day, shop) : newestSetOn(day);
      if (cat === 'box' && r.chance(0.2)) set = Math.max(0, set - 1);
      if ((shop.prices.clearancePct[String(set)] ?? 0) > 0) stops.add('clearance');
      let qty = 1;
      if (cat === 'pack') qty = c.type === 'collector' ? r.int(2, 8) : c.type === 'grinder' ? r.int(1, 4) : r.int(1, 3);
      if (releaseLimit > 0) qty = Math.min(qty, Math.max(0, releaseLimit - releaseUnits));
      if (qty <= 0) { c.wantedMissing += 0.5; continue; }
      const got = tryBuySealed(state, run, c, cat, set, qty, r, cfg.priceSens, budget, (s, q, pr, co) => add(s, q, pr, co));
      if (got === 0 && set !== newestSetOn(day) && r.chance(0.5)) {
        const g2 = tryBuySealed(state, run, c, cat, newestSetOn(day), qty, r, cfg.priceSens, budget, (s, q, pr, co) => add(s, q, pr, co));
        releaseUnits += g2;
      } else releaseUnits += got;
      continue;
    }
    tryBuySealed(state, run, c, cat, null, 1, r, cfg.priceSens, budget, (s, q, pr, co) => add(s, q, pr, co));
  }
  // clearance bin browsers
  for (const setStr of Object.keys(shop.prices.clearancePct)) {
    const off = shop.prices.clearancePct[setStr];
    if (off <= 0) continue;
    if (!r.chance(Math.min(0.5, off / 100))) continue;
    const set = Number(setStr);
    const g = tryBuySealed(state, run, c, 'pack', set, r.int(1, 3), r, cfg.priceSens, budget, (s, q, pr, co) => add(s, q, pr, co), true);
    if (g > 0) stops.add('clearance');
  }
  c.stops = [...stops];
  if (wanted > 0 && c.basket.length === 0) c.mood = 'annoyed';
  else if (c.wantedMissing > 0 || c.priceWalk > 0) c.mood = 'ok';
  finishPick(state, run, ci, r);
}

/** Returns units bought. */
function tryBuySealed(
  state: GameState, run: DayRun, c: CustomerRun, cat: PriceCategory, set: number | null, qty: number, r: Rng, sens: number,
  budget = c.budget, add?: (s: string, q: number, price: number, cost: number) => void, quiet = false,
): number {
  const shop = state.shop;
  const day = state.day;
  const s = mkSku(cat, set ?? undefined);
  if (set !== null && isDeadSealed(set, day)) return 0;
  const price = effectivePrice(shop, cat, set, day);
  const market = sealedMarket(cat, set, day);
  if (market <= 0) return 0;
  const tol = tolerance(r, sens);
  if (price > market * (1 + tol)) {
    if (!quiet) { c.priceWalk++; run.stats.priceWalks++; }
    return 0;
  }
  if (price < market) {
    const extra = (1 - price / market) * BELOW_MARKET_BONUS * qty * 2;
    qty += Math.floor(extra + r.next());
  }
  qty = Math.min(qty, Math.floor(budget / price));
  if (qty <= 0) return 0;
  const { got, cost } = takeFromShelf(state, run, s, qty);
  if (got < qty && !quiet) {
    c.wantedMissing += got === 0 ? 1 : 0.5;
    run.stats.stockouts[s] = (run.stats.stockouts[s] ?? 0) + 1;
  }
  if (got > 0) {
    if (add) add(s, got, price, cost);
    else c.basket.push({ sku: s, qty: got, price, cost });
  }
  return got;
}

function pickWantedCard(state: GameState, r: Rng, collector: boolean): CardDef {
  const newest = newestSetOn(state.day);
  const sets: number[] = [];
  const sw = [0.5, 0.3, 0.15, 0.05];
  const w: number[] = [];
  for (let a = 0; a < sw.length && newest - a >= 0; a++) { sets.push(newest - a); w.push(sw[a]); }
  const set = getSet(state.town.seed, r.weighted(sets, w));
  const rar: Rarity = r.weighted(['U', 'R', 'M'] as Rarity[], collector ? [0.15, 0.5, 0.35] : [0.4, 0.45, 0.15]);
  const pool = set.cards.filter((x) => x.rarity === rar);
  return r.weighted(pool, pool.map((x) => x.power * x.power));
}

function wantSingle(state: GameState, c: CustomerRun, r: Rng, budget: number): 'missing' | 'price' | null | { id: string; price: number; cost: number } {
  const shop = state.shop;
  // Grinders and collectors look for a few specific cards. More stock in the case, more chances they find one.
  const tries = Math.max(1, Math.round(SINGLES_DEMAND_SCALE * (1 + Math.min(2, singlesCount(shop) / 300))));
  let card: CardDef | null = null;
  for (let i = 0; i < tries; i++) {
    const cand = pickWantedCard(state, r, c.type === 'collector');
    if (shop.singles[cand.id]?.q) { card = cand; break; }
    if (!card) card = cand;
  }
  if (card && !shop.singles[card.id]?.q && r.chance(SINGLES_SUBSTITUTE_CHANCE)) {
    // not the card they came for, but something else in the case catches their eye
    const want = card;
    const alt = Object.keys(shop.singles).map((id) => cardById(state.town.seed, id)).filter((x): x is CardDef => !!x && x.rarity === want.rarity && x.set >= want.set - 1);
    if (alt.length) card = r.weighted(alt, alt.map((x) => x.power));
  }
  if (!card || !shop.singles[card.id]?.q) return 'missing';
  const market = singleMarket(state.town.seed, card, state.day, state.realism);
  const pct = shop.prices.singlesPct[card.rarity as 'U' | 'R' | 'M'] ?? 100;
  const price = singlePrice(market, pct);
  const tol = tolerance(r, CUSTOMERS[c.type].priceSens);
  if (price > market * (1 + tol)) return 'price';
  if (price > budget) return null;
  const cost = removeSingle(shop.singles, card.id, 1);
  return { id: `single:${card.id}`, price, cost };
}

function flip(state: GameState, run: DayRun, c: CustomerRun, r: Rng, budget: number, add: (s: string, q: number, p: number, co: number) => void): void {
  const shop = state.shop;
  let bought = 0;
  const ids = Object.keys(shop.singles);
  // a flipper scans the whole case for underpriced cards
  for (const id of ids) {
    if (bought >= 12) break;
    const card = cardById(state.town.seed, id);
    if (!card || card.rarity === 'C') continue;
    const market = singleMarket(state.town.seed, card, state.day, state.realism);
    const price = singlePrice(market, shop.prices.singlesPct[card.rarity as 'U' | 'R' | 'M']);
    if (price * 100 <= market * FLIPPER_BARGAIN_PCT && price <= budget && market >= 100) {
      const q = Math.min(shop.singles[id].q, 4);
      const cost = removeSingle(shop.singles, id, q);
      add(`single:${id}`, q, price, cost);
      budget -= price * q;
      bought += q;
    }
  }
  if (bought > 0) tick(run, run.minute, `A flipper bought ${bought} underpriced singles`);
  else c.mood = 'ok';
}

function sellToShop(state: GameState, run: DayRun, c: CustomerRun, r: Rng): void {
  // a customer offers a small stack of singles. The shop pays cash or store credit at the buylist rates.
  const shop = state.shop;
  const n = r.int(3, 10);
  let cash = 0, credit = 0, cards = 0;
  const preferCredit = r.chance(0.55);
  for (let i = 0; i < n; i++) {
    const card = pickWantedCard(state, r, true);
    const grade = r.weighted(['mint', 'good', 'played'] as const, [0.5, 0.35, 0.15]);
    const market = Math.round(singleMarket(state.town.seed, card, state.day, state.realism) * GRADE_MULT[grade]);
    if (market < 50) continue;
    const pct = preferCredit ? shop.buylist.creditPct : shop.buylist.cashPct;
    const offer = Math.round((market * pct) / 100);
    // sellers walk if the offer is insulting; flippers sell to you if you overpay
    const fair = preferCredit ? 0.55 : 0.45;
    const accept = pct / 100 >= fair - 0.08 + r.next() * 0.12 || (c.type === 'flipper' && pct >= 65);
    if (!accept) continue;
    if (!preferCredit && offer > balance(state.ledger, 'cash') - cash) continue;
    addSingle(shop.singles, card.id, 1, offer);
    cards++;
    if (preferCredit) credit += offer; else cash += offer;
  }
  if (cards > 0) {
    const post = P(state);
    if (cash > 0) post('buylist', `Bought ${cards} singles over the counter for cash`, [['inventory', cash], ['cash', -cash]], { cards });
    if (credit > 0) post('buylist', `Bought singles for store credit`, [['inventory', credit], ['storeCredit', -credit]], { cards });
    const b = run.stats.buylist ?? (run.stats.buylist = { cards: 0, cashPaid: 0, creditGiven: 0 });
    b.cards += cards; b.cashPaid += cash; b.creditGiven += credit;
    tick(run, run.minute, `Bought ${cards} cards over the counter`);
    state.flags.buylistTrades = (state.flags.buylistTrades ?? 0) + 1;
  } else c.mood = 'ok';
}

function serveMinutes(state: GameState, run: DayRun, items: number): number {
  const servers = workersOn(state.shop, state.day, run.minute, 'till');
  let m = SERVE_MINUTES_BASE + SERVE_MINUTES_PER_ITEM * Math.min(items, 12);
  if (servers === 0) m *= OWNER_JUGGLING_SLOWDOWN;
  return m;
}

function finishPick(state: GameState, run: DayRun, ci: number, r: Rng): void {
  const c = run.customers[ci];
  const stats = run.stats;
  if (c.basket.length === 0 && c.event !== 'sell') {
    c.state = 'done';
    c.leaveAt = run.minute + 1;
    countMood(state, run, c);
    pushEvent(run, c.leaveAt + 2, 'leave', ci);
    return;
  }
  // join the line at the till
  c.state = 'queue';
  c.queueAt = run.minute;
  const servers = Math.max(1, workersOn(state.shop, state.day, run.minute, 'till'));
  const free = run.tillFree;
  let best = 0;
  for (let i = 1; i < servers; i++) if (free[i] < free[best]) best = i;
  const start = Math.max(run.minute, free[best]);
  const wait = start - run.minute;
  const items = c.basket.reduce((t, b) => t + (b.sku === 'bulk' ? 1 : b.qty), 0);
  const patience = CUSTOMERS[c.type].patience * (c.event === 'sell' ? 2 : 1);
  if (wait > patience) {
    // gives up and puts things back
    for (const b of c.basket) putBack(state, b);
    c.basket = [];
    c.state = 'done';
    c.mood = 'annoyed';
    c.note = 'line too long';
    c.leaveAt = run.minute + Math.min(wait, patience);
    stats.abandons++;
    stats.waitTotal += Math.min(wait, patience);
    countMood(state, run, c);
    pushEvent(run, c.leaveAt, 'leave', ci);
    if (stats.abandons === 3) tick(run, run.minute, 'The line is long. People are leaving.');
    return;
  }
  const dur = serveMinutes(state, run, items);
  free[best] = start + dur;
  c.servedAt = start + dur;
  stats.waitTotal += wait;
  stats.waitMax = Math.max(stats.waitMax, wait);
  if (wait > 6 && c.mood === 'happy') c.mood = 'ok';
  pushEvent(run, c.servedAt, 'served', ci);
}

function putBack(state: GameState, b: { sku: string; qty: number; cost?: number }): void {
  const shop = state.shop;
  const cost = b.cost ?? 0;
  if (b.sku === 'bulk') { shop.bulk.q += b.qty; shop.bulk.c += cost; return; }
  if (b.sku.startsWith('single:')) { addSingle(shop.singles, b.sku.slice(7), b.qty, cost); return; }
  const it = getItem(shop, b.sku);
  it.shelf += b.qty;
  it.cost += cost;
}

function revCatOf(s: string): 'sealed' | 'singles' | 'accessories' | 'snacks' {
  if (s === 'bulk' || s.startsWith('single:')) return 'singles';
  const info = parseSku(s);
  return (info ? PRODUCTS[info.cat].revenue : 'sealed') as 'sealed' | 'singles' | 'accessories' | 'snacks';
}

function served(state: GameState, run: DayRun, ci: number, r: Rng): void {
  const c = run.customers[ci];
  const stats = run.stats;
  c.state = 'done';
  c.leaveAt = run.minute + 1;
  if (c.basket.length) {
    stats.buyers++;
    let spend = 0;
    for (const b of c.basket) {
      const cat = revCatOf(b.sku);
      const amt = b.price * b.qty;
      spend += amt;
      stats.revenue[cat] = (stats.revenue[cat] ?? 0) + amt;
      stats.cogs[cat] = (stats.cogs[cat] ?? 0) + (b.cost ?? 0);
      const key = b.sku.startsWith('single:') ? 'singles' : b.sku;
      stats.unitsBySku[key] = (stats.unitsBySku[key] ?? 0) + b.qty;
      stats.items += b.sku === 'bulk' ? 1 : b.qty;
    }
    stats.salesTax += applyBps(spend, REALISM[state.realism].salesTaxBps);
    stats.served++;
  }
  countMood(state, run, c);
  pushEvent(run, c.leaveAt + 2, 'leave', ci);
}

function countMood(state: GameState, run: DayRun, c: CustomerRun): void {
  const stats = run.stats;
  if (c.mood === 'happy') stats.happy++; else if (c.mood === 'ok') stats.ok++; else stats.annoyed++;
  if (c.reg) {
    const reg = state.shop.regulars.find((x) => x.id === c.reg);
    if (reg) {
      reg.visits++;
      reg.lastVisit = state.day;
      reg.mood = Math.max(-5, Math.min(5, reg.mood + (c.mood === 'happy' ? 1 : c.mood === 'ok' ? 0 : -1.5)));
      if (reg.mood >= 4 && c.mood === 'happy' && state.day - reg.thanked >= 14) {
        reg.thanked = state.day;
        stats.thanks.push(reg.name);
        tick(run, run.minute, `${reg.name} says thanks. "Best shop in town!"`);
      }
    }
  }
}

function floorRestock(state: GameState, run: DayRun): void {
  const shop = state.shop;
  const floor = workersOn(shop, state.day, run.minute, 'floor');
  // With nobody on the floor, the owner tops up shelves every few hours between customers.
  const hour = Math.floor((run.minute - OPEN_MINUTE) / 60);
  if (floor > 0 || hour % 3 === 2) {
    const moved = morningRestock(shop);
    if (moved > 0) run.stats.restocks++;
  }
}

/** The player restocks shelves from the back room by hand during a live day. */
export function manualRestock(state: GameState): number {
  if (!state.run) return morningRestock(state.shop);
  const moved = morningRestock(state.shop);
  if (moved > 0) { state.run.stats.restocks++; tick(state.run, state.run.minute, `You restocked ${moved} items from the back`); }
  return moved;
}
export const MANUAL_RESTOCK_COST_MINUTES = MANUAL_RESTOCK_MINUTES;

// ---------- Events ----------

function findPrizePacks(shop: ShopState, n: number, day: number): { taken: number; cost: number } {
  let taken = 0, cost = 0;
  const newest = newestSetOn(day);
  for (let s = newest; s >= Math.max(0, newest - 2) && taken < n; s--) {
    const k = mkSku('pack', s);
    const have = units(shop.stock[k]);
    const q = Math.min(have, n - taken);
    if (q > 0) { cost += removeStock(shop, k, q, 'back'); taken += q; }
  }
  return { taken, cost };
}

function emptyEvent(fee: number, seats: number): EventResult {
  return { ran: false, players: 0, seats, fee, feeRevenue: 0, prizeCost: 0, packsOpenedCost: 0, runnerCost: 0, attachRevenue: 0, attachCost: 0, extraCost: 0, profit: 0, perHead: 0 };
}

function eventAttach(state: GameState, run: DayRun, players: number, r: Rng, res: EventResult): void {
  const attach = attachBoost(state);
  for (let i = 0; i < players; i++) {
    for (const cat of ['drink', 'snack'] as const) {
      if (!r.chance((cat === 'drink' ? 0.55 : 0.4) * (1 + attach))) continue;
      const s = cat;
      const price = state.shop.prices.cat[cat];
      if (price > PRODUCTS[cat].retail * 1.35) continue;
      const it = state.shop.stock[s];
      if (!it || units(it) <= 0) { run.stats.stockouts[s] = (run.stats.stockouts[s] ?? 0) + 1; continue; }
      const cost = removeStock(state.shop, s, 1);
      run.stats.revenue.snacks = (run.stats.revenue.snacks ?? 0) + price;
      run.stats.cogs.snacks = (run.stats.cogs.snacks ?? 0) + cost;
      run.stats.salesTax += applyBps(price, REALISM[state.realism].salesTaxBps);
      run.stats.unitsBySku[s] = (run.stats.unitsBySku[s] ?? 0) + 1;
      res.attachRevenue += price;
      res.attachCost += cost;
    }
  }
}

function spawnPlayers(run: DayRun, n: number, t: number, until: number, ev: 'gn' | 'tour'): void {
  for (let i = 0; i < n; i++) {
    const c: CustomerRun = { id: run.nextCid++, type: 'grinder', arrive: t - 10 + (i % 10), pickAt: until, stops: ['table'], basket: [], wantedMissing: 0, priceWalk: 0, state: 'browse', mood: 'happy', budget: 0, event: ev };
    const ci = run.customers.push(c) - 1;
    pushEvent(run, until, 'leave', ci);
    c.leaveAt = until;
  }
}

function runnerCostFor(state: GameState, runner: string, hours: number): number {
  if (runner === 'owner') return 0;
  const s = state.shop.staff.find((x) => x.id === runner);
  if (!s) return 0;
  const w = s.wage * hours;
  return w + applyBps(w, REALISM[state.realism].payrollTaxBps);
}

function runGameNight(state: GameState, run: DayRun, r: Rng): void {
  const shop = state.shop;
  const p = shop.plan.gameNight;
  const seats = shop.layout.filter((f) => f.kind === 'table').length * SEATS_PER_TABLE;
  const res = emptyEvent(p.fee, seats);
  run.stats.gameNight = res;
  if (!runnerAvailable(shop, state.day, p.runner, GAME_NIGHT_START, GAME_NIGHT_END)) { res.reason = 'Nobody was scheduled to run it'; tick(run, run.minute, 'Game night was cancelled: nobody to run it'); shop.reputation -= 1; return; }
  if (seats === 0) { res.reason = 'No game tables'; return; }
  const prizeRetail = p.prizePacks * PRODUCTS.pack.retail;
  const perceived = (400 + prizeRetail / 16) / Math.max(100, p.fee);
  const factor = Math.max(0.15, Math.min(1.45, 0.35 + 0.6 * perceived));
  const grinders = 1 + shop.regulars.filter((x) => x.type === 'grinder' && x.mood > -2).length * 0.04;
  const interest = GAME_NIGHT_BASE_INTEREST * repMult(shop.reputation) * factor * grinders * (0.85 + r.next() * 0.3) + shop.wonPlayers * 0.08;
  const players = Math.min(seats, Math.max(0, Math.round(interest)));
  res.ran = true;
  res.players = players;
  res.feeRevenue = players * p.fee;
  const prizes = findPrizePacks(shop, Math.min(p.prizePacks, Math.max(1, players)), state.day);
  res.prizeCost = prizes.cost;
  run.stats.revenue.events = (run.stats.revenue.events ?? 0) + res.feeRevenue;
  run.stats.cogs.events = (run.stats.cogs.events ?? 0) + prizes.cost;
  run.stats.salesTax += applyBps(res.feeRevenue, REALISM[state.realism].salesTaxBps);
  res.runnerCost = runnerCostFor(state, p.runner, 3);
  eventAttach(state, run, players, r, res);
  res.profit = res.feeRevenue - res.prizeCost - res.runnerCost + res.attachRevenue - res.attachCost;
  res.perHead = players ? Math.round(res.profit / players) : 0;
  spawnPlayers(run, players, GAME_NIGHT_START, GAME_NIGHT_END, 'gn');
  run.stats.visitors += players;
  run.stats.happy += players;
  if (prizes.taken < p.prizePacks && players > 0) { tick(run, run.minute, 'Not enough packs for the prizes. Players noticed.'); shop.reputation -= 0.5; }
  if (players >= 8) shop.reputation += 0.25;
  if (players >= seats) tick(run, run.minute, `Game night is full: ${players} players`);
  else tick(run, run.minute, `Game night: ${players} players`);
}

function runTournament(state: GameState, run: DayRun, r: Rng): void {
  const shop = state.shop;
  const p = shop.plan.tournament;
  const tables = shop.layout.filter((f) => f.kind === 'table').length;
  let seats = tables * SEATS_PER_TABLE + (p.extraSeats ? 16 : 0);
  const res = emptyEvent(p.fee, seats);
  run.stats.tournament = res;
  if (!runnerAvailable(shop, state.day, p.runner, TOURNAMENT_START, TOURNAMENT_END)) { res.reason = 'Nobody was scheduled to run it'; tick(run, run.minute, 'The tournament was cancelled: nobody to run it'); shop.reputation -= 2; return; }
  // judges: one runner per 16 players. The owner plus anyone on the events job.
  let runners = 1;
  for (const s of shop.staff) if (s.job === 'events' && s.id !== p.runner && onDuty(s, state.day, TOURNAMENT_START)) runners++;
  if (p.runner !== 'owner' && shop.plan.ownerJob === 'events') runners++;
  seats = Math.min(seats, runners * PLAYERS_PER_RUNNER);
  const newest = newestSetOn(state.day);
  const packsHave = units(shop.stock[mkSku('pack', newest)]);
  const prizeRetail = p.prizePacks * PRODUCTS.pack.retail;
  const playValue = TOURNAMENT_PACKS_PER_PLAYER * PRODUCTS.pack.retail + 1200;
  const perceived = (playValue + prizeRetail / 20) / Math.max(100, p.fee);
  const factor = Math.max(0.1, Math.min(1.5, 0.2 + 0.75 * perceived));
  const interest = TOURNAMENT_BASE_INTEREST * repMult(shop.reputation) * factor * (0.85 + r.next() * 0.3) * SEASON[monthOfYear(monthIndex(state.day))] + shop.wonPlayers * 0.1;
  let players = Math.min(seats, Math.round(interest));
  // every entrant opens packs from your stock
  const packLimit = Math.floor(packsHave / TOURNAMENT_PACKS_PER_PLAYER);
  if (packLimit < players) { tick(run, run.minute, `Only enough packs for ${packLimit} players`); res.reason = 'Ran short of packs for entrants'; players = packLimit; }
  res.seats = seats;
  if (players <= 0) { res.ran = false; res.reason = res.reason ?? 'Nobody signed up'; return; }
  res.ran = true;
  res.players = players;
  res.feeRevenue = players * p.fee;
  res.packsOpenedCost = removeStock(shop, mkSku('pack', newest), players * TOURNAMENT_PACKS_PER_PLAYER, 'back');
  const prizes = findPrizePacks(shop, p.prizePacks, state.day);
  res.prizeCost = prizes.cost;
  res.extraCost = p.extraSeats ? FOLDING_TABLE_RENTAL : 0;
  res.runnerCost = runnerCostFor(state, p.runner, 5);
  run.stats.revenue.events = (run.stats.revenue.events ?? 0) + res.feeRevenue;
  run.stats.cogs.events = (run.stats.cogs.events ?? 0) + res.packsOpenedCost + prizes.cost;
  run.stats.salesTax += applyBps(res.feeRevenue, REALISM[state.realism].salesTaxBps);
  eventAttach(state, run, players, r, res);
  res.profit = res.feeRevenue - res.packsOpenedCost - res.prizeCost - res.extraCost - res.runnerCost + res.attachRevenue - res.attachCost;
  res.perHead = Math.round(res.profit / players);
  spawnPlayers(run, players, TOURNAMENT_START, TOURNAMENT_END, 'tour');
  run.stats.visitors += players;
  run.stats.happy += players;
  shop.reputation += players >= 12 ? 1 : 0.3;
  tick(run, run.minute, `Release tournament: ${players} players signed in`);
  // after the last round, players shop
  for (let i = 0; i < players; i++) {
    if (!r.chance(0.55)) continue;
    const idx = run.pending.length;
    run.pending.push({ t: TOURNAMENT_END - 5 + r.int(0, 20), type: 'grinder', event: undefined });
    pushEvent(run, run.pending[idx].t, 'arrive', idx);
  }
}

function boxTick(state: GameState, run: DayRun, r: Rng): void {
  if (run.boxesLeft <= 0) return;
  const workers = workersOn(state.shop, state.day, run.minute, 'boxes');
  if (workers <= 0) return;
  run.boxMinutesDone += 30 * workers;
  while (run.boxMinutesDone >= BOX_OPEN_MINUTES && run.boxesLeft > 0) {
    run.boxMinutesDone -= BOX_OPEN_MINUTES;
    const added = openBox(state, r);
    if (added < 0) { run.boxesLeft = 0; break; }
    run.boxesLeft--;
    run.stats.boxesOpened++;
    run.stats.singlesAdded += added;
    tick(run, run.minute, `Opened a box: ${added} singles sorted into the case`);
  }
}

/** Crack one box into singles. Box cost is spread over the cards by market value. Returns singles added, -1 if no box. */
export function openBox(state: GameState, r: Rng): number {
  const shop = state.shop;
  const keys = Object.keys(shop.stock).filter((k) => k.startsWith('box:') && units(shop.stock[k]) > 0).sort((a, b) => Number(b.split(':')[1]) - Number(a.split(':')[1]));
  if (!keys.length) return -1;
  const k = keys[0];
  const set = Number(k.split(':')[1]);
  const boxCost = removeStock(shop, k, 1, 'back');
  const def = getSet(state.town.seed, set);
  const byR = { C: def.cards.filter((c) => c.rarity === 'C'), U: def.cards.filter((c) => c.rarity === 'U'), R: def.cards.filter((c) => c.rarity === 'R'), M: def.cards.filter((c) => c.rarity === 'M') };
  const pulled: CardDef[] = [];
  for (let p = 0; p < PACKS_PER_BOX; p++) {
    for (let i = 0; i < PACK_SLOTS.C; i++) pulled.push(r.pick(byR.C));
    for (let i = 0; i < PACK_SLOTS.U; i++) pulled.push(r.pick(byR.U));
    pulled.push(r.chance(MYTHIC_IN_RARE_SLOT_BPS / 10_000) ? r.pick(byR.M) : r.pick(byR.R));
  }
  const values = pulled.map((c) => singleMarket(state.town.seed, c, state.day, state.realism));
  const total = values.reduce((a, b) => a + b, 0);
  let remaining = boxCost;
  let added = 0;
  let bulkCost = 0, bulkQ = 0;
  for (let i = 0; i < pulled.length; i++) {
    const last = i === pulled.length - 1;
    const c = last ? remaining : Math.floor((boxCost * values[i]) / total);
    remaining -= c;
    if (pulled[i].rarity === 'C') { bulkCost += c; bulkQ++; }
    else { addSingle(shop.singles, pulled[i].id, 1, c); added++; }
  }
  shop.bulk.q += bulkQ;
  shop.bulk.c += bulkCost;
  state.flags.boxesOpened = (state.flags.boxesOpened ?? 0) + 1;
  return added;
}

// ---------- Close ----------

export function finishRun(state: GameState): void {
  if (!state.run) return;
  stepDay(state, LATE_CLOSE_MINUTE + 60);
}

/** Count the till, post the day to the books, pay wages, update reputation. Runs the silent month close at month end. */
export function closeDay(state: GameState): DayStats {
  const run = state.run;
  if (!run || state.phase !== 'run') throw new Error('No day running');
  finishRun(state);
  const stats = run.stats;
  const shop = state.shop;
  const cfg = REALISM[state.realism];
  const post = P(state);
  if (shop.online?.open) onlineSales(state, stats);
  // Sales
  const revLines: [Acct, number][] = [];
  let revTotal = 0;
  for (const [cat, amt] of Object.entries(stats.revenue)) { if (amt) { revLines.push([`rev:${cat}` as Acct, -amt]); revTotal += amt; } }
  if (revTotal > 0 || stats.salesTax > 0) {
    post('sales', `Day's sales: ${stats.buyers} customers, ${stats.items} items`, [['cash', revTotal + stats.salesTax], ...revLines, ['salesTaxPayable', -stats.salesTax]], { buyers: stats.buyers, items: stats.items, tax: stats.salesTax });
  }
  const cogsLines: [Acct, number][] = [];
  let cogsTotal = 0;
  for (const [cat, amt] of Object.entries(stats.cogs)) { if (amt) { cogsLines.push([`cogs:${cat}` as Acct, amt]); cogsTotal += amt; } }
  if (cogsTotal) post('cogs', 'Cost of what left the shelves today', [...cogsLines, ['inventory', -cogsTotal]]);
  const fees = Math.round(((revTotal + stats.salesTax) * CARD_PAYMENT_SHARE * cfg.cardFeeBps) / 10_000);
  if (fees > 0) post('cardfees', 'Card payment fees on today\'s sales', [['exp:cardFees', fees], ['cash', -fees]]);
  stats.cardFees = fees;
  if (stats.tournament?.extraCost) post('event', 'Folding table rental for the tournament', [['exp:eventCosts', stats.tournament.extraCost], ['cash', -stats.tournament.extraCost]]);
  // Wages
  let wages = 0, ptax = 0;
  for (const s of shop.staff) { const c = staffDayCost(s, state.day, cfg.payrollTaxBps); wages += c.wage; ptax += c.tax; }
  if (wages) post('wages', `Wages for ${shop.staff.filter((s) => s.days[weekday(state.day)]).length} part-timer(s)`, [['exp:wages', wages], ['exp:payrollTax', ptax], ['cash', -(wages + ptax)]], { wages, tax: ptax });
  stats.wages = wages; stats.payrollTax = ptax;
  if (stats.demo) stats.demo.staffCost = shop.staff.filter((s) => s.job === 'demo' && s.days[weekday(state.day)]).reduce((t, s) => t + 3 * s.wage, 0);
  // Utilities accrue a little per visitor (billed at month close)
  state.flags.utilVar = (state.flags.utilVar ?? 0) + stats.visitors * UTILITIES_PER_CUSTOMER + (stats.gameNight?.ran ? 450 : 0) + (stats.tournament?.ran ? 600 : 0);
  // Service and reputation
  const seen = stats.served + stats.abandons;
  const avgWait = seen ? stats.waitTotal / seen : 0;
  const service = Math.max(0, Math.min(100, Math.round(100 - avgWait * 5 - (seen ? (stats.abandons / seen) * 140 : 0))));
  state.serviceHistory.push(service);
  if (state.serviceHistory.length > 28) state.serviceHistory.shift();
  const moods = stats.happy + stats.ok + stats.annoyed;
  if (moods > 0) {
    const sat = (stats.happy + stats.ok * 0.5) / moods;
    shop.reputation += (sat - REP_SAT_TARGET) * REP_SAT_SPEED;
  }
  shop.reputation += (START_REPUTATION - shop.reputation) * REP_REVERSION;
  {
  }
  shop.reputation = Math.max(0, Math.min(100, shop.reputation));
  // Log
  const note = [stats.gameNight?.ran ? 'game night' : '', stats.tournament?.ran ? 'tournament' : '', stats.delivered ? 'delivery' : ''].filter(Boolean).join(', ');
  state.dayLog.push({ d: state.day, rev: revTotal, cash: balance(state.ledger, 'cash'), visitors: stats.visitors, note: note || undefined });
  if (state.dayLog.length > 400) state.dayLog.shift();
  state.recent = [...(state.recent ?? []), stats.unitsBySku].slice(-7);
  state.lastEvents = state.lastEvents ?? {};
  if (stats.gameNight) state.lastEvents.gn = stats.gameNight;
  if (stats.tournament) state.lastEvents.tour = stats.tournament;
  if (stats.gameNight?.ran) state.flags.bestGameNight = Math.max(state.flags.bestGameNight ?? 0, stats.gameNight.players);
  for (const [set, pct] of Object.entries(shop.prices.clearancePct)) {
    if (pct <= 0) continue;
    const left = ['pack', 'box', 'starter'].reduce((t, c) => t + units(shop.stock[`${c}:${set}`]), 0);
    const sold = Object.entries(stats.unitsBySku).some(([k, q]) => q > 0 && k.endsWith(':' + set));
    if (left === 0 && sold) state.flags.clearedSet = (state.flags.clearedSet ?? 0) + 1;
  }
  state.flags.monthStockouts = (state.flags.monthStockouts ?? 0) + Object.entries(stats.stockouts).filter(([k]) => k !== 'singles').reduce((a, [, b]) => a + b, 0);
  state.flags.monthGnProfit = (state.flags.monthGnProfit ?? 0) + (stats.gameNight?.profit ?? 0);
  state.flags.monthNewPlayers = (state.flags.monthNewPlayers ?? 0) + (stats.demo?.won ?? 0);
  state.flags.totalNewPlayers = (state.flags.totalNewPlayers ?? 0) + (stats.demo?.won ?? 0);
  state.flags.demoStaffCost = (state.flags.demoStaffCost ?? 0) + (stats.demo?.staffCost ?? 0);
  state.lastStats = stats;
  state.lastMetrics = computeMetrics(state);
  moments(state, stats, revTotal);
  state.run = null;
  state.phase = 'close';
  if (isMonthEnd(state.day)) closeMonth(state);
  return stats;
}

/** The online store sells a few packs and singles a day from the back room, at a little under list price. */
function onlineSales(state: GameState, stats: DayStats): void {
  const shop = state.shop;
  const r = Rng.from(state.town.seed, state.shopId, 'online', state.day);
  const orders = r.poisson(2.5 + shop.reputation / 25);
  let rev = 0, cost = 0, n = 0;
  const newest = newestSetOn(state.day);
  for (let i = 0; i < orders; i++) {
    if (r.chance(0.5)) {
      const k = mkSku('pack', newest);
      const q = r.int(2, 6);
      const have = units(shop.stock[k]);
      const take = Math.min(q, have);
      if (take <= 0) continue;
      cost += removeStock(shop, k, take, 'back');
      rev += Math.round(PRODUCTS.pack.retail * 0.95) * take;
      n++;
    } else {
      const ids = Object.keys(shop.singles);
      if (!ids.length) continue;
      const id = ids[r.int(0, ids.length - 1)];
      const m = singleMarketById(state.town.seed, id, state.day, state.realism);
      if (m < 100) continue;
      cost += removeSingle(shop.singles, id, 1);
      rev += Math.round(m * 0.95);
      n++;
    }
  }
  if (n) {
    stats.revenue.online = (stats.revenue.online ?? 0) + rev;
    stats.cogs.online = (stats.cogs.online ?? 0) + cost;
    stats.online = { orders: n, revenue: rev };
  }
}

function moments(state: GameState, stats: DayStats, rev: number): void {
  const m = state.moments;
  const best = Math.max(0, ...state.dayLog.slice(0, -1).map((d) => d.rev));
  if (rev > best && state.dayLog.length > 5) m.push({ d: state.day, text: `Best sales day yet: ${(rev / 100).toFixed(2)} dollars`, good: true });
  if (stats.gameNight?.ran && stats.gameNight.players >= stats.gameNight.seats && stats.gameNight.seats > 0) m.push({ d: state.day, text: 'A full game night', good: true });
  if (stats.abandons >= 5) m.push({ d: state.day, text: `${stats.abandons} people gave up waiting in line`, good: false });
  const so = Object.values(stats.stockouts).reduce((a, b) => a + b, 0);
  if (so >= 10) m.push({ d: state.day, text: `${so} times a customer could not find what they wanted`, good: false });
  for (const n of stats.thanks) m.push({ d: state.day, text: `${n} said thanks`, good: true });
  if (m.length > 120) m.splice(0, m.length - 120);
}

/** Run a whole day with no player input. */
export function autoRunDay(state: GameState): DayStats {
  startDay(state);
  finishRun(state);
  return closeDay(state);
}

/** Move from Close (or a finished quarter screen) to the next day's Plan. */
export function nextDay(state: GameState): void {
  if (state.phase !== 'close' && state.phase !== 'quarter') return;
  state.day++;
  state.rewindPoint = null;
  if (state.bankrupt || state.day >= state.months * DAYS_PER_MONTH) { state.phase = 'over'; return; }
  state.phase = 'plan';
  const m = monthIndex(state.day);
  if (m !== state.rewindMonth) { state.rewindMonth = m; state.rewindsLeft = REALISM[state.realism].rewinds; }
  // the plan carries over ("same as yesterday"); boxes to open reset
  state.shop.plan.openBoxes = Math.min(state.shop.plan.openBoxes, boxesInStock(state.shop));
}

/** Restore the state at the start of today's Plan phase. Only your own shop is affected. */
export function rewindToday(state: GameState): GameState | null {
  if (!state.rewindPoint || state.rewindsLeft <= 0) return null;
  const restored = JSON.parse(state.rewindPoint) as GameState;
  restored.rewindsLeft = state.rewindsLeft - 1;
  restored.playSeconds = state.playSeconds;
  restored.termsSeen = state.termsSeen;
  restored.rewindPoint = null;
  restored.phase = 'plan';
  restored.run = null;
  return restored;
}

export function liveCash(state: GameState): number {
  const base = balance(state.ledger, 'cash');
  if (!state.run) return base;
  const s = state.run.stats;
  let rev = 0;
  for (const v of Object.values(s.revenue)) rev += v;
  return base + rev + s.salesTax;
}

export function clockText(state: GameState): string {
  return state.run ? clockLabel(state.run.minute) : clockLabel(OPEN_MINUTE);
}

export { singleMarketById };
