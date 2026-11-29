import {
  DAYS_PER_MONTH, START_MONTH, SET_EVERY_DAYS, FIRST_RELEASE_DAY, GAME_NIGHT_WEEKDAY, REPORT_EVERY_MONTHS,
  SET0_AGE_DAYS, TOURNAMENT_WEEKDAY, DELIVERY_WEEKDAY,
} from '../data/config';

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function weekday(day: number): number { return ((day % 7) + 7) % 7; }
export function monthIndex(day: number): number { return Math.floor(day / DAYS_PER_MONTH); }
export function dayOfMonth(day: number): number { return day % DAYS_PER_MONTH; }
/** Calendar month 1..12 for a game month index. */
export function monthOfYear(mIdx: number): number { return ((START_MONTH - 1 + mIdx) % 12) + 1; }
export function gameYear(mIdx: number): number { return 1 + Math.floor((START_MONTH - 1 + mIdx) / 12); }
export function monthName(mIdx: number): string { return MONTHS[monthOfYear(mIdx) - 1]; }
export function isWeekend(day: number): boolean { return weekday(day) >= 5; }

export function isSchoolDay(day: number): boolean {
  if (weekday(day) >= 5) return false;
  const moy = monthOfYear(monthIndex(day));
  if (moy === 7) return false;
  if (moy === 12 && dayOfMonth(day) >= 21) return false;
  return true;
}

/** Release day of set k (k >= 1). Set 0 was released before the game started. */
export function releaseDay(setIdx: number): number {
  if (setIdx <= 0) return -SET0_AGE_DAYS;
  return FIRST_RELEASE_DAY + (setIdx - 1) * SET_EVERY_DAYS;
}
/** Newest set index released on or before this day. */
export function newestSetOn(day: number): number {
  if (day < FIRST_RELEASE_DAY) return 0;
  return 1 + Math.floor((day - FIRST_RELEASE_DAY) / SET_EVERY_DAYS);
}
export function isReleaseDay(day: number): boolean {
  return day >= FIRST_RELEASE_DAY && (day - FIRST_RELEASE_DAY) % SET_EVERY_DAYS === 0;
}
export function isTournamentDay(day: number): boolean {
  return day >= 1 && isReleaseDay(day - 1) && weekday(day) === TOURNAMENT_WEEKDAY;
}
export function isReleaseWeek(day: number): boolean {
  const s = newestSetOn(day);
  if (s === 0) return false;
  const d = day - releaseDay(s);
  return d >= 0 && d < 7;
}
export function isGameNight(day: number): boolean { return weekday(day) === GAME_NIGHT_WEEKDAY; }
export function isDeliveryDay(day: number): boolean { return weekday(day) === DELIVERY_WEEKDAY; }
export function isMonthEnd(day: number): boolean { return dayOfMonth(day) === DAYS_PER_MONTH - 1; }
export function isQuarterEnd(day: number): boolean {
  return isMonthEnd(day) && (monthIndex(day) + 1) % REPORT_EVERY_MONTHS === 0;
}
export function nextDeliveryDay(day: number): number {
  let d = day;
  while (weekday(d) !== DELIVERY_WEEKDAY) d++;
  return d;
}
/** Next release day strictly after `day`. */
export function nextReleaseAfter(day: number): number {
  return releaseDay(newestSetOn(day) + 1);
}

export function dateLabel(day: number): string {
  const m = monthIndex(day);
  return `${WEEKDAYS[weekday(day)]}, ${monthName(m)} ${dayOfMonth(day) + 1}, Year ${gameYear(m)}`;
}
export function shortDate(day: number): string {
  const m = monthIndex(day);
  return `${monthName(m).slice(0, 3)} ${dayOfMonth(day) + 1}`;
}
export function clockLabel(minute: number): string {
  const h = Math.floor(minute / 60);
  const mm = Math.floor(minute % 60);
  const ap = h >= 12 && h < 24 ? 'pm' : 'am';
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${mm.toString().padStart(2, '0')}${ap}`;
}

/** Recommended live days: release day, release tournament, and a busy day in months with no release. */
export function isRecommendedLive(day: number): boolean {
  if (isReleaseDay(day) || isTournamentDay(day)) return true;
  const m = monthIndex(day);
  let hasRelease = false;
  for (let d = m * DAYS_PER_MONTH; d < (m + 1) * DAYS_PER_MONTH; d++) if (isReleaseDay(d)) hasRelease = true;
  if (hasRelease) return false;
  const dom = dayOfMonth(day);
  return (weekday(day) === GAME_NIGHT_WEEKDAY && dom >= 7 && dom < 14) || (weekday(day) === 5 && dom >= 21);
}
