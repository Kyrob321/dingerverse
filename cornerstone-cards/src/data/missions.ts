// Missions: short goals with small rewards (titles, cosmetics, term cards).
import { balance } from '../sim/ledger';
import { monthlyBills } from '../sim/month';
import { TERMS } from './glossary';
import type { GameState } from '../sim/types';

export interface Mission { id: string; title: string; how: string; reward: string; check: (s: GameState) => boolean }

const hist = (s: GameState) => s.history;

export const MISSIONS: Mission[] = [
  { id: 'open', title: 'Open your doors', how: 'Run your first day.', reward: 'Title: Shopkeeper', check: (s) => s.dayLog.length >= 1 },
  { id: 'first-sale', title: 'Make your first sale', how: 'Sell anything to anyone.', reward: 'Title: Open for Business', check: (s) => s.dayLog.some((d) => d.rev > 0) },
  { id: 'gn8', title: 'A real game night', how: 'Host a game night with 8 players.', reward: 'Title: Night Owl', check: (s) => (s.flags.bestGameNight ?? 0) >= 8 },
  { id: 'gn16', title: 'Full house', how: 'Fill a game night: 16 players.', reward: 'Cosmetic: gold lantern emblem shine', check: (s) => (s.flags.bestGameNight ?? 0) >= 16 },
  { id: 'cash-up', title: 'Cash up', how: 'Finish a month with more cash than you started it with.', reward: 'Title: Penny Wise', check: (s) => hist(s).some((h) => h.cashEnd > h.cashStart) },
  { id: 'both-up', title: 'Profit and cash, both up', how: 'Finish a month with profit and cash both up.', reward: 'Title: Steady Hands', check: (s) => hist(s).some((h) => h.cashEnd > h.cashStart && h.net > 0) },
  { id: 'hire', title: 'Hire a part-timer', how: 'Hire your first part-timer in the Staff tab.', reward: 'Title: Boss', check: (s) => s.shop.staff.length > 0 || (s.flags.hired ?? 0) > 0 },
  { id: 'three-months', title: 'Rainy day fund', how: 'Keep three months of bills in cash.', reward: 'Title: Planner', check: (s) => s.history.length >= 1 && balance(s.ledger, 'cash') >= 3 * monthlyBills(s) },
  { id: 'clearance', title: 'Clear the decks', how: 'Run a clearance sale on an old set and sell it all.', reward: 'Title: Bargain Bin Hero', check: (s) => (s.flags.clearedSet ?? 0) > 0 },
  { id: 'thanks', title: 'A regular says thanks', how: 'Keep a regular happy until they thank you.', reward: 'Title: Town Favorite', check: (s) => s.moments.some((m) => m.text.endsWith('said thanks')) },
  { id: 'four-star', title: 'Four stars', how: 'Reach a reputation of 75 (4 stars).', reward: 'Title: Four-Star Shop', check: (s) => s.shop.reputation >= 75 },
  { id: 'december', title: 'Survive the December rush', how: 'Finish December with cash above zero and a profit.', reward: 'Title: Holiday Hero', check: (s) => hist(s).some((h) => h.m === 3 && h.net > 0) },
  { id: 'read-is', title: 'Read the whole income statement', how: 'Tap every line on a quarterly income statement.', reward: 'Title: Bookkeeper', check: (s) => (s.flags.readIS ?? 0) > 0 },
  { id: 'loan-early', title: 'Pay off the loan early', how: 'Pay the loan off before its last month (Books tab).', reward: 'Title: Debt Free', check: (s) => !!s.shop.loan && balance(s.ledger, 'loan') === 0 && s.shop.loan.monthsPaid < s.shop.loan.months },
  { id: 'terms10', title: 'Ten term cards', how: 'Collect 10 term cards.', reward: 'Title: Student of Trade', check: (s) => s.termsSeen.length >= 10 },
  { id: 'terms-all', title: 'Every term card', how: 'Collect all term cards.', reward: 'Title: Master Merchant', check: (s) => s.termsSeen.length >= TERMS.length },
  { id: 'box-crack', title: 'Crack a box', how: 'Open a booster box for singles.', reward: 'Title: Card Sorter', check: (s) => (s.flags.boxesOpened ?? 0) > 0 },
  { id: 'demo-win', title: 'Win a new player', how: 'Bring in a new player with the learn-to-play table.', reward: 'Title: Teacher', check: (s) => (s.flags.totalNewPlayers ?? 0) > 0 },
];

/** Returns newly completed missions and records them. */
export function checkMissions(s: GameState): Mission[] {
  const out: Mission[] = [];
  for (const m of MISSIONS) {
    if (s.missions[m.id] !== undefined) continue;
    try {
      if (m.check(s)) { s.missions[m.id] = s.day; out.push(m); const t = m.reward.startsWith('Title: ') ? m.reward.slice(7) : null; if (t && !s.titles.includes(t)) s.titles.push(t); }
    } catch { /* a broken check never breaks the game */ }
  }
  return out;
}
