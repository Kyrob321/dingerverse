// Player actions that touch the books directly.
import { ONLINE_STORE_NET_WORTH, ONLINE_STORE_SETUP } from '../data/config';
import { balance, netWorth, post } from './ledger';
import type { GameState } from './types';

export function payDownLoan(s: GameState, amount: number): { ok: boolean; paid: number; reason: string } {
  const owed = -balance(s.ledger, 'loan');
  if (!s.shop.loan || owed <= 0) return { ok: false, paid: 0, reason: 'There is no loan to pay.' };
  const pay = Math.min(owed, amount);
  if (balance(s.ledger, 'cash') - pay < 0) return { ok: false, paid: 0, reason: 'Not enough cash for that.' };
  post(s.ledger, s.day, 'loanextra', `Extra loan payment: ${(pay / 100).toFixed(2)} of principal`, [['loan', pay], ['cash', -pay]]);
  return { ok: true, paid: pay, reason: '' };
}

export function openOnlineStore(s: GameState): { ok: boolean; reason: string } {
  if (s.shop.online) return { ok: false, reason: 'Already open.' };
  if (netWorth(s.ledger) < ONLINE_STORE_NET_WORTH) return { ok: false, reason: 'Your net worth is not high enough yet.' };
  if (balance(s.ledger, 'cash') < ONLINE_STORE_SETUP) return { ok: false, reason: 'Not enough cash to set it up.' };
  post(s.ledger, s.day, 'online', 'Online store setup: website, photos, shipping supplies', [['exp:online', ONLINE_STORE_SETUP], ['cash', -ONLINE_STORE_SETUP]]);
  s.shop.online = { open: true, openedDay: s.day };
  return { ok: true, reason: '' };
}
