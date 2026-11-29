import { describe, expect, test } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fmt, applyBps, loanPayment, amortization, splitEven, monthInterest } from '../src/sim/money';
import { newLedger, post, incomeStatement, cashBridge, balance, netWorth, ACCT_LIST, balanceAt } from '../src/sim/ledger';
import { newGame } from '../src/sim/state';
import { autoRunDay, nextDay, startDay, stepDay, closeDay, rewindToday } from '../src/sim/day';
import { inventoryCost } from '../src/sim/inventory';
import { cumulativeProfit } from '../src/sim/metrics';
import { setOrderQty, freeCash } from '../src/sim/orders';
import { isReleaseDay, weekday, releaseDay, newestSetOn, monthOfYear, isQuarterEnd } from '../src/sim/calendar';
import { ReasonableBot } from '../src/bots/strategies';
import { refreshBotRivals } from '../src/bots/runGame';
import { Rng } from '../src/sim/rng';
import { getSet } from '../src/data/cards';
import { REALISM, DAYS_PER_MONTH, SET_SIZE } from '../src/data/config';
import { quarterRange } from '../src/sim/month';
import type { GameState } from '../src/sim/types';

function play(seed: string, days: number, realism: 'easy' | 'normal' | 'real' = 'normal', each?: (s: GameState) => void): GameState {
  const s = newGame({ seed, slotId: 't', realism, length: 'full', shopName: 'Test', emblem: 0, color: 0, takeLoan: realism !== 'easy' });
  const bot = new ReasonableBot();
  for (let i = 0; i < days && s.phase !== 'over'; i++) {
    refreshBotRivals(s);
    bot.plan(s);
    autoRunDay(s);
    bot.observe(s);
    each?.(s);
    nextDay(s);
  }
  return s;
}

describe('money', () => {
  test('formats cents', () => {
    expect(fmt(123456)).toBe('$1,234.56');
    expect(fmt(-5)).toBe('-$0.05');
    expect(fmt(100, { sign: true })).toBe('+$1.00');
  });
  test('rates stay integer cents', () => {
    for (let c = 0; c < 2000; c += 7) for (const b of [600, 750, 800, 1000, 2000, 2400]) expect(Number.isInteger(applyBps(c, b))).toBe(true);
    expect(applyBps(10000, 600)).toBe(600);
  });
  test('loan payment matches the handoff check ($10,000 at 8% for 36 months = $313.36)', () => {
    expect(loanPayment(1_000_000, 800, 36)).toBe(31_336);
  });
  test('amortization pays the loan off exactly', () => {
    for (const [p, r, n] of [[1_000_000, 800, 36], [1_500_000, 1100, 36], [500_000, 0, 12]] as const) {
      const rows = amortization(p, r, n);
      expect(rows.reduce((t, x) => t + x.principal, 0)).toBe(p);
      expect(rows[rows.length - 1].balance).toBe(0);
      for (const row of rows) { expect(Number.isInteger(row.interest)).toBe(true); expect(row.payment).toBe(row.interest + row.principal); }
    }
    expect(monthInterest(1_000_000, 800)).toBe(6667);
  });
  test('splitEven adds back up', () => {
    expect(splitEven(1000, 3).reduce((a, b) => a + b, 0)).toBe(1000);
    expect(splitEven(-7, 4).reduce((a, b) => a + b, 0)).toBe(-7);
  });
});

describe('ledger', () => {
  test('rejects unbalanced or fractional entries', () => {
    const l = newLedger();
    expect(() => post(l, 0, 'x', 'bad', [['cash', 100], ['ownerCapital', -99]])).toThrow();
    expect(() => post(l, 0, 'x', 'bad', [['cash', 1.5], ['ownerCapital', -1.5]])).toThrow();
    post(l, 0, 'x', 'ok', [['cash', 100], ['ownerCapital', -100]]);
    expect(balance(l, 'cash')).toBe(100);
  });
});

describe('calendar', () => {
  test('releases land on Fridays, 8 per 12-month year', () => {
    let n = 0;
    for (let d = 0; d < 336; d++) if (isReleaseDay(d)) { n++; expect(weekday(d)).toBe(4); }
    expect(n).toBe(8);
    expect(releaseDay(2) - releaseDay(1)).toBe(42);
    expect(newestSetOn(0)).toBe(0);
    expect(monthOfYear(0)).toBe(9);
    expect(monthOfYear(3)).toBe(12);
  });
  test('quarter ends after months 3, 6, 9, 12', () => {
    const q: number[] = [];
    for (let d = 0; d < 336; d++) if (isQuarterEnd(d)) q.push(Math.floor(d / 28) + 1);
    expect(q).toEqual([3, 6, 9, 12]);
  });
});

describe('cards', () => {
  test('a set has 110 cards with the right rarity split, and is the same for the same seed', () => {
    const a = getSet('w', 3), b = getSet('w', 3);
    expect(a.cards.length).toBe(110);
    expect(a.cards.filter((c) => c.rarity === 'M').length).toBe(SET_SIZE.M);
    expect(a.name).toBe(b.name);
    expect(new Set(a.cards.map((c) => c.name)).size).toBe(110);
  });
});

describe('rng', () => {
  test('deterministic from seed parts', () => {
    const a = Rng.from('x', 1), b = Rng.from('x', 1);
    for (let i = 0; i < 100; i++) expect(a.u32()).toBe(b.u32());
    expect(Rng.from('x', 2).u32()).not.toBe(Rng.from('x', 1).u32());
  });
});

describe('simulation and books', () => {
  test('the first order arrives on opening day and orders cannot exceed cash', () => {
    const s = newGame({ seed: 'o', slotId: 't', realism: 'normal', length: 'full', shopName: 'T', emblem: 0, color: 0, takeLoan: false });
    expect(setOrderQty(s, 'pack:0', 48).ok).toBe(true);
    expect(s.shop.orders[0].arriveDay).toBe(0);
    expect(setOrderQty(s, 'box:0', 400).ok).toBe(false);
    expect(freeCash(s)).toBeGreaterThan(0);
    startDay(s);
    expect(s.shop.stock['pack:0'].shelf + s.shop.stock['pack:0'].back).toBe(48);
  });

  test('books reconcile every month (cash + inventory - liabilities = equity; statements add up)', () => {
    const s = play('books', DAYS_PER_MONTH * 6, 'normal', (st) => {
      // inventory account always matches the stock records after close
      expect(balance(st.ledger, 'inventory')).toBe(inventoryCost(st.shop));
      // every account sums to zero overall (double entry)
      expect(ACCT_LIST.reduce((t, a) => t + balance(st.ledger, a), 0)).toBe(0);
      if (st.day % DAYS_PER_MONTH === DAYS_PER_MONTH - 1) {
        const d0 = st.day - DAYS_PER_MONTH + 1;
        const is = incomeStatement(st.ledger, d0, st.day);
        expect(is.revenue - is.cogs).toBe(is.gross);
        expect(is.gross - is.opex - is.interest - is.tax).toBe(is.net);
        const lineSum = is.lines.filter((l) => l.indent).reduce((t, l) => t + (l.key.startsWith('rev:') ? l.cents : -l.cents), 0);
        expect(lineSum).toBe(is.net);
        const br = cashBridge(st.ledger, d0, st.day);
        expect(br.lines.reduce((t, l) => t + l.cents, 0)).toBe(br.endCash - br.startCash);
        // equity identity: net worth = owner money + all profit so far
        expect(netWorth(st.ledger)).toBe(-balance(st.ledger, 'ownerCapital') + cumulativeProfit(st));
      }
    });
    expect(s.history.length).toBe(6);
    for (const tx of s.ledger.txs) for (const [, c] of tx.l) expect(Number.isInteger(c)).toBe(true);
  });

  test('same seed and inputs give identical results', () => {
    const a = play('det', 60);
    const b = play('det', 60);
    expect(JSON.stringify(a.ledger)).toBe(JSON.stringify(b.ledger));
    expect(JSON.stringify(a.shop)).toBe(JSON.stringify(b.shop));
    const c = play('det2', 60);
    expect(JSON.stringify(c.ledger)).not.toBe(JSON.stringify(a.ledger));
  });

  test('live stepping in small steps matches auto run', () => {
    const mk = () => { const s = newGame({ seed: 'live', slotId: 't', realism: 'normal', length: 'full', shopName: 'T', emblem: 0, color: 0, takeLoan: true }); new ReasonableBot().plan(s); return s; };
    const a = mk(), b = mk();
    autoRunDay(a);
    startDay(b);
    for (let m = 480; m <= 1400; m += 3) stepDay(b, m);
    closeDay(b);
    expect(JSON.stringify(b.ledger.bal)).toBe(JSON.stringify(a.ledger.bal));
  });

  test('silent month close pays bills and loan; quarter end shows a report', () => {
    const s = play('month', DAYS_PER_MONTH * 3 - 1);
    const kinds = new Set(s.ledger.txs.map((t) => t.k));
    for (const k of ['rent', 'utilities', 'insurance', 'software', 'loan', 'salestax']) expect(kinds.has(k)).toBe(true);
    // still in month 3, last day pending: run it and the phase becomes the quarter report
    const bot = new ReasonableBot();
    bot.plan(s);
    autoRunDay(s);
    expect(s.phase).toBe('quarter');
    expect(s.ledger.txs.some((t) => t.k === 'incometax')).toBe(true);
    const [q0, q1] = quarterRange(0);
    expect(incomeStatement(s.ledger, q0, q1).revenue).toBeGreaterThan(0);
    const loanTx = s.ledger.txs.filter((t) => t.k === 'loan' && t.x);
    expect(loanTx[0].x!.interest).toBe(6667);
    expect(balanceAt(s.ledger, 'loan', 0)).toBe(-REALISM.normal.loan!.principal);
  });

  test('rewind restores the start of the day', () => {
    const s = play('rw', 3);
    const before = JSON.stringify(s.ledger);
    startDay(s);
    stepDay(s, 900);
    const r = rewindToday(s)!;
    expect(r).not.toBeNull();
    expect(JSON.stringify(r.ledger)).toBe(before);
    expect(r.rewindsLeft).toBe(s.rewindsLeft - 1);
  });
});

describe('purity', () => {
  test('the simulation never calls Math.random or touches the DOM', () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
    for (const f of [...walk('src/sim'), ...walk('src/bots'), ...walk('src/data')]) {
      const src = readFileSync(f, 'utf8');
      expect(src.includes('Math.random'), f).toBe(false);
      expect(/\bdocument\.|\bwindow\./.test(src), f).toBe(false);
    }
  });
});

describe('pace', () => {
  test('a full year is 100 to 140 active minutes at default constants', async () => {
    const { estimatePace } = await import('../src/sim/pace');
    const p = estimatePace(12);
    expect(p.perYearMin).toBeGreaterThanOrEqual(100);
    expect(p.perYearMin).toBeLessThanOrEqual(140);
  });
});
