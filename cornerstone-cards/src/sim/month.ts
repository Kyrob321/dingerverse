// Silent month close and quarter-end close. Bills are paid on their normal dates; no report screen except at quarter end.
import { REALISM, DAYS_PER_MONTH, REPORT_EVERY_MONTHS, NEW_PLAYER_FADE_PER_MONTH, PRODUCTS } from '../data/config';
import { monthIndex, monthName } from './calendar';
import { post as ledgerPost, balance, incomeStatement, Acct, sumAcct, balanceAt } from './ledger';
import { applyBps, monthInterest } from './money';
import { removeStock, units } from './inventory';
import { isDeadSealed, parseSku } from './market';
import type { GameState, MonthRecord } from './types';

export function monthRange(m: number): [number, number] { return [m * DAYS_PER_MONTH, (m + 1) * DAYS_PER_MONTH - 1]; }
export function quarterOfMonth(m: number): number { return Math.floor(m / REPORT_EVERY_MONTHS); }
export function quarterRange(q: number): [number, number] { return [q * REPORT_EVERY_MONTHS * DAYS_PER_MONTH, (q + 1) * REPORT_EVERY_MONTHS * DAYS_PER_MONTH - 1]; }

export interface MonthCloseResult { m: number; cashEnd: number; writeOff: number; salesTaxPaid: number; loanPaid: number; interest: number; incomeTax: number; quarterEnd: boolean }

export function closeMonth(state: GameState): MonthCloseResult {
  const cfg = REALISM[state.realism];
  const m = monthIndex(state.day);
  const day = state.day;
  const post = (k: string, memo: string, lines: [Acct, number][], x?: Record<string, number | string>) => ledgerPost(state.ledger, day, k, memo, lines, x);
  const mn = monthName(m);
  // Utilities: base plus a little per visitor and event
  const util = cfg.utilities + (state.flags.utilVar ?? 0);
  state.flags.utilVar = 0;
  post('utilities', `Utilities for ${mn}`, [['exp:utilities', util], ['cash', -util]], { base: cfg.utilities, extra: util - cfg.utilities });
  post('insurance', `Insurance for ${mn}`, [['exp:insurance', cfg.insurance], ['cash', -cfg.insurance]]);
  post('software', `Till and stock software for ${mn}`, [['exp:software', cfg.software], ['cash', -cfg.software]]);
  if (state.shop.online?.open) post('online', `Online store fees for ${mn}`, [['exp:online', 4000], ['cash', -4000]]);
  // Loan payment
  let loanPaid = 0, interest = 0;
  const loan = state.shop.loan;
  const loanBal = -balance(state.ledger, 'loan');
  if (loan && loanBal > 0) {
    interest = monthInterest(loanBal, loan.aprBps);
    let pay = loan.payment;
    if (pay - interest > loanBal) pay = loanBal + interest;
    const principal = pay - interest;
    post('loan', `Loan payment for ${mn}: ${(interest / 100).toFixed(2)} interest, ${(principal / 100).toFixed(2)} principal`, [['exp:interest', interest], ['loan', principal], ['cash', -pay]], { interest, principal });
    loan.monthsPaid++;
    loanPaid = pay;
  }
  // Sales tax remittance
  const owed = -balance(state.ledger, 'salesTaxPayable');
  if (owed > 0) post('salestax', `Sales tax collected in ${mn}, sent to the state`, [['salesTaxPayable', owed], ['cash', -owed]]);
  // Dead stock write-off
  let writeOff = 0;
  const lines: string[] = [];
  for (const k of Object.keys(state.shop.stock)) {
    const info = parseSku(k);
    if (!info || info.set === null) continue;
    if (!isDeadSealed(info.set, day + 1)) continue;
    const q = units(state.shop.stock[k]);
    if (q <= 0) continue;
    const c = removeStock(state.shop, k, q);
    writeOff += c;
    lines.push(`${q} ${PRODUCTS[info.cat].label.toLowerCase()}`);
  }
  if (writeOff > 0) post('writeoff', `Out-of-print stock written off: ${lines.join(', ')}`, [['exp:writeOff', writeOff], ['inventory', -writeOff]]);
  // Shrinkage: the month-end count finds a little stock missing
  let shrink = 0;
  if (cfg.shrinkBps > 0) {
    const [ms0, ms1] = monthRange(m);
    const sold = sumAcct(state.ledger, 'cogs:sealed', ms0, ms1) + sumAcct(state.ledger, 'cogs:accessories', ms0, ms1) + sumAcct(state.ledger, 'cogs:snacks', ms0, ms1);
    let target = applyBps(sold, cfg.shrinkBps);
    const keys = Object.keys(state.shop.stock).filter((k) => units(state.shop.stock[k]) > 0).sort();
    let guard = 0;
    while (target > 0 && keys.length && guard++ < 500) {
      const k = keys[guard % keys.length];
      if (units(state.shop.stock[k]) <= 0) continue;
      const c = removeStock(state.shop, k, 1);
      shrink += c;
      target -= c;
    }
    if (shrink > 0) post('shrink', 'Month-end count: stock lost, damaged or stolen', [['cogs:shrink', shrink], ['inventory', -shrink]]);
  }
  // Quarterly income tax estimate (and year-end true-up)
  const quarterEnd = (m + 1) % REPORT_EVERY_MONTHS === 0;
  let incomeTax = 0;
  if (quarterEnd && cfg.incomeTaxBps > 0) {
    const yearStartMonth = Math.floor(m / 12) * 12;
    const y0 = yearStartMonth * DAYS_PER_MONTH;
    const is = incomeStatement(state.ledger, y0, day);
    const taxSoFar = sumAcct(state.ledger, 'exp:incomeTax', y0, day);
    const due = applyBps(Math.max(0, is.preTax), cfg.incomeTaxBps);
    incomeTax = due - taxSoFar;
    if (incomeTax > 0) post('incometax', `Quarterly income tax estimate (${cfg.incomeTaxBps / 100}% of profit so far this year)`, [['exp:incomeTax', incomeTax], ['cash', -incomeTax]], { due, paid: taxSoFar });
    else if (incomeTax < 0) post('incometax', 'Income tax refund: profit so far this year is lower than estimated', [['exp:incomeTax', incomeTax], ['cash', -incomeTax]], { due, paid: taxSoFar });
    state.incomeTaxPaidYTD = due;
  }
  // Learn-to-play converts slowly fade if they are not kept engaged
  state.shop.wonPlayers *= 1 - NEW_PLAYER_FADE_PER_MONTH;
  // Unhappy regulars drift away
  const before = state.shop.regulars.length;
  state.shop.regulars = state.shop.regulars.filter((r) => r.mood > -4);
  const lost = before - state.shop.regulars.length;
  // History
  const [d0, d1] = monthRange(m);
  const is = incomeStatement(state.ledger, d0, d1);
  const days = state.dayLog.filter((d) => d.d >= d0 && d.d <= d1);
  const rec: MonthRecord = {
    m, revenue: is.revenue, gross: is.gross, net: is.net,
    cashStart: balanceAt(state.ledger, 'cash', d0 - 1), cashEnd: balance(state.ledger, 'cash'),
    visitors: days.reduce((t, d) => t + d.visitors, 0), reputation: Math.round(state.shop.reputation),
    stockouts: state.flags.monthStockouts ?? 0, writeOff, gnProfit: state.flags.monthGnProfit ?? 0, newPlayers: state.flags.monthNewPlayers ?? 0,
  };
  state.flags.monthStockouts = 0; state.flags.monthGnProfit = 0; state.flags.monthNewPlayers = 0;
  state.history = state.history.filter((h) => h.m !== m);
  state.history.push(rec);
  if (lost > 0) state.moments.push({ d: day, text: `${lost} unhappy regular${lost > 1 ? 's' : ''} stopped coming`, good: false });
  if (balance(state.ledger, 'cash') < 0) state.bankrupt = true;
  if (quarterEnd && !state.bankrupt) state.phase = 'quarter';
  state.flags.lastMonthClosed = m + 1;
  return { m, cashEnd: balance(state.ledger, 'cash'), writeOff, salesTaxPaid: owed, loanPaid, interest, incomeTax, quarterEnd };
}

/** Monthly fixed bills, for warnings ("cash below one month of bills"). */
export function monthlyBills(state: GameState): number {
  const cfg = REALISM[state.realism];
  let t = cfg.rent + cfg.utilities + cfg.insurance + cfg.software;
  if (state.shop.loan && balance(state.ledger, 'loan') < 0) t += state.shop.loan.payment;
  for (const s of state.shop.staff) t += Math.round(s.days.filter(Boolean).length * (s.end - s.start) * s.wage * 4 * (1 + cfg.payrollTaxBps / 10000));
  return t;
}
