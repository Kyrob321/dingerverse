import type { App } from '../app';
import { h, clear, $, btn, canvasEl } from './dom';
import { fmt } from '../sim/money';
import { dateLabel, clockLabel, monthIndex, shortDate } from '../sim/calendar';
import { liveCash } from '../sim/day';
import { stars } from '../sim/metrics';
import { emblemCanvas } from '../scene/art';
import { OPEN_MINUTE, PACE, DAYS_PER_MONTH } from '../data/config';
import { explainCash } from './modals';

export function timeLeftText(app: App): string {
  const s = app.state!;
  const played = s.playSeconds.reduce((a, b) => a + b, 0);
  const monthsDone = Math.max(0.25, s.day / DAYS_PER_MONTH);
  const perMonth = played / monthsDone;
  const est = 600; // about 10 minutes of active play per game month (see npm run pace)
  const rate = played > 300 && s.day >= 7 ? perMonth : est;
  const left = Math.max(0, (s.months - s.day / DAYS_PER_MONTH) * rate);
  const mm = (x: number) => (x < 3600 ? `${Math.round(x / 60)} min` : `${(x / 3600).toFixed(1)} h`);
  return `Played ${mm(played)}, about ${mm(left)} left`;
}

export function renderTopbar(app: App): void {
  const bar = $('#topbar');
  const s = app.state;
  clear(bar);
  if (!s) return;
  const run = s.run;
  const minute = run ? run.minute : OPEN_MINUTE;
  const emb = canvasEl(emblemCanvas(s.shop.emblem, s.shop.color, 30), '', 'Shop logo');
  emb.style.width = '30px'; emb.style.height = '30px';
  const phaseLabel = s.phase === 'plan' ? 'Planning' : s.phase === 'run' ? (app.autoMode ? 'Auto day' : app.paused ? 'Paused' : 'Open') : s.phase === 'close' ? 'Closed' : s.phase === 'quarter' ? 'Quarter end' : 'Game over';
  bar.append(
    btn('☰', () => void app.openMenu(), { 'aria-label': 'Main menu' }),
    emb,
    h('span', { class: 'title hide-phone' }, s.shop.name),
    h('span', { class: 'chip hide-phone', title: 'Game date' }, dateLabel(Math.min(s.day, s.months * DAYS_PER_MONTH - 1))),
    h('span', { class: 'chip show-phone', title: 'Game date' }, shortDate(Math.min(s.day, s.months * DAYS_PER_MONTH - 1))),
    h('span', { class: 'chip', title: 'Shop clock' }, `⏱ ${clockLabel(minute)}`, h('span', { class: 'hide-phone' }, ` · ${phaseLabel}`)),
    h('button', { type: 'button', class: 'chip', title: 'Cash. Tap to see where it came from.', onclick: () => explainCash(app) }, 'Cash ', h('b', null, fmt(liveCash(s)))),
    h('span', { class: 'chip hide-phone', title: 'Reputation' }, `★ ${stars(s.shop.reputation).toFixed(1)}`),
    h('span', { class: 'spacer' }),
  );
  if (s.phase === 'run' && !app.autoMode) {
    bar.append(
      h('button', { type: 'button', class: app.paused ? 'on' : '', onclick: () => app.togglePause(), 'aria-label': app.paused ? 'Resume (Space)' : 'Pause (Space)' }, app.paused ? '▶' : '❚❚', h('span', { class: 'hide-phone' }, app.paused ? ' Resume' : ' Pause')),
      ...[1, 2, 3].map((n) => h('button', { type: 'button', class: app.speed === n ? 'on' : '', onclick: () => app.setSpeed(n), 'aria-label': `Speed ${n}x`, 'aria-pressed': String(app.speed === n) }, `${n}x`)),
    );
  }
  if (s.playingAs) bar.append(h('span', { class: 'chip hide-phone' }, `Playing now: ${s.playingAs}`));
  bar.append(h('span', { class: 'chip hide-phone small', title: 'Active play time' }, timeLeftText(app)));
  bar.append(h('span', { class: 'chip hide-phone small' }, app.syncedBadge));
  bar.append(btn('?', () => import('./modals').then((m) => m.showHelp(app)), { 'aria-label': 'Help (?)' }));
  void monthIndex;
}
