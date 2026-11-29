// Saves carry `v`. Each step upgrades one version. Never delete a save you cannot read.
import { SAVE_VERSION, REALISM } from '../data/config';
import type { GameState } from '../sim/types';

type Raw = Record<string, any>;

export const MIGRATIONS: Record<number, (s: Raw) => Raw> = {
  // v1 -> v2: moments list and month history were added
  1: (s) => ({ ...s, moments: s.moments ?? [], history: s.history ?? [], v: 2 }),
  // v2 -> v3: flags, service history, buylist and online store settings
  2: (s) => {
    const shop = { ...s.shop };
    shop.buylist = shop.buylist ?? { on: false, cashPct: 50, creditPct: 60 };
    shop.online = shop.online ?? null;
    shop.wonPlayers = shop.wonPlayers ?? 0;
    shop.par = shop.par ?? { pack: 144, box: 8, starter: 24, sleeves: 30, deckbox: 12, drink: 72, snack: 72 };
    shop.autoOrder = shop.autoOrder ?? false;
    return { ...s, shop, flags: s.flags ?? {}, serviceHistory: s.serviceHistory ?? [], seenIsLines: s.seenIsLines ?? [], recent: s.recent ?? [], lastEvents: s.lastEvents ?? {}, v: 3 };
  },
};

export class NeedsUpdateError extends Error {}

/** Upgrade a raw save to the current version. Throws NeedsUpdateError if it is from a newer game or unreadable. */
export function migrate(raw: unknown): GameState {
  if (!raw || typeof raw !== 'object') throw new NeedsUpdateError('Not a save');
  let s = raw as Raw;
  const v = Number(s.v);
  if (!Number.isInteger(v) || v < 1) throw new NeedsUpdateError('Unknown save version');
  if (v > SAVE_VERSION) throw new NeedsUpdateError('This save is from a newer version of the game');
  let cur = v;
  while (cur < SAVE_VERSION) {
    const step = MIGRATIONS[cur];
    if (!step) throw new NeedsUpdateError(`No upgrade path from version ${cur}`);
    s = step(s);
    cur = Number(s.v);
  }
  if (!s.shop || !s.ledger || !Array.isArray(s.ledger.txs) || !s.town || typeof s.day !== 'number' || !(s.realism in REALISM)) {
    throw new NeedsUpdateError('Save is missing parts');
  }
  return s as GameState;
}
