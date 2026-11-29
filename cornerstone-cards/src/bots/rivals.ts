// Computer rivals are scripted: their monthly snapshot comes from the town seed and difficulty only,
// against a baseline town. They do not react to the human shops, so every device sees the same rivals.
import { SNAPSHOT_VERSION, SEASON } from '../data/config';
import { monthOfYear } from '../sim/calendar';
import { Rng } from '../sim/rng';
import type { Snapshot, TownRecord, TownSlot } from '../sim/types';

export const DIFFICULTY = {
  easy: { priceIndex: 1.06, selection: 66, appeal: 60, service: 66, reputation: 46, profit: 30_000, netStart: 2_000_000 },
  normal: { priceIndex: 1.0, selection: 80, appeal: 70, service: 80, reputation: 54, profit: 75_000, netStart: 2_000_000 },
  sharp: { priceIndex: 0.97, selection: 90, appeal: 80, service: 88, reputation: 62, profit: 120_000, netStart: 2_000_000 },
} as const;

/** Snapshot of a computer shop at the end of game month `month` (0-based). Month -1 = opening day. */
export function botSnapshot(town: TownRecord, slot: TownSlot, month: number): Snapshot {
  const d = DIFFICULTY[slot.difficulty ?? 'normal'];
  let rep: number = d.reputation;
  let cum = 0;
  let last: { pi: number; sel: number; ap: number; sv: number } = { pi: d.priceIndex, sel: d.selection, ap: d.appeal, sv: d.service };
  for (let m = 0; m <= month; m++) {
    const r = Rng.from(town.seed, slot.shopId, 'bot', m);
    const wobble = r.normal();
    rep = Math.max(20, Math.min(90, rep + wobble * 2 + (d.reputation - rep) * 0.2));
    last = {
      pi: Math.round((d.priceIndex + r.normal() * 0.02) * 1000) / 1000,
      sel: clamp(d.selection + r.normal() * 5),
      ap: clamp(d.appeal + r.normal() * 3),
      sv: clamp(d.service + r.normal() * 5),
    };
    const season = SEASON[monthOfYear(m)];
    cum += Math.round(d.profit * (season - 0.15) * (1 + wobble * 0.35));
  }
  return {
    v: SNAPSHOT_VERSION, townId: town.townId, shopId: slot.shopId, name: slot.name, emblem: slot.emblem, color: slot.color,
    month: Math.max(0, month), priceIndex: last.pi, selection: last.sel, appeal: last.ap, service: last.sv, reputation: Math.round(rep),
    events: { gameNightFee: 500, gameNights: 4, tournament: true },
    cumProfit: month < 0 ? 0 : cum, netWorth: d.netStart + (month < 0 ? 0 : cum), savedAt: 0, bot: true,
  };
}

function clamp(x: number): number { return Math.max(0, Math.min(100, Math.round(x))); }

/** Snapshots of every computer shop in a town as customers would remember them during month `month`. */
export function botSnapshotsFor(town: TownRecord, month: number): Snapshot[] {
  return town.slots.filter((s) => s.kind === 'computer').map((s) => botSnapshot(town, s, month - 1));
}
