// Term cards. Each has one plain sentence and an example built from this player's own numbers.
import { fmt } from '../sim/money';
import { incomeStatement, cashBridge, balance } from '../sim/ledger';
import { monthIndex } from '../sim/calendar';
import { DAYS_PER_MONTH, REALISM, PRODUCTS } from './config';
import type { GameState } from '../sim/types';

export interface Term { id: string; term: string; sentence: string; example: (s: GameState) => string }

function lastMonth(s: GameState): [number, number] {
  const m = Math.max(0, monthIndex(s.day) - (s.phase === 'plan' ? 1 : 0));
  const d0 = m * DAYS_PER_MONTH;
  return [d0, Math.min(s.day, d0 + DAYS_PER_MONTH - 1)];
}
function monthIS(s: GameState) { const [a, b] = lastMonth(s); return incomeStatement(s.ledger, a, b); }
function yearIS(s: GameState) { return incomeStatement(s.ledger, 0, s.day); }
const pc = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '0%');

export const TERMS: Term[] = [
  { id: 'revenue', term: 'Revenue', sentence: 'All the money customers pay you for what you sell, before any costs.', example: (s) => `Today you took in ${fmt(dayRev(s))} in sales. That is revenue.` },
  { id: 'cogs', term: 'Cost of goods sold', sentence: 'What the items you sold cost you to buy from the distributor.', example: (s) => { const st = s.lastStats; const c = st ? Object.values(st.cogs).reduce((a, b) => a + b, 0) : 0; return `The things that left your shelves today cost you ${fmt(c)} at wholesale.`; } },
  { id: 'gross-profit', term: 'Gross profit', sentence: 'Revenue minus the cost of the goods you sold. It has to pay every other bill.', example: (s) => { const st = s.lastStats; const c = st ? Object.values(st.cogs).reduce((a, b) => a + b, 0) : 0; return `Today: ${fmt(dayRev(s))} sales minus ${fmt(c)} cost = ${fmt(dayRev(s) - c)} gross profit.`; } },
  { id: 'gross-margin', term: 'Gross margin', sentence: 'Gross profit as a share of revenue. It tells you how much of each dollar you keep before bills.', example: (s) => { const is = monthIS(s); return `This month you kept ${pc(is.gross, is.revenue)} of each sales dollar as gross profit.`; } },
  { id: 'markup', term: 'Markup vs margin', sentence: 'Markup compares profit to cost. Margin compares profit to price. Same dollars, different percent.', example: () => `A pack costs ${fmt(PRODUCTS.pack.wholesale)} and sells for ${fmt(PRODUCTS.pack.retail)}. Markup is ${pc(PRODUCTS.pack.retail - PRODUCTS.pack.wholesale, PRODUCTS.pack.wholesale)}. Margin is only ${pc(PRODUCTS.pack.retail - PRODUCTS.pack.wholesale, PRODUCTS.pack.retail)}.` },
  { id: 'wholesale', term: 'Wholesale vs retail', sentence: 'Wholesale is what you pay the distributor. Retail is what the customer pays you.', example: () => `A booster box is ${fmt(PRODUCTS.box.wholesale)} wholesale and ${fmt(PRODUCTS.box.retail)} retail.` },
  { id: 'inventory', term: 'Inventory', sentence: 'Products you own but have not sold yet. It is money sitting on your shelves.', example: (s) => `Right now ${fmt(balance(s.ledger, 'inventory'))} of your money is sitting on shelves and in the back room.` },
  { id: 'turnover', term: 'Inventory turnover', sentence: 'How many times you sell through your stock in a period. Faster is usually better.', example: (s) => { const is = monthIS(s); const inv = Math.max(1, balance(s.ledger, 'inventory')); return `This month you sold ${fmt(is.cogs)} at cost against ${fmt(inv)} of stock: about ${(is.cogs / inv).toFixed(1)} turns.`; } },
  { id: 'dead-stock', term: 'Dead stock', sentence: 'Stock nobody wants anymore. When a new set lands, the old one gets harder to sell.', example: (s) => `Old sets fade fast. Sealed product three releases old can no longer be sold and gets written off.` + (s.history.length ? ` Last write-off: ${fmt(s.history[s.history.length - 1].writeOff)}.` : '') },
  { id: 'markdown', term: 'Markdown', sentence: 'Cutting the price to sell something faster. You earn less per item but free up cash and shelf space.', example: (s) => { const off = Object.entries(s.shop.prices.clearancePct).filter(([, v]) => v > 0); return off.length ? `You marked an old set down ${off[0][1]}%. Bargain hunters are digging through the bin.` : 'Put old sets in the clearance bin to clear them before they go dead.'; } },
  { id: 'write-off', term: 'Write-off', sentence: 'Taking stock off the books because it can no longer be sold. It counts as a loss.', example: (s) => { const w = s.history.reduce((t, h) => t + h.writeOff, 0); return `So far you have written off ${fmt(w)} of unsellable stock.`; } },
  { id: 'fixed-cost', term: 'Fixed cost', sentence: 'A cost that stays the same no matter how much you sell, like rent.', example: (s) => `Your rent is ${fmt(REALISM[s.realism].rent)} a month, busy or quiet.` },
  { id: 'variable-cost', term: 'Variable cost', sentence: 'A cost that grows with how much you sell or do, like prize packs for each game night.', example: (s) => { const g = s.lastStats?.gameNight; return g?.ran ? `Last game night's prizes cost ${fmt(g.prizeCost)}. More nights, more prize cost.` : 'Prize packs and product costs rise and fall with activity.'; } },
  { id: 'overhead', term: 'Overhead', sentence: 'The costs of running the shop that are not the products themselves: rent, power, insurance, software.', example: (s) => { const c = REALISM[s.realism]; return `Your basic overhead is about ${fmt(c.rent + c.utilities + c.insurance + c.software)} a month before wages.`; } },
  { id: 'payroll', term: 'Payroll', sentence: 'The total wages you pay your staff.', example: (s) => `Today's wages came to ${fmt(s.lastStats?.wages ?? 0)}.` },
  { id: 'payroll-tax', term: 'Payroll tax', sentence: 'Tax the shop pays on top of each wage. Hiring costs more than the hourly rate.', example: (s) => `On top of ${fmt(s.lastStats?.wages ?? 0)} in wages you paid ${fmt(s.lastStats?.payrollTax ?? 0)} payroll tax (made-up rate of ${REALISM[s.realism].payrollTaxBps / 100}%).` },
  { id: 'sales-tax', term: 'Sales tax', sentence: 'Tax added to each sale that you collect for the state. It is in your till but it is not yours.', example: (s) => `You collected ${fmt(s.lastStats?.salesTax ?? 0)} in sales tax today. It goes to the state at month end.` },
  { id: 'income-tax', term: 'Income tax', sentence: 'Tax on your profit. Shops pay estimates every quarter so the bill is not a shock.', example: (s) => `This year you have paid ${fmt(s.incomeTaxPaidYTD)} toward income tax. The rates here are made-up.` },
  { id: 'net-income', term: 'Net income', sentence: 'What is left after every cost and tax. The bottom line.', example: (s) => `So far this game your net income is ${fmt(yearIS(s).net)}.` },
  { id: 'income-statement', term: 'Income statement', sentence: 'A report that starts with revenue and subtracts costs, line by line, down to net income.', example: () => 'Tap any line on it to see the sales and bills behind the number.' },
  { id: 'cash-flow', term: 'Cash flow', sentence: 'Money actually coming in and going out of your bank account.', example: (s) => { const [a, b] = lastMonth(s); const br = cashBridge(s.ledger, a, b); return `This month your cash moved ${fmt(br.endCash - br.startCash, { sign: true })}.`; } },
  { id: 'profit-vs-cash', term: 'Profit vs cash', sentence: 'You can make a profit and still have less cash, because buying stock and paying back loans use cash but are not costs.', example: (s) => { const [a, b] = lastMonth(s); const br = cashBridge(s.ledger, a, b); return `This month: profit ${fmt(br.net)}, but cash changed by ${fmt(br.endCash - br.startCash, { sign: true })}.`; } },
  { id: 'working-capital', term: 'Working capital', sentence: 'Cash and stock minus what you owe soon. The cushion that keeps the doors open.', example: (s) => { const wc = balance(s.ledger, 'cash') + balance(s.ledger, 'inventory') + balance(s.ledger, 'salesTaxPayable') + balance(s.ledger, 'storeCredit'); return `Your working capital is about ${fmt(wc)}.`; } },
  { id: 'loan', term: 'Loan: principal and interest', sentence: 'Principal is the money you borrowed. Interest is the fee for borrowing it. Only interest is a cost.', example: (s) => { const t = [...s.ledger.txs].reverse().find((x) => x.k === 'loan' && x.x); return t ? `Your last payment was ${fmt(Number(t.x!.interest))} interest and ${fmt(Number(t.x!.principal))} principal.` : 'Each payment splits into interest and principal.'; } },
  { id: 'amortization', term: 'Amortization', sentence: 'Paying a loan off in equal monthly payments. Early payments are mostly interest, later ones mostly principal.', example: (s) => s.shop.loan ? `Your payment is ${fmt(s.shop.loan.payment)} every month for ${s.shop.loan.months} months.` : 'With equal payments, the interest part shrinks every month.' },
  { id: 'reputation', term: 'Reputation', sentence: 'What people in town think of your shop. It brings more walk-ins, slowly.', example: (s) => `Your reputation is ${Math.round(s.shop.reputation)} out of 100.` },
  { id: 'foot-traffic', term: 'Foot traffic', sentence: 'How many people come through the door.', example: (s) => `${s.lastStats?.visitors ?? 0} people came in today.` },
  { id: 'conversion', term: 'Conversion rate', sentence: 'The share of visitors who buy something.', example: (s) => { const st = s.lastStats; return st ? `${st.buyers} of ${st.visitors} visitors bought something: ${pc(st.buyers, st.visitors)}.` : ''; } },
  { id: 'average-sale', term: 'Average sale', sentence: 'Revenue divided by the number of paying customers.', example: (s) => { const st = s.lastStats; return st && st.buyers ? `Today the average customer spent ${fmt(Math.round(dayRev(s) / st.buyers))}.` : ''; } },
  { id: 'attach-rate', term: 'Attach rate', sentence: 'How often a customer adds something small, like a drink or sleeves, to their main purchase.', example: (s) => { const st = s.lastStats; const a = st ? (st.unitsBySku.drink ?? 0) + (st.unitsBySku.snack ?? 0) : 0; return `Today ${a} drinks and snacks went out with other purchases. Snacks next to the till help.`; } },
  { id: 'capacity', term: 'Capacity', sentence: 'The most you can handle at once: seats, tables, people at the till.', example: (s) => { const g = s.lastStats?.gameNight; return g ? `Game night had ${g.players} players for ${g.seats} seats.` : 'Four tables seat sixteen players.'; } },
  { id: 'break-even', term: 'Break-even', sentence: 'The sales level where profit is exactly zero. Below it you lose money.', example: (s) => { const c = REALISM[s.realism]; const fixed = c.rent + c.utilities + c.insurance + c.software; return `With fixed costs of ${fmt(fixed)} and a gross margin near 35%, you need about ${fmt(Math.round(fixed / 0.35))} a month in sales to break even.`; } },
  { id: 'store-credit', term: 'Store credit liability', sentence: 'Credit you give a customer is money you owe them in product. It sits on your books as a debt.', example: (s) => `You owe customers ${fmt(-balance(s.ledger, 'storeCredit'))} in store credit.` },
  { id: 'buylist-spread', term: 'Buylist spread', sentence: 'The gap between what you pay for a card and what you sell it for. It is your margin on singles.', example: (s) => `You buy at ${s.shop.buylist.cashPct}% of market for cash or ${s.shop.buylist.creditPct}% in credit, and sell near 100%.` },
  { id: 'seasonality', term: 'Seasonality', sentence: 'Sales rise and fall with the calendar: busy holidays, slow summers.', example: () => 'December brings about 50% more shoppers. July is the slowest month.' },
  { id: 'supply-allocation', term: 'Supply allocation', sentence: 'When a hot product is short, the distributor ships each shop only part of its order.', example: (s) => { const d = s.lastStats?.delivered; if (!d?.lottery) return 'On release day you may not get everything you ordered.'; const a = d.asked.reduce((t, l) => t + l.qty, 0), g = d.got.reduce((t, l) => t + l.qty, 0); return `You asked for ${a} items and got ${g}.`; } },
  { id: 'net-worth', term: 'Net worth', sentence: 'Everything you own minus everything you owe.', example: (s) => `Cash and stock minus loans and taxes owed: ${fmt(balance(s.ledger, 'cash') + balance(s.ledger, 'inventory') + balance(s.ledger, 'loan') + balance(s.ledger, 'salesTaxPayable') + balance(s.ledger, 'storeCredit'))}.` },
  { id: 'cac', term: 'Customer acquisition cost', sentence: 'What it costs to win one new regular customer.', example: (s) => { const n = s.flags.totalNewPlayers ?? 0; const c = s.flags.demoStaffCost ?? 0; return n ? `Your demo table has won ${n} new players for ${fmt(c)} in staff time: ${fmt(Math.round(c / n))} each.` : 'Track how much demo time it takes to win a new player.'; } },
];

function dayRev(s: GameState): number {
  const st = s.lastStats;
  if (!st) return 0;
  return Object.values(st.revenue).reduce((a, b) => a + b, 0);
}

export const TERM_BY_ID: Record<string, Term> = Object.fromEntries(TERMS.map((t) => [t.id, t]));
