// Shared by the balance tests: run many games and summarize.
import { Realism } from '../data/config';
import { runGame, GameResult } from './runGame';
import { strategyByName, STRATEGIES } from './strategies';

export interface StratSummary {
  strategy: string; realism: Realism; runs: number; meanProfit: number; medianProfit: number; profitableShare: number; bankruptShare: number;
  meanMonthlyRevenue: number; grossMargin: number; netMargin: number; profitCashDownShare: number; meanEndCash: number;
}

export function summarize(results: GameResult[]): StratSummary {
  const n = results.length;
  const profits = results.map((r) => r.cumProfit).sort((a, b) => a - b);
  let rev = 0, gross = 0, net = 0, months = 0, pcd = 0;
  for (const r of results) {
    let hit = false;
    for (const m of r.monthly) { rev += m.revenue; gross += m.gross; net += m.net; months++; if (m.net > 0 && m.cashDelta < 0) hit = true; }
    if (hit) pcd++;
  }
  return {
    strategy: results[0].strategy, realism: results[0].realism, runs: n,
    meanProfit: profits.reduce((a, b) => a + b, 0) / n, medianProfit: profits[Math.floor(n / 2)],
    profitableShare: results.filter((r) => r.cumProfit > 0 && !r.bankrupt).length / n, bankruptShare: results.filter((r) => r.bankrupt).length / n,
    meanMonthlyRevenue: months ? rev / months : 0, grossMargin: rev ? gross / rev : 0, netMargin: rev ? net / rev : 0,
    profitCashDownShare: pcd / n, meanEndCash: results.reduce((t, r) => t + r.endCash, 0) / n,
  };
}

export function runBatch(realism: Realism, runs: number, strategies = STRATEGIES): StratSummary[] {
  const out: StratSummary[] = [];
  for (const s of strategies) {
    const res: GameResult[] = [];
    for (let i = 0; i < runs; i++) res.push(runGame(`bal-${realism}-${i}`, realism, strategyByName(s)));
    out.push(summarize(res));
  }
  return out;
}
