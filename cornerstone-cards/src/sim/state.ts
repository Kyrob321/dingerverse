import {
  REALISM, Realism, GameLength, GAME_LENGTHS, SAVE_VERSION, PRODUCTS, PRICE_CATEGORIES, BULK_DEFAULT_PRICE, START_REPUTATION,
  GAME_NIGHT_DEFAULT_FEE, GAME_NIGHT_DEFAULT_PRIZE_PACKS, TOURNAMENT_DEFAULT_FEE, TOURNAMENT_DEFAULT_PRIZE_PACKS, CUSTOMER_TYPES,
  CUSTOMERS, DEFAULT_TABLES, DEFAULT_PAR, TOWN_FORMAT_VERSION, START_MONTH, BUYLIST_DEFAULT_CASH_PCT, BUYLIST_DEFAULT_CREDIT_PCT, PriceCategory,
} from '../data/config';
import { newLedger, post } from './ledger';
import { loanPayment } from './money';
import { Rng } from './rng';
import { defaultLayout } from './layout';
import type { GameState, ShopState, TownRecord, TownSlot, Regular, DayPlan } from './types';

const REG_FIRST = ['Mira', 'Theo', 'Ansel', 'Brisa', 'Kip', 'Lumi', 'Dorian', 'Hale', 'Nessa', 'Pip', 'Quill', 'Rue', 'Sable', 'Tamsin', 'Ulric', 'Vesper', 'Yara', 'Zeb', 'Ottilie', 'Fennick'];

export function defaultPlan(): DayPlan {
  return {
    ownerJob: 'till', demo: false, openBoxes: 0,
    gameNight: { on: true, fee: GAME_NIGHT_DEFAULT_FEE, prizePacks: GAME_NIGHT_DEFAULT_PRIZE_PACKS, runner: 'owner' },
    tournament: { on: true, fee: TOURNAMENT_DEFAULT_FEE, prizePacks: TOURNAMENT_DEFAULT_PRIZE_PACKS, extraSeats: false, runner: 'owner' },
    releaseLimit: 0,
  };
}

export function makeRegulars(seed: string, shopId: string, n: number, day: number, rng?: Rng): Regular[] {
  const r = rng ?? Rng.from(seed, shopId, 'regulars');
  const out: Regular[] = [];
  const used = new Set<string>();
  for (let i = 0; i < n; i++) {
    let name = r.pick(REG_FIRST);
    let guard = 0;
    while (used.has(name) && guard++ < 30) name = r.pick(REG_FIRST);
    used.add(name);
    const type = r.weighted(CUSTOMER_TYPES, CUSTOMER_TYPES.map((t) => CUSTOMERS[t].weight));
    out.push({ id: `${shopId}-r${i}-${day}`, name, type, mood: 1, visits: 0, lastVisit: -1, thanked: -1, joinedDay: day });
  }
  return out;
}

export function newShop(seed: string, id: string, name: string, emblem: number, color: number, realism: Realism, takeLoan: boolean): ShopState {
  const cat = {} as Record<PriceCategory, number>;
  for (const c of PRICE_CATEGORIES) cat[c] = PRODUCTS[c].retail;
  const loanCfg = REALISM[realism].loan;
  return {
    id, name, emblem, color,
    stock: {}, singles: {}, bulk: { q: 0, c: 0 },
    prices: { cat, singlesPct: { U: 100, R: 100, M: 100 }, bulk: BULK_DEFAULT_PRICE, clearancePct: {} },
    staff: [],
    layout: defaultLayout(),
    tables: DEFAULT_TABLES,
    reputation: START_REPUTATION,
    regulars: makeRegulars(seed, id, 10, 0),
    wonPlayers: 0,
    plan: defaultPlan(),
    orders: [],
    orderSeq: 1,
    loan: takeLoan && loanCfg ? { ...loanCfg, payment: loanPayment(loanCfg.principal, loanCfg.aprBps, loanCfg.months), monthsPaid: 0 } : null,
    buylist: { on: false, cashPct: BUYLIST_DEFAULT_CASH_PCT, creditPct: BUYLIST_DEFAULT_CREDIT_PCT },
    online: null,
    par: { ...DEFAULT_PAR },
    autoOrder: false,
  };
}

export interface NewGameOpts {
  seed: string;
  slotId: string;
  realism: Realism;
  length: GameLength;
  shopName: string;
  emblem: number;
  color: number;
  takeLoan: boolean;
  slots?: TownSlot[];
  townId?: string;
  mySlot?: number;
  now?: number;
  playingAs?: string;
}

export function makeTown(opts: { seed: string; townId: string; realism: Realism; length: GameLength; slots: TownSlot[]; now: number; name: string }): TownRecord {
  return {
    v: TOWN_FORMAT_VERSION, townId: opts.townId, seed: opts.seed, length: opts.length, realism: opts.realism,
    shops: opts.slots.length, slots: opts.slots, startMonth: START_MONTH, createdAt: opts.now, name: opts.name,
  };
}

export function newGame(o: NewGameOpts): GameState {
  const now = o.now ?? 0;
  const slots: TownSlot[] = o.slots ?? [
    { kind: 'human', name: o.shopName, emblem: o.emblem, color: o.color, shopId: 'shop0' },
    { kind: 'computer', name: 'Gearwhistle Games', emblem: 3, color: 0x8a5bd9, difficulty: 'normal', shopId: 'shop1' },
  ];
  const mySlot = o.mySlot ?? 0;
  const town = makeTown({ seed: o.seed, townId: o.townId ?? `solo-${o.slotId}`, realism: o.realism, length: o.length, slots, now, name: `${o.shopName}'s town` });
  const shopId = slots[mySlot].shopId;
  return startShopInTown(town, shopId, o.slotId, o.shopName, o.emblem, o.color, o.takeLoan, now, o.playingAs);
}

/** Create this player's shop state inside an existing town. */
export function startShopInTown(town: TownRecord, shopId: string, slotId: string, name: string, emblem: number, color: number, takeLoan: boolean, now: number, playingAs?: string): GameState {
  const realism = town.realism;
  const cfg = REALISM[realism];
  const shop = newShop(town.seed, shopId, name, emblem, color, realism, takeLoan);
  const ledger = newLedger();
  post(ledger, 0, 'capital', 'Your savings, put into the shop', [['cash', cfg.startCash], ['ownerCapital', -cfg.startCash]]);
  if (shop.loan) post(ledger, 0, 'loan', `Starting loan from the bank (${(shop.loan.aprBps / 100).toFixed(1)}% a year, ${shop.loan.months} months)`, [['cash', shop.loan.principal], ['loan', -shop.loan.principal]]);
  const months = GAME_LENGTHS[town.length];
  return {
    v: SAVE_VERSION, slotId, createdAt: now, town, shopId, playingAs, realism, months,
    day: 0, phase: 'plan', shop, ledger, run: null, lastStats: null,
    rivals: [], rivalsFrom: -1, pendingSnapshots: [],
    termsSeen: [], termsQueue: [], missions: {}, titles: [],
    rewindsLeft: cfg.rewinds, rewindMonth: 0, rewindPoint: null,
    playSeconds: new Array(months).fill(0),
    history: [], dayLog: [], quarterSeen: [], incomeTaxPaidYTD: 0, seenIsLines: [], notes: [],
    bankrupt: false, serviceHistory: [], lastMetrics: { priceIndex: 1, selection: 0, appeal: 0, service: 60 },
    flags: {}, moments: [], recent: [], lastEvents: {},
  };
}

export function totalDays(s: GameState): number { return s.months * 28; }
