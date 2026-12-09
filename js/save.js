// Local saves, one per player profile (on this device). Survives reloads; falls back to memory if storage is blocked.
// Storage: an index of profiles + one save per profile. A pre-profile save is migrated into the first profile.
const LEGACY = 'dingerverse-save-v1';
const INDEX = 'dingerverse-profiles-v1';
const slot = id => 'dingerverse-profile-' + id;
export const MAX_PROFILES = 8;
const DEFAULT = {
  name: '',
  coins: 0, crew: 'bone', bat: 'ash', ball: 'std',
  owned: { crews: ['bone', 'iron'], bats: ['ash'], balls: ['std'] },
  unlocked: 1,            // planets unlocked for Quick Derby
  best: {},               // best round per planet: feet
  longest: 0,             // longest single homer
  runsWon: 0, homers: 0,
  minis: {},              // best scores per mini-game
  settings: { music: true, bighead: false, muted: false, diff: 'pro' },
  seenHelp: false,
};

// storage with an in-memory fallback
const memStore = {};
const get = k => { try { const v = localStorage.getItem(k); if (v != null) return JSON.parse(v); } catch { } return memStore[k] ?? null; };
const set = (k, v) => { memStore[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };
const del = k => { delete memStore[k]; try { localStorage.removeItem(k); } catch { } };

let idx = null, mem = null, savedHook = null;
export const onSaved = f => { savedHook = f; };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fresh = () => structuredClone(DEFAULT);
export const cleanName = s => String(s || '').toUpperCase().replace(/[^A-Z0-9 .'-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12);

function index() {
  if (idx) return idx;
  idx = get(INDEX);
  if (!idx || !Array.isArray(idx.list)) {
    idx = { active: null, list: [] };
    const old = get(LEGACY);
    if (old && typeof old === 'object') { // migrate the single save from before profiles
      const id = newId(), name = cleanName(old.name) || 'PLAYER 1';
      set(slot(id), { ...old, name });
      idx.list.push({ id, name, created: Date.now(), last: Date.now() });
      idx.active = id;
    }
    set(INDEX, idx);
  }
  return idx;
}

// The active player's save (a blank one if nobody has made a player yet).
export function load() {
  if (mem) return mem;
  const I = index();
  const data = I.active ? get(slot(I.active)) : null;
  mem = deepMerge(fresh(), data || {});
  return mem;
}
export const hasProfile = () => !!index().active;
export const activeId = () => index().active;

export function save() {
  const I = index();
  if (!I.active || !mem) return; // nothing to save until a player exists
  mem.savedAt = Date.now();
  set(slot(I.active), mem);
  const e = I.list.find(p => p.id === I.active);
  if (e) { e.name = mem.name; e.last = Date.now(); set(INDEX, I); }
  savedHook?.();
}

// Summaries for the LOAD GAME list, most recently played first.
export function profiles() {
  const I = index();
  return I.list.map(p => {
    const d = deepMerge(fresh(), get(slot(p.id)) || {});
    return { id: p.id, name: p.name, last: p.last, active: p.id === I.active, coins: d.coins, longest: d.longest, homers: d.homers, runsWon: d.runsWon, unlocked: d.unlocked };
  }).sort((a, b) => b.last - a.last);
}
const uniqueName = (name, skip = null) => {
  const names = new Set(index().list.filter(p => p.id !== skip).map(p => p.name));
  if (!names.has(name)) return name;
  for (let n = 2; ; n++) { const c = `${name.slice(0, 10)} ${n}`; if (!names.has(c)) return c; }
};

// New player with a fresh save (or imported data). Keeps this device's sound settings.
export function createProfile(name, data = null, id = null) {
  const I = index();
  if (I.list.length >= MAX_PROFILES) return null;
  const keep = mem ? { muted: mem.settings.muted, music: mem.settings.music } : {};
  if (!id || I.list.some(p => p.id === id)) id = newId();
  const d = deepMerge(fresh(), data || {});
  d.name = uniqueName(cleanName(name) || 'PLAYER');
  if (!data) Object.assign(d.settings, keep);
  set(slot(id), d);
  I.list.push({ id, name: d.name, created: Date.now(), last: Date.now() });
  I.active = id; set(INDEX, I);
  mem = d;
  return mem;
}
export function switchProfile(id) {
  const I = index();
  const e = I.list.find(p => p.id === id);
  if (!e) return load();
  I.active = id; e.last = Date.now();
  set(INDEX, I);
  mem = null;
  return load();
}
export function renameProfile(name) {
  const n = cleanName(name); if (!n || !mem || !index().active) return false;
  mem.name = uniqueName(n, index().active);
  save(); return true;
}
export function deleteProfile(id) {
  const I = index();
  I.list = I.list.filter(p => p.id !== id);
  del(slot(id));
  if (I.active === id) { I.active = [...I.list].sort((a, b) => b.last - a.last)[0]?.id || null; mem = null; }
  set(INDEX, I);
  return load();
}
// Wipe the active player's progress but keep their name and settings.
export function reset() {
  if (!mem) return;
  const keep = { name: mem.name, settings: { ...mem.settings }, seenHelp: true };
  mem = Object.assign(fresh(), keep);
  save();
}

// Backup codes: move a player to another phone or computer by copy/paste.
// The code carries the player's id and save time, so loading it where that player already is updates them instead of making a copy.
export function exportCode() {
  const bytes = new TextEncoder().encode(JSON.stringify({ ...mem, pid: index().active, savedAt: mem.savedAt || Date.now() }));
  let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); });
  return 'DV1-' + btoa(bin);
}
const b64 = o => { let bin = ''; new TextEncoder().encode(JSON.stringify(o)).forEach(b => { bin += String.fromCharCode(b); }); return btoa(bin); };
const unb64 = s => { try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0)))); } catch { return null; } };
const isPlayer = d => d && typeof d === 'object' && typeof d.coins === 'number' && d.owned;
function parseCode(code) {
  const raw = String(code || '').replace(/\s+/g, '');
  if (!raw.startsWith('DV1-')) return null;
  const d = unb64(raw.slice(4));
  return isPlayer(d) ? d : null;
}
// Every player on this device in one code (DVA-), for carrying them all into a home-screen icon.
export function exportAll() {
  const I = index();
  const players = I.list.map(p => ({ ...(p.id === I.active && mem ? mem : get(slot(p.id)) || {}), pid: p.id }))
    .map(d => ({ ...d, savedAt: d.savedAt || 1 }));
  return 'DVA-' + b64({ active: I.active, players });
}
// Add or update one player from code data; doesn't change who's active.
function mergePlayer(d, force = false) {
  const data = sanitize(d), I = index();
  const pid = typeof d.pid === 'string' && /^[a-z0-9]{4,24}$/.test(d.pid) ? d.pid : null;
  const here = pid && I.list.find(p => p.id === pid);
  if (here) {
    const local = I.active === pid && mem ? mem : get(slot(pid)) || {};
    if (!force && !(data.savedAt > (local.savedAt || 0))) return { id: pid, how: 'same' };
    if (force && JSON.stringify(sanitize(local)) === JSON.stringify(data)) return { id: pid, how: 'same' };
    const sv = deepMerge(fresh(), data);
    sv.name = uniqueName(cleanName(d.name) || here.name, pid);
    set(slot(pid), sv); here.name = sv.name; set(INDEX, I);
    if (I.active === pid) mem = null;
    return { id: pid, how: 'updated' };
  }
  if (I.list.length >= MAX_PROFILES) return { error: 'full' };
  const active = I.active, keepMem = mem;
  const sv = createProfile(d.name || 'PLAYER', data, pid), id = I.active;
  I.active = active; mem = keepMem; set(INDEX, I); // createProfile switches to the new player; switch back
  return sv ? { id, how: 'new' } : { error: 'full' };
}
// Load a code. Returns { sv, how: 'new' | 'updated' | 'same' }, { error: 'full' }, or null for a bad code.
// Same player already here: the newer save wins, and they become the active player.
export function receiveCode(code) {
  const d = parseCode(code); if (!d) return null;
  const r = mergePlayer(d, true); // pasted on purpose: load it, even if this copy was saved more recently
  return r.error ? r : { sv: switchProfile(r.id), how: r.how };
}
export const importCode = code => receiveCode(code)?.sv || null;
// A code that arrived inside the page link (home-screen icon): use each one once, so a player deleted here doesn't keep coming back.
const SEEN = 'dingerverse-links-seen-v1';
// Returns { sv, added, updated } or null.
export function receiveLink(code) {
  const raw = String(code || '').replace(/\s+/g, '');
  let bundle = null;
  if (raw.startsWith('DVA-')) bundle = unb64(raw.slice(4));
  else { const d = parseCode(raw); if (d) bundle = { active: d.pid, players: [d] }; }
  if (!bundle || !Array.isArray(bundle.players)) return null;
  const players = bundle.players.filter(isPlayer).slice(0, MAX_PROFILES);
  if (!players.length) return null;
  const key = players.map(d => `${d.pid || '?'}:${d.savedAt || 0}`).join(','), seen = get(SEEN) || [];
  if (seen.includes(key)) return null;
  set(SEEN, [...seen.slice(-20), key]);
  let added = 0, updated = 0;
  for (const d of players) { const r = mergePlayer(d); if (r.how === 'new') added++; else if (r.how === 'updated') updated++; }
  // play as whoever was playing in Safari (if this device has no player yet, or they were just brought over)
  const I = index();
  if (I.list.some(p => p.id === bundle.active) && (added || updated || !I.active)) switchProfile(bundle.active);
  else if (!I.active && I.list.length) switchProfile(I.list[0].id);
  return { sv: load(), added, updated };
}
// keep only known fields with sane types (a code is pasted text)
function sanitize(d) {
  const out = {}, num = (v, max = 1e9) => Math.max(0, Math.min(max, Math.floor(+v || 0)));
  out.coins = num(d.coins); out.longest = num(d.longest); out.runsWon = num(d.runsWon, 1e6); out.homers = num(d.homers);
  out.unlocked = Math.max(1, num(d.unlocked, 5));
  for (const k of ['crew', 'bat', 'ball']) if (typeof d[k] === 'string') out[k] = d[k].slice(0, 20);
  const list = v => Array.isArray(v) ? v.filter(x => typeof x === 'string').map(x => x.slice(0, 20)).slice(0, 40) : undefined;
  out.owned = { crews: list(d.owned?.crews) || ['bone', 'iron'], bats: list(d.owned?.bats) || ['ash'], balls: list(d.owned?.balls) || ['std'] };
  const nums = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => /^[a-z]{1,12}$/.test(k)).map(([k, v]) => [k, num(v)]));
  out.best = nums(d.best); out.minis = nums(d.minis);
  const s = d.settings || {};
  out.settings = { music: s.music !== false, bighead: !!s.bighead, muted: !!s.muted, diff: ['rookie', 'pro', 'allstar'].includes(s.diff) ? s.diff : 'pro' };
  out.seenHelp = true;
  out.savedAt = num(d.savedAt, 1e14);
  return out;
}

// Can this browser keep progress? (Sandboxed or private views may block storage.)
export function storageOk() { try { localStorage.setItem(INDEX + '-t', '1'); const ok = localStorage.getItem(INDEX + '-t') === '1'; localStorage.removeItem(INDEX + '-t'); return ok; } catch { return false; } }

function deepMerge(a, b) {
  for (const k in b) {
    if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') deepMerge(a[k], b[k]);
    else a[k] = b[k];
  }
  return a;
}
