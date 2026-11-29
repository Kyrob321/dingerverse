// Right-hand drawer (bottom sheet on phones). Every panel works with the keyboard.
import type { App } from '../app';
import { h, clear, $, btn, moneyInput, numInput, canvasEl, Child } from './dom';
import { fmt, pct } from '../sim/money';
import {
  dateLabel, shortDate, weekday, WEEKDAYS, isReleaseDay, isTournamentDay, isGameNight, isDeliveryDay, isRecommendedLive, isSchoolDay,
  newestSetOn, monthIndex, dayOfMonth, nextDeliveryDay, releaseDay, clockLabel, monthName,
} from '../sim/calendar';
import { PRODUCTS, PRICE_CATEGORIES, PriceCategory, JOBS, Job, REALISM, DAYS_PER_MONTH, SEATS_PER_TABLE, MAX_STAFF, CLOSE_MINUTE, OPEN_MINUTE, TOURNAMENT_PACKS_PER_PLAYER, LOAN_PAYDOWN_STEP, ONLINE_STORE_NET_WORTH, ONLINE_STORE_SETUP } from '../data/config';
import { getSet, cardById, FACTIONS } from '../data/cards';
import { productArt, cardFace } from '../scene/art';
import { units, singlesCount } from '../sim/inventory';
import { orderCost, setOrderQty, pendingQty, freeCash, orderableSetsWithPreorder, repeatLastOrder, arrivalFor, lineCost } from '../sim/orders';
import { parseSku, sealedMarket, sku, skuLabel, wholesale, singleMarket, singlePrice, setAge } from '../sim/market';
import { effectivePrice, priceIndex, selectionScore, serviceScore, stars, cumulativeProfit } from '../sim/metrics';
import { layoutAppeal, FIXTURE_INFO } from '../sim/layout';
import { hire, fire, weeklyStaffCost, staffHoursToday } from '../sim/staff';
import { balance, incomeStatement, cashBridge, netWorth, ACCOUNTS } from '../sim/ledger';
import { boxesInStock } from '../sim/day';
import { monthlyBills } from '../sim/month';
import { TERMS, TERM_BY_ID } from '../data/glossary';
import { MISSIONS } from '../data/missions';
import * as M from './modals';
import { startEdit, stopEdit, rotateSelected, removeSelected, addFixture } from './layoutEdit';
import { payDownLoan, openOnlineStore } from '../sim/actions';
import type { GameState } from '../sim/types';

export type Tab = 'today' | 'order' | 'prices' | 'singles' | 'staff' | 'events' | 'books' | 'shop' | 'glossary';
const TABS: [Tab, string][] = [['today', 'Today'], ['order', 'Order'], ['prices', 'Prices'], ['singles', 'Singles'], ['staff', 'Staff'], ['events', 'Events'], ['books', 'Books'], ['shop', 'Shop'], ['glossary', 'Cards']];

export function renderDrawer(app: App, focus?: string): void {
  const d = $('#drawer');
  const s = app.state;
  const scrollTop = d.querySelector('.body')?.scrollTop ?? 0;
  clear(d);
  if (!s) return;
  const handle = h('button', { type: 'button', class: 'sheet-handle', 'aria-label': 'Show or hide the panel', onclick: () => { d.classList.toggle('open'); handle.textContent = d.classList.contains('open') ? '▼ ' + tabName(app.tab) : '▲ ' + tabName(app.tab) + ' (tap to open)'; } }, d.classList.contains('open') ? '▼ ' + tabName(app.tab) : '▲ ' + tabName(app.tab) + ' (tap to open)');
  const tabs = h('div', { class: 'tabs', role: 'tablist' }, TABS.map(([t, label]) => h('button', {
    type: 'button', role: 'tab', 'aria-selected': String(app.tab === t),
    onclick: () => { app.tab = t; renderDrawer(app); d.classList.add('open'); },
  }, label)));
  const body = h('div', { class: 'body', role: 'tabpanel', 'aria-label': tabName(app.tab) });
  d.append(handle, tabs, body);
  const render: Record<Tab, (app: App, s: GameState, el: HTMLElement, focus?: string) => void> = {
    today: todayPanel, order: orderPanel, prices: pricesPanel, singles: singlesPanel, staff: staffPanel, events: eventsPanel, books: booksPanel, shop: shopPanel, glossary: glossaryPanel,
  };
  try { render[app.tab](app, s, body, focus); } catch (e) { console.error(e); body.append(h('p', { class: 'bad' }, 'This panel hit a problem. Your game is safe.')); }
  body.scrollTop = scrollTop;
}

function tabName(t: Tab): string { return TABS.find((x) => x[0] === t)?.[1] ?? ''; }

function section(title: string, ...kids: Child[]): HTMLElement { return h('div', { class: 'card' }, h('h3', { style: 'margin-top:0' }, title), ...kids); }
function explainBtn(label: Child, fn: () => void): HTMLButtonElement { return h('button', { type: 'button', class: 'explain', onclick: fn, title: 'Explain this' }, label); }

// ---------- Today ----------
function todayPanel(app: App, s: GameState, el: HTMLElement): void {
  const day = Math.min(s.day, s.months * DAYS_PER_MONTH - 1);
  el.append(h('h2', null, dateLabel(day)));
  const events: Child[] = [];
  if (isReleaseDay(day)) events.push(h('li', null, h('b', null, 'Release day! '), `${getSet(s.town.seed, newestSetOn(day)).name} goes on sale. Expect a crowd.`));
  if (isTournamentDay(day)) events.push(h('li', null, h('b', null, 'Release tournament '), `at noon (${s.shop.plan.tournament.on ? 'on' : 'off'}).`));
  if (isGameNight(day)) events.push(h('li', null, h('b', null, 'Game night '), `at 6pm (${s.shop.plan.gameNight.on ? `fee ${fmt(s.shop.plan.gameNight.fee)}` : 'off'}).`));
  if (isDeliveryDay(day)) { const due = s.shop.orders.filter((o) => o.status === 'pending' && o.arriveDay === day); events.push(h('li', null, h('b', null, 'Delivery day. '), due.length ? `${due.reduce((t, o) => t + o.lines.reduce((a, l) => a + l.qty, 0), 0)} items arriving, ${fmt(due.reduce((t, o) => t + orderCost(o.lines, day), 0))} due on arrival.` : 'Nothing on order for today.')); }
  if (dayOfMonth(day) === 0) events.push(h('li', null, h('b', null, 'Rent day: '), fmt(REALISM[s.realism].rent), ' is paid this morning.'));
  if (isSchoolDay(day)) events.push(h('li', null, 'School day: an after-school rush from 3pm.'));
  if (!events.length) events.push(h('li', null, 'A regular day.'));
  if (isRecommendedLive(day)) el.append(h('p', null, h('span', { class: 'pill warn' }, '★ Recommended live day'), ' Something special happens today. Play it live to watch it unfold.'));
  el.append(h('ul', null, events));

  if (s.phase === 'plan') {
    const first = day === 0 && !s.shop.orders.some((o) => o.status === 'delivered');
    const hasStock = Object.values(s.shop.stock).some((x) => x.shelf + x.back > 0) || s.shop.orders.some((o) => o.status === 'pending' && o.arriveDay <= day);
    if (first && !hasStock) {
      el.append(h('div', { class: 'card hl' }, h('b', null, 'First things first: your opening order. '), 'Your shelves are empty. Place your first order and it arrives this morning.', h('div', { class: 'row', style: 'margin-top:.5em' },
        btn('Fill in a starter order', () => { M.suggestedOpeningOrder(app); }, { class: 'primary' }), btn('Open the order sheet', () => app.setTab('order')))));
    }
    const p = s.shop.plan;
    el.append(section('Your plan for today',
      h('div', { class: 'field' }, h('label', { for: 'ownerjob' }, 'You (the owner) work on'), jobSelect(p.ownerJob, (j) => { p.ownerJob = j; app.refreshAll(); }, 'ownerjob')),
      h('p', { class: 'small muted' }, jobHelp(p.ownerJob)),
      boxesInStock(s.shop) > 0 ? h('div', { class: 'field' }, h('label', null, 'Booster boxes to open for singles today'), numInput(p.openBoxes, (n) => { p.openBoxes = Math.max(0, Math.min(boxesInStock(s.shop), n)); app.refreshAll(); }, { min: '0', max: String(boxesInStock(s.shop)), 'aria-label': 'Boxes to open' }), h('div', { class: 'small muted' }, p.openBoxes > 0 && !hasBoxWorker(s) ? 'Nobody is on the "open boxes" job today, so no boxes get opened.' : 'Each box takes about 90 minutes of work.')) : null,
    ));
    const canStart = !s.bankrupt;
    const nextLive = daysToNextLive(s);
    el.append(h('div', { class: 'card' },
      h('div', { class: 'row' },
        btn('▶ Open the doors (live)', () => app.startLive(), { class: isRecommendedLive(day) ? 'primary' : '', disabled: !canStart, 'data-autofocus': '1' }),
        btn('⏩ Auto day', () => app.startAuto(1), { class: isRecommendedLive(day) ? '' : 'primary', disabled: !canStart }),
      ),
      h('div', { class: 'row', style: 'margin-top:.5em' },
        btn(`⏭ Auto until the next live day (${nextLive} day${nextLive === 1 ? '' : 's'})`, () => app.startAuto(nextLive), { disabled: !canStart || nextLive < 2 }),
      ),
      h('p', { class: 'small muted' }, 'Auto runs the same shop, fast, with your plan as it is. Stock-outs and mistakes still happen. Your plan stays the same from day to day until you change it.'),
    ));
    el.append(calendarCard(s));
  } else if (s.phase === 'run' && s.run) {
    const r = s.run;
    const st = r.stats;
    const rev = Object.values(st.revenue).reduce((a, b) => a + b, 0);
    const prog = Math.min(1, (r.minute - OPEN_MINUTE) / Math.max(1, r.end - OPEN_MINUTE));
    const line = r.customers.filter((c) => c.state === 'queue').length;
    el.append(section(`Open · ${clockLabel(r.minute)}`,
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': String(Math.round(prog * 100)), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('i', { style: `width:${prog * 100}%` })),
      h('table', null,
        tr('Visitors so far', String(st.visitors)), tr('Paying customers', String(st.buyers)), tr('Sales so far', fmt(rev)),
        tr('In line at the till now', String(line) + (line >= 4 ? ' (long!)' : '')),
        tr('Could not find what they wanted', String(Object.values(st.stockouts).reduce((a, b) => a + b, 0))),
        tr('Walked away over price', String(st.priceWalks)),
      ),
      h('div', { class: 'row', style: 'margin-top:.5em' },
        btn('📦 Restock shelves from the back', () => app.restock()),
        btn(app.paused ? '▶ Resume' : '❚❚ Pause', () => app.togglePause()),
        btn('⏩ Finish the day fast', () => { app.autoMode = true; app.paused = false; app.refreshAll(); }),
      ),
      h('p', { class: 'small muted' }, 'You can change prices, staff jobs and events while the shop is open.'),
    ));
    el.append(stockCard(app, s));
  } else if (s.phase === 'over') {
    el.append(h('div', { class: 'card hl' }, h('b', null, 'This game is finished. '), `Final profit: ${fmt(cumulativeProfit(s))}.`, h('div', { class: 'row' }, btn('Year in review', () => M.showYearReview(app)), btn('Main menu', () => void app.openMenu()))));
  }
  if ((s.phase === 'run' || s.phase === 'close') && s.rewindPoint) {
    el.append(h('div', { class: 'card' }, h('div', { class: 'spread' }, h('span', null, `Rewinds left this month: ${s.rewindsLeft}`), btn('↺ Rewind today', () => app.rewind(), { disabled: s.rewindsLeft <= 0 })), h('p', { class: 'small muted' }, 'Rewind puts your shop back to the start of today. Only your own shop is affected.')));
  }
  const warn = M.cashWarningText(s);
  if (warn) el.append(h('div', { class: 'card' }, h('span', { class: 'pill bad' }, 'Cash warning'), ' ', warn));
}

function hasBoxWorker(s: GameState): boolean { return s.shop.plan.ownerJob === 'boxes' || s.shop.staff.some((x) => x.job === 'boxes' && x.days[weekday(s.day)]); }

function daysToNextLive(s: GameState): number {
  const end = s.months * DAYS_PER_MONTH;
  let n = 1;
  for (let d = s.day + 1; d < end; d++) { if (isRecommendedLive(d) || dayOfMonth(d) === 0) break; n++; }
  return Math.min(n, end - s.day);
}

function jobHelp(j: Job): string {
  return {
    till: 'You ring up customers. Short lines, happy customers.',
    floor: 'You keep shelves full and help people find things. Nobody is on the till unless a part-timer is, so the line moves slowly.',
    events: 'You get ready for events. Nobody is on the till unless a part-timer is.',
    demo: 'You teach new players at the learn-to-play table from 3 to 6pm. The till slows down.',
    boxes: 'You open booster boxes in the back and sort the singles. The till slows down.',
  }[j];
}

const JOB_LABEL: Record<Job, string> = { till: 'Till (ring up customers)', floor: 'Floor (restock and help)', events: 'Events (run game nights)', demo: 'Learn-to-play table', boxes: 'Open boxes for singles' };

function jobSelect(v: Job, on: (j: Job) => void, id?: string): HTMLSelectElement {
  const sel = h('select', { id }, JOBS.map((j) => h('option', { value: j, selected: j === v }, JOB_LABEL[j])));
  sel.addEventListener('change', () => on(sel.value as Job));
  return sel;
}

function tr(a: Child, b: Child, cls = ''): HTMLTableRowElement { return h('tr', { class: cls }, h('td', null, a), h('td', { class: 'num' }, b)); }

function calendarCard(s: GameState): HTMLElement {
  const m = monthIndex(s.day);
  const cells: Child[] = WEEKDAYS.map((w) => h('div', { style: 'background:none;border:none;min-height:0;font-weight:700' }, w));
  for (let i = 0; i < DAYS_PER_MONTH; i++) {
    const d = m * DAYS_PER_MONTH + i;
    const marks: string[] = [];
    if (isReleaseDay(d)) marks.push('New set');
    if (isTournamentDay(d)) marks.push('Tourney');
    else if (isGameNight(d)) marks.push('Game night');
    if (isDeliveryDay(d)) marks.push('Delivery');
    cells.push(h('div', { class: [d === s.day ? 'today' : '', d < s.day ? 'past' : '', isRecommendedLive(d) ? 'live' : ''].join(' '), title: marks.join(', ') }, h('b', null, String(i + 1)), isRecommendedLive(d) ? ' ★' : '', h('br'), marks.join(' · ')));
  }
  return section(`${monthName(m)} at a glance`, h('div', { class: 'cal' }, cells), h('p', { class: 'small muted' }, '★ = recommended live day (about two a month). Every other day can run on Auto.'));
}

function stockCard(app: App, s: GameState): HTMLElement {
  const rows: Child[] = [];
  const keys = Object.keys(s.shop.stock).filter((k) => units(s.shop.stock[k]) > 0 || (s.run?.stats.stockouts[k] ?? 0) > 0).sort();
  for (const k of keys) {
    const it = s.shop.stock[k];
    const info = parseSku(k)!;
    const cap = PRODUCTS[info.cat].shelfCap;
    rows.push(h('tr', null, h('td', null, skuLabel(s.town.seed, k)), h('td', { class: 'num' }, `${it.shelf}`), h('td', { class: 'num' }, `${it.back}`), h('td', null, h('div', { class: 'stockbar', 'aria-label': `Shelf ${Math.round((it.shelf / cap) * 100)}% full` }, h('i', { style: `width:${Math.min(100, (it.shelf / cap) * 100)}%` })))));
  }
  if (!rows.length) rows.push(h('tr', null, h('td', { colspan: '4' }, 'No stock. Place an order on the Order tab.')));
  return section('Stock', h('table', null, h('tr', null, h('th', null, 'Item'), h('th', { class: 'num' }, 'Shelf'), h('th', { class: 'num' }, 'Back'), h('th', null, 'Shelf full')), rows), h('p', { class: 'small muted' }, `Singles in the case: ${singlesCount(s.shop)}. Bulk commons: ${s.shop.bulk.q}.`));
}

// ---------- Order ----------
function orderPanel(app: App, s: GameState, el: HTMLElement): void {
  el.append(h('h2', null, 'Back office: weekly order'));
  if (s.phase !== 'plan' && s.phase !== 'run') { el.append(h('p', null, 'Orders open again tomorrow morning.')); return; }
  const day = s.day;
  const first = day === 0 && s.phase === 'plan' && !s.shop.orders.some((o) => o.status === 'delivered');
  const nd = nextDeliveryDay(day + 1);
  el.append(h('p', { class: 'small' }, first ? 'This first order arrives this morning, before you open.' : `Orders arrive on ${WEEKDAYS[weekday(nd)]}, ${shortDate(nd)}. You pay when they arrive. Too much stock ties up cash. Too little means empty shelves.`));
  const sold7 = soldLast7(s);
  const parRows = Object.keys(s.shop.par).map((k) => {
    const cat = k as PriceCategory;
    const sk = cat === 'pack' || cat === 'box' || cat === 'starter' ? sku(cat, newestSetOn(day)) : cat;
    return h('tr', null, h('td', null, PRODUCTS[cat].label), h('td', null, numInput(s.shop.par[k], (n) => { s.shop.par[k] = Math.max(0, Math.min(400, n)); app.refreshAll(); }, { min: '0', 'aria-label': `Par level for ${PRODUCTS[cat].label}` })), h('td', { class: 'num small' }, String(units(s.shop.stock[sk]))), h('td', { class: 'num small' }, String(sold7[sk] ?? 0)));
  });
  el.append(h('div', { class: 'card' + (s.shop.autoOrder ? '' : ' hl') },
    h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: s.shop.autoOrder, onchange: (e: Event) => { s.shop.autoOrder = (e.target as HTMLInputElement).checked; app.refreshAll(); } }), h('b', null, 'Weekly top-up: every Monday, order back up to these par levels')),
    h('p', { class: 'small muted' }, 'A par level is how many you want on hand after a delivery. Sealed product uses the newest set. Set it near what sells in a week, plus a little extra.'),
    h('table', { class: 'small' }, h('tr', null, h('th', null, 'Item'), h('th', null, 'Par'), h('th', { class: 'num' }, 'Have'), h('th', { class: 'num' }, 'Sold, 7 days')), parRows),
  ));
  const sets = orderableSetsWithPreorder(day);
  const rows: Child[] = [];
  const addRow = (k: string, note?: string) => {
    const info = parseSku(k)!;
    const p = PRODUCTS[info.cat];
    const q = pendingQty(s, k);
    const art = canvasEl(productArt(info.cat, info.set === null ? 0 : getSet(s.town.seed, info.set).faction, info.set === null ? 0 : getSet(s.town.seed, info.set).emblem, info.set === null ? '' : getSet(s.town.seed, info.set).name, 40), 'prodimg', p.label);
    const set = (n: number) => { const r = setOrderQty(s, k, n); if (!r.ok) app.toast(r.reason ?? 'Could not change the order'); app.refreshAll(); };
    const unit = wholesale(info.cat, info.set, arrivalFor(s, k));
    rows.push(h('div', { class: 'card', style: 'padding:.5em' },
      h('div', { class: 'row' }, art, h('div', { class: 'grow' }, h('b', null, skuLabel(s.town.seed, k)), note ? h('span', { class: 'pill blue', style: 'margin-left:.4em' }, note) : null,
        h('div', { class: 'small muted' }, `${fmt(unit)} each, sells for ${fmt(p.retail)} · have ${units(s.shop.stock[k])} · sold ${sold7[k] ?? 0} last 7 days`))),
      h('div', { class: 'row' },
        btn('−', () => set(q - p.orderLot), { 'aria-label': `Order ${p.orderLot} fewer` }),
        h('span', { class: 'mono', 'aria-live': 'polite' }, `${q}`),
        btn('+', () => set(q + p.orderLot), { 'aria-label': `Order ${p.orderLot} more` }),
        h('span', { class: 'small muted' }, `in lots of ${p.orderLot}`),
        h('span', { class: 'grow' }),
        h('b', null, fmt(lineCost(k, q, arrivalFor(s, k))))),
    ));
  };
  for (const { set, preorder } of sets) {
    const nm = getSet(s.town.seed, set).name;
    rows.push(h('h3', null, preorder ? `Pre-order: ${nm} (arrives ${shortDate(releaseDay(set))})` : `${nm}${set === newestSetOn(day) ? ' (newest set)' : ' (previous set)'}`));
    if (preorder && REALISM[s.realism].supply !== 'off') rows.push(h('p', { class: 'small' }, h('span', { class: 'pill warn' }, 'Supply lottery'), ' New sets are short. The distributor may ship only part of a pre-order. A good reputation helps.'));
    for (const c of ['pack', 'box', 'starter'] as const) addRow(sku(c, set), preorder ? 'pre-order' : undefined);
  }
  rows.push(h('h3', null, 'Accessories and snacks'));
  for (const c of ['sleeves', 'deckbox', 'drink', 'snack'] as const) addRow(c);
  const pending = s.shop.orders.filter((o) => o.status === 'pending');
  const total = pending.reduce((t, o) => t + orderCost(o.lines, o.arriveDay), 0);
  el.append(h('div', { class: 'card hl' },
    h('div', { class: 'spread' }, h('span', null, 'On order (all deliveries)'), h('b', null, fmt(total))),
    h('div', { class: 'spread' }, h('span', null, 'Cash not yet promised'), h('b', null, fmt(freeCash(s)))),
    h('div', { class: 'row', style: 'margin-top:.4em' }, btn('Same as last week', () => { const r = repeatLastOrder(s); if (!r.ok) app.toast(r.reason ?? ''); app.refreshAll(); }), first ? btn('Suggested starter order', () => M.suggestedOpeningOrder(app), { class: 'primary' }) : null),
  ));
  el.append(h('div', null, rows));
}

function soldLast7(s: GameState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of s.recent ?? []) for (const [k, v] of Object.entries(d)) out[k] = (out[k] ?? 0) + v;
  return out;
}

// ---------- Prices ----------
function pricesPanel(app: App, s: GameState, el: HTMLElement, focus?: string): void {
  const day = s.day;
  const newest = newestSetOn(day);
  el.append(h('h2', null, 'Prices'));
  el.append(h('p', { class: 'small' }, 'Customers compare your price to the market price. Too high and they walk. Too low and you give away your margin. ', explainBtn(`Your price index: ${Math.round(priceIndex(s.shop, day) * 100)}% of market`, () => M.message(app, 'Price index', 'Your average price compared to the market price, weighted by what sells most. 100% means you match the market. Customers and rival shops both notice it.'))));
  const rows: Child[] = [];
  for (const c of PRICE_CATEGORIES) {
    const p = PRODUCTS[c];
    const set = c === 'pack' || c === 'box' || c === 'starter' ? newest : null;
    const m = sealedMarket(c, set, day);
    const cost = wholesale(c, set, day);
    const price = s.shop.prices.cat[c];
    const margin = price > 0 ? (price - cost) / price : 0;
    rows.push(h('tr', { class: focus && fixtureCats(focus).includes(c) ? 'bold' : '' },
      h('td', null, p.label, set !== null ? h('div', { class: 'small muted' }, 'newest set') : null),
      h('td', null, moneyInput(price, (v) => { s.shop.prices.cat[c] = Math.max(1, v); app.refreshAll(); }, { 'aria-label': `${p.label} price` })),
      h('td', { class: 'num small' }, fmt(m), h('br'), h('span', { class: price > m * 1.1 ? 'bad' : price < m * 0.9 ? 'warn' : 'muted' }, `${Math.round((price / m) * 100)}%`)),
      h('td', { class: 'num small' }, explainBtn(`${Math.round(margin * 100)}%`, () => M.message(app, `Margin on ${p.label.toLowerCase()}`, `You pay ${fmt(cost)} and charge ${fmt(price)}. Margin = (price − cost) ÷ price = ${fmt(price - cost)} ÷ ${fmt(price)} = ${Math.round(margin * 100)}%. Markup = (price − cost) ÷ cost = ${cost ? Math.round(((price - cost) / cost) * 100) : 0}%.`)), h('br'), h('span', { class: 'muted' }, 'margin')),
    ));
  }
  el.append(h('table', null, h('tr', null, h('th', null, 'Item'), h('th', null, 'Your price'), h('th', { class: 'num' }, 'Market'), h('th', { class: 'num' }, 'Margin')), rows));
  el.append(h('div', { class: 'row', style: 'margin-top:.5em' }, btn('Reset to list prices', () => { for (const c of PRICE_CATEGORIES) s.shop.prices.cat[c] = PRODUCTS[c].retail; app.refreshAll(); })));
  // Clearance
  const old: Child[] = [];
  for (let set = Math.max(0, newest - 2); set < newest; set++) {
    const have = ['pack', 'box', 'starter'].reduce((t, c) => t + units(s.shop.stock[`${c}:${set}`]), 0);
    const off = s.shop.prices.clearancePct[String(set)] ?? 0;
    const age = setAge(set, day);
    const sel = h('select', { 'aria-label': `Markdown for ${getSet(s.town.seed, set).name}` }, [0, 10, 20, 30, 40, 50, 60].map((v) => h('option', { value: String(v), selected: v === off }, v === 0 ? 'No markdown' : `${v}% off`)));
    sel.addEventListener('change', () => { s.shop.prices.clearancePct[String(set)] = Number(sel.value); app.refreshAll(); });
    old.push(h('div', { class: 'card', style: 'padding:.5em' }, h('div', { class: 'spread' }, h('b', null, getSet(s.town.seed, set).name), h('span', { class: age >= 2 ? 'pill bad' : 'pill warn' }, age >= 2 ? 'Goes out of print when the next set lands' : 'Previous set')),
      h('div', { class: 'small' }, `${have} sealed items left · a pack sells for ${fmt(effectivePrice(s.shop, 'pack', set, day))} (market ${fmt(sealedMarket('pack', set, day))})`), sel));
  }
  el.append(section('Clearance bin', h('p', { class: 'small' }, 'Old sets sell slowly once a new one lands. Mark them down to clear them before they go out of print and must be written off.'), old.length ? old : h('p', { class: 'muted' }, 'No older sets yet.')));
  const lim = h('select', { 'aria-label': 'Release week limit per customer' }, [0, 2, 4, 6, 10].map((v) => h('option', { value: String(v), selected: v === s.shop.plan.releaseLimit }, v === 0 ? 'No limit' : `Max ${v} packs per customer`)));
  lim.addEventListener('change', () => { s.shop.plan.releaseLimit = Number(lim.value); app.refreshAll(); });
  el.append(section('Release week', h('p', { class: 'small' }, 'When a new set is short, a limit spreads it across more customers instead of selling out by noon.'), lim));
}

function fixtureCats(kind: string): PriceCategory[] {
  return ({ sealed: ['pack', 'box', 'starter'], accessories: ['sleeves', 'deckbox'], snacks: ['drink', 'snack'], clearance: [] } as Record<string, PriceCategory[]>)[kind] ?? [];
}

// ---------- Singles ----------
function singlesPanel(app: App, s: GameState, el: HTMLElement): void {
  const day = s.day;
  el.append(h('h2', null, 'Singles case'));
  el.append(h('p', { class: 'small' }, 'Open booster boxes, sort the cards and sell them one at a time. Singles earn a higher margin than sealed packs, but take staff time and tie up cash until they sell.'));
  const by: Record<string, { q: number; c: number; m: number }> = { U: { q: 0, c: 0, m: 0 }, R: { q: 0, c: 0, m: 0 }, M: { q: 0, c: 0, m: 0 } };
  const list: { id: string; q: number; m: number; name: string; r: string; f: number }[] = [];
  for (const [id, it] of Object.entries(s.shop.singles)) {
    const c = cardById(s.town.seed, id);
    if (!c || c.rarity === 'C') continue;
    const m = singleMarket(s.town.seed, c, day, s.realism);
    by[c.rarity].q += it.q; by[c.rarity].c += it.c; by[c.rarity].m += m * it.q;
    list.push({ id, q: it.q, m, name: c.name, r: c.rarity, f: c.faction });
  }
  const rarName = { U: 'Uncommon', R: 'Rare', M: 'Mythic' } as const;
  const rows = (['U', 'R', 'M'] as const).map((r) => h('tr', null, h('td', null, rarName[r]), h('td', { class: 'num' }, String(by[r].q)), h('td', { class: 'num' }, fmt(by[r].c)), h('td', { class: 'num' }, fmt(by[r].m)),
    h('td', null, numInput(s.shop.prices.singlesPct[r], (n) => { s.shop.prices.singlesPct[r] = Math.max(30, Math.min(200, n)); app.refreshAll(); }, { min: '30', max: '200', 'aria-label': `${rarName[r]} price as percent of market` }), '%')));
  el.append(h('table', null, h('tr', null, h('th', null, 'Rarity'), h('th', { class: 'num' }, 'Cards'), h('th', { class: 'num' }, 'Cost'), h('th', { class: 'num' }, 'Market'), h('th', null, 'Price (% of market)')), rows));
  el.append(h('p', { class: 'small muted' }, 'Flippers hunt for cards priced well under market and buy them all. Price too low and you sell your best cards for less than they are worth.'));
  el.append(h('div', { class: 'field' }, h('label', null, 'Bulk bin: price per common card'), moneyInput(s.shop.prices.bulk, (v) => { s.shop.prices.bulk = Math.max(1, v); app.refreshAll(); }, { 'aria-label': 'Bulk price per card' }), h('span', { class: 'small muted' }, ` ${s.shop.bulk.q} commons, cost ${fmt(s.shop.bulk.c)}`)));
  const p = s.shop.plan;
  el.append(section('Open boxes', h('p', { class: 'small' }, `${boxesInStock(s.shop)} sealed boxes in stock. Each takes about 90 minutes for whoever is on the "open boxes" job.`),
    s.phase === 'plan' ? h('div', { class: 'row' }, numInput(p.openBoxes, (n) => { p.openBoxes = Math.max(0, Math.min(boxesInStock(s.shop), n)); app.refreshAll(); }, { min: '0', 'aria-label': 'Boxes to open today' }), h('span', null, 'boxes to open today'), btn('I will do it myself today', () => { p.ownerJob = 'boxes'; if (p.openBoxes === 0) p.openBoxes = Math.min(2, boxesInStock(s.shop)); app.refreshAll(); })) : h('p', { class: 'muted small' }, 'Set this in the Plan phase.'),
  ));
  list.sort((a, b) => b.m - a.m);
  const grid = h('div', { class: 'row' }, list.slice(0, 12).map((x) => h('div', { style: 'text-align:center;width:72px' }, canvasEl(cardFace(x.name, x.r as 'U', x.f, 60, 84), '', `${x.name}, ${rarName[x.r as 'U']}`), h('div', { class: 'small' }, `${fmt(singlePrice(x.m, s.shop.prices.singlesPct[x.r as 'U']))}`), h('div', { class: 'small muted' }, `×${x.q}`))));
  el.append(section('Most valuable cards in the case', list.length ? grid : h('p', { class: 'muted' }, 'The case is empty. Open a box to fill it.')));
  // Buylist (stretch)
  const b = s.shop.buylist;
  el.append(section('Buylist counter (customers sell you cards)',
    h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: b.on, onchange: (e: Event) => { b.on = (e.target as HTMLInputElement).checked; app.refreshAll(); } }), 'Buy cards over the counter'),
    h('div', { class: 'row' }, h('span', null, 'Pay in cash'), numInput(b.cashPct, (n) => { b.cashPct = Math.max(10, Math.min(95, n)); app.refreshAll(); }, { 'aria-label': 'Cash buy percent' }), h('span', null, '% of market')),
    h('div', { class: 'row' }, h('span', null, 'Pay in store credit'), numInput(b.creditPct, (n) => { b.creditPct = Math.max(10, Math.min(110, n)); app.refreshAll(); }, { 'aria-label': 'Store credit buy percent' }), h('span', null, '% of market')),
    h('p', { class: 'small muted' }, 'Store credit costs you less than cash because it comes back as product, so shops pay about 20% more in credit. Credit you hand out is money you owe: it shows as a liability on the books. Sellers grade cards Mint, Good or Played, which changes what they are worth. Pay too much and flippers will sell you everything.'),
    h('p', { class: 'small' }, `Store credit owed: ${fmt(-balance(s.ledger, 'storeCredit'))}`),
  ));
}

// ---------- Staff ----------
function staffPanel(app: App, s: GameState, el: HTMLElement): void {
  const cfg = REALISM[s.realism];
  el.append(h('h2', null, 'Staff'));
  el.append(h('div', { class: 'field' }, h('label', { for: 'oj2' }, 'You (the owner) work on'), jobSelect(s.shop.plan.ownerJob, (j) => { s.shop.plan.ownerJob = j; app.refreshAll(); }, 'oj2')));
  el.append(h('p', { class: 'small' }, `A part-timer costs ${fmt(cfg.wage)} an hour${cfg.payrollTaxBps ? ` plus ${cfg.payrollTaxBps / 100}% payroll tax` : ''}. Your own time is free, but you can only be in one place.`));
  for (const m of s.shop.staff) {
    const days = h('div', { class: 'row', role: 'group', 'aria-label': `${m.name} work days` }, WEEKDAYS.map((w, i) => h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: m.days[i], onchange: (e: Event) => { m.days[i] = (e.target as HTMLInputElement).checked; app.refreshAll(); } }), w)));
    const hourSel = (v: number, on: (n: number) => void, label: string) => { const sel = h('select', { 'aria-label': label }, Array.from({ length: 15 }, (_, i) => i + 8).map((hr) => h('option', { value: String(hr), selected: hr === v }, clockLabel(hr * 60)))); sel.addEventListener('change', () => on(Number(sel.value))); return sel; };
    const hrs = m.days.filter(Boolean).length * Math.max(0, m.end - m.start);
    el.append(h('div', { class: 'card' },
      h('div', { class: 'spread' }, h('b', null, m.name), btn('Let go', () => { M.confirm(app, `Let ${m.name} go?`, 'They will stop working from today.', () => { fire(s, m.id); app.refreshAll(); }); }, { class: 'danger' })),
      h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Job'), jobSelect(m.job, (j) => { m.job = j; app.refreshAll(); })),
      days,
      h('div', { class: 'row' }, 'From', hourSel(m.start, (n) => { m.start = Math.min(n, m.end - 1); app.refreshAll(); }, 'Start time'), 'to', hourSel(m.end, (n) => { m.end = Math.max(n, m.start + 1); app.refreshAll(); }, 'End time')),
      h('p', { class: 'small muted' }, `${hrs} hours a week · about ${fmt(Math.round(hrs * m.wage * (1 + cfg.payrollTaxBps / 10000)))} a week with payroll tax · today ${staffHoursToday(m, s.day)} h`),
    ));
  }
  el.append(h('div', { class: 'row' }, btn(`Hire a part-timer (${fmt(cfg.wage)}/hour)`, () => { const m = hire(s); if (!m) app.toast(`You can have up to ${MAX_STAFF} part-timers.`); else app.toast(`${m.name} starts Thursday to Saturday, noon to 8pm. Change the schedule any time.`); app.refreshAll(); }, { disabled: s.shop.staff.length >= MAX_STAFF })));
  el.append(h('p', { class: 'small' }, `All staff: about ${fmt(weeklyStaffCost(s))} a week.`));
  el.append(h('p', { class: 'small muted' }, 'Tip: a part-timer on the till during game night lets you run the night while customers still get served.'));
}

// ---------- Events ----------
function eventsPanel(app: App, s: GameState, el: HTMLElement): void {
  const p = s.shop.plan;
  const tables = s.shop.layout.filter((f) => f.kind === 'table').length;
  const runnerSel = (v: string, on: (r: string) => void) => { const sel = h('select', { 'aria-label': 'Who runs it' }, h('option', { value: 'owner', selected: v === 'owner' }, 'You (the owner)'), s.shop.staff.map((m) => h('option', { value: m.id, selected: v === m.id }, `${m.name} (${m.start}:00 to ${m.end}:00)`))); sel.addEventListener('change', () => on(sel.value)); return sel; };
  el.append(h('h2', null, 'Events'));
  const last = lastEvent(s, 'gn');
  el.append(section('Friday game night (6 to 9pm)',
    h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: p.gameNight.on, onchange: (e: Event) => { p.gameNight.on = (e.target as HTMLInputElement).checked; app.refreshAll(); } }), 'Hold game night every Friday'),
    h('div', { class: 'row' }, 'Entry fee', moneyInput(p.gameNight.fee, (v) => { p.gameNight.fee = Math.min(5000, v); app.refreshAll(); }, { 'aria-label': 'Game night entry fee' })),
    h('div', { class: 'row' }, 'Prize packs', numInput(p.gameNight.prizePacks, (n) => { p.gameNight.prizePacks = Math.max(0, Math.min(40, n)); app.refreshAll(); }, { min: '0', 'aria-label': 'Prize packs per night' }), h('span', { class: 'small muted' }, `cost you ${fmt(p.gameNight.prizePacks * PRODUCTS.pack.wholesale)} at wholesale`)),
    h('div', { class: 'row' }, 'Run by', runnerSel(p.gameNight.runner, (r) => { p.gameNight.runner = r; app.refreshAll(); })),
    h('p', { class: 'small' }, `${tables} tables seat ${tables * SEATS_PER_TABLE}. Full fees at 16 players: ${fmt(16 * p.gameNight.fee)}. Giving away all the fees as prizes means you work for free.`),
    last ? eventResult(app, 'Last game night', last) : null,
  ));
  const lt = lastEvent(s, 'tour');
  el.append(section('Release tournament (Saturday after each new set, noon to 5pm)',
    h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: p.tournament.on, onchange: (e: Event) => { p.tournament.on = (e.target as HTMLInputElement).checked; app.refreshAll(); } }), 'Hold the release tournament'),
    h('div', { class: 'row' }, 'Entry fee', moneyInput(p.tournament.fee, (v) => { p.tournament.fee = Math.min(10000, v); app.refreshAll(); }, { 'aria-label': 'Tournament entry fee' })),
    h('div', { class: 'row' }, 'Prize packs', numInput(p.tournament.prizePacks, (n) => { p.tournament.prizePacks = Math.max(0, Math.min(96, n)); app.refreshAll(); }, { 'aria-label': 'Tournament prize packs' })),
    h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: p.tournament.extraSeats, onchange: (e: Event) => { p.tournament.extraSeats = (e.target as HTMLInputElement).checked; app.refreshAll(); } }), `Rent folding tables: +16 seats for ${fmt(6000)} (needs a second runner on the events job)`),
    h('div', { class: 'row' }, 'Run by', runnerSel(p.tournament.runner, (r) => { p.tournament.runner = r; app.refreshAll(); })),
    h('p', { class: 'small' }, `Each player opens ${TOURNAMENT_PACKS_PER_PLAYER} packs of the new set from your stock, so order extra. One runner can judge 16 players.`),
    lt ? eventResult(app, 'Last tournament', lt) : null,
  ));
  const won = s.flags.totalNewPlayers ?? 0, cost = s.flags.demoStaffCost ?? 0;
  el.append(section('Learn-to-play table (3 to 6pm)',
    h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: p.demo, onchange: (e: Event) => { p.demo = (e.target as HTMLInputElement).checked; app.refreshAll(); } }), 'Run free demos today'),
    h('p', { class: 'small' }, 'Someone must be on the "learn-to-play" job: you, or a part-timer working 3 to 6pm. Demos are free, so they cost staff time, but some visitors become regular players in the months after.'),
    h('p', { class: 'small' }, `New players won so far: ${won}. Staff time spent: ${fmt(cost)}.`, won ? ` That is ${fmt(Math.round(cost / won))} per new player (customer acquisition cost).` : ''),
  ));
}

function lastEvent(s: GameState, k: 'gn' | 'tour') { return s.lastEvents?.[k] ?? null; }

function eventResult(app: App, title: string, r: NonNullable<GameState['lastStats']>['gameNight']): HTMLElement {
  if (!r) return h('span');
  if (!r.ran) return h('p', { class: 'small bad' }, `${title}: did not run. ${r.reason ?? ''}`);
  const lines: [string, number][] = [['Entry fees', r.feeRevenue], ['Snacks and drinks (after cost)', r.attachRevenue - r.attachCost], ['Packs opened by players', -r.packsOpenedCost], ['Prize packs (at cost)', -r.prizeCost], ['Table rental', -r.extraCost], ['Runner wages', -r.runnerCost]];
  return h('div', { class: 'card', style: 'background:#fffdf6' }, h('b', null, `${title}: ${r.players} of ${r.seats} seats`), h('table', null, lines.filter(([, v]) => v !== 0).map(([a, v]) => tr(a, fmt(v))), tr(h('b', null, 'Event profit'), h('b', null, fmt(r.profit))), tr('Profit per player', explainBtn(fmt(r.perHead), () => M.message(app, 'Profit per player', `Event profit ${fmt(r.profit)} ÷ ${r.players} players = ${fmt(r.perHead)} each. A full room only helps if each seat earns something.`)))));
}

// ---------- Books ----------
function booksPanel(app: App, s: GameState, el: HTMLElement): void {
  const led = s.ledger;
  const m = monthIndex(Math.min(s.day, s.months * DAYS_PER_MONTH - 1));
  const d0 = m * DAYS_PER_MONTH;
  const d1 = s.day;
  el.append(h('h2', null, 'Books'));
  const loanBal = -balance(led, 'loan');
  el.append(section('Right now',
    h('table', null,
      tr(explainBtn('Cash', () => M.explainAccount(app, 'cash')), fmt(balance(led, 'cash'))),
      tr(explainBtn('Inventory at cost', () => M.explainAccount(app, 'inventory')), fmt(balance(led, 'inventory'))),
      tr(explainBtn('Sales tax owed to the state', () => M.explainAccount(app, 'salesTaxPayable')), fmt(-balance(led, 'salesTaxPayable'))),
      loanBal ? tr(explainBtn('Loan balance', () => M.explainAccount(app, 'loan')), fmt(loanBal)) : null,
      -balance(led, 'storeCredit') ? tr(explainBtn('Store credit owed', () => M.explainAccount(app, 'storeCredit')), fmt(-balance(led, 'storeCredit'))) : null,
      tr(h('b', null, explainBtn('Net worth', () => M.message(app, 'Net worth', 'Cash plus stock at cost, minus everything you owe (loan, sales tax, store credit).'))), h('b', null, fmt(netWorth(led)))),
      tr(explainBtn('Profit so far this game', () => M.explainIS(app, 0, d1, 'Profit so far this game')), fmt(cumulativeProfit(s))),
      tr('Monthly bills (rent, utilities, insurance, software, loan, staff)', fmt(monthlyBills(s))),
    ),
    loanBal > 0 ? h('div', { class: 'row', style: 'margin-top:.4em' }, btn(`Pay ${fmt(LOAN_PAYDOWN_STEP)} extra on the loan`, () => { const r = payDownLoan(s, LOAN_PAYDOWN_STEP); app.toast(r.ok ? `Paid ${fmt(r.paid)} of principal. Less interest from now on.` : r.reason); app.refreshAll(); })) : null,
  ));
  const is = incomeStatement(led, d0, d1);
  el.append(section(`${monthName(m)} so far`,
    h('table', null, is.lines.filter((l) => l.bold || l.cents !== 0).map((l) => h('tr', { class: (l.bold ? 'bold ' : '') + (l.indent ? 'indent' : '') }, h('td', null, explainBtn(l.label, () => M.explainLine(app, l, d0, d1))), h('td', { class: 'num' }, fmt(l.cents))))),
    h('p', { class: 'small muted' }, 'The full income statement, report card and a visit from the Old Shopkeeper come at the end of each quarter (every 3 months).'),
    h('div', { class: 'row' }, btn('Profit vs cash this month', () => M.showCashBridge(app, d0, d1, `${monthName(m)} so far`))),
  ));
  // standings
  el.append(standings(app, s));
  // history
  if (s.history.length) {
    el.append(section('Month by month', h('table', null, h('tr', null, h('th', null, 'Month'), h('th', { class: 'num' }, 'Sales'), h('th', { class: 'num' }, 'Profit'), h('th', { class: 'num' }, 'Cash change')),
      s.history.map((x) => h('tr', null, h('td', null, monthName(x.m)), h('td', { class: 'num' }, fmt(x.revenue, { noCents: true })), h('td', { class: 'num ' + (x.net < 0 ? 'bad' : '') }, fmt(x.net, { noCents: true })), h('td', { class: 'num' }, fmt(x.cashEnd - x.cashStart, { sign: true, noCents: true })))))));
  }
  // ledger
  const txs = led.txs.slice(-40).reverse();
  el.append(section('Ledger (latest 40 entries)', h('table', { class: 'small' }, txs.map((t) => {
    const cash = t.l.filter(([a]) => a === 'cash').reduce((x, [, c]) => x + c, 0);
    return h('tr', null, h('td', null, shortDate(t.d)), h('td', null, t.m), h('td', { class: 'num ' + (cash < 0 ? 'bad' : cash > 0 ? 'good' : '') }, cash ? fmt(cash, { sign: true }) : '·'));
  })), h('p', { class: 'small muted' }, 'The right column is the cash effect. Every entry balances: money out of one account goes into another.')));
  // online store (grow)
  if (!s.shop.online && netWorth(led) >= ONLINE_STORE_NET_WORTH) {
    el.append(section('Grow: open an online store', h('p', { class: 'small' }, `Your net worth passed ${fmt(ONLINE_STORE_NET_WORTH)}. An online store sells singles and sealed to the whole country, for ${fmt(ONLINE_STORE_SETUP)} to set up and ${fmt(4000)} a month in fees. More sales, more risk.`), btn('Open the online store', () => { const r = openOnlineStore(s); app.toast(r.ok ? 'Your online store is open.' : r.reason); app.refreshAll(); })));
  } else if (s.shop.online) el.append(section('Online store', h('p', { class: 'small' }, `Open since ${shortDate(s.shop.online.openedDay)}. It sells from the same stock as the shop.`)));
  void ACCOUNTS; void pct; void serviceScore; void selectionScore; void stars;
}

export function standings(app: App, s: GameState): HTMLElement {
  const mine = { name: s.shop.name, profit: cumulativeProfit(s), nw: netWorth(s.ledger), rep: Math.round(s.shop.reputation), note: 'you, live' };
  const rows = [mine, ...s.rivals.map((r) => ({ name: r.name, profit: r.cumProfit, nw: r.netWorth, rep: r.reputation, note: `${r.bot ? 'computer, ' : ''}month ${r.month + 1}` }))];
  rows.sort((a, b) => b.profit - a.profit);
  return section('Town standings (by total profit)',
    h('table', null, h('tr', null, h('th', null, '#'), h('th', null, 'Shop'), h('th', { class: 'num' }, 'Profit'), h('th', { class: 'num' }, 'Net worth'), h('th', { class: 'num' }, 'Rep')),
      rows.map((r, i) => h('tr', { class: r === mine ? 'bold' : '' }, h('td', null, String(i + 1)), h('td', null, r.name, h('div', { class: 'small muted' }, r.note)), h('td', { class: 'num' }, fmt(r.profit, { noCents: true })), h('td', { class: 'num' }, fmt(r.nw, { noCents: true })), h('td', { class: 'num' }, String(r.rep))))),
    app.rivalNote ? h('p', { class: 'small warn' }, app.rivalNote) : null,
    h('p', { class: 'small muted' }, 'Customers compare you with what they remember of each rival: their last finished month. The winner is whoever earns the most profit, not whoever sells the most.'),
  );
}

// ---------- Shop (layout, name, missions) ----------
function shopPanel(app: App, s: GameState, el: HTMLElement): void {
  const ap = layoutAppeal(s.shop.layout);
  el.append(h('h2', null, 'Your shop'));
  const nameIn = h('input', { type: 'text', value: s.shop.name, maxlength: '30', 'aria-label': 'Shop name' });
  nameIn.addEventListener('change', () => { s.shop.name = nameIn.value.trim().slice(0, 30) || s.shop.name; app.refreshAll(); });
  el.append(h('div', { class: 'field' }, h('label', null, 'Shop name'), nameIn));
  el.append(section(`Layout appeal: ${ap.score} / 100`, h('table', { class: 'small' }, ap.parts.map((p) => tr(p.label, p.points > 0 ? `+${p.points}` : String(p.points)))),
    h('p', { class: 'small muted' }, `Add-on sales boost from placement: +${Math.round(ap.attachBoost * 100)}%. Snacks right next to the till sell more drinks and snacks.`),
    app.edit ? h('div', null,
      h('p', { class: 'small' }, app.edit.selected ? 'Now tap an empty floor tile to move it there.' : 'Tap a fixture on the floor to pick it up.'),
      h('div', { class: 'row' }, btn('Rotate', () => rotateSelected(app), { disabled: !app.edit.selected }), btn('Remove', () => removeSelected(app), { disabled: !app.edit.selected }), btn('Done', () => stopEdit(app), { class: 'primary' })),
      h('div', { class: 'row', style: 'margin-top:.4em' }, (['table', 'snacks', 'demo', 'clearance', 'sealed'] as const).map((k) => btn(`+ ${FIXTURE_INFO[k].label}`, () => addFixture(app, k)))),
    ) : btn('Rearrange the shop', () => startEdit(app), { disabled: s.phase !== 'plan' }),
    s.phase !== 'plan' ? h('p', { class: 'small muted' }, 'You can rearrange between days, in the Plan phase.') : null,
  ));
  el.append(section('Missions', h('table', { class: 'small' }, MISSIONS.map((m) => h('tr', null, h('td', null, s.missions[m.id] !== undefined ? '✔' : '○'), h('td', null, h('b', null, m.title), h('div', { class: 'muted' }, m.how)), h('td', { class: 'small' }, m.reward)))),
    s.titles.length ? h('p', null, 'Titles earned: ', s.titles.join(', ')) : null));
  el.append(section('Regulars', h('table', { class: 'small' }, s.shop.regulars.slice(0, 20).map((r) => h('tr', null, h('td', null, r.name, r.won ? ' (new player)' : ''), h('td', null, r.type), h('td', null, r.mood >= 3 ? '😊 loves it' : r.mood >= 0 ? '🙂 fine' : r.mood > -3 ? '😐 unsure' : '☹ unhappy'), h('td', { class: 'num' }, `${r.visits} visits`))))));
}

// ---------- Glossary ----------
function glossaryPanel(app: App, s: GameState, el: HTMLElement): void {
  el.append(h('h2', null, 'Term cards'));
  const got = s.termsSeen.length;
  el.append(h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': String(got), 'aria-valuemax': String(TERMS.length), 'aria-label': 'Term cards collected' }, h('i', { style: `width:${(got / TERMS.length) * 100}%` })));
  el.append(h('p', { class: 'small' }, `${got} of ${TERMS.length} collected. New cards appear the first time something happens in your shop.`));
  if (s.termsQueue.length) el.append(btn(`Open ${s.termsQueue.length} new card${s.termsQueue.length > 1 ? 's' : ''}`, () => M.showQueuedTerms(app, true), { class: 'primary' }));
  el.append(h('div', { class: 'glossary-grid' }, TERMS.map((t) => {
    const seen = s.termsSeen.includes(t.id);
    return h('button', { type: 'button', class: seen ? 'got' : 'locked', onclick: () => seen ? M.showTerm(app, t.id, false) : app.toast('Not collected yet. Keep playing!'), 'aria-label': seen ? t.term : 'Locked card' }, seen ? h('b', null, t.term) : '?  Not yet');
  })));
  void TERM_BY_ID; void CLOSE_MINUTE;
}
