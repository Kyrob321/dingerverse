// Double-entry ledger. Debits are positive, credits negative. Every transaction sums to zero.
// Every number the player sees can be traced back to transactions here.

export const ACCOUNTS = {
  cash: { label: 'Cash', kind: 'asset' },
  inventory: { label: 'Inventory (at cost)', kind: 'asset' },
  salesTaxPayable: { label: 'Sales tax owed', kind: 'liability' },
  incomeTaxPayable: { label: 'Income tax owed', kind: 'liability' },
  loan: { label: 'Loan balance', kind: 'liability' },
  storeCredit: { label: 'Store credit owed to customers', kind: 'liability' },
  ownerCapital: { label: "Owner's money put in", kind: 'equity' },
  'rev:sealed': { label: 'Sealed product sales', kind: 'revenue' },
  'rev:singles': { label: 'Singles sales', kind: 'revenue' },
  'rev:accessories': { label: 'Accessory sales', kind: 'revenue' },
  'rev:snacks': { label: 'Snack and drink sales', kind: 'revenue' },
  'rev:events': { label: 'Event entry fees', kind: 'revenue' },
  'rev:online': { label: 'Online store sales', kind: 'revenue' },
  'cogs:sealed': { label: 'Cost of sealed product sold', kind: 'cogs' },
  'cogs:singles': { label: 'Cost of singles sold', kind: 'cogs' },
  'cogs:accessories': { label: 'Cost of accessories sold', kind: 'cogs' },
  'cogs:snacks': { label: 'Cost of snacks and drinks sold', kind: 'cogs' },
  'cogs:events': { label: 'Prize packs and event product', kind: 'cogs' },
  'cogs:online': { label: 'Cost of online sales', kind: 'cogs' },
  'cogs:shrink': { label: 'Shrinkage (stock lost or stolen)', kind: 'cogs' },
  'exp:rent': { label: 'Rent', kind: 'expense' },
  'exp:utilities': { label: 'Utilities', kind: 'expense' },
  'exp:insurance': { label: 'Insurance', kind: 'expense' },
  'exp:software': { label: 'Software (till and stock app)', kind: 'expense' },
  'exp:wages': { label: 'Wages', kind: 'expense' },
  'exp:payrollTax': { label: 'Payroll tax', kind: 'expense' },
  'exp:writeOff': { label: 'Dead stock written off', kind: 'expense' },
  'exp:eventCosts': { label: 'Event costs (table rental)', kind: 'expense' },
  'exp:online': { label: 'Online store fees', kind: 'expense' },
  'exp:cardFees': { label: 'Card payment fees', kind: 'expense' },
  'exp:interest': { label: 'Loan interest', kind: 'interest' },
  'exp:incomeTax': { label: 'Income tax', kind: 'tax' },
} as const;

export type Acct = keyof typeof ACCOUNTS;
export const ACCT_LIST = Object.keys(ACCOUNTS) as Acct[];
export type Line = [Acct, number];

export interface Tx {
  i: number; // sequence id
  d: number; // game day
  k: string; // kind, e.g. 'sale', 'order', 'rent'
  m: string; // memo in plain words
  l: Line[];
  x?: Record<string, number | string>; // details for "Explain this"
}

export interface Ledger { txs: Tx[]; bal: Partial<Record<Acct, number>>; seq: number }

export function newLedger(): Ledger { return { txs: [], bal: {}, seq: 0 }; }

export function post(led: Ledger, d: number, k: string, m: string, lines: Line[], x?: Tx['x']): Tx | null {
  const clean = lines.filter(([, c]) => c !== 0);
  if (clean.length === 0) return null;
  let sum = 0;
  for (const [a, c] of clean) {
    if (!Number.isInteger(c)) throw new Error(`Non-integer cents on ${a}: ${c}`);
    if (!(a in ACCOUNTS)) throw new Error(`Unknown account ${a}`);
    sum += c;
  }
  if (sum !== 0) throw new Error(`Unbalanced transaction ${k}: ${sum}`);
  const tx: Tx = { i: led.seq++, d, k, m, l: clean };
  if (x) tx.x = x;
  led.txs.push(tx);
  for (const [a, c] of clean) led.bal[a] = (led.bal[a] ?? 0) + c;
  return tx;
}

export function balance(led: Ledger, a: Acct): number { return led.bal[a] ?? 0; }

/** Sum of an account over days [d0, d1] inclusive. */
export function sumAcct(led: Ledger, a: Acct, d0: number, d1: number): number {
  let s = 0;
  for (const tx of led.txs) {
    if (tx.d < d0 || tx.d > d1) continue;
    for (const [aa, c] of tx.l) if (aa === a) s += c;
  }
  return s;
}

/** Balance of an account at the end of day `d` (inclusive). */
export function balanceAt(led: Ledger, a: Acct, d: number): number {
  let s = 0;
  for (const tx of led.txs) {
    if (tx.d > d) continue;
    for (const [aa, c] of tx.l) if (aa === a) s += c;
  }
  return s;
}

export function txsFor(led: Ledger, accts: Acct[], d0: number, d1: number): Tx[] {
  const set = new Set(accts);
  return led.txs.filter((t) => t.d >= d0 && t.d <= d1 && t.l.some(([a]) => set.has(a)));
}

// ---------- Income statement ----------
export interface IsLine { key: string; label: string; cents: number; accts: Acct[]; bold?: boolean; indent?: boolean; explain: string }

export const REV_ACCTS: Acct[] = ['rev:sealed', 'rev:singles', 'rev:accessories', 'rev:snacks', 'rev:events', 'rev:online'];
export const COGS_ACCTS: Acct[] = ['cogs:sealed', 'cogs:singles', 'cogs:accessories', 'cogs:snacks', 'cogs:events', 'cogs:online', 'cogs:shrink'];
export const OPEX_ACCTS: Acct[] = ['exp:rent', 'exp:utilities', 'exp:insurance', 'exp:software', 'exp:cardFees', 'exp:wages', 'exp:payrollTax', 'exp:writeOff', 'exp:eventCosts', 'exp:online'];

export interface IncomeStatement {
  d0: number; d1: number;
  revenue: number; cogs: number; gross: number; opex: number; operating: number; interest: number; preTax: number; tax: number; net: number;
  lines: IsLine[];
}

export function incomeStatement(led: Ledger, d0: number, d1: number): IncomeStatement {
  const s = (a: Acct) => sumAcct(led, a, d0, d1);
  const lines: IsLine[] = [];
  let revenue = 0;
  for (const a of REV_ACCTS) {
    const v = -s(a);
    revenue += v;
    if (v !== 0 || a !== 'rev:online') lines.push({ key: a, label: ACCOUNTS[a].label, cents: v, accts: [a], indent: true, explain: 'Money customers paid you for this, not counting sales tax.' });
  }
  lines.push({ key: 'revenue', label: 'Revenue', cents: revenue, accts: REV_ACCTS, bold: true, explain: 'Everything customers paid you, before any costs. Sales tax is not included because it belongs to the state.' });
  let cogs = 0;
  for (const a of COGS_ACCTS) {
    const v = s(a);
    cogs += v;
    if (v !== 0 || (a !== 'cogs:online' && a !== 'cogs:shrink')) lines.push({ key: a, label: ACCOUNTS[a].label, cents: v, accts: [a], indent: true, explain: a === 'cogs:shrink' ? 'Stock that went missing: damaged, miscounted or stolen. Found when you count the shelves at month end. Every shop has some.' : 'What you paid the distributor for the items that left the shop.' });
  }
  lines.push({ key: 'cogs', label: 'Cost of goods sold', cents: cogs, accts: COGS_ACCTS, bold: true, explain: 'What the sold items cost you at wholesale. Unsold stock is not here; it is still inventory.' });
  const gross = revenue - cogs;
  lines.push({ key: 'gross', label: 'Gross profit', cents: gross, accts: [...REV_ACCTS, ...COGS_ACCTS], bold: true, explain: 'Revenue minus cost of goods sold. This has to pay every bill below.' });
  let opex = 0;
  for (const a of OPEX_ACCTS) {
    const v = s(a);
    opex += v;
    if (v !== 0 || (a !== 'exp:online' && a !== 'exp:eventCosts' && a !== 'exp:cardFees')) lines.push({ key: a, label: ACCOUNTS[a].label, cents: v, accts: [a], indent: true, explain: explainExpense(a) });
  }
  lines.push({ key: 'opex', label: 'Operating expenses', cents: opex, accts: OPEX_ACCTS, bold: true, explain: 'The cost of keeping the doors open, whether you sell a lot or a little.' });
  const operating = gross - opex;
  lines.push({ key: 'operating', label: 'Operating profit', cents: operating, accts: [...REV_ACCTS, ...COGS_ACCTS, ...OPEX_ACCTS], bold: true, explain: 'Gross profit minus operating expenses.' });
  const interest = s('exp:interest');
  lines.push({ key: 'exp:interest', label: 'Loan interest', cents: interest, accts: ['exp:interest'], indent: true, explain: 'The price of borrowing. Only the interest part of a loan payment is a cost. The principal part pays back the loan.' });
  const preTax = operating - interest;
  lines.push({ key: 'preTax', label: 'Net income before tax', cents: preTax, accts: [], bold: true, explain: 'Operating profit minus loan interest.' });
  const tax = s('exp:incomeTax');
  lines.push({ key: 'exp:incomeTax', label: 'Income tax', cents: tax, accts: ['exp:incomeTax'], indent: true, explain: 'Tax on profit. Shops pay estimates every quarter. Rates in this game are made-up and simplified.' });
  const net = preTax - tax;
  lines.push({ key: 'net', label: 'Net income', cents: net, accts: [], bold: true, explain: 'What is left after every cost and tax. This is the score that decides the winner.' });
  return { d0, d1, revenue, cogs, gross, opex, operating, interest, preTax, tax, net, lines };
}

function explainExpense(a: Acct): string {
  switch (a) {
    case 'exp:rent': return 'Paid on the first day of each month, busy or not. A fixed cost.';
    case 'exp:utilities': return 'Power, heat and water. A base amount plus a little more on busy days and event nights.';
    case 'exp:insurance': return 'Covers fire, theft and someone tripping on a deck box. A fixed monthly cost.';
    case 'exp:software': return 'The till and stock app. A fixed monthly cost.';
    case 'exp:wages': return 'Hours worked by part-timers times their hourly wage. Your own time is not paid here: you keep the profit instead.';
    case 'exp:payrollTax': return 'Tax the shop pays on top of wages. Made-up simplified rate.';
    case 'exp:writeOff': return 'Stock that could no longer be sold, taken off the books at month close.';
    case 'exp:eventCosts': return 'Extra event costs, like renting folding tables for a big tournament.';
    case 'exp:online': return 'Monthly fees for the online store.';
    case 'exp:cardFees': return 'Most customers pay by card. The card company keeps a small cut of each card sale.';
    default: return '';
  }
}

// ---------- Profit vs cash ----------
export interface CashBridge {
  startCash: number; endCash: number; net: number;
  inventoryChange: number; // increase in inventory (uses cash)
  salesTaxChange: number; incomeTaxChange: number; storeCreditChange: number;
  loanChange: number; ownerChange: number;
  lines: { label: string; cents: number; explain: string }[];
}

export function cashBridge(led: Ledger, d0: number, d1: number): CashBridge {
  const before = d0 - 1;
  const ch = (a: Acct) => balanceAt(led, a, d1) - balanceAt(led, a, before);
  const startCash = balanceAt(led, 'cash', before);
  const endCash = balanceAt(led, 'cash', d1);
  const net = incomeStatement(led, d0, d1).net;
  const inventoryChange = ch('inventory');
  // liabilities are credit (negative) balances; an increase in owed money is a more negative balance
  const salesTaxChange = -ch('salesTaxPayable');
  const incomeTaxChange = -ch('incomeTaxPayable');
  const storeCreditChange = -ch('storeCredit');
  const loanChange = -ch('loan');
  const ownerChange = -ch('ownerCapital');
  const lines = [
    { label: 'Net income (profit)', cents: net, explain: 'Profit from the income statement.' },
    { label: inventoryChange >= 0 ? 'Cash tied up in more stock' : 'Stock sold down (turned back into cash)', cents: -inventoryChange, explain: 'Buying stock uses cash but is not a cost until it sells. Selling old stock frees cash.' },
    { label: 'Sales tax collected but not yet paid', cents: salesTaxChange, explain: 'Sales tax sits in your till until you send it to the state. It is not your money.' },
    { label: 'Income tax owed but not yet paid', cents: incomeTaxChange, explain: 'Tax counted as a cost but not paid yet.' },
    { label: 'Store credit handed out (owed to customers)', cents: storeCreditChange, explain: 'Credit you gave instead of cash. You owe it in product later.' },
    { label: loanChange >= 0 ? 'Loan money received' : 'Loan principal paid back', cents: loanChange, explain: 'Paying back principal uses cash but is not a cost. Only interest is a cost.' },
    { label: 'Owner money put in or taken out', cents: ownerChange, explain: 'Money you added from savings.' },
  ].filter((l) => l.cents !== 0 || l.label.startsWith('Net'));
  return { startCash, endCash, net, inventoryChange, salesTaxChange, incomeTaxChange, storeCreditChange, loanChange, ownerChange, lines };
}

export function netWorth(led: Ledger): number {
  // assets minus liabilities
  return balance(led, 'cash') + balance(led, 'inventory') + balance(led, 'salesTaxPayable') + balance(led, 'incomeTaxPayable') + balance(led, 'loan') + balance(led, 'storeCredit');
}
