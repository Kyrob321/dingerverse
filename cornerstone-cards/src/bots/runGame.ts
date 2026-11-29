import { Realism, GameLength, DAYS_PER_MONTH } from '../data/config';
import { newGame } from '../sim/state';
import { autoRunDay, nextDay } from '../sim/day';
import { monthIndex } from '../sim/calendar';
import { incomeStatement, netWorth, balance } from '../sim/ledger';
import { cumulativeProfit } from '../sim/metrics';
import { botSnapshotsFor } from './rivals';
import { Strategy } from './strategies';
import type { GameState } from '../sim/types';

export interface GameResult {
  strategy: string; realism: Realism; seed: string; bankrupt: boolean; bankruptMonth: number;
  cumProfit: number; netWorth: number; endCash: number;
  monthly: { revenue: number; gross: number; net: number; cashDelta: number; opex: number; tax: number }[];
}

export function refreshBotRivals(state: GameState): void {
  const m = monthIndex(state.day);
  if (state.rivalsFrom === m) return;
  const humans = state.rivals.filter((r) => !r.bot);
  state.rivals = [...humans, ...botSnapshotsFor(state.town, m)];
  state.rivalsFrom = m;
}

export function runGame(seed: string, realism: Realism, strat: Strategy, length: GameLength = 'full', onDay?: (s: GameState) => void): GameResult {
  const s = newGame({ seed, slotId: 'bal', realism, length, shopName: 'Bot Shop', emblem: 0, color: 0, takeLoan: realism !== 'easy' });
  let bankruptMonth = -1;
  while (s.phase !== 'over') {
    refreshBotRivals(s);
    strat.plan(s);
    autoRunDay(s);
    strat.observe?.(s);
    onDay?.(s);
    if (s.bankrupt && bankruptMonth < 0) bankruptMonth = monthIndex(s.day);
    nextDay(s);
  }
  const monthly = [];
  for (let m = 0; m < s.months; m++) {
    const d0 = m * DAYS_PER_MONTH, d1 = d0 + DAYS_PER_MONTH - 1;
    if (d0 > s.day) break;
    const is = incomeStatement(s.ledger, d0, d1);
    const h = s.history.find((x) => x.m === m);
    monthly.push({ revenue: is.revenue, gross: is.gross, net: is.net, cashDelta: h ? h.cashEnd - h.cashStart : 0, opex: is.opex, tax: is.tax });
  }
  return { strategy: strat.name, realism, seed, bankrupt: s.bankrupt, bankruptMonth, cumProfit: cumulativeProfit(s), netWorth: netWorth(s.ledger), endCash: balance(s.ledger, 'cash'), monthly };
}
