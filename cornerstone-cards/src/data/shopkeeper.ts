// The Old Shopkeeper: rule-based templates keyed on the biggest changes. No AI calls at runtime.
import { fmt } from '../sim/money';
import { incomeStatement, sumAcct, balance } from '../sim/ledger';
import { monthlyBills, quarterRange } from '../sim/month';
import { DAYS_PER_MONTH } from './config';
import type { GameState } from '../sim/types';

export const INTRO_LINES = [
  "Well now. You must be the new owner. I ran this corner for forty years.",
  "Here is the whole trick: buy at wholesale, sell at retail, and keep a little of the difference after the bills.",
  "Start by placing an order in the back office, or tap the sealed shelf. Then open the doors and watch who walks in.",
  "I will drop by at the end of each quarter to look at the books with you. Good luck, and keep the lanterns lit.",
];

interface Change { score: number; text: string }

export function quarterNote(s: GameState, q: number): string[] {
  const [d0, d1] = quarterRange(q);
  const cur = incomeStatement(s.ledger, d0, d1);
  const prevRange = q > 0 ? quarterRange(q - 1) : null;
  const prev = prevRange ? incomeStatement(s.ledger, prevRange[0], prevRange[1]) : null;
  const changes: Change[] = [];
  const months = s.history.filter((h) => h.m >= q * 3 && h.m < q * 3 + 3);
  const margin = cur.revenue ? cur.gross / cur.revenue : 0;
  if (prev && prev.revenue) {
    const pm = prev.gross / prev.revenue;
    const dm = margin - pm;
    if (Math.abs(dm) > 0.02) changes.push({ score: Math.abs(dm) * 400, text: dm > 0 ? `Your gross margin went up from ${Math.round(pm * 100)}% to ${Math.round(margin * 100)}%. You are keeping more of every sale.` : `Your gross margin slipped from ${Math.round(pm * 100)}% to ${Math.round(margin * 100)}%. Check your prices against what the stock costs you.` });
    const dRev = cur.revenue - prev.revenue;
    changes.push({ score: (Math.abs(dRev) / prev.revenue) * 60, text: dRev >= 0 ? `Sales grew by ${fmt(dRev)} over last quarter.` : `Sales fell by ${fmt(-dRev)} from last quarter. Some of that is the season, some is up to you.` });
    // largest expense growth
    let worst = { a: '', d: 0 };
    for (const a of ['exp:wages', 'exp:utilities', 'exp:writeOff', 'exp:interest', 'exp:eventCosts'] as const) {
      const d = sumAcct(s.ledger, a, d0, d1) - sumAcct(s.ledger, a, prevRange![0], prevRange![1]);
      if (d > worst.d) worst = { a, d };
    }
    if (worst.d > 5000) changes.push({ score: worst.d / 2000, text: `${labelFor(worst.a)} grew by ${fmt(worst.d)}. Make sure it is paying for itself.` });
  } else {
    changes.push({ score: 5, text: cur.net >= 0 ? `A first quarter in the black: ${fmt(cur.net)} profit. Many new shops cannot say that.` : `A first quarter loss of ${fmt(-cur.net)}. That is common while a shop finds its feet. Watch the costs that do not sell anything.` });
  }
  const inv0 = balanceAtSafe(s, d0 - 1), inv1 = balanceAtSafe(s, d1);
  if (inv1 - inv0 > 150_000) changes.push({ score: (inv1 - inv0) / 40_000, text: `You have ${fmt(inv1 - inv0)} more money tied up in stock than three months ago. Stock on a shelf cannot pay rent.` });
  const so = months.reduce((t, h) => t + h.stockouts, 0);
  if (so > 60) changes.push({ score: so / 25, text: `Customers came looking for something you did not have ${so} times. Each one is a sale walking out the door.` });
  const gn = months.reduce((t, h) => t + h.gnProfit, 0);
  if (gn !== 0) changes.push({ score: Math.abs(gn) / 6000, text: gn > 0 ? `Game nights earned ${fmt(gn)} after prizes and wages. Players who stay to play come back to buy.` : `Game nights lost ${fmt(-gn)} after prizes and wages. Hand out fewer prizes than you take in fees.` });
  const wo = months.reduce((t, h) => t + h.writeOff, 0);
  if (wo > 0) changes.push({ score: wo / 3000, text: `You wrote off ${fmt(wo)} of old stock. The clearance bin is cheaper than the dumpster.` });
  const np = months.reduce((t, h) => t + h.newPlayers, 0);
  if (np > 0) changes.push({ score: np, text: `The demo table won you ${np} new player${np > 1 ? 's' : ''}. Those are next year's regulars.` });
  changes.sort((a, b) => b.score - a.score);
  const lines = changes.slice(0, 2).map((c) => c.text);
  const bills = monthlyBills(s);
  const cash = balance(s.ledger, 'cash');
  if (cash < bills) lines.push(`One warning: your cash (${fmt(cash)}) is below one month of bills (${fmt(bills)}). Order carefully this month.`);
  else lines.push(cur.net >= 0 ? 'Keep doing what works. And keep an eye on the books, not just the till.' : 'Cut what is not earning its keep, and you will turn the corner.');
  return lines.slice(0, 3);
}

function balanceAtSafe(s: GameState, d: number): number {
  let t = 0;
  for (const tx of s.ledger.txs) { if (tx.d > d) break; for (const [a, c] of tx.l) if (a === 'inventory') t += c; }
  return t;
}

function labelFor(a: string): string {
  return ({ 'exp:wages': 'Wages', 'exp:utilities': 'Utilities', 'exp:writeOff': 'Write-offs', 'exp:interest': 'Interest', 'exp:eventCosts': 'Event costs' } as Record<string, string>)[a] ?? a;
}

export function cashWarning(s: GameState): string | null {
  const bills = monthlyBills(s);
  const cash = balance(s.ledger, 'cash');
  if (cash < bills) return `Your cash (${fmt(cash)}) is below one month of bills (${fmt(bills)}). Rent is due on the 1st.`;
  return null;
}

export interface Grades { profit: string; cash: string; happy: string; profitWhy: string; cashWhy: string; happyWhy: string }

export function reportCard(s: GameState, q: number): Grades {
  const [d0, d1] = quarterRange(q);
  const is = incomeStatement(s.ledger, d0, d1);
  const margin = is.revenue ? is.net / is.revenue : -1;
  const g = (x: number, cuts: number[]) => (x >= cuts[0] ? 'A' : x >= cuts[1] ? 'B' : x >= cuts[2] ? 'C' : x >= cuts[3] ? 'D' : 'F');
  const profit = g(margin, [0.08, 0.04, 0.0, -0.05]);
  const months = Math.max(0.1, balance(s.ledger, 'cash') / Math.max(1, monthlyBills(s)));
  const cash = g(months, [3, 2, 1, 0.5]);
  const days = s.dayLog.filter((d) => d.d >= d0 && d.d <= d1).length || 1;
  const rep = s.shop.reputation;
  const happy = g(rep, [72, 60, 48, 38]);
  return {
    profit, cash, happy,
    profitWhy: `Net margin ${Math.round(margin * 1000) / 10}% (${fmt(is.net)} on ${fmt(is.revenue)} of sales).`,
    cashWhy: `Cash covers ${months.toFixed(1)} months of bills.`,
    happyWhy: `Reputation ${Math.round(rep)} of 100 over ${days} days.`,
  };
}

export const MONTH_DAYS = DAYS_PER_MONTH;
