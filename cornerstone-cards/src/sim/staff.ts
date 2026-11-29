import { Job, REALISM, STAFF_NAMES, MAX_STAFF, GAME_NIGHT_START, GAME_NIGHT_END, TOURNAMENT_START, TOURNAMENT_END } from '../data/config';
import { applyBps } from './money';
import { weekday, isGameNight, isTournamentDay } from './calendar';
import type { GameState, ShopState, StaffMember } from './types';

export function onDuty(s: StaffMember, day: number, minute: number): boolean {
  return s.days[weekday(day)] && minute >= s.start * 60 && minute < s.end * 60;
}

export function staffHoursToday(s: StaffMember, day: number): number {
  return s.days[weekday(day)] ? Math.max(0, s.end - s.start) : 0;
}

export function staffDayCost(s: StaffMember, day: number, payrollTaxBps: number): { wage: number; tax: number } {
  const wage = staffHoursToday(s, day) * s.wage;
  return { wage, tax: applyBps(wage, payrollTaxBps) };
}

/** Event windows today where the owner may be busy running something. */
export function ownerEventBusy(shop: ShopState, day: number, minute: number): boolean {
  const p = shop.plan;
  if (isGameNight(day) && p.gameNight.on && p.gameNight.runner === 'owner' && minute >= GAME_NIGHT_START && minute < GAME_NIGHT_END) return true;
  if (isTournamentDay(day) && p.tournament.on && p.tournament.runner === 'owner' && minute >= TOURNAMENT_START && minute < TOURNAMENT_END) return true;
  return false;
}

export function workersOn(shop: ShopState, day: number, minute: number, job: Job): number {
  let n = 0;
  if (shop.plan.ownerJob === job && !ownerEventBusy(shop, day, minute)) n++;
  for (const s of shop.staff) if (s.job === job && onDuty(s, day, minute)) n++;
  return n;
}

export function hire(state: GameState, name?: string): StaffMember | null {
  const shop = state.shop;
  if (shop.staff.length >= MAX_STAFF) return null;
  const used = new Set(shop.staff.map((s) => s.name));
  const pick = name ?? STAFF_NAMES.find((n) => !used.has(n)) ?? `Helper ${shop.staff.length + 1}`;
  const m: StaffMember = {
    id: `st${state.day}-${shop.staff.length}-${pick}`, name: pick, wage: REALISM[state.realism].wage,
    days: [false, false, false, true, true, true, false], start: 12, end: 20, job: 'till', hiredDay: state.day,
  };
  shop.staff.push(m);
  state.flags.hired = (state.flags.hired ?? 0) + 1;
  return m;
}

export function fire(state: GameState, id: string): void {
  state.shop.staff = state.shop.staff.filter((s) => s.id !== id);
  const p = state.shop.plan;
  if (p.gameNight.runner === id) p.gameNight.runner = 'owner';
  if (p.tournament.runner === id) p.tournament.runner = 'owner';
}

export function weeklyStaffCost(state: GameState): number {
  const bps = REALISM[state.realism].payrollTaxBps;
  let t = 0;
  for (const s of state.shop.staff) {
    const hrs = s.days.filter(Boolean).length * Math.max(0, s.end - s.start);
    const w = hrs * s.wage;
    t += w + applyBps(w, bps);
  }
  return t;
}

export function runnerAvailable(shop: ShopState, day: number, runner: string, from: number, to: number): boolean {
  if (runner === 'owner') return true;
  const s = shop.staff.find((x) => x.id === runner);
  if (!s) return false;
  return s.days[weekday(day)] && s.start * 60 <= from && s.end * 60 >= to;
}
