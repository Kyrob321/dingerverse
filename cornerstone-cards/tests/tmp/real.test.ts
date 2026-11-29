import { test } from 'vitest';
import { runGame } from '../../src/bots/runGame';
import { strategyByName } from '../../src/bots/strategies';
test('real', () => {
  const ps: number[] = [];
  for (let i = 0; i < 40; i++) ps.push(Math.round(runGame(`bal-real-${i}`, 'real', strategyByName('reasonable')).cumProfit / 100));
  ps.sort((a, b) => a - b);
  console.log('REAL', ps.join(','), 'prof', ps.filter((x) => x > 0).length / ps.length);
}, 600000);
