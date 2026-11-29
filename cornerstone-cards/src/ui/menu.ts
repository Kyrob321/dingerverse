// Main menu: Continue, New game, Load game, Settings, Glossary, Year in review. No codes anywhere.
import type { App } from '../app';
import { h, clear, $, btn, canvasEl, Child, append } from './dom';
import { GAME_TITLE, TCG_NAME, GameLength, Realism, REALISM, MAX_SLOTS, SAVE_VERSION } from '../data/config';
import { emblemCanvas, EMBLEM_NAMES } from '../scene/art';
import { fmt } from '../sim/money';
import { newGame, startShopInTown, makeTown } from '../sim/state';
import type { TownSlot, GameState } from '../sim/types';
import { newId } from '../save/util';
import { migrate } from '../save/migrate';
import type { ListedSlot } from '../save/synced';
import type { TownSummary } from '../save/types';
import { TERMS } from '../data/glossary';
import * as M from './modals';

const COLORS = [0xd9533b, 0x3b7bd9, 0x4f9e4a, 0xd9a63b, 0x8a5bd9, 0x2a9d8f];
const BOT_NAMES = ['Gearwhistle Games', 'The Lamplit Den', 'Corner Hex Hobbies'];

export async function showMenu(app: App): Promise<void> {
  const root = $('#menu');
  clear(root);
  const inner = h('div', { class: 'inner' });
  root.append(inner);
  const slots = await app.store.list();
  const latest = slots.find((s) => s.saveVersion <= SAVE_VERSION);
  inner.append(
    h('h1', null, GAME_TITLE),
    h('div', { class: 'sub' }, `Run a card shop. The cards are from ${TCG_NAME}, a made-up game of rival lantern-keepers.`),
    h('div', { class: 'menu-btns' },
      btn(latest ? `Continue · ${latest.label ?? latest.name}, ${latest.gameDate}` : 'Continue', () => latest && void app.loadSlot(latest.slotId), { class: 'primary', disabled: !latest, 'data-autofocus': '1' }),
      btn('New game', () => showNewGame(app)),
      btn('Load game', () => void showLoad(app)),
      btn('Settings', () => showSettings(app)),
      btn('Glossary', () => void showGlossary(app)),
      btn('Year in review', () => void showReview(app, latest)),
    ),
    h('div', { class: 'badge' }, app.store.cloudOk ? '● Synced: your saves follow you to your other devices.' : '○ This device only (sign-in not available). Your game still works fully.'),
    h('p', { class: 'badge' }, 'Free, offline, no ads, no accounts. All prices, rates and card names in this game are made-up.'),
  );
  (inner.querySelector('button:not([disabled])') as HTMLElement | null)?.focus();
}

function back(app: App): HTMLButtonElement { return btn('← Back', () => void showMenu(app)); }

function choice<T extends string>(opts: [T, string][], cur: T, on: (v: T) => void, label: string): HTMLElement {
  return h('div', { class: 'choice', role: 'group', 'aria-label': label }, opts.map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(v === cur), onclick: () => on(v) }, l)));
}

interface NewGameForm {
  mode: 1 | 2 | 3; soloRivals: number; slots: { kind: 'human' | 'computer'; difficulty: 'easy' | 'normal' | 'sharp' }[];
  length: GameLength; realism: Realism; name: string; emblem: number; color: number; loan: boolean; playingAs: string; seed?: string;
}

export function showNewGame(app: App, preset: { seed?: string; realism?: Realism; length?: GameLength } = {}): void {
  const root = $('#menu');
  root.classList.remove('hidden');
  app.menuOpen = true;
  $('#app').classList.add('hidden');
  const f: NewGameForm = {
    mode: 1, soloRivals: 1, slots: [{ kind: 'human', difficulty: 'normal' }, { kind: 'computer', difficulty: 'normal' }, { kind: 'computer', difficulty: 'normal' }],
    length: preset.length ?? 'full', realism: preset.realism ?? 'normal', name: 'Cornerstone Cards', emblem: 0, color: COLORS[0], loan: true, playingAs: '', seed: preset.seed,
  };
  const render = () => {
    clear(root);
    const inner = h('div', { class: 'inner' });
    root.append(inner);
    const p = h('div', { class: 'panel' });
    inner.append(h('div', { class: 'row' }, back(app)), h('h1', null, 'New game'), p);
    const nameIn = h('input', { type: 'text', value: f.name, maxlength: '30', id: 'shopname' });
    nameIn.addEventListener('input', () => { f.name = nameIn.value; });
    const asIn = h('input', { type: 'text', value: f.playingAs, maxlength: '20', id: 'playingas', placeholder: 'optional' });
    asIn.addEventListener('input', () => { f.playingAs = asIn.value; });
    const slotRows: Child[] = [];
    if (f.mode === 1) {
      slotRows.push(h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Computer rivals in town'), choice([['0', 'None'], ['1', 'One'], ['2', 'Two']], String(f.soloRivals) as '0', (v) => { f.soloRivals = Number(v); render(); }, 'Computer rivals')));
      for (let i = 1; i <= f.soloRivals; i++) slotRows.push(h('div', { class: 'field' }, h('span', { class: 'lab' }, `${BOT_NAMES[i - 1]}: difficulty`), choice([['easy', 'Easy'], ['normal', 'Normal'], ['sharp', 'Sharp']], f.slots[i].difficulty, (v) => { f.slots[i].difficulty = v; render(); }, 'Difficulty')));
      slotRows.push(h('p', { class: 'small muted' }, 'Pass and play: a Solo game on one device. Anyone can take the controls. The name below is just shown on screen.'));
      slotRows.push(h('div', { class: 'field' }, h('label', { for: 'playingas' }, 'Playing now (optional name chip)'), asIn));
    } else {
      for (let i = 1; i < f.mode; i++) {
        const sl = f.slots[i];
        slotRows.push(h('div', { class: 'field' }, h('span', { class: 'lab' }, `Shop ${i + 1}`), choice([['human', 'Human (a friend, on their own device)'], ['computer', 'Computer']], sl.kind, (v) => { sl.kind = v; render(); }, `Shop ${i + 1}`),
          sl.kind === 'computer' ? choice([['easy', 'Easy'], ['normal', 'Normal'], ['sharp', 'Sharp']], sl.difficulty, (v) => { sl.difficulty = v; render(); }, 'Difficulty') : null));
      }
      const humans = 1 + f.slots.slice(1, f.mode).filter((x) => x.kind === 'human').length;
      slotRows.push(h('p', { class: 'small' }, humans >= 2 ? 'This is a shared town. Your friend joins from Load game → "Towns you can join" on their device. Everyone plays at their own pace; shops share results at each month close.' : 'All rivals are computer shops.'));
      if (humans >= 2 && !app.store.cloudOk) slotRows.push(h('p', { class: 'small warn' }, 'Shared storage is not available on this page, so friends on other devices will not see this town yet. It still works as a game on this device.'));
    }
    const cfg = REALISM[f.realism];
    append(p, [
      h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Mode'), choice([['1', 'Solo'], ['2', 'Head to head'], ['3', 'Head to head to head']], String(f.mode) as '1', (v) => { f.mode = Number(v) as 1; render(); }, 'Mode')),
      h('div', null, slotRows),
      h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Length'), choice([['full', 'Full year (12 months)'], ['season', 'Season (6 months)'], ['practice', 'Practice (3 months)']], f.length, (v) => { f.length = v; render(); }, 'Length')),
      h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Realism'), choice([['easy', 'Easy'], ['normal', 'Normal'], ['real', 'Real']], f.realism, (v) => { f.realism = v; render(); }, 'Realism'),
        h('p', { class: 'small muted' }, `Start with ${fmt(cfg.startCash, { noCents: true })}. Rent ${fmt(cfg.rent, { noCents: true })} a month. ${cfg.salesTaxBps ? `Sales tax ${cfg.salesTaxBps / 100}%, payroll tax ${cfg.payrollTaxBps / 100}%, income tax ${cfg.incomeTaxBps / 100}%.` : 'No taxes.'} ${cfg.supply === 'off' ? 'No supply lottery.' : `Supply lottery: ${cfg.supply}.`} ${cfg.rewinds} rewind${cfg.rewinds > 1 ? 's' : ''} a month.`)),
      cfg.loan ? h('label', { class: 'row field' }, h('input', { type: 'checkbox', checked: f.loan, onchange: (e: Event) => { f.loan = (e.target as HTMLInputElement).checked; } }), `Take the starting loan: ${fmt(cfg.loan.principal, { noCents: true })} at ${cfg.loan.aprBps / 100}% a year for ${cfg.loan.months} months`) : null,
      h('div', { class: 'field' }, h('label', { for: 'shopname' }, 'Shop name'), nameIn),
      h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Logo'), h('div', { class: 'emblems' }, EMBLEM_NAMES.map((n, i) => h('button', { type: 'button', 'aria-pressed': String(f.emblem === i), 'aria-label': n, onclick: () => { f.emblem = i; render(); } }, canvasEl(emblemCanvas(i, f.color, 44), '', n))))),
      h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Color'), h('div', { class: 'row' }, COLORS.map((c, i) => h('button', { type: 'button', class: 'swatch', 'aria-pressed': String(f.color === c), 'aria-label': ['Red', 'Blue', 'Green', 'Gold', 'Violet', 'Teal'][i], style: `background:#${c.toString(16).padStart(6, '0')}`, onclick: () => { f.color = c; render(); } })))),
      f.seed ? h('p', { class: 'small muted' }, 'Replaying the same town: same seasons, sets and rivals.') : null,
      h('footer', { class: 'row', style: 'margin-top:1em' }, btn('Start the game', () => void start(app, f), { class: 'primary' })),
    ]);
  };
  render();
}

async function start(app: App, f: NewGameForm): Promise<void> {
  const seed = f.seed ?? newId('seed');
  const slotId = newId('slot');
  const name = f.name.trim().slice(0, 30) || 'Cornerstone Cards';
  const slots: TownSlot[] = [{ kind: 'human', name, emblem: f.emblem, color: f.color, shopId: 'shop0', claimedBy: app.settings.playerId }];
  if (f.mode === 1) {
    for (let i = 1; i <= f.soloRivals; i++) slots.push({ kind: 'computer', name: BOT_NAMES[i - 1], emblem: (i * 2 + 1) % 6, color: COLORS[(i * 2 + 3) % 6], difficulty: f.slots[i].difficulty, shopId: `shop${i}` });
  } else {
    for (let i = 1; i < f.mode; i++) {
      const sl = f.slots[i];
      slots.push(sl.kind === 'human' ? { kind: 'human', name: `Open seat ${i + 1}`, emblem: i, color: COLORS[(i + 2) % 6], shopId: `shop${i}` } : { kind: 'computer', name: BOT_NAMES[i - 1], emblem: (i * 2 + 1) % 6, color: COLORS[(i * 2 + 3) % 6], difficulty: sl.difficulty, shopId: `shop${i}` });
    }
  }
  const humans = slots.filter((s) => s.kind === 'human').length;
  const townId = humans >= 2 ? newId('town') : `solo-${slotId}`;
  const st = newGame({ seed, slotId, realism: f.realism, length: f.length, shopName: name, emblem: f.emblem, color: f.color, takeLoan: f.loan && !!REALISM[f.realism].loan, slots, townId, mySlot: 0, now: Date.now(), playingAs: f.playingAs.trim() || undefined });
  st.town.name = `${name}'s town`;
  if (humans >= 2) { await app.town.createTown(st.town); await app.town.claimSlot(townId, 0); }
  await app.newGameState(st);
}

async function showLoad(app: App): Promise<void> {
  const root = $('#menu');
  clear(root);
  const inner = h('div', { class: 'inner' });
  root.append(inner);
  const p = h('div', { class: 'panel' });
  inner.append(h('div', { class: 'row' }, back(app)), h('h1', null, 'Load game'), p);
  p.append(h('p', { class: 'muted' }, 'Loading saves…'));
  const slots = (await app.store.list()).slice(0, MAX_SLOTS * 2);
  clear(p);
  if (!slots.length) p.append(h('p', null, 'No saves yet. Start a new game!'));
  for (const s of slots) p.append(slotRow(app, s));
  // Towns you can join
  const towns: TownSummary[] = await app.town.listTowns().catch(() => []);
  const mine = new Set(slots.map((s) => s.townId));
  const joinable = towns.filter((t) => t.open > 0 && !mine.has(t.townId));
  p.append(h('h3', null, 'Towns you can join'));
  if (!joinable.length) p.append(h('p', { class: 'small muted' }, app.store.cloudOk ? 'No open towns right now. When a friend starts a Head to head game with a Human seat, it shows up here.' : 'Shared towns need shared storage, which this page does not have. Solo games and computer rivals work everywhere.'));
  for (const t of joinable) p.append(h('div', { class: 'slot' }, h('span', { style: 'font-size:1.6em' }, '🏘'), h('div', null, h('b', null, t.name), h('div', { class: 'meta' }, `${t.shops} shops · ${t.open} open seat${t.open > 1 ? 's' : ''} · ${t.length} · ${t.realism}`)), btn('Join', () => void join(app, t.townId), { class: 'primary' })));
}

function slotRow(app: App, s: ListedSlot): HTMLElement {
  const needsUpdate = s.saveVersion > SAVE_VERSION;
  const when = new Date(s.savedAt).toLocaleString();
  const badge = s.where === 'local' ? h('span', { class: 'pill' }, 'this device only') : h('span', { class: 'pill good' }, 'synced');
  return h('div', { class: 'slot' },
    h('span', { style: 'font-size:1.6em', 'aria-hidden': 'true' }, '🏪'),
    h('button', { type: 'button', class: 'load', onclick: () => needsUpdate ? M.message(app, 'Needs update', 'This save was made by a newer version of the game. It is kept safe; open it after the game is updated.') : void app.loadSlot(s.slotId), 'aria-label': `Load ${s.label ?? s.name}` },
      h('b', null, s.label ?? s.name), needsUpdate ? h('span', { class: 'pill warn' }, ' needs update') : null,
      h('div', { class: 'meta' }, `${s.mode} · ${s.gameDate} · profit ${fmt(s.profitCents, { noCents: true })}`),
      h('div', { class: 'meta' }, `Saved ${when} on ${s.device || 'this device'} `, badge)),
    h('div', { class: 'row' },
      btn('Rename', () => renameSlot(app, s)),
      btn('Delete', () => M.confirm(app, 'Delete this save?', `"${s.label ?? s.name}" (${s.gameDate}) will be gone from every device. This cannot be undone.`, () => void app.store.remove(s.slotId).then(() => showLoad(app))), { class: 'danger' })),
  );
}

function renameSlot(app: App, s: ListedSlot): void {
  const inp = h('input', { type: 'text', value: s.label ?? s.name, maxlength: '40', 'aria-label': 'Save name' });
  M.openModal(app, [h('h2', null, 'Rename save'), inp, h('footer', null, btn('Cancel', () => M.closeOverlay(app)), btn('Save', () => { M.closeOverlay(app); void app.store.rename(s.slotId, inp.value.trim() || s.name).then(() => showLoad(app)); }, { class: 'primary' }))], { label: 'Rename' });
  inp.focus();
}

async function join(app: App, townId: string): Promise<void> {
  const town = await app.town.getTown(townId);
  if (!town) { M.message(app, 'Town not found', 'That town could not be read. Try again later.'); return; }
  const idx = town.slots.findIndex((s) => s.kind === 'human' && !s.claimedBy);
  if (idx < 0) { M.message(app, 'Town is full', 'Every human seat in that town has been taken.'); return; }
  const ok = await app.town.claimSlot(townId, idx);
  if (!ok) { M.message(app, 'Could not join', 'Someone else may have taken that seat. Try again.'); return; }
  const name = `Shop ${idx + 1}`;
  const slot = town.slots[idx];
  const st = startShopInTown(town, slot.shopId, newId('slot'), name, slot.emblem, slot.color, !!REALISM[town.realism].loan, Date.now());
  await app.newGameState(st);
  app.toast('You joined the town. Rename your shop on the Shop tab.');
}

function showSettings(app: App): void {
  const root = $('#menu');
  clear(root);
  const inner = h('div', { class: 'inner' });
  root.append(inner);
  const p = h('div', { class: 'panel' });
  inner.append(h('div', { class: 'row' }, back(app)), h('h1', null, 'Settings'), p);
  const st = app.settings;
  const save = () => { app.applySettings(); void app.saveSettings(); };
  const dev = h('input', { type: 'text', value: st.deviceName, maxlength: '30', placeholder: app.deviceLabel(), id: 'devname' });
  dev.addEventListener('change', () => { st.deviceName = dev.value.trim(); save(); });
  const file = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Save file to import', class: 'hidden' });
  file.addEventListener('change', () => void importFile(app, file));
  p.append(
    h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Text size'), choice([['1', 'Normal'], ['1.15', 'Large'], ['1.3', 'Extra large']], String(st.textScale) as '1', (v) => { st.textScale = Number(v); save(); showSettings(app); }, 'Text size')),
    h('label', { class: 'row field' }, h('input', { type: 'checkbox', checked: st.reduceMotion, onchange: (e: Event) => { st.reduceMotion = (e.target as HTMLInputElement).checked; save(); } }), 'Reduce motion'),
    h('label', { class: 'row field' }, h('input', { type: 'checkbox', checked: st.sound, onchange: (e: Event) => { st.sound = (e.target as HTMLInputElement).checked; save(); } }), 'Sound blips'),
    h('div', { class: 'field' }, h('label', { for: 'devname' }, 'This device is called'), dev, h('div', { class: 'small muted' }, 'Shown next to saves so you know where a game was played last.')),
    h('h3', null, 'Save files'),
    h('p', { class: 'small' }, 'Keep a copy of a game as a file for safekeeping, or move it by hand. No codes to type.'),
    h('div', { class: 'row' }, btn('Export my latest game to a file', () => void exportLatest(app)), btn('Import a save file', () => file.click()), file),
    h('p', { class: 'small muted' }, app.store.cloudOk ? 'Your saves sync through the page you are playing on.' : 'Saves are only on this device. Some browsers (Safari) erase site data after seven days without a visit. Export a file now and then, or add this page to your Home Screen.'),
  );
}

async function exportLatest(app: App): Promise<void> {
  const slots = await app.store.list();
  const s = app.state ? { slotId: app.state.slotId } : slots[0];
  if (!s) { M.message(app, 'Nothing to export', 'There are no saves yet.'); return; }
  if (app.state) await app.save('none');
  const b = await app.store.load(s.slotId);
  if (!b) return;
  const blob = new Blob([JSON.stringify(b)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `${(b.meta.label ?? b.meta.name).replace(/[^\w-]+/g, '_')}-${b.meta.gameDate.replace(/[^\w]+/g, '_')}.json` });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

async function importFile(app: App, input: HTMLInputElement): Promise<void> {
  const f = input.files?.[0];
  if (!f) return;
  try {
    const raw = JSON.parse(await f.text());
    const state = migrate(raw.state ?? raw) as GameState;
    const slotId = newId('slot');
    state.slotId = slotId;
    const meta = { ...(raw.meta ?? {}), slotId, rev: 1, savedAt: Date.now(), device: app.deviceLabel(), label: `${raw.meta?.label ?? state.shop.name} (imported)` };
    await app.store.save({ meta, state }, 'now');
    M.message(app, 'Imported', 'The save is now in Load game.', () => void showLoad(app));
  } catch {
    M.message(app, 'Could not import', 'That file is not a save from this game, or it is from a newer version.');
  }
}

async function latestState(app: App, latest?: ListedSlot): Promise<GameState | null> {
  if (app.state) return app.state;
  if (!latest) return null;
  const b = await app.store.load(latest.slotId);
  try { return b ? migrate(b.state) : null; } catch { return null; }
}

async function showGlossary(app: App): Promise<void> {
  const slots = await app.store.list();
  const st = await latestState(app, slots[0]);
  const seen = new Set(st?.termsSeen ?? []);
  M.openModal(app, [h('h2', null, 'Glossary'), h('p', { class: 'small' }, `${seen.size} of ${TERMS.length} term cards collected in your latest game. Cards you have not collected yet are shown here for reference.`),
    h('table', null, TERMS.map((t) => h('tr', null, h('td', null, h('b', null, t.term), seen.has(t.id) ? ' ★' : ''), h('td', null, t.sentence)))),
    h('footer', null, btn('Close', () => M.closeOverlay(app), { class: 'primary' }))], { wide: true, label: 'Glossary' });
}

async function showReview(app: App, latest?: ListedSlot): Promise<void> {
  const st = await latestState(app, latest);
  if (!st) { M.message(app, 'Nothing to review yet', 'Play a few months first.'); return; }
  M.showYearReview(app, st);
}

export { makeTown };
