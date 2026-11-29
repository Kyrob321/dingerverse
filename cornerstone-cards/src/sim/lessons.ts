// Decide which term cards to show. Each term pops up once per save, the first time it matters.
import { TERM_BY_ID } from '../data/glossary';
import { monthIndex, newestSetOn } from './calendar';
import { incomeStatement, cashBridge } from './ledger';
import { DAYS_PER_MONTH } from '../data/config';
import type { GameState } from './types';

export type Hook = 'dayClose' | 'monthClose' | 'quarter' | 'start' | 'pricing' | 'clearance';

function want(s: GameState, ids: string[]): void {
  for (const id of ids) {
    if (!TERM_BY_ID[id]) continue;
    if (s.termsSeen.includes(id) || s.termsQueue.includes(id)) continue;
    s.termsQueue.push(id);
  }
}

export function triggerTerms(s: GameState, hook: Hook): void {
  const st = s.lastStats;
  if (hook === 'dayClose' && st) {
    if (st.delivered && st.delivered.paid > 0) want(s, ['wholesale', 'cogs']);
    const rev = Object.values(st.revenue).reduce((a, b) => a + b, 0);
    if (rev > 0) want(s, ['revenue', 'gross-profit']);
    if (s.day >= 1 && st.visitors > 0) want(s, ['foot-traffic', 'conversion']);
    if (s.day >= 2 && st.buyers >= 5) want(s, ['average-sale']);
    if (st.gameNight?.ran) want(s, ['variable-cost', 'capacity', 'attach-rate']);
    if (st.wages > 0) want(s, ['payroll', 'payroll-tax']);
    if (st.salesTax > 0 && s.day >= 3) want(s, ['sales-tax']);
    if (st.delivered?.lottery) want(s, ['supply-allocation']);
    if (st.buylist && st.buylist.cards > 0) want(s, ['buylist-spread', 'store-credit']);
    if (st.demo && st.demo.won > 0) want(s, ['cac']);
    if (s.day >= 6) want(s, ['reputation']);
    if ((st.cardFees ?? 0) > 0 && s.day >= 2) want(s, ['card-fees']);
    if (s.day >= 4) want(s, ['markup']);
    const newest = newestSetOn(s.day);
    if (newest >= 2 && Object.keys(s.shop.stock).some((k) => k.endsWith(':' + (newest - 2)) && (s.shop.stock[k].shelf + s.shop.stock[k].back) > 0)) want(s, ['dead-stock']);
    const clear = Object.entries(s.shop.prices.clearancePct).some(([set, pct]) => pct > 0 && Object.entries(st.unitsBySku).some(([k, q]) => q > 0 && k.endsWith(':' + set)));
    if (clear) want(s, ['markdown']);
  }
  if (hook === 'monthClose') {
    const m = monthIndex(s.day);
    const d0 = m * DAYS_PER_MONTH;
    const is = incomeStatement(s.ledger, d0, s.day);
    const br = cashBridge(s.ledger, d0, s.day);
    want(s, ['inventory', 'gross-margin', 'turnover', 'seasonality']);
    if (s.ledger.txs.some((t) => t.k === 'loan' && t.x)) want(s, ['loan', 'amortization']);
    if (s.ledger.txs.some((t) => t.k === 'salestax')) want(s, ['sales-tax']);
    if (s.ledger.txs.some((t) => t.k === 'writeoff')) want(s, ['write-off', 'dead-stock']);
    if (is.net > 0 && br.endCash < br.startCash) want(s, ['profit-vs-cash', 'working-capital', 'cash-flow']);
    if (is.net < 0) want(s, ['break-even']);
    if (s.ledger.txs.some((t) => t.k === 'shrink')) want(s, ['shrinkage']);
  }
  if (hook === 'quarter') {
    want(s, ['income-statement', 'net-income', 'fixed-cost', 'overhead', 'net-worth', 'cash-flow']);
    if (s.ledger.txs.some((t) => t.k === 'incometax')) want(s, ['income-tax']);
    want(s, ['break-even']);
  }
}

export function markSeen(s: GameState, id: string): void {
  s.termsQueue = s.termsQueue.filter((x) => x !== id);
  if (!s.termsSeen.includes(id)) s.termsSeen.push(id);
}
