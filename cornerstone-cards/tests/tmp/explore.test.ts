import { test } from 'vitest';
import { runBatch } from '../../src/bots/balance';
test('explore', () => {
  const runs = Number(process.env.RUNS ?? 12);
  for (const r of (process.env.REAL ?? 'easy,normal,real').split(',') as any) {
    const t0 = Date.now();
    for (const s of runBatch(r, runs)) console.log(r.padEnd(6), s.strategy.padEnd(22), 'profit', Math.round(s.meanProfit / 100).toString().padStart(7), 'prof%', (s.profitableShare * 100).toFixed(0).padStart(3), 'bk%', (s.bankruptShare * 100).toFixed(0).padStart(3), 'rev/mo', Math.round(s.meanMonthlyRevenue / 100).toString().padStart(6), 'gm', (s.grossMargin * 100).toFixed(1), 'nm', (s.netMargin * 100).toFixed(1), 'pcd', (s.profitCashDownShare * 100).toFixed(0));
    console.log(r, 'secs', (Date.now() - t0) / 1000);
  }
}, 3600000);
