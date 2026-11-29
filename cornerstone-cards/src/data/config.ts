// Every tunable number in the game lives here. All money is integer cents.
// All rates are integer basis points (1 bp = 0.01%). These are made-up teaching numbers.

export const GAME_TITLE = 'Cornerstone Cards';
export const TCG_NAME = 'Lanternfall';

export const SAVE_VERSION = 3;
export const TOWN_FORMAT_VERSION = 1;
export const SNAPSHOT_VERSION = 1;

// ---------- Calendar and pace ----------
export const DAYS_PER_MONTH = 28;
export const START_MONTH = 9; // September
export const OPEN_MINUTE = 8 * 60;
export const CLOSE_MINUTE = 20 * 60;
export const LATE_CLOSE_MINUTE = 22 * 60; // events can run until this
export const LIVE_DAY_SECONDS = 150; // real seconds for 12 game hours at 1x
export const AUTO_DAY_SECONDS = 3;
export const REPORT_EVERY_MONTHS = 3;
export const RECOMMENDED_LIVE_DAYS_PER_MONTH = 2;
export const SPEEDS = [1, 2, 3] as const;

// Pace budget, used by `npm run pace` and the in-game "time left" estimate.
export const PACE = {
  liveDaysPerMonth: 2,
  planSecondsPerDay: 2, // most auto days run in batches ("auto until the next live day")
  planSecondsLiveDay: 20,
  popupSecondsPerMonth: 60,
  silentCloseSeconds: 12,
  closeSummarySecondsPerDay: 0.5, // auto days batch summaries
  quarterReportSeconds: 240,
};

export const GAME_LENGTHS = { full: 12, season: 6, practice: 3 } as const;
export type GameLength = keyof typeof GAME_LENGTHS;

// ---------- Realism ----------
export type Realism = 'easy' | 'normal' | 'real';
export interface LoanTerms { principal: number; aprBps: number; months: number }
export interface RealismCfg {
  startCash: number;
  loan: LoanTerms | null;
  rent: number;
  utilities: number;
  insurance: number;
  software: number;
  wage: number; // per hour
  payrollTaxBps: number;
  salesTaxBps: number;
  incomeTaxBps: number;
  supply: 'off' | 'mild' | 'full';
  volatility: number; // 0..1 demand noise
  rewinds: number;
  cardFeeBps: number; // fee on card payments
  shrinkBps: number; // stock lost or stolen, as a share of product cost sold
  onlinePull: number; // how tempting online shopping is (utility of the outside option)
}

export const REALISM: Record<Realism, RealismCfg> = {
  easy: {
    startCash: 3_000_000, loan: null, rent: 150_000, utilities: 18_000, insurance: 6_000, software: 3_000,
    wage: 1_300, payrollTaxBps: 0, salesTaxBps: 0, incomeTaxBps: 0, supply: 'off', volatility: 0.1, rewinds: 3, cardFeeBps: 0, shrinkBps: 0, onlinePull: -0.6,
  },
  normal: {
    startCash: 2_000_000, loan: { principal: 1_000_000, aprBps: 800, months: 36 }, rent: 180_000, utilities: 22_000,
    insurance: 9_000, software: 3_000, wage: 1_500, payrollTaxBps: 800, salesTaxBps: 600, incomeTaxBps: 2_000,
    supply: 'mild', volatility: 0.2, rewinds: 1, cardFeeBps: 200, shrinkBps: 320, onlinePull: -0.4,
  },
  real: {
    startCash: 1_500_000, loan: { principal: 1_500_000, aprBps: 1_100, months: 36 }, rent: 220_000, utilities: 26_000,
    insurance: 12_000, software: 3_000, wage: 1_700, payrollTaxBps: 1_000, salesTaxBps: 750, incomeTaxBps: 2_400,
    supply: 'full', volatility: 0.38, rewinds: 1, cardFeeBps: 300, shrinkBps: 550, onlinePull: -0.15,
  },
};

// Utilities grow a little with how busy the shop is (lights, heat, the drinks fridge).
export const UTILITIES_PER_CUSTOMER = 3; // cents per visitor
export const CARD_PAYMENT_SHARE = 0.75; // share of sales paid by card
export const UTILITIES_PER_EVENT_HOUR = 150;

// ---------- Products ----------
export type SealedKind = 'pack' | 'box' | 'starter';
export type AccessoryKind = 'sleeves' | 'deckbox' | 'drink' | 'snack';
export type PriceCategory = SealedKind | AccessoryKind;
export const PRICE_CATEGORIES: PriceCategory[] = ['pack', 'box', 'starter', 'sleeves', 'deckbox', 'drink', 'snack'];

export interface ProductCfg { label: string; retail: number; wholesale: number; orderLot: number; shelfCap: number; revenue: RevenueCat }
export type RevenueCat = 'sealed' | 'singles' | 'accessories' | 'snacks' | 'events';

export const PRODUCTS: Record<PriceCategory, ProductCfg> = {
  pack: { label: 'Booster pack', retail: 400, wholesale: 270, orderLot: 24, shelfCap: 72, revenue: 'sealed' },
  box: { label: 'Booster box (24 packs)', retail: 9_200, wholesale: 6_240, orderLot: 1, shelfCap: 8, revenue: 'sealed' },
  starter: { label: 'Starter deck', retail: 1_200, wholesale: 820, orderLot: 6, shelfCap: 18, revenue: 'sealed' },
  sleeves: { label: 'Card sleeves', retail: 600, wholesale: 350, orderLot: 10, shelfCap: 30, revenue: 'accessories' },
  deckbox: { label: 'Deck box', retail: 900, wholesale: 500, orderLot: 6, shelfCap: 18, revenue: 'accessories' },
  drink: { label: 'Drink', retail: 200, wholesale: 75, orderLot: 24, shelfCap: 48, revenue: 'snacks' },
  snack: { label: 'Snack', retail: 250, wholesale: 100, orderLot: 24, shelfCap: 48, revenue: 'snacks' },
};
export const PACKS_PER_BOX = 24;
export const CARDS_PER_PACK = 8;
export const PACK_SLOTS = { C: 5, U: 2, rareSlot: 1 };
export const MYTHIC_IN_RARE_SLOT_BPS = 1_250; // 12.5%

// Weekly delivery day (0 = Monday). Orders placed before this day's open arrive this day.
export const DELIVERY_WEEKDAY = 2; // Wednesday
export const MAX_ORDER_LINES_QTY = 400;
// Starting par levels (stock to top up to each week). Keys: newest-set sealed by category, plus accessories.
export const DEFAULT_PAR: Record<string, number> = { pack: 144, box: 8, starter: 24, sleeves: 30, deckbox: 12, drink: 72, snack: 72 };
export const AUTO_ORDER_WEEKDAY = 0; // Monday

// ---------- Sets and singles ----------
export const SET_SIZE = { C: 55, U: 33, R: 18, M: 4 };
export const SET_EVERY_DAYS = 42;
export const FIRST_RELEASE_DAY = 18; // a Friday; set 0 is already out when the game starts
export const SET0_AGE_DAYS = 24;
export type Rarity = 'C' | 'U' | 'R' | 'M';
export const RARITIES: Rarity[] = ['C', 'U', 'R', 'M'];
export const SINGLE_BASE: Record<Rarity, number> = { C: 10, U: 40, R: 220, M: 1_400 };
export const POWER_MULT = [0, 0.35, 0.6, 1.0, 1.9, 3.6]; // index by power 1..5
export const SINGLES_HYPE = 1.3; // launch hype multiplier, decays over HYPE_DAYS
export const HYPE_DAYS = 21;
export const NEXT_SET_DROP = 0.8; // singles value drop when the next set lands
export const SINGLES_DECAY_PER_SET = 0.92; // per further set
export const BULK_DEFAULT_PRICE = 10; // cents per common in the bulk bin
// Sealed demand share by how many sets behind newest (0 = newest).
export const SET_DEMAND_SHARE = [0.68, 0.27, 0.05];
// Market value of sealed product by sets behind newest.
export const SEALED_MARKET_BY_AGE = [1.0, 0.9, 0.7];
// Sealed product of a set this many releases behind the newest is out of print and unsellable:
// it is written off at the next month close.
export const SEALED_DEAD_AGE = 3;
export const BOX_OPEN_MINUTES = 90; // staff time to crack, sort and price one box
export const SINGLES_DEMAND_SCALE = 1.0;
export const SET_POPULARITY_SPREAD = 1.1; // times volatility: how much hit and flop sets differ
export const TOWN_DEMAND_SPREAD = 0.6; // times volatility: how much towns differ
export const SINGLES_SUBSTITUTE_CHANCE = 0.45;

// ---------- Traffic ----------
export const BASE_TRAFFIC = [22, 22, 22, 22, 22, 40, 28]; // Mon..Sun
// Month of year (1..12) multipliers.
export const SEASON: Record<number, number> = {
  1: 0.9, 2: 0.9, 3: 1.0, 4: 1.0, 5: 1.0, 6: 1.05, 7: 0.8, 8: 1.1, 9: 1.15, 10: 1.0, 11: 1.1, 12: 1.5,
};
export const AFTER_SCHOOL_BONUS = 6; // extra visitors on school days, 15:00 to 18:00
export const RELEASE_WEEK_BOOST = 1.35;
export const RELEASE_DAY_BOOST = 1.9;
export const REP_TRAFFIC_MIN = 0.7;
export const REP_TRAFFIC_MAX = 1.4;
export const START_REPUTATION = 50;
export const REP_SAT_TARGET = 0.72; // daily customer satisfaction that holds reputation steady
export const REP_SAT_SPEED = 0.8;
export const REP_REVERSION = 0.012; // reputation drifts slowly back toward average
export const CHOICE_SHARPNESS = 1.0;
// Town demand grows with the number of shops, but less than linearly: shops split customers.
// Index = number of shops. Solo includes the "outside option" (online, or skipping the trip).
export const TOWN_SIZE_FACTOR = [1, 1.25, 2.4, 3.4];
export const OUTSIDE_OPTION_UTILITY = -0.4; // buy online or skip the trip

export type CustomerType = 'kid' | 'parent' | 'grinder' | 'collector' | 'flipper' | 'casual';
export const CUSTOMER_TYPES: CustomerType[] = ['kid', 'parent', 'grinder', 'collector', 'flipper', 'casual'];
export interface CustomerCfg {
  label: string;
  weight: number;
  budget: [number, number];
  wants: Partial<Record<PriceCategory | 'single' | 'bulk', number>>;
  priceSens: number; // higher = walks away sooner when prices are above market
  patience: number; // minutes willing to wait in line
  color: number;
  taste: { price: number; selection: number; appeal: number; service: number; rep: number };
}
export const CUSTOMERS: Record<CustomerType, CustomerCfg> = {
  kid: {
    label: 'Kid', weight: 22, budget: [500, 2_200], wants: { pack: 0.85, starter: 0.12, snack: 0.55, drink: 0.45, sleeves: 0.08, bulk: 0.15 },
    priceSens: 1.5, patience: 8, color: 0xf2a541,
    taste: { price: 1.4, selection: 0.8, appeal: 1.0, service: 0.5, rep: 0.6 },
  },
  parent: {
    label: 'Parent', weight: 14, budget: [1_500, 6_000], wants: { starter: 0.6, pack: 0.5, sleeves: 0.35, deckbox: 0.3, snack: 0.25, drink: 0.2 },
    priceSens: 1.1, patience: 10, color: 0x7fb8a4,
    taste: { price: 1.0, selection: 0.9, appeal: 1.2, service: 1.2, rep: 1.0 },
  },
  grinder: {
    label: 'Grinder', weight: 26, budget: [1_500, 8_000], wants: { single: 0.65, pack: 0.35, box: 0.06, sleeves: 0.3, deckbox: 0.08, drink: 0.5, snack: 0.2 },
    priceSens: 1.2, patience: 12, color: 0x5b8bd9,
    taste: { price: 1.2, selection: 1.4, appeal: 0.5, service: 0.8, rep: 1.0 },
  },
  collector: {
    label: 'Collector', weight: 10, budget: [5_000, 30_000], wants: { single: 0.7, box: 0.25, pack: 0.4, deckbox: 0.1 },
    priceSens: 0.6, patience: 14, color: 0xc78bd9,
    taste: { price: 0.6, selection: 1.5, appeal: 0.8, service: 1.0, rep: 1.2 },
  },
  flipper: {
    label: 'Flipper', weight: 6, budget: [3_000, 20_000], wants: { single: 1.0 },
    priceSens: 2.2, patience: 6, color: 0xd9665b,
    taste: { price: 2.0, selection: 1.0, appeal: 0.2, service: 0.3, rep: 0.2 },
  },
  casual: {
    label: 'Casual', weight: 22, budget: [500, 3_000], wants: { pack: 0.5, drink: 0.4, snack: 0.4, starter: 0.1, sleeves: 0.05 },
    priceSens: 1.3, patience: 9, color: 0xa8a8a8,
    taste: { price: 1.2, selection: 0.8, appeal: 1.0, service: 0.9, rep: 0.8 },
  },
};
// Flippers buy any single priced at or below this share of market.
export const FLIPPER_BARGAIN_PCT = 80;
// Price tolerance: a customer accepts up to market * (1 + TOLERANCE / priceSens) on average.
export const PRICE_TOLERANCE = 0.12;
export const BELOW_MARKET_BONUS = 0.6; // extra buying when prices are under market

// ---------- Service ----------
export const SERVE_MINUTES_BASE = 2.2;
export const SERVE_MINUTES_PER_ITEM = 0.35;
export const OWNER_JUGGLING_SLOWDOWN = 2.2; // service time multiplier when nobody is on the till
export const RESTOCK_INTERVAL_MIN = 60; // floor staff top up shelves this often
export const MANUAL_RESTOCK_MINUTES = 15;
export const BROWSE_MINUTES: [number, number] = [4, 14];

// ---------- Staff ----------
export type Job = 'till' | 'floor' | 'events' | 'demo' | 'boxes';
export const JOBS: Job[] = ['till', 'floor', 'events', 'demo', 'boxes'];
export const MAX_STAFF = 3;
export const STAFF_NAMES = ['Rowan', 'Juniper', 'Tobin', 'Maelis', 'Corwin', 'Ilsa', 'Perrin', 'Wren', 'Odo', 'Saffi'];

// ---------- Events ----------
export const GAME_NIGHT_WEEKDAY = 4; // Friday
export const GAME_NIGHT_START = 18 * 60;
export const GAME_NIGHT_END = 21 * 60;
export const SEATS_PER_TABLE = 4;
export const DEFAULT_TABLES = 4;
export const GAME_NIGHT_DEFAULT_FEE = 500;
export const GAME_NIGHT_DEFAULT_PRIZE_PACKS = 6;
export const GAME_NIGHT_BASE_INTEREST = 15; // players who would love to come at a fair fee and good prizes
export const TOURNAMENT_WEEKDAY = 5; // Saturday after release Friday
export const TOURNAMENT_START = 12 * 60;
export const TOURNAMENT_END = 17 * 60;
export const TOURNAMENT_DEFAULT_FEE = 2_500;
export const TOURNAMENT_PACKS_PER_PLAYER = 3; // each entrant opens this many packs (from your stock)
export const TOURNAMENT_DEFAULT_PRIZE_PACKS = 12;
export const TOURNAMENT_BASE_INTEREST = 26;
export const FOLDING_TABLE_RENTAL = 6_000; // adds 16 seats for one tournament
export const PLAYERS_PER_RUNNER = 16;
export const DEMO_START = 15 * 60;
export const DEMO_END = 18 * 60;
export const DEMO_NEW_PLAYER_CHANCE = 0.22; // per demo visitor
export const DEMO_VISITORS_PER_HOUR = 1.6;
export const NEW_PLAYER_TRAFFIC = 0.18; // each won player adds this many visits per day on average
export const NEW_PLAYER_FADE_PER_MONTH = 0.15;

// ---------- Supply lottery ----------
export const SUPPLY_RANGE: Record<RealismCfg['supply'], [number, number]> = {
  off: [1, 1], mild: [0.4, 1.0], full: [0.25, 1.0],
};

// ---------- Layout ----------
export const ROOM_W = 14;
export const ROOM_H = 11;
export const TILE_W = 64;
export const TILE_H = 32;

// ---------- Loans ----------
export const LOAN_PAYDOWN_STEP = 50_000;

// ---------- Buylist ----------
export const BUYLIST_DEFAULT_CASH_PCT = 50;
export const BUYLIST_DEFAULT_CREDIT_PCT = 60;
export const BUYLIST_SELLERS_PER_WEEK = 4;
export const GRADE_MULT = { mint: 1.0, good: 0.8, played: 0.55 } as const;

// ---------- Growth ----------
export const SECOND_SHOP_NET_WORTH = 4_000_000;
export const ONLINE_STORE_NET_WORTH = 3_000_000;
export const ONLINE_STORE_MONTHLY_FEE = 4_000;
export const ONLINE_STORE_SETUP = 60_000;

// ---------- Save ----------
export const SAVE_SIZE_LIMIT_BYTES = 150 * 1024; // compressed
export const MAX_SLOTS = 12;
export const REMOTE_TIMEOUT_MS = 10_000;
export const CLOUD_PUSH_MIN_INTERVAL_MS = 20_000;
