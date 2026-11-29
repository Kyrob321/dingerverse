// Pop-ups and full screens. Only one is shown at a time; during a live day term cards appear as toast chips instead.
import type { App } from '../app';
import { h, clear, $, btn, canvasEl, Child, focusFirst } from './dom';
import { fmt } from '../sim/money';
import { incomeStatement, cashBridge, balance, ACCOUNTS, Acct, IsLine, txsFor, sumAcct, netWorth } from '../sim/ledger';
import { monthName, shortDate, clockLabel, dateLabel, isRecommendedLive, monthIndex } from '../sim/calendar';
import { quarterRange, monthRange } from '../sim/month';
import { TERM_BY_ID, TERMS } from '../data/glossary';
import { markSeen, triggerTerms } from '../sim/lessons';
import { INTRO_LINES, quarterNote, reportCard, cashWarning } from '../data/shopkeeper';
import { shopkeeperPortrait, productArt } from '../scene/art';
import { liveCash } from '../sim/day';
import { cumulativeProfit } from '../sim/metrics';
import { setOrderQty } from '../sim/orders';
import { sku } from '../sim/market';
import { newestSetOn } from '../sim/calendar';
import { inventoryCost } from '../sim/inventory';
import { MISSIONS } from '../data/missions';
import { DAYS_PER_MONTH, REALISM, REPORT_EVERY_MONTHS, PRODUCTS } from '../data/config';
import { getSet } from '../data/cards';
import { blip } from './sound';
import { standings } from './panels';
import type { Conflict, Resolution } from '../save/synced';
import type { DayStats, GameState } from '../sim/types';

const stack: { el: HTMLElement; onClose?: () => void }[] = [];
let lastFocus: HTMLElement | null = null;

export function openModal(app: App, content: Child[], opts: { wide?: boolean; onClose?: () => void; closable?: boolean; label?: string } = {}): HTMLElement {
  const ov = $('#overlay');
  if (!stack.length) lastFocus = document.activeElement as HTMLElement;
  const modal = h('div', { class: 'modal' + (opts.wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.label ?? 'Dialog' });
  if (opts.closable !== false) modal.append(h('button', { type: 'button', class: 'close ghost', 'aria-label': 'Close', onclick: () => closeOverlay(app) }, '✕'));
  modal.append(...content.flat(5).filter((x): x is Node | string => x !== null && x !== undefined && x !== false).map((x) => (typeof x === 'string' ? document.createTextNode(x) : x as Node)));
  for (const s of stack) s.el.classList.add('hidden');
  stack.push({ el: modal, onClose: opts.onClose });
  ov.appendChild(modal);
  ov.classList.remove('hidden');
  app.overlayOpen = true;
  focusFirst(modal);
  return modal;
}

export function closeOverlay(app: App): void {
  const top = stack.pop();
  if (top) top.el.remove();
  if (stack.length) { stack[stack.length - 1].el.classList.remove('hidden'); focusFirst(stack[stack.length - 1].el); }
  else { $('#overlay').classList.add('hidden'); app.overlayOpen = false; lastFocus?.focus?.(); }
  top?.onClose?.();
}

export function closeAll(app: App): void { while (stack.length) { const t = stack.pop()!; t.el.remove(); } $('#overlay').classList.add('hidden'); app.overlayOpen = false; }

export function message(app: App, title: string, text: string, then?: () => void): void {
  openModal(app, [h('h2', null, title), h('p', null, text), h('footer', null, btn('OK', () => closeOverlay(app), { class: 'primary' }))], { onClose: then, label: title });
}

export function confirm(app: App, title: string, text: string, yes: () => void): void {
  openModal(app, [h('h2', null, title), h('p', null, text), h('footer', null, btn('Cancel', () => closeOverlay(app)), btn('Yes', () => { closeOverlay(app); yes(); }, { class: 'primary' }))], { label: title });
}

// ---------- Ticker and day bar on the canvas ----------
export function renderTicker(app: App): void {
  let el = document.querySelector('.ticker') as HTMLElement | null;
  const s = app.state;
  if (!s?.run) { el?.remove(); return; }
  if (!el) { el = h('div', { class: 'ticker', 'aria-live': 'polite' }); $('#game').appendChild(el); }
  const r = s.run;
  const recent = r.ticker.filter((t) => t.t <= r.minute && t.t > r.minute - 90).slice(-2);
  const txt = recent.length ? recent : [{ t: r.minute, text: app.autoMode ? 'Running the day on Auto…' : app.paused ? 'Paused. Press Space or Resume.' : 'Shop is open.' }];
  const key = txt.map((t) => t.t + t.text).join('|') + app.paused;
  if (el.dataset.k === key) return;
  el.dataset.k = key;
  clear(el);
  for (const t of txt) el.append(h('div', null, h('span', { class: 't' }, clockLabel(t.t)), t.text));
  let ff = document.querySelector('.fastfwd') as HTMLElement | null;
  if (app.autoMode) { if (!ff) { ff = h('div', { class: 'fastfwd' }, h('div', null, '⏩ Auto day')); $('#game').appendChild(ff); } }
  else ff?.remove();
}

export function renderDayBar(app: App): void {
  let el = document.querySelector('.daybar') as HTMLElement | null;
  const s = app.state;
  if (!el) { el = h('div', { class: 'daybar' }); $('#game').appendChild(el); }
  clear(el);
  let z = document.querySelector('.zoom') as HTMLElement | null;
  if (!z) {
    z = h('div', { class: 'zoom' }, btn('+', () => app.scene?.zoomBy(1.15), { 'aria-label': 'Zoom in' }), btn('−', () => app.scene?.zoomBy(0.87), { 'aria-label': 'Zoom out' }), btn('⤢', () => app.scene?.centerCamera(), { 'aria-label': 'Fit the shop' }));
    $('#game').appendChild(z);
  }
  if (!s) return;
  if (s.phase === 'plan') {
    el.append(btn(isRecommendedLive(s.day) ? '▶ Open the doors ★' : '▶ Open the doors', () => app.startLive(), { class: 'primary' }), btn('⏩ Auto day', () => app.startAuto(1)));
  }
  if (s.termsQueue.length && s.phase !== 'run') el.append(btn(`New word: ${TERM_BY_ID[s.termsQueue[0]]?.term ?? ''}`, () => showQueuedTerms(app, true)));
  if (app.edit) el.append(h('span', { class: 'pill warn' }, 'Editing layout: tap a fixture, then a floor tile'));
}

// ---------- Day summary ----------
export function showDaySummary(app: App, st: DayStats, next: () => void): void {
  const s = app.state!;
  const rev = Object.values(st.revenue).reduce((a, b) => a + b, 0);
  const cogs = Object.values(st.cogs).reduce((a, b) => a + b, 0);
  const so = Object.entries(st.stockouts).sort((a, b) => b[1] - a[1]);
  const lines: Child[] = [];
  const catName: Record<string, string> = { sealed: 'Sealed product', singles: 'Singles', accessories: 'Accessories', snacks: 'Snacks and drinks', events: 'Event fees', online: 'Online store' };
  for (const [k, v] of Object.entries(st.revenue)) if (v) lines.push(h('tr', { class: 'indent' }, h('td', null, catName[k] ?? k), h('td', { class: 'num' }, fmt(v))));
  const d = s.day;
  const notes: Child[] = [];
  if (st.autoOrdered?.length) notes.push(h('li', null, `Weekly top-up order placed: ${st.autoOrdered.reduce((t, l) => t + l.qty, 0)} items, arriving Wednesday.`));
  if (st.delivered) notes.push(h('li', null, `Delivery: ${st.delivered.got.reduce((t, l) => t + l.qty, 0)} items arrived, paid ${fmt(st.delivered.paid)}.`, st.delivered.lottery ? ` Supply lottery: you asked for ${st.delivered.asked.reduce((t, l) => t + l.qty, 0)} and got ${st.delivered.got.reduce((t, l) => t + l.qty, 0)}.` : ''));
  if (st.gameNight) notes.push(h('li', null, st.gameNight.ran ? `Game night: ${st.gameNight.players} players, event profit ${fmt(st.gameNight.profit)} (${fmt(st.gameNight.perHead)} a head).` : `Game night did not run: ${st.gameNight.reason}.`));
  if (st.tournament) notes.push(h('li', null, st.tournament.ran ? `Release tournament: ${st.tournament.players} players, event profit ${fmt(st.tournament.profit)} (${fmt(st.tournament.perHead)} a head).` : `Tournament did not run: ${st.tournament.reason}.`));
  if (st.demo) notes.push(h('li', null, `Learn-to-play: ${st.demo.visitors} visitors, ${st.demo.won} new player${st.demo.won === 1 ? '' : 's'} won.`));
  if (st.boxesOpened) notes.push(h('li', null, `Opened ${st.boxesOpened} box${st.boxesOpened > 1 ? 'es' : ''}: ${st.singlesAdded} singles into the case.`));
  if (st.abandons) notes.push(h('li', { class: 'bad' }, `${st.abandons} people gave up waiting at the till. Longest wait ${Math.round(st.waitMax)} minutes.`));
  if (so.length) notes.push(h('li', { class: 'warn' }, `Could not find what they wanted: ${so.slice(0, 4).map(([k, n]) => `${shortSku(s, k)} (${n})`).join(', ')}.`));
  if (st.priceWalks) notes.push(h('li', null, st.priceWalks === 1 ? 'Once, someone put something back because of the price.' : `${st.priceWalks} times someone put something back because of the price.`));
  for (const n of st.thanks) notes.push(h('li', { class: 'good' }, `${n} said thanks!`));
  if (st.buylist) notes.push(h('li', null, `Bought ${st.buylist.cards} cards over the counter: ${fmt(st.buylist.cashPaid)} cash, ${fmt(st.buylist.creditGiven)} store credit.`));
  if (st.online) notes.push(h('li', null, `Online store: ${st.online.orders} orders, ${fmt(st.online.revenue)}.`));
  const cash = balance(s.ledger, 'cash');
  openModal(app, [
    h('h2', null, `Closing time · ${dateLabel(d)}`),
    h('div', { class: 'grades' },
      h('div', { class: 'grade' }, h('span', { class: 'small muted' }, 'Visitors'), h('b', null, String(st.visitors))),
      h('div', { class: 'grade' }, h('span', { class: 'small muted' }, 'Paying customers'), h('b', null, String(st.buyers))),
      h('div', { class: 'grade' }, h('span', { class: 'small muted' }, 'Sales'), h('b', null, fmt(rev, { noCents: true }))),
      h('div', { class: 'grade' }, h('span', { class: 'small muted' }, 'Happy / OK / Upset'), h('b', null, `${st.happy}/${st.ok}/${st.annoyed}`)),
    ),
    h('table', null,
      h('tr', { class: 'bold' }, h('td', null, 'Sales (revenue)'), h('td', { class: 'num' }, fmt(rev))), ...lines,
      h('tr', null, h('td', null, 'Cost of what sold'), h('td', { class: 'num' }, fmt(-cogs))),
      h('tr', { class: 'bold' }, h('td', null, 'Gross profit today'), h('td', { class: 'num' }, fmt(rev - cogs))),
      st.wages ? h('tr', null, h('td', null, 'Wages and payroll tax'), h('td', { class: 'num' }, fmt(-(st.wages + st.payrollTax)))) : null,
      st.salesTax ? h('tr', null, h('td', null, 'Sales tax collected (owed to the state)'), h('td', { class: 'num' }, fmt(st.salesTax))) : null,
      h('tr', null, h('td', null, 'Cash counted in the till and bank'), h('td', { class: 'num' }, fmt(cash))),
    ),
    notes.length ? h('ul', null, notes) : null,
    h('footer', null,
      s.rewindPoint && s.rewindsLeft > 0 ? btn(`↺ Rewind today (${s.rewindsLeft} left)`, () => app.rewind()) : null,
      btn(s.phase === 'quarter' ? 'On to the quarter report' : 'Next day', () => { closeOverlay(app); }, { class: 'primary', 'data-autofocus': '1' })),
  ], { onClose: next, label: 'Day summary' });
  blip(app.settings.sound, 'coin');
}

function shortSku(s: GameState, k: string): string {
  if (k === 'singles') return 'singles';
  const [cat, set] = k.split(':');
  const label = PRODUCTS[cat as keyof typeof PRODUCTS]?.label.toLowerCase() ?? cat;
  return set !== undefined ? `${label} (${getSet(s.town.seed, Number(set)).name})` : label;
}

export function cashWarningText(s: GameState): string | null { return s.phase === 'over' ? null : cashWarning(s); }

// ---------- Term cards ----------
export function showTerm(app: App, id: string, fromQueue: boolean, after?: () => void): void {
  const s = app.state!;
  const t = TERM_BY_ID[id];
  if (!t) return;
  let ex = '';
  try { ex = t.example(s); } catch { ex = ''; }
  openModal(app, [
    h('div', { class: 'termcard' },
      h('div', { class: 'kind' }, fromQueue ? 'New term card' : 'Term card'),
      h('h3', null, t.term),
      h('p', null, t.sentence),
      ex ? h('div', { class: 'ex' }, h('b', null, 'In your shop: '), ex) : null,
      h('p', { class: 'small muted' }, `${s.termsSeen.length + (s.termsSeen.includes(id) ? 0 : 1)} of ${TERMS.length} collected`),
    ),
    h('footer', null, btn('Got it', () => closeOverlay(app), { class: 'primary', 'data-autofocus': '1' })),
  ], { onClose: () => { markSeen(s, id); app.refreshAll(); after?.(); }, label: t.term });
  blip(app.settings.sound, 'card');
}

let shownThisBreak = 0;
/** In Plan, at most two new cards open by themselves; the rest wait behind the "New word" button. */
export function showQueuedTermsLimited(app: App): void { shownThisBreak = 0; showQueuedTerms(app, false, 2); }

export function showQueuedTerms(app: App, force = false, limit = 99): void {
  const s = app.state;
  if (!s || !s.termsQueue.length) return;
  if (s.phase === 'run' && !force) {
    const id = s.termsQueue[0];
    if (app.lastToastTerm === id) return;
    app.lastToastTerm = id;
    app.toast(`New word: ${TERM_BY_ID[id]?.term}`, { label: 'Open (G)', fn: () => showQueuedTerms(app, true) });
    return;
  }
  if (app.overlayOpen && !force) return;
  const id = s.termsQueue[0];
  shownThisBreak++;
  showTerm(app, id, true, () => { if (s.termsQueue.length && s.phase !== 'run' && shownThisBreak < limit) showQueuedTerms(app, true, limit); });
}

// ---------- Explain this ----------
export function explainTxs(app: App, title: string, accts: Acct[], d0: number, d1: number, intro: string): void {
  const s = app.state!;
  const txs = txsFor(s.ledger, accts, d0, d1);
  const set = new Set(accts);
  // group by kind and memo start
  const groups = new Map<string, { label: string; cents: number; n: number; first: number; last: number }>();
  for (const t of txs) {
    let c = 0;
    for (const [a, v] of t.l) if (set.has(a)) c += v;
    const key = t.k + '|' + (t.k === 'sales' || t.k === 'cogs' || t.k === 'wages' || t.k === 'order' ? '' : t.m);
    const g = groups.get(key) ?? { label: t.k === 'sales' ? 'Daily sales' : t.k === 'cogs' ? 'Cost of items sold each day' : t.k === 'wages' ? 'Daily wages' : t.k === 'order' ? 'Wholesale deliveries' : t.m, cents: 0, n: 0, first: t.d, last: t.d };
    g.cents += c; g.n++; g.last = t.d;
    groups.set(key, g);
  }
  const sign = (a: Acct) => (ACCOUNTS[a].kind === 'revenue' || ACCOUNTS[a].kind === 'liability' || ACCOUNTS[a].kind === 'equity' ? -1 : 1);
  const sg = accts.length ? sign(accts[0]) : 1;
  const rows = [...groups.values()].sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents)).slice(0, 30);
  const total = rows.reduce((t, g) => t + g.cents, 0);
  openModal(app, [
    h('h2', null, `Explain: ${title}`),
    h('p', null, intro),
    h('p', { class: 'small muted' }, `${shortDate(d0)} to ${shortDate(d1)} · from ${txs.length} ledger entries`),
    h('table', null, rows.map((g) => h('tr', null, h('td', null, g.label, g.n > 1 ? h('span', { class: 'small muted' }, ` (${g.n} entries, ${shortDate(g.first)} to ${shortDate(g.last)})`) : h('span', { class: 'small muted' }, ` (${shortDate(g.first)})`)), h('td', { class: 'num' }, fmt(g.cents * sg)))),
      h('tr', { class: 'bold' }, h('td', null, 'Total'), h('td', { class: 'num' }, fmt(total * sg)))),
    h('footer', null, btn('Close', () => closeOverlay(app), { class: 'primary' })),
  ], { label: `Explain ${title}` });
}

export function explainLine(app: App, l: IsLine, d0: number, d1: number): void {
  const s = app.state!;
  if (!s.seenIsLines.includes(l.key)) s.seenIsLines.push(l.key);
  if (!l.accts.length) {
    const is = incomeStatement(s.ledger, d0, d1);
    const formula = l.key === 'preTax' ? `Operating profit ${fmt(is.operating)} − loan interest ${fmt(is.interest)} = ${fmt(is.preTax)}.` : `Net income before tax ${fmt(is.preTax)} − income tax ${fmt(is.tax)} = ${fmt(is.net)}.`;
    message(app, l.label, `${l.explain} ${formula}`);
    return;
  }
  if (l.key === 'gross' || l.key === 'operating' || l.key === 'revenue' || l.key === 'cogs' || l.key === 'opex') {
    const is = incomeStatement(s.ledger, d0, d1);
    const f: Record<string, string> = {
      gross: `Revenue ${fmt(is.revenue)} − cost of goods sold ${fmt(is.cogs)} = ${fmt(is.gross)}. Gross margin: ${is.revenue ? Math.round((is.gross / is.revenue) * 100) : 0}%.`,
      operating: `Gross profit ${fmt(is.gross)} − operating expenses ${fmt(is.opex)} = ${fmt(is.operating)}.`,
      revenue: `The sum of the revenue lines above: ${fmt(is.revenue)}.`, cogs: `The sum of the cost lines above: ${fmt(is.cogs)}.`, opex: `The sum of the expense lines above: ${fmt(is.opex)}.`,
    };
    explainTxs(app, l.label, l.accts, d0, d1, `${l.explain} ${f[l.key]}`);
    return;
  }
  explainTxs(app, l.label, l.accts, d0, d1, l.explain);
}

export function explainAccount(app: App, a: Acct): void {
  const s = app.state!;
  explainTxs(app, ACCOUNTS[a].label, [a], 0, s.day, `Every entry that changed this account since the shop opened. Balance now: ${fmt(Math.abs(balance(s.ledger, a)))}.`);
}

export function explainCash(app: App): void {
  const s = app.state;
  if (!s) return;
  const live = liveCash(s);
  const booked = balance(s.ledger, 'cash');
  const extra = live - booked;
  explainTxs(app, 'Cash', ['cash'], 0, s.day, `Cash is everything that came in minus everything that went out.${extra ? ` Today's till so far (${fmt(extra)}, sales tax included) is added when you close.` : ''}`);
}

export function explainIS(app: App, d0: number, d1: number, title: string): void {
  const s = app.state!;
  const is = incomeStatement(s.ledger, d0, d1);
  openModal(app, [h('h2', null, title), isTable(app, [[d0, d1, 'Total']], is.lines.map((l) => l.key)), h('footer', null, btn('Close', () => closeOverlay(app), { class: 'primary' }))], { label: title });
}

function isTable(app: App, cols: [number, number, string][], keys: string[], onTap?: (k: string) => void): HTMLElement {
  const s = app.state!;
  const stmts = cols.map(([a, b]) => incomeStatement(s.ledger, a, b));
  const lines = stmts[stmts.length - 1].lines;
  return h('table', { class: 'small' },
    h('tr', null, h('th', null, ''), cols.map((c) => h('th', { class: 'num' }, c[2]))),
    lines.filter((l) => keys.includes(l.key)).map((l, i) => h('tr', { class: (l.bold ? 'bold ' : '') + (l.indent ? 'indent' : '') },
      h('td', null, h('button', { type: 'button', class: 'explain', onclick: () => { onTap?.(l.key); explainLine(app, l, cols[cols.length - 1][0], cols[cols.length - 1][1]); } }, l.label)),
      stmts.map((st) => { const x = st.lines.find((q) => q.key === l.key); return h('td', { class: 'num ' + ((x?.cents ?? 0) < 0 && (l.key === 'net' || l.key === 'preTax' || l.key === 'operating') ? 'bad' : '') }, fmt(x?.cents ?? 0, { noCents: true })); }),
    )),
  );
  void 0;
}

export function showCashBridge(app: App, d0: number, d1: number, title: string): void {
  const s = app.state!;
  openModal(app, [h('h2', null, `Profit vs cash: ${title}`), bridgeTable(s, d0, d1), h('footer', null, btn('Close', () => closeOverlay(app), { class: 'primary' }))], { label: 'Profit vs cash' });
}

function bridgeTable(s: GameState, d0: number, d1: number): HTMLElement {
  const br = cashBridge(s.ledger, d0, d1);
  return h('div', null,
    h('p', null, 'Profit is not the same as cash. This walks from profit to the actual change in your bank balance.'),
    h('table', null,
      h('tr', null, h('td', null, 'Cash at the start'), h('td', { class: 'num' }, fmt(br.startCash))),
      br.lines.map((l) => h('tr', { class: l.label.startsWith('Net') ? 'bold' : 'indent' }, h('td', null, l.label, h('div', { class: 'small muted' }, l.explain)), h('td', { class: 'num ' + (l.cents < 0 ? 'bad' : '') }, fmt(l.cents, { sign: true })))),
      h('tr', { class: 'bold' }, h('td', null, 'Change in cash'), h('td', { class: 'num' }, fmt(br.endCash - br.startCash, { sign: true }))),
      h('tr', null, h('td', null, 'Cash at the end'), h('td', { class: 'num' }, fmt(br.endCash))),
    ),
    br.net > 0 && br.endCash < br.startCash ? h('p', { class: 'warn' }, 'A profit, but less cash: this is normal when you buy stock or pay down a loan. It is also how profitable shops run out of money.') : null,
  );
}

// ---------- Quarter report ----------
export function showQuarterReport(app: App, done: () => void): void {
  const s = app.state!;
  const q = Math.floor(monthIndex(s.day) / REPORT_EVERY_MONTHS);
  const [d0, d1] = quarterRange(q);
  if (!s.quarterSeen.includes(q)) s.quarterSeen.push(q);
  triggerTerms(s, 'quarter');
  const steps = ['Count', 'Bills', 'Income statement', 'Profit vs cash', 'Report card', 'Old Shopkeeper', 'Next quarter'];
  let i = 0;
  let tapped = new Set<string>();
  const render = () => {
    closeAll(app);
    const nav = h('div', { class: 'steps' }, steps.map((t, j) => h('span', { class: j === i ? 'on' : '' }, t)));
    const body: Child[] = [];
    const months = [0, 1, 2].map((k) => q * 3 + k).filter((m) => m < s.months);
    if (i === 0) {
      body.push(h('h2', null, `Quarter ${q + 1} close: count the till and the stock`));
      body.push(h('p', null, 'Before the books, count what is really there.'));
      const inv = inventoryCost(s.shop);
      body.push(h('table', null,
        h('tr', null, h('td', null, 'Cash counted'), h('td', { class: 'num' }, fmt(balance(s.ledger, 'cash')))),
        h('tr', null, h('td', null, 'Stock counted, at what you paid'), h('td', { class: 'num' }, fmt(inv))),
        h('tr', null, h('td', null, 'Stock on the books'), h('td', { class: 'num' }, fmt(balance(s.ledger, 'inventory')))),
      ));
      body.push(h('p', { class: inv === balance(s.ledger, 'inventory') ? 'good' : 'bad' }, inv === balance(s.ledger, 'inventory') ? '✔ The count matches the books.' : 'The count and the books differ.'));
    } else if (i === 1) {
      body.push(h('h2', null, 'Bills, wages and taxes this quarter'));
      const rows: [string, Acct[]][] = [['Rent', ['exp:rent']], ['Utilities', ['exp:utilities']], ['Insurance', ['exp:insurance']], ['Software', ['exp:software']], ['Wages', ['exp:wages']], ['Payroll tax', ['exp:payrollTax']], ['Loan interest', ['exp:interest']], ['Income tax estimate', ['exp:incomeTax']]];
      const tax = s.ledger.txs.filter((t) => t.k === 'salestax' && t.d >= d0 && t.d <= d1).reduce((a, t) => a + (t.l.find(([x]) => x === 'cash')?.[1] ?? 0), 0);
      const princ = s.ledger.txs.filter((t) => (t.k === 'loan' || t.k === 'loanextra') && t.d >= d0 && t.d <= d1).reduce((a, t) => a + (t.l.find(([x]) => x === 'loan')?.[1] ?? 0), 0);
      body.push(h('table', null, h('tr', null, h('th', null, ''), months.map((m) => h('th', { class: 'num' }, monthName(m).slice(0, 3))), h('th', { class: 'num' }, 'Quarter')),
        rows.map(([label, accts]) => h('tr', null, h('td', null, h('button', { type: 'button', class: 'explain', onclick: () => explainTxs(app, label, accts, d0, d1, 'Each payment behind this number.') }, label)),
          months.map((m) => { const [a, b] = monthRange(m); return h('td', { class: 'num' }, fmt(accts.reduce((t, x) => t + sumAcct(s.ledger, x, a, b), 0), { noCents: true })); }),
          h('td', { class: 'num' }, fmt(accts.reduce((t, x) => t + sumAcct(s.ledger, x, d0, d1), 0), { noCents: true })))),
        h('tr', null, h('td', null, 'Sales tax sent to the state (not your money)'), months.map(() => h('td')), h('td', { class: 'num' }, fmt(-tax, { noCents: true }))),
        princ ? h('tr', null, h('td', null, 'Loan principal paid back (not a cost)'), months.map(() => h('td')), h('td', { class: 'num' }, fmt(princ, { noCents: true }))) : null,
      ));
      if ((q + 1) % 4 === 0 && REALISM[s.realism].incomeTaxBps > 0) {
        const y0 = Math.floor(q / 4) * 4 * 3 * DAYS_PER_MONTH;
        const yis = incomeStatement(s.ledger, y0, d1);
        body.push(h('div', { class: 'card hl' }, h('b', null, 'Year-end tax true-up. '), `Profit before tax for the year: ${fmt(yis.preTax)}. Tax for the year at the made-up ${REALISM[s.realism].incomeTaxBps / 100}% rate: ${fmt(Math.max(0, Math.round(yis.preTax * REALISM[s.realism].incomeTaxBps / 10000)))}. Your quarterly estimates added up to ${fmt(yis.tax)}, and this last payment (or refund) settles the difference.`));
      }
      body.push(h('p', { class: 'small muted' }, 'These were paid automatically on their normal dates. Tax rates in this game are made-up and simplified.'));
    } else if (i === 2) {
      body.push(h('h2', null, `Income statement, quarter ${q + 1}`));
      body.push(h('p', { class: 'small' }, 'Tap any line to see where it came from. Tap every line to finish a mission.'));
      const cols: [number, number, string][] = months.map((m) => { const [a, b] = monthRange(m); return [a, b, monthName(m).slice(0, 3)]; });
      cols.push([d0, d1, 'Quarter']);
      const keys = incomeStatement(s.ledger, d0, d1).lines.map((l) => l.key);
      body.push(isTable(app, cols, keys, (k) => { tapped.add(k); if (keys.every((x) => tapped.has(x))) { s.flags.readIS = 1; app.toast('You read every line of the income statement!'); } }));
    } else if (i === 3) {
      body.push(h('h2', null, 'Profit vs cash'));
      body.push(bridgeTable(s, d0, d1));
    } else if (i === 4) {
      const g = reportCard(s, q);
      body.push(h('h2', null, `Report card, quarter ${q + 1}`));
      body.push(h('div', { class: 'grades' },
        h('div', { class: 'grade' }, h('span', { class: 'small muted' }, 'Profit'), h('b', { 'aria-label': `Grade ${g.profit}` }, g.profit), h('span', { class: 'small' }, g.profitWhy)),
        h('div', { class: 'grade' }, h('span', { class: 'small muted' }, 'Cash health'), h('b', { 'aria-label': `Grade ${g.cash}` }, g.cash), h('span', { class: 'small' }, g.cashWhy)),
        h('div', { class: 'grade' }, h('span', { class: 'small muted' }, 'Customer happiness'), h('b', { 'aria-label': `Grade ${g.happy}` }, g.happy), h('span', { class: 'small' }, g.happyWhy)),
      ));
      body.push(h('p', { class: 'small muted' }, 'The winner of a game is decided on profit, not on sales.'));
    } else if (i === 5) {
      body.push(h('h2', null, 'A visit from the Old Shopkeeper'));
      const lines = quarterNote(s, q);
      s.notes.push(lines.join(' '));
      body.push(h('div', { class: 'keeper' }, canvasEl(shopkeeperPortrait(100), '', 'The Old Shopkeeper'), h('div', { class: 'speech' }, lines.map((l) => h('p', null, l)))));
    } else {
      body.push(h('h2', null, 'Plan the next quarter'));
      const humans = s.town.slots.filter((x) => x.kind === 'human').length;
      if (humans >= 2) body.push(h('p', { class: s.flags.shared ? 'good' : 'warn' }, s.flags.shared ? '✔ Your shop\'s results were shared with the town.' : 'Offline: will share when back online.'));
      body.push(standings(app, s));
      const nextQ = q + 1;
      if (nextQ * 3 < s.months) {
        const tips: string[] = [];
        for (let m = nextQ * 3; m < Math.min(s.months, nextQ * 3 + 3); m++) tips.push(`${monthName(m)}: ${({ 1: 'January is quiet after the holidays.', 2: 'February is quiet.', 7: 'July is the slowest month: school is out and people travel.', 8: 'August picks up as school gets close.', 11: 'November warms up for the holidays.', 12: 'December is the busiest month. Stock up early.', 6: 'June is steady.', 3: 'March is steady.', 4: 'April is steady.', 5: 'May is steady.', 9: 'September is back-to-school busy.', 10: 'October is average.' } as Record<number, string>)[((8 + m) % 12) + 1]}`);
        body.push(h('ul', null, tips.map((t) => h('li', null, t))));
      } else body.push(h('p', null, 'This was the last quarter. The year in review is next.'));
    }
    openModal(app, [nav, ...body, h('footer', null,
      i > 0 ? btn('Back', () => { i--; render(); }) : null,
      i < steps.length - 1 ? btn('Next', () => { i++; render(); }, { class: 'primary', 'data-autofocus': '1' }) : btn('Done', () => { closeAll(app); done(); }, { class: 'primary', 'data-autofocus': '1' }),
    )], { wide: true, closable: false, label: 'Quarter report' });
  };
  render();
}

// ---------- Game over and bankruptcy ----------
export function showBankrupt(app: App): void {
  const s = app.state!;
  openModal(app, [
    h('h2', null, 'Out of cash'),
    h('div', { class: 'keeper' }, canvasEl(shopkeeperPortrait(100), '', 'The Old Shopkeeper'), h('div', { class: 'speech' },
      h('p', null, `The bank account went below zero at the month close (${fmt(balance(s.ledger, 'cash'))}). A shop can be profitable on paper and still run out of cash.`),
      h('p', null, 'Look at the Profit vs cash screen for where the money went: usually stock that did not sell, or bills that came before the sales.'))),
    h('footer', null, s.rewindPoint && s.rewindsLeft > 0 ? btn('↺ Rewind today', () => app.rewind()) : null, btn('Year in review', () => { closeAll(app); s.phase = 'over'; showYearReview(app); }), btn('Main menu', () => { closeAll(app); s.phase = 'over'; void app.save('now'); void app.openMenu(); }, { class: 'primary' })),
  ], { closable: false, label: 'Out of cash' });
}

export function showGameOver(app: App): void {
  const s = app.state!;
  openModal(app, [
    h('h2', null, 'That is the end of the game!'),
    h('p', null, `${s.shop.name} finished with a total profit of ${fmt(cumulativeProfit(s))} and a net worth of ${fmt(netWorth(s.ledger))}.`),
    standings(app, s),
    h('footer', null, btn('Year in review', () => { closeOverlay(app); showYearReview(app); }, { class: 'primary' }), btn('Main menu', () => { closeOverlay(app); void app.openMenu(); })),
  ], { label: 'Game over' });
}

// ---------- Year in review ----------
export function showYearReview(app: App, st?: GameState): void {
  const s = st ?? app.state;
  if (!s) return;
  const hist = s.history;
  const max = Math.max(1, ...hist.map((x) => Math.abs(x.revenue)));
  const maxN = Math.max(1, ...hist.map((x) => Math.abs(x.net)));
  const good = s.moments.filter((m) => m.good).slice(-5);
  const bad = s.moments.filter((m) => !m.good).slice(-5);
  openModal(app, [
    h('h2', null, `Year in review: ${s.shop.name}`),
    h('p', null, `Total profit ${fmt(cumulativeProfit(s))} · net worth ${fmt(netWorth(s.ledger))} · reputation ${Math.round(s.shop.reputation)} · ${s.termsSeen.length} of ${TERMS.length} term cards · ${Object.keys(s.missions).length} of ${MISSIONS.length} missions`),
    h('h3', null, 'Sales by month'),
    h('div', { class: 'bars', role: 'img', 'aria-label': 'Monthly sales chart' }, hist.map((x) => h('div', { style: `height:${(x.revenue / max) * 100}%`, title: `${monthName(x.m)}: ${fmt(x.revenue)}` }))),
    h('div', { class: 'row small muted' }, hist.map((x) => h('span', { style: 'flex:1;text-align:center' }, monthName(x.m).slice(0, 1)))),
    h('h3', null, 'Profit by month'),
    h('div', { class: 'bars', role: 'img', 'aria-label': 'Monthly profit chart' }, hist.map((x) => h('div', { class: x.net < 0 ? 'neg' : '', style: `height:${(Math.abs(x.net) / maxN) * 100}%`, title: `${monthName(x.m)}: ${fmt(x.net)}` }))),
    h('div', { class: 'row', style: 'align-items:flex-start' },
      h('div', { class: 'grow card' }, h('b', null, 'Best moments'), h('ul', null, good.length ? good.map((m) => h('li', null, `${shortDate(m.d)}: ${m.text}`)) : h('li', null, 'Still to come.'))),
      h('div', { class: 'grow card' }, h('b', null, 'Hard moments'), h('ul', null, bad.length ? bad.map((m) => h('li', null, `${shortDate(m.d)}: ${m.text}`)) : h('li', null, 'None. Nice.')))),
    s.notes.length ? h('div', { class: 'keeper' }, canvasEl(shopkeeperPortrait(100), '', 'The Old Shopkeeper'), h('div', { class: 'speech' }, h('p', null, s.notes[s.notes.length - 1]))) : null,
    h('footer', null, btn('Replay this town (same seed)', () => { closeAll(app); void import('./menu').then((m) => m.showNewGame(app, { seed: s.town.seed, realism: s.realism, length: s.town.length })); }), btn('Close', () => closeOverlay(app), { class: 'primary' })),
  ], { wide: true, label: 'Year in review' });
}

// ---------- Intro and first order ----------
export function showIntro(app: App): void {
  let i = 0;
  const render = () => {
    closeAll(app);
    openModal(app, [
      h('div', { class: 'keeper' }, canvasEl(shopkeeperPortrait(100), '', 'The Old Shopkeeper'), h('div', { class: 'speech' }, h('p', null, INTRO_LINES[i]))),
      h('footer', null, btn('Skip', () => { closeAll(app); showFirstOrderHint(app); }), btn(i < INTRO_LINES.length - 1 ? 'Next' : "Let's go", () => { if (i < INTRO_LINES.length - 1) { i++; render(); } else { closeAll(app); showFirstOrderHint(app); } }, { class: 'primary', 'data-autofocus': '1' })),
    ], { closable: false, label: 'Meet the Old Shopkeeper' });
  };
  render();
}

export function showFirstOrderHint(app: App): void {
  const s = app.state!;
  if (s.day !== 0 || s.shop.orders.length) return;
  app.setTab('today');
  app.toast('Your shelves are empty. Place your opening order: it arrives this morning.');
}

/** Pre-fill a sensible opening order so the first five minutes are smooth. */
export function suggestedOpeningOrder(app: App): void {
  const s = app.state!;
  const set = newestSetOn(s.day);
  const lines: [string, number][] = [[sku('pack', set), 168], [sku('box', set), 8], [sku('starter', set), 24], ['sleeves', 30], ['deckbox', 12], ['drink', 72], ['snack', 72]];
  for (const [k, q] of lines) setOrderQty(s, k, q);
  s.shop.autoOrder = true;
  app.toast('Starter order filled in, and the weekly top-up to your par levels is on. Change anything on the Order tab, then open the doors.');
  app.setTab('order');
}

// ---------- Conflict dialog ----------
export function conflictDialog(app: App, c: Conflict): Promise<Resolution> {
  return new Promise((resolve) => {
    const t = c.theirs, m = c.mine;
    const theirsNewer = t.savedAt >= m.savedAt;
    const when = (x: number) => new Date(x).toLocaleString();
    let picked: Resolution = 'both';
    openModal(app, [
      h('h2', null, 'This game was also played on another device'),
      h('p', null, `This game was played on ${t.device || 'another device'} at ${when(t.savedAt)} (game date ${t.gameDate}, profit ${fmt(t.profitCents)}).`),
      h('p', null, `On this device: saved ${when(m.savedAt)} (game date ${m.gameDate}, profit ${fmt(m.profitCents)}).`),
      h('footer', null,
        btn('Keep that one', () => { picked = 'theirs'; closeOverlay(app); }, { class: theirsNewer ? 'primary' : '', 'data-autofocus': theirsNewer ? '1' : undefined }),
        btn('Keep this one', () => { picked = 'mine'; closeOverlay(app); }, { class: theirsNewer ? '' : 'primary', 'data-autofocus': theirsNewer ? undefined : '1' }),
        btn('Keep both as separate saves', () => { picked = 'both'; closeOverlay(app); }),
      ),
    ], { closable: false, onClose: () => resolve(picked), label: 'Save conflict' });
  });
}

// ---------- Help ----------
export function showHelp(app: App): void {
  openModal(app, [
    h('h2', null, 'How to play'),
    h('p', null, 'You run a card shop for one year (or a shorter game). Each day: plan, open the doors (live or auto), then close and count the till.'),
    h('table', { class: 'small' },
      [['WASD or arrow keys', 'Walk'], ['Click or tap a tile', 'Walk there'], ['E, or click a fixture', 'Use the fixture you stand next to'], ['Space', 'Pause or resume the day'], ['1, 2, 3', 'Speed'], ['P', 'Prices'], ['B', 'Books'], ['G', 'Glossary / open a new term card'], ['Tab', 'Walk to the next fixture (when the shop floor has focus)'], ['Esc', 'Close a panel'], ['?', 'This help'], ['Mouse wheel or pinch', 'Zoom']].map(([k, v]) => h('tr', null, h('td', null, h('b', null, k)), h('td', null, v)))),
    h('h3', null, 'Tips'),
    h('ul', null, h('li', null, 'Order weekly. Deliveries come on Wednesdays and are paid on arrival.'), h('li', null, 'Keep snacks next to the till. Run game nights on Fridays, but do not hand out all the fees as prizes.'), h('li', null, 'New sets land every six weeks. Old sets fade: mark them down before they go out of print.'), h('li', null, 'The quarterly report shows where your money really went. Tap any number to see why.')),
    h('footer', null, btn('Close', () => closeOverlay(app), { class: 'primary' })),
  ], { label: 'Help' });
}

export { productArt, REALISM, DAYS_PER_MONTH };
