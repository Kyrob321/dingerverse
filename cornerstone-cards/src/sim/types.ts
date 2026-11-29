import type { Ledger } from './ledger';
import type { RngState } from './rng';
import type { CustomerType, GameLength, Job, PriceCategory, Realism, Rarity } from '../data/config';

export type FixtureKind =
  | 'entrance' | 'sealed' | 'singles' | 'accessories' | 'snacks' | 'till' | 'table' | 'demo' | 'clearance' | 'backroom';

export interface Fixture { id: string; kind: FixtureKind; x: number; y: number; w: number; h: number; rot: 0 | 1 }

export interface StockItem { shelf: number; back: number; cost: number } // cost = total cost of all units, cents
export interface SingleItem { q: number; c: number } // quantity and total cost, cents

export interface StaffMember {
  id: string; name: string; wage: number; days: boolean[]; start: number; end: number; job: Job; hiredDay: number;
}

export interface OrderLine { sku: string; qty: number }
export interface Order {
  id: number; placedDay: number; arriveDay: number; lines: OrderLine[]; status: 'pending' | 'delivered' | 'cancelled';
  received?: OrderLine[]; release?: boolean; paid?: number;
}

export interface DayPlan {
  ownerJob: Job;
  demo: boolean;
  openBoxes: number;
  gameNight: { on: boolean; fee: number; prizePacks: number; runner: 'owner' | string };
  tournament: { on: boolean; fee: number; prizePacks: number; extraSeats: boolean; runner: 'owner' | string };
  releaseLimit: number; // max packs+boxes per customer on release week, 0 = no limit
}

export interface Regular {
  id: string; name: string; type: CustomerType; mood: number; visits: number; lastVisit: number; thanked: number; joinedDay: number; won?: boolean;
}

export interface Prices {
  cat: Record<PriceCategory, number>;
  singlesPct: Record<Exclude<Rarity, 'C'>, number>;
  bulk: number;
  clearancePct: Record<string, number>; // set index -> percent off
}

export interface BuylistCfg { on: boolean; cashPct: number; creditPct: number }

export interface ShopState {
  id: string;
  name: string;
  emblem: number;
  color: number;
  stock: Record<string, StockItem>;
  singles: Record<string, SingleItem>;
  bulk: SingleItem;
  prices: Prices;
  staff: StaffMember[];
  layout: Fixture[];
  tables: number;
  reputation: number; // 0..100
  regulars: Regular[];
  wonPlayers: number; // extra traffic from learn-to-play converts (fractional visitors per day)
  plan: DayPlan;
  orders: Order[];
  orderSeq: number;
  loan: { principal: number; aprBps: number; months: number; payment: number; monthsPaid: number } | null;
  buylist: BuylistCfg;
  online: { open: boolean; openedDay: number } | null;
  /** Par levels: the weekly order tops stock back up to these (newest set for sealed). */
  par: Record<string, number>;
  autoOrder: boolean;
}

export interface CustomerRun {
  id: number;
  type: CustomerType;
  reg?: string; // regular id
  arrive: number;
  pickAt: number;
  queueAt?: number;
  servedAt?: number;
  leaveAt?: number;
  stops: string[]; // fixture ids they browse
  basket: { sku: string; qty: number; price: number; cost?: number }[];
  wantedMissing: number;
  priceWalk: number;
  state: 'in' | 'browse' | 'queue' | 'done' | 'gone';
  mood: 'happy' | 'ok' | 'annoyed';
  note?: string;
  budget: number;
  event?: 'gn' | 'tour' | 'demo' | 'sell';
}

export interface DayStats {
  potential: number; visitors: number; buyers: number; items: number;
  revenue: Record<string, number>; cogs: Record<string, number>; salesTax: number;
  unitsBySku: Record<string, number>;
  stockouts: Record<string, number>;
  priceWalks: number; abandons: number; waitTotal: number; waitMax: number; served: number;
  happy: number; ok: number; annoyed: number;
  gameNight?: EventResult; tournament?: EventResult;
  demo?: { visitors: number; won: number; staffCost: number };
  boxesOpened: number; singlesAdded: number;
  wages: number; payrollTax: number;
  delivered?: { asked: OrderLine[]; got: OrderLine[]; paid: number; lottery: boolean };
  thanks: string[];
  restocks: number;
  buylist?: { cards: number; cashPaid: number; creditGiven: number };
  online?: { orders: number; revenue: number };
  autoOrdered?: OrderLine[];
  cardFees?: number;
}

export interface EventResult {
  ran: boolean; reason?: string; players: number; seats: number; fee: number; feeRevenue: number; prizeCost: number;
  packsOpenedCost: number; runnerCost: number; attachRevenue: number; attachCost: number; extraCost: number; profit: number; perHead: number;
}

export type Ticker = { t: number; text: string };

export interface DayRun {
  day: number;
  minute: number;
  end: number;
  rng: RngState;
  queue: { t: number; k: string; c?: number }[];
  customers: CustomerRun[];
  pending: { t: number; type: CustomerType; reg?: string; event?: CustomerRun['event'] }[];
  tillFree: number[];
  stats: DayStats;
  ticker: Ticker[];
  boxesLeft: number;
  boxMinutesDone: number;
  done: boolean;
  demandMult: number;
  nextCid: number;
}

export interface TownSlot { kind: 'human' | 'computer'; name: string; emblem: number; color: number; difficulty?: 'easy' | 'normal' | 'sharp'; claimedBy?: string; shopId: string }

export interface TownRecord {
  v: number; townId: string; seed: string; length: GameLength; realism: Realism; shops: number; slots: TownSlot[]; startMonth: number; createdAt: number; name: string;
}

export interface Snapshot {
  v: number; townId: string; shopId: string; name: string; emblem: number; color: number; month: number;
  priceIndex: number; selection: number; appeal: number; service: number; reputation: number;
  events: { gameNightFee: number; gameNights: number; tournament: boolean };
  cumProfit: number; netWorth: number; savedAt: number; bot?: boolean;
}

export interface MonthRecord {
  m: number; revenue: number; gross: number; net: number; cashStart: number; cashEnd: number; visitors: number; reputation: number;
  stockouts: number; writeOff: number; gnProfit: number; newPlayers: number; best?: string; worst?: string;
}

export interface Metrics { priceIndex: number; selection: number; appeal: number; service: number }

export interface GameState {
  v: number;
  slotId: string;
  createdAt: number;
  town: TownRecord;
  shopId: string;
  playingAs?: string;
  realism: Realism;
  months: number;
  day: number;
  phase: 'plan' | 'run' | 'close' | 'quarter' | 'over';
  shop: ShopState;
  ledger: Ledger;
  run: DayRun | null;
  lastStats: DayStats | null;
  rivals: Snapshot[];
  rivalsFrom: number; // month the cached rival data is from (-1 = none)
  pendingSnapshots: Snapshot[];
  termsSeen: string[];
  termsQueue: string[];
  missions: Record<string, number>; // id -> day completed
  titles: string[];
  rewindsLeft: number;
  rewindMonth: number;
  rewindPoint: string | null; // JSON of state at start of today's Plan
  playSeconds: number[]; // active play seconds per game month
  history: MonthRecord[];
  dayLog: { d: number; rev: number; cash: number; visitors: number; note?: string }[];
  quarterSeen: number[]; // quarter numbers whose report was shown
  incomeTaxPaidYTD: number;
  seenIsLines: string[];
  notes: string[]; // shopkeeper notes shown
  bankrupt: boolean;
  serviceHistory: number[]; // recent daily service scores
  lastMetrics: Metrics;
  flags: Record<string, number>;
  moments: { d: number; text: string; good: boolean }[];
  recent: Record<string, number>[]; // units sold per sku, last 7 days
  lastEvents: { gn?: EventResult; tour?: EventResult };
}
