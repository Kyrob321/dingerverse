// App controller: owns the game state, the clock, saving and the screens. The sim stays pure.
import Phaser from 'phaser';
import { ShopScene, SceneHost } from './scene/ShopScene';
import { GAME_TITLE, LIVE_DAY_SECONDS, AUTO_DAY_SECONDS, OPEN_MINUTE, CLOSE_MINUTE, SAVE_VERSION, DAYS_PER_MONTH } from './data/config';
import type { GameState, Fixture, Snapshot } from './sim/types';
import { startDay, stepDay, closeDay, nextDay, rewindToday, manualRestock, canStartDay } from './sim/day';
import { dateLabel, monthIndex, isRecommendedLive, isMonthEnd } from './sim/calendar';
import { balance } from './sim/ledger';
import { cumulativeProfit, makeSnapshot } from './sim/metrics';
import { triggerTerms } from './sim/lessons';
import { checkMissions } from './data/missions';
import { fmt } from './sim/money';
import { refreshBotRivals } from './bots/runGame';
import { LocalSaveStore } from './save/local';
import { CloudSaveStore } from './save/cloud';
import { SyncedStore, Conflict, Resolution } from './save/synced';
import { LocalTownStore, ClaudeArtifactTownStore, fetchRivals } from './save/town';
import type { RemoteKV, SaveBlob, SlotMeta, TownStore } from './save/types';
import { migrate } from './save/migrate';
import { newId } from './save/util';
import { h, clear, $ } from './ui/dom';
import { renderTopbar } from './ui/topbar';
import { renderDrawer, Tab } from './ui/panels';
import * as M from './ui/modals';
import { showMenu } from './ui/menu';
import { blip } from './ui/sound';

export interface Settings { textScale: number; reduceMotion: boolean; sound: boolean; deviceName: string; playerId: string; introSeen: boolean; iosTipSeen: boolean }

const DEFAULT_SETTINGS: Settings = { textScale: 1, reduceMotion: false, sound: false, deviceName: '', playerId: '', introSeen: false, iosTipSeen: false };

export class App implements SceneHost {
  state: GameState | null = null;
  settings: Settings = { ...DEFAULT_SETTINGS };
  local = new LocalSaveStore();
  cloud: CloudSaveStore;
  store: SyncedStore;
  town: TownStore;
  remote: RemoteKV | null;
  game: Phaser.Game | null = null;
  scene: ShopScene | null = null;
  paused = false;
  speed = 1;
  autoMode = false;
  autoDaysLeft = 0;
  tab: Tab = 'today';
  edit: { selected: string | null } | null = null;
  overlayOpen = false;
  menuOpen = true;
  hidden = false;
  lastFrame = 0;
  lastSaveAt = 0;
  rev = 0;
  syncedBadge = 'This device only';
  rivalNote = '';
  toastQueue: string[] = [];
  lastToastTerm = '';
  fixtureCycle = 0;
  lastRestockMinute = -999;
  drawerOpen = false;
  pendingCloseSummary = false;
  /** Browser tests speed up auto days with this. */
  testSpeed = 1;

  constructor() {
    this.remote = (globalThis as { __remoteKV?: RemoteKV }).__remoteKV ?? null;
    this.cloud = new CloudSaveStore(this.remote);
    this.store = new SyncedStore(this.local, this.cloud, {
      onConflict: (c) => this.askConflict(c),
      onStatus: (s) => { this.syncedBadge = s === 'local-only' ? 'This device only' : s === 'offline' ? 'Offline: will sync when back' : s === 'pending' ? 'Saving…' : 'Synced'; this.refreshTop(); },
      onReplaced: (b) => this.loadBlob(b),
    });
    this.town = new LocalTownStore();
  }

  // ---------- Boot ----------
  async boot(): Promise<void> {
    try { const s = await this.local.getItem('settings'); if (s) this.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(s) }; } catch { /* defaults */ }
    if (!this.settings.playerId) { this.settings.playerId = newId('p'); await this.saveSettings(); }
    this.applySettings();
    const cloudOk = await this.store.init();
    if (this.remote && cloudOk) this.town = new ClaudeArtifactTownStore(this.remote, this.settings.playerId);
    void this.store.pull();
    try { (navigator as Navigator).storage?.persist?.(); } catch { /* not available */ }
    this.bindGlobalKeys();
    document.addEventListener('visibilitychange', () => { this.hidden = document.hidden; if (document.hidden) this.onHide(); else this.onShow(); });
    window.addEventListener('blur', () => { if (this.isRunning()) { this.paused = true; this.refreshTop(); } this.onHide(); });
    window.addEventListener('focus', () => this.onShow());
    window.addEventListener('pagehide', () => this.onHide());
    requestAnimationFrame((t) => this.frame(t));
    await this.openMenu();
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS/.test(ua);
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (ios && !standalone && !this.settings.iosTipSeen && !this.store.cloudOk) {
      this.toast('Tip: tap Share, then "Add to Home Screen" to keep this game and its saves handy.');
      this.settings.iosTipSeen = true;
      void this.saveSettings();
    }
  }

  async saveSettings(): Promise<void> { await this.local.setItem('settings', JSON.stringify(this.settings)); }

  applySettings(): void {
    document.documentElement.style.setProperty('--scale', String(this.settings.textScale));
    document.body.classList.toggle('reduce-motion', this.settings.reduceMotion);
  }

  deviceLabel(): string { return this.settings.deviceName || (matchMedia('(pointer: coarse)').matches ? 'Phone or tablet' : 'Laptop'); }

  // ---------- Phaser ----------
  ensureGame(): void {
    if (this.game) return;
    this.game = new Phaser.Game({
      type: Phaser.AUTO, parent: 'game', backgroundColor: '#1d2330', banner: false,
      scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
      render: { antialias: true, pixelArt: false, powerPreference: 'default' },
      input: { keyboard: true, mouse: { preventDefaultWheel: true }, touch: true },
      disableContextMenu: true,
      fps: { target: 60 },
      audio: { noAudio: true },
      callbacks: { postBoot: (g) => { g.scene.add('shop', ShopScene, true, { host: this }); } },
    });
  }

  onReady(scene: ShopScene): void {
    this.scene = scene;
    // pinch zoom
    const el = $('#game');
    let d0 = 0;
    el.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        if (d0) this.scene?.zoomBy(d / d0);
        d0 = d;
      }
    }, { passive: false });
    el.addEventListener('touchend', () => { d0 = 0; });
  }

  // ---------- SceneHost ----------
  getState(): GameState | null { return this.state; }
  interact(f: Fixture): void {
    if (this.overlayOpen || !this.state) return;
    const map: Record<string, Tab> = { sealed: 'prices', singles: 'singles', accessories: 'prices', snacks: 'prices', till: 'today', table: 'events', demo: 'events', clearance: 'prices', backroom: 'order', entrance: 'today' };
    this.setTab(map[f.kind] ?? 'today', f.kind);
    if (f.kind === 'backroom' && this.isRunning()) this.toast('Back office. Restock shelves from the back with the Restock button.');
    blip(this.settings.sound, 'tap');
  }
  simMinutesPerSecond(): number {
    if (!this.state?.run || this.paused) return 0;
    return this.autoMode ? ((CLOSE_MINUTE - OPEN_MINUTE) / AUTO_DAY_SECONDS) * this.testSpeed : ((CLOSE_MINUTE - OPEN_MINUTE) / LIVE_DAY_SECONDS) * this.speed * this.testSpeed;
  }
  reduceMotion(): boolean { return this.settings.reduceMotion; }
  editMode() { return this.edit; }
  inputBlocked(): boolean { return this.overlayOpen || this.menuOpen; }
  onEditTile(x: number, y: number): void { import('./ui/layoutEdit').then((m) => m.editTile(this, x, y)); }

  // ---------- Loop ----------
  isRunning(): boolean { return !!this.state && this.state.phase === 'run' && !!this.state.run; }

  frame(t: number): void {
    const dt = this.lastFrame ? Math.min(0.25, (t - this.lastFrame) / 1000) : 0;
    this.lastFrame = t;
    try { this.tick(dt); } catch (e) { console.error(e); }
    requestAnimationFrame((tt) => this.frame(tt));
  }

  tick(dt: number): void {
    const s = this.state;
    if (!s || this.menuOpen) return;
    const active = !this.hidden && document.hasFocus?.() !== false;
    if (active && s.phase !== 'over') {
      const m = Math.min(s.months - 1, monthIndex(s.day));
      s.playSeconds[m] = (s.playSeconds[m] ?? 0) + dt;
    }
    if (this.isRunning() && !this.paused && !this.overlayOpen && active) {
      const run = s.run!;
      const to = run.minute + dt * this.simMinutesPerSecond();
      stepDay(s, to);
      if (run.done) { this.endOfDay(); return; }
      this.liveRefresh();
      if (performance.now() - this.lastSaveAt > 20_000) void this.save('debounced');
    }
  }

  liveRefresh(): void {
    renderTopbar(this);
    M.renderTicker(this);
    if (this.tab === 'today') this.renderDrawerThrottled();
  }

  private drawerT = 0;
  renderDrawerThrottled(): void {
    const n = performance.now();
    if (n - this.drawerT < 400) return;
    this.drawerT = n;
    // do not rebuild while the player is typing in a field
    const a = document.activeElement;
    if (a && a.tagName === 'INPUT' && $('#drawer').contains(a)) return;
    renderDrawer(this);
  }

  // ---------- Day flow ----------
  startLive(): void { this.beginDay(false); }
  startAuto(days = 1): void { this.autoDaysLeft = Math.max(1, days); this.beginDay(true); }

  beginDay(auto: boolean): void {
    const s = this.state;
    if (!s || !canStartDay(s)) return;
    this.edit = null;
    refreshBotRivals(s);
    this.autoMode = auto;
    this.paused = false;
    startDay(s);
    this.lastRestockMinute = -999;
    triggerTerms(s, 'start');
    void this.save('now');
    this.refreshAll();
    if (!auto) { this.toast(`Doors open. ${s.run!.stats.potential} people in town may stop by.`); blip(this.settings.sound, 'open'); }
  }

  endOfDay(): void {
    const s = this.state!;
    const monthBefore = s.history.length;
    const stats = closeDay(s);
    triggerTerms(s, 'dayClose');
    if (s.history.length > monthBefore) {
      triggerTerms(s, 'monthClose');
      const h = s.history[s.history.length - 1];
      this.toast(`Month closed: cash ${fmt(h.cashEnd)}`);
      if (this.store.status === 'local-only' && !this.settings.iosTipSeen) this.toast('Saves are only on this device. Export a save file in Settings for safekeeping.');
      void this.shareSnapshot();
    }
    const done = checkMissions(s);
    for (const m of done) this.toast(`Mission done: ${m.title}. ${m.reward}`);
    void this.save('now');
    const quarter = s.phase === 'quarter';
    if (this.autoMode && this.autoDaysLeft > 1 && !quarter && !s.bankrupt && !isMonthEnd(s.day)) {
      this.autoDaysLeft--;
      nextDay(s);
      if (s.phase === 'plan' && !isRecommendedLive(s.day) && s.termsQueue.length === 0) { this.beginDay(true); return; }
      this.autoDaysLeft = 0;
      this.autoMode = false;
      this.refreshAll();
      this.afterPlanEnter();
      return;
    }
    this.autoDaysLeft = 0;
    this.autoMode = false;
    this.refreshAll();
    M.showDaySummary(this, stats, () => {
      if (s.bankrupt) { M.showBankrupt(this); return; }
      if (quarter) M.showQuarterReport(this, () => this.advance());
      else this.advance();
    });
  }

  advance(): void {
    const s = this.state!;
    nextDay(s);
    if (s.phase === 'over') { void this.save('now'); M.showGameOver(this); this.refreshAll(); return; }
    void this.save('now');
    this.refreshAll();
    this.afterPlanEnter();
  }

  afterPlanEnter(): void {
    const s = this.state!;
    M.showQueuedTermsLimited(this);
    const w = M.cashWarningText(s);
    if (w && s.day % 7 === 0) this.toast(w);
  }

  togglePause(): void {
    if (!this.isRunning()) return;
    this.paused = !this.paused;
    if (this.paused) void this.save('now');
    this.refreshTop();
  }
  setSpeed(n: number): void { this.speed = Math.max(1, Math.min(3, n)); this.refreshTop(); }

  restock(): void {
    const s = this.state;
    if (!s) return;
    if (s.run && s.run.minute - this.lastRestockMinute < 30) { this.toast('You just restocked. Give it a little while.'); return; }
    const n = manualRestock(s);
    if (s.run) this.lastRestockMinute = s.run.minute;
    this.toast(n > 0 ? `Restocked ${n} items from the back room.` : 'Shelves are already full, or the back room is empty.');
    this.refreshAll();
  }

  rewind(confirmed = false): void {
    const s = this.state;
    if (!s) return;
    if (!confirmed && s.rewindPoint && s.rewindsLeft > 0) { M.confirm(this, 'Rewind today?', `Your shop goes back to the start of today's plan. You have ${s.rewindsLeft} rewind${s.rewindsLeft === 1 ? '' : 's'} left this month.`, () => this.rewind(true)); return; }
    const r = rewindToday(s);
    if (!r) { this.toast(s.rewindsLeft <= 0 ? 'No rewinds left this month.' : 'Nothing to rewind yet today.'); return; }
    this.state = r;
    this.autoMode = false;
    this.autoDaysLeft = 0;
    M.closeAll(this);
    this.toast(`Rewound to the start of today. ${r.rewindsLeft} rewind${r.rewindsLeft === 1 ? '' : 's'} left this month.`);
    void this.save('now');
    this.refreshAll();
  }

  // ---------- Multiplayer snapshots ----------
  async shareSnapshot(): Promise<void> {
    const s = this.state;
    if (!s) return;
    const humans = s.town.slots.filter((x) => x.kind === 'human').length;
    const snap = makeSnapshot(s, Date.now());
    if (humans < 2) { s.flags.shared = 1; return; }
    s.pendingSnapshots = [...s.pendingSnapshots.filter((p) => p.month !== snap.month), snap].slice(-3);
    const pending = [...s.pendingSnapshots];
    for (const p of pending) {
      try { await this.town.putSnapshot(s.town.townId, s.shopId, p); s.pendingSnapshots = s.pendingSnapshots.filter((x) => x !== p); }
      catch { break; }
    }
    s.flags.shared = s.pendingSnapshots.length ? 0 : 1;
    await this.refreshRivals();
  }

  async refreshRivals(): Promise<void> {
    const s = this.state;
    if (!s) return;
    const humans = s.town.slots.filter((x) => x.kind === 'human').length;
    if (humans >= 2) {
      const r = await fetchRivals(this.town, s.town.townId, s.shopId, s.rivals);
      const bots = s.rivals.filter((x) => x.bot);
      s.rivals = [...bots, ...r.snapshots];
      const cur = monthIndex(s.day);
      this.rivalNote = r.snapshots.length === 0 ? 'No rival data yet. Rivals appear after they finish a month.' : r.fromMonth < cur - 1 || r.offline ? `Rival data is from month ${r.fromMonth + 1}` : '';
    }
    refreshBotRivals(s);
  }

  // ---------- Saving ----------
  meta(): SlotMeta {
    const s = this.state!;
    const humans = s.town.slots.filter((x) => x.kind === 'human').length;
    const mode = s.town.shops === 1 ? 'Solo' : s.town.shops === 2 ? 'Head to head' : 'Head to head to head';
    return {
      slotId: s.slotId, name: s.shop.name, mode: humans >= 2 ? `${mode} (shared town)` : mode, gameDate: dateLabel(Math.min(s.day, s.months * DAYS_PER_MONTH - 1)), day: s.day,
      profitCents: cumulativeProfit(s), savedAt: Date.now(), device: this.deviceLabel(), rev: ++this.rev, bytes: 0, saveVersion: SAVE_VERSION,
      townId: s.town.townId, realism: s.realism, label: this.slotLabel,
    };
  }
  slotLabel: string | undefined;

  async save(push: 'now' | 'debounced' | 'none' = 'debounced'): Promise<void> {
    if (!this.state) return;
    this.lastSaveAt = performance.now();
    try {
      const blob: SaveBlob = { meta: this.meta(), state: this.state };
      await this.store.save(JSON.parse(JSON.stringify(blob)), push);
    } catch (e) { console.error('save failed', e); }
  }

  onHide(): void { if (this.state && !this.menuOpen) void this.save('now'); }
  onShow(): void { void this.store.pull(); }

  async loadBlob(b: SaveBlob): Promise<void> {
    try {
      const st = migrate(b.state);
      this.state = st;
      this.rev = b.meta.rev;
      this.slotLabel = b.meta.label;
      this.paused = this.isRunning();
      this.autoMode = false;
      await this.enterGame();
      if (this.isRunning()) this.toast('Back where you left off. Press Space or the play button to resume the day.');
    } catch (e) {
      M.message(this, 'This save needs an update', 'This save was made by a different version of the game and cannot be opened here. It has been kept safe and nothing was deleted.');
    }
  }

  async loadSlot(slotId: string): Promise<void> {
    const b = await this.store.load(slotId);
    if (!b) { M.message(this, 'Could not open that save', 'The save could not be read. It has been kept as it is.'); return; }
    await this.loadBlob(b);
  }

  async newGameState(st: GameState): Promise<void> {
    this.state = st;
    this.rev = 0;
    this.slotLabel = undefined;
    refreshBotRivals(st);
    await this.save('now');
    await this.enterGame();
    if (!this.settings.introSeen) { M.showIntro(this); this.settings.introSeen = true; void this.saveSettings(); }
    else M.showFirstOrderHint(this);
  }

  async enterGame(): Promise<void> {
    this.menuOpen = false;
    $('#menu').classList.add('hidden');
    $('#app').classList.remove('hidden');
    this.ensureGame();
    await this.refreshRivals();
    this.tab = 'today';
    this.refreshAll();
    setTimeout(() => this.scene?.centerCamera(), 50);
  }

  async openMenu(): Promise<void> {
    if (this.state) await this.save('now');
    this.menuOpen = true;
    M.closeOverlay(this);
    $('#app').classList.add('hidden');
    $('#menu').classList.remove('hidden');
    await showMenu(this);
  }

  askConflict(c: Conflict): Promise<Resolution> { return M.conflictDialog(this, c); }

  // ---------- UI plumbing ----------
  setTab(t: Tab, focus?: string): void { this.tab = t; this.drawerOpen = true; renderDrawer(this, focus); $('#drawer').classList.add('open'); }
  refreshTop(): void { if (!this.menuOpen) renderTopbar(this); }
  refreshAll(): void { if (this.menuOpen) return; renderTopbar(this); renderDrawer(this); M.renderTicker(this); M.renderDayBar(this); }

  toast(text: string, action?: { label: string; fn: () => void }): void {
    const box = $('#toasts');
    const t = h('div', { class: 'toast', role: 'status' }, text, action ? h('button', { type: 'button', onclick: () => { action.fn(); t.remove(); } }, action.label) : null);
    box.appendChild(t);
    while (box.children.length > 3) box.firstChild!.remove();
    setTimeout(() => t.remove(), action ? 9000 : 4500);
  }

  bindGlobalKeys(): void {
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
      if (e.key === 'Escape') {
        if (this.overlayOpen) { M.closeOverlay(this); e.preventDefault(); return; }
        if (this.edit) { this.edit = null; this.refreshAll(); return; }
        $('#drawer').classList.remove('open');
        (document.activeElement as HTMLElement)?.blur?.();
        return;
      }
      if (typing || this.menuOpen) return;
      if (this.overlayOpen) return;
      const inPanel = $('#drawer').contains(document.activeElement) && document.activeElement !== document.body;
      switch (e.key) {
        case ' ': if (!inPanel || (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); if (this.isRunning()) this.togglePause(); else this.scene?.interactHere(); } break;
        case '1': case '2': case '3': this.setSpeed(Number(e.key)); break;
        case 'p': case 'P': this.setTab('prices'); break;
        case 'b': case 'B': this.setTab('books'); break;
        case 'g': case 'G': if (this.state?.termsQueue.length) M.showQueuedTerms(this, true); else this.setTab('glossary'); break;
        case '?': M.showHelp(this); break;
        case 'Tab': {
          if (inPanel) return;
          e.preventDefault();
          const lay = this.state?.shop.layout.filter((f) => f.kind !== 'entrance') ?? [];
          if (!lay.length) return;
          this.fixtureCycle = (this.fixtureCycle + (e.shiftKey ? lay.length - 1 : 1)) % lay.length;
          this.scene?.goToFixture(lay[this.fixtureCycle], false);
          this.toast(`Walking to: ${lay[this.fixtureCycle].kind === 'backroom' ? 'back office' : lay[this.fixtureCycle].kind}. Press E to use it.`);
          break;
        }
      }
    });
  }

  rivalsForBoard(): Snapshot[] { return this.state ? this.state.rivals : []; }
  title(): string { return GAME_TITLE; }
  cash(): number { return this.state ? balance(this.state.ledger, 'cash') : 0; }
  clearEl(sel: string): void { clear($(sel)); }
}
