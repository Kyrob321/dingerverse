import { test } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { runBatch } from '../src/bots/balance';

test('balance: easy', () => {
  const runs = Number(process.env.BALANCE_RUNS ?? 200);
  const t0 = Date.now();
  const rows = runBatch('easy', runs);
  mkdirSync('reports', { recursive: true });
  writeFileSync('reports/.balance-easy.json', JSON.stringify({ realism: 'easy', runs, seconds: (Date.now() - t0) / 1000, rows }, null, 1));
});
