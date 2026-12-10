// DINGERVERSE — engine, game flow and menus.
import * as THREE from 'three';
import { TITLE, PLANETS, CREWS, PERKS, CHALLENGES, BATS, BALLS, CALLS, DIFFS, DIFF_ORDER, PITCHES } from './data.js?v=20261209184743';
import { Trails, ballThumb, mountPreview, preloadBalls } from './balls.js?v=20261209184743';
import { batThumb, mountBatPreview, preloadBats } from './bats.js?v=20261209184743';
import { crewThumb, mountCrewPreview, preloadCrews } from './crews.js?v=20261209184743';
import { playIntro } from './intro.js?v=20261209184743';
import { xmasMenu } from './xmas.js?v=20261209184743';
import { Snow } from './snow.js?v=20261209184743';
// holiday logo: Santa hat on DINGER, a ribbon under it
const XMAS_LOGO = '<div class="logo xmas"><span class="l1"><i class="hat"></i>DINGER</span><span class="l2">VERSE</span><br><small>THE HOME RUN DERBY THAT LEFT THE PLANET</small><div class="holiday">★ HOLIDAY EDITION ★</div></div>';
import { buildStadium } from './stadium.js?v=20261209184743';
import { Batting } from './batting.js?v=20261209184743';
import { Ride } from './ride.js?v=20261209184743';
import { Hud } from './hud.js?v=20261209184743';
import { Particles, Shake } from './fx.js?v=20261209184743';
import { load, save, reset as resetSave, storageOk, profiles, activeId, createProfile, switchProfile, renameProfile, deleteProfile, exportCode, exportAll, receiveCode, receiveLink, onSaved, hasProfile, cleanName, MAX_PROFILES } from './save.js?v=20261209184743';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
import { loadAll } from './assets.js?v=20261209184743';
import { initAudio, sfx, playMusic, stopMusic, musicIntensity, musicRide, musicHeat, musicPause, setHoliday, setMuted, setMusic, crowdRoar, setVolumes, getVolumes, volumeSample, VOL_DEFAULT, isHoliday } from './audio.js?v=20261209184743';
// Holiday edition: sleigh bells ride on the music. Turn off with the rest of the holiday edition (NOTES.md round 8).
setHoliday(true);

const $ = id => document.getElementById(id);
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fmt = n => Math.round(n).toLocaleString();
// Swings per round (Derby Run / Quick Derby). The one counter: homers, outs and strikes each use one.
const SWINGS = 12;
const SOUND_KEY = 'dingerverse-sound-v1';
const deviceSound = () => { try { return JSON.parse(localStorage.getItem(SOUND_KEY)); } catch { return null; } };
// VOLUME page levels, kept for this device like SOUND / MUSIC
const VOL_KEY = 'dingerverse-volume-v1';
const deviceVol = () => { try { return JSON.parse(localStorage.getItem(VOL_KEY)) || {}; } catch { return {}; } };
const VOL_ROWS = [
  ['MUSIC', [['music', 'ALL MUSIC', 'The whole soundtrack'], ['stomp', 'DRUMS & CLAPS', 'The stomp and the “hey!” shouts'], ['riff', 'FUZZ GUITAR', 'Kicks in at the plate'], ['hook', 'SYNTH HOOK', 'Menus and homer streaks'], ['lead', 'BIG LEAD', 'Homer rides and NUCLEAR'], ['organ', 'BALLPARK ORGAN', 'Menu chords and the homer charge call'], ['bells', 'SLEIGH BELLS', 'Holiday edition', 'holiday']]],
  ['SOUND', [['sfx', 'GAME SOUNDS', 'Bat cracks, smashes, coins, booms'], ['crowd', 'CROWD', 'The stadium roar'], ['ui', 'MENU CLICKS', 'Buttons and buying']]],
];
const PERK_ICON = { ball: '●', boom: '✸', mag: 'U', bat: '/', eye: '◎', fire: '▲', two: '2', jet: '»', plus: '+', moon: '☾', coin: '¢', card: '♠' };

class Game {
  constructor(opts = {}) {
    this.canvas = $('c');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 2400);
    this.hud = new Hud();
    this.shake = new Shake();
    this.slowmo = 1; this.stopT = 0;
    this.save = load();
    this.batting = new Batting(this);
    this.ride = new Ride(this);
    this.mode = 'menu';
    this.paused = false;
    this.applySettings();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.bindInput();
    this.clock = new THREE.Clock();
    this.t = 0;
    this.setStadium(PLANETS[0]);
    // defer: built behind the loading screen; the start screen comes after the intro
    if (opts.defer) this.menuMode(PLANETS[0]); else this.startScreen();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // Sound and Music are for this device, not a player: off stays off across reloads and player switches.
  applySettings() {
    const s = this.save.settings, d = deviceSound();
    if (d) { s.muted = !!d.muted; s.music = d.music !== false; }
    setMuted(s.muted); setMusic(s.music);
    setVolumes(deviceVol());
  }
  soundChanged() {
    const s = this.save.settings;
    try { localStorage.setItem(SOUND_KEY, JSON.stringify({ muted: !!s.muted, music: !!s.music })); } catch { }
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    if (this.mode === 'bat' && ['idle', 'windup', 'pitch'].includes(this.batting.state)) this.batting.resetCamera();
  }

  setStadium(planet) {
    if (this.stadium?.planet === planet) return;
    this.batting.exit();
    this.snow?.dispose();
    this.stadium = buildStadium(planet);
    this.stadium.planet = planet;
    this.particles = new Particles(this.stadium.scene);
    this.trails = new Trails(this.stadium.scene);
    // it snows downtown for the holidays
    this.snow = planet.world === 'city' ? new Snow(this.stadium.scene, { count: 4500, box: [140, 60, 140], size: 0.55, maxPx: 8 }) : null;
  }

  hitStop(s) { this.stopT = Math.max(this.stopT, s); }
  flash(col = '#ffffff', soft = false) { const f = $('flash'); f.style.background = col; f.classList.remove('on', 'soft'); void f.offsetWidth; f.classList.add('on'); if (soft) f.classList.add('soft'); }

  // ---------- input ----------
  bindInput() {
    const c = this.canvas;
    this.ptr = null;
    c.addEventListener('pointerdown', e => {
      initAudio();
      if (this.paused) return;
      if (this.ptr !== null && !e.isPrimary) return; // ignore extra fingers; a fresh primary touch recovers a lost pointerup
      this.ptr = e.pointerId; try { c.setPointerCapture(e.pointerId); } catch (_) {}
      this.inputTarget()?.onDown(e.clientX, e.clientY);
    });
    c.addEventListener('pointermove', e => { if (e.pointerId === this.ptr) this.inputTarget()?.onMove(e.clientX, e.clientY); });
    const up = e => { if (e.pointerId !== this.ptr) return; this.ptr = null; this.inputTarget()?.onUp(e.clientX, e.clientY); };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    const tb = $('turboBtn');
    tb.addEventListener('pointerdown', e => { e.preventDefault(); try { tb.setPointerCapture(e.pointerId); } catch (_) {} if (this.mode === 'ride') this.ride.setTurbo(true); });
    const tu = () => { if (this.mode === 'ride') this.ride.setTurbo(false); };
    tb.addEventListener('pointerup', tu); tb.addEventListener('pointercancel', tu);
    $('pauseBtn').addEventListener('click', () => this.pause());
    addEventListener('keydown', e => {
      if (e.repeat || e.target?.tagName === 'INPUT') return;
      initAudio();
      if (e.key === 'Escape' || e.key === 'p') { this.paused ? this.resume() : (this.mode !== 'menu' && this.pause()); return; }
      if (!this.paused) this.inputTarget()?.key(e.key, true);
      if (e.key === ' ') e.preventDefault();
    });
    addEventListener('keyup', e => { if (!this.paused) this.inputTarget()?.key(e.key, false); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && !this.noAutoPause && this.mode !== 'menu' && !this.paused) this.pause(); });
    document.addEventListener('gesturestart', e => e.preventDefault());
  }
  inputTarget() { return this.mode === 'bat' ? this.batting : this.mode === 'ride' ? this.ride : null; }

  // ---------- loop ----------
  frame() {
    let rdt = Math.min(0.05, this.clock.getDelta());
    this.t += rdt;
    if (this.paused) rdt = 0;
    let dt = rdt * this.slowmo;
    if (this.stopT > 0) { this.stopT -= rdt; dt = 0; }
    let scene = this.stadium.scene;
    if (this.mode === 'menu') {
      const a = this.t * 0.08;
      this.camera.position.set(Math.sin(a) * 70, 28 + Math.sin(this.t * 0.3) * 4, Math.cos(a) * 70 - 60);
      this.camera.lookAt(0, 4, -60);
      if (this.camera.fov !== 60) { this.camera.fov = 60; this.camera.updateProjectionMatrix(); }
      this.stadium.update(this.t, rdt);
    } else if (this.mode === 'bat') {
      this.batting.update(dt, rdt, this.t);
      this.stadium.update(this.t, rdt);
    } else if (this.mode === 'ride' && this.ride.scene) {
      this.ride.update(dt, rdt, this.t);
      scene = this.ride.scene || scene;
    }
    this.particles.update(dt);
    this.trails.update(dt, this.camera, this.renderer.domElement.height);
    if (this.snow && this.mode !== 'ride') this.snow.update(rdt, this.camera.position);
    if (this.mode !== 'ride') {
      const off = this.shake.update(rdt);
      this.camera.position.add(off);
      this.renderer.render(scene, this.camera);
      this.camera.position.sub(off);
    } else this.renderer.render(scene, this.camera);
  }

  // ---------- screens ----------
  screen(html, acts = {}, dim = true) {
    stopCarry();
    const s = $('screen');
    xmasMenu(/class="logo xmas"/.test(html || ''));
    s.className = dim ? 'dim' : '';
    s.innerHTML = html ? `<div class="wrap">${html}</div>` : '';
    s.scrollTop = 0;
    s.onclick = e => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      initAudio();
      const [act, arg] = b.dataset.act.split(':');
      if (acts[act]) { sfx.click(); acts[act](arg, b); }
    };
  }
  closeScreen() { this.screen(''); }

  menuMode(planet) {
    this.mode = 'menu'; this.paused = false;
    this.hud.show(false);
    this.batting.exit(); this.ride.end?.();
    if (planet) this.setStadium(planet);
    playMusic('menu'); musicIntensity(1); musicPause(false);
  }

  title() {
    const sv = this.save;
    const unlocked = PLANETS.slice(0, sv.unlocked);
    this.menuMode(pick(unlocked));
    this.run = null;
    const st = sv.settings;
    this.screen(`
      ${XMAS_LOGO}
      <div class="spacer"></div>
      <div class="coins"><b class="who">${esc(sv.name)}</b> · ${fmt(sv.coins)} ¢ · LONGEST ${fmt(sv.longest)} FT</div>
      <button class="btn hot" data-act="run">DERBY RUN<small>Beat each target to reach the next planet · 5 planets</small></button>
      <div class="row">
        <button class="btn sun" data-act="quick">QUICK<small>any planet</small></button>
        <button class="btn volt" data-act="versus">VERSUS<small>2 players · 1 phone</small></button>
      </div>
      <div class="row">
        <button class="btn" data-act="minis">MINI-GAMES</button>
        <button class="btn" data-act="locker">LOCKER</button>
      </div>
      <div class="chips">
        <button class="chip ${st.muted ? '' : 'on'}" data-act="set:muted">SOUND</button>
        <button class="chip ${st.music ? 'on' : ''}" data-act="set:music">MUSIC</button>
        <button class="chip" data-act="vol" aria-label="Volume">🔊 VOLUME</button>
        <button class="chip on" data-act="set:diff">DIFFICULTY: ${(DIFFS[st.diff] || DIFFS.pro).name}</button>
        <button class="chip ${st.bighead ? 'on' : ''}" data-act="set:bighead">BIG HEADS</button>
        <button class="chip" data-act="help">HOW TO PLAY</button>
        <button class="chip" data-act="upd">🔄 UPDATE</button>
        ${matchMedia('(pointer: coarse)').matches ? '' : '<button class="chip" data-act="phone">PLAY ON PHONE</button>'}
        <button class="chip on" data-act="profile">PLAYER: ${esc(sv.name || '?')}</button>
      </div>`, {
      profile: () => this.profileScreen(),
      vol: () => this.volumeScreen(() => this.title()),
      phone: () => this.phoneQr(),
      run: () => this.firstTime(() => this.crewPick(crew => this.startRun(crew))),
      quick: () => this.firstTime(() => this.planetPick('QUICK DERBY', p => this.crewPick(crew => this.startQuick(p, crew)))),
      versus: () => this.firstTime(() => this.versusSetup()),
      minis: () => this.minisMenu(),
      locker: () => { this._pv = {}; this.locker('crews'); },
      help: () => this.help(() => this.title()),
      upd: () => this.updateGame(),
      set: (k) => {
        if (k === 'diff') { this.cycleDiff(); this.title(); return; }
        if (k === 'muted') st.muted = !st.muted; else st[k] = !st[k];
        if (k === 'muted' || k === 'music') this.soundChanged();
        save(); this.applySettings();
        if (k === 'bighead') this.hud.toast(st.bighead ? 'BIG HEAD MODE: ON' : 'BIG HEAD MODE: OFF');
        this.title();
      },
    }, false);
  }

  // UPDATE button. Players live in this device's localStorage, so replacing the game files never touches them.
  // Inside Homebase the Arcade holds a saved copy of the game, so ask it to fetch the newest one; elsewhere just reload onto the live build.
  async updateGame() {
    const say = (m) => this.hud.toast(m);
    if (window.top !== window && location.pathname.includes('/homebase/')) {
      const MSG = { current: 'YOU HAVE THE NEWEST VERSION', behind: 'NEWER BUILD IS OUT · HOMEBASE GETS IT WITHIN THE HOUR', offline: 'GO ONLINE TO UPDATE' };
      let t;
      const on = (ev) => {
        if (ev.origin !== location.origin || ev.data?.hb !== 'update-result') return;
        clearTimeout(t); removeEventListener('message', on);
        say(MSG[ev.data.status] || 'UPDATING…');
      };
      addEventListener('message', on);
      t = setTimeout(() => { removeEventListener('message', on); say('CAN\'T REACH HOMEBASE · TRY AGAIN'); }, 25000);
      say('CHECKING FOR UPDATES…');
      parent.postMessage({ hb: 'update', id: 'dingerverse' }, location.origin);
      return;
    }
    say('CHECKING FOR UPDATES…');
    try {
      const v = (await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json()).v;
      if (!v || v === BUILD || BUILD === 'dev') return say('YOU HAVE THE NEWEST VERSION');
      say('UPDATING…');
      sessionStorage.setItem('dv-upd', v);
      const u = new URL(location.href); u.searchParams.set('v', v);
      setTimeout(() => location.replace(u.href), 600);
    } catch { say('GO ONLINE TO UPDATE'); }
  }

  // Optional player name: shows on the jumbotron and in the announcer's big calls.
  // ---------- players: start / new / load / profile ----------
  useSave(sv) { this.save = sv; this.run = null; this.applySettings(); carryInLink(); }
  nameInput(value = '') {
    return `<input id="nameIn" class="namein" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="YOUR NAME" value="${esc(value)}">`;
  }
  // Enter in the name box presses the screen's main button
  wireName(go) { const i = $('nameIn'); if (!i) return; i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } }); setTimeout(() => i.focus(), 50); }

  startScreen() {
    this.menuMode(PLANETS[0]);
    const ps = profiles(), cur = hasProfile() ? this.save : null;
    this.screen(`${XMAS_LOGO}
      <div class="spacer"></div>
      ${cur ? `<button class="btn hot" data-act="cont">CONTINUE ▶<small>${esc(cur.name)} · ${fmt(cur.coins)} ¢ · LONGEST ${fmt(cur.longest)} FT</small></button>` : ''}
      <button class="btn ${cur ? 'sun' : 'hot'}" data-act="new">NEW GAME<small>Start fresh under your name</small></button>
      ${ps.length ? `<button class="btn" data-act="load">LOAD GAME<small>${ps.length} saved player${ps.length > 1 ? 's' : ''} on this device</small></button>`
        : HOME_APP ? `<button class="btn" data-act="code">BRING MY PLAYER FROM SAFARI<small>Paste the code you copied in Safari</small></button>`
        : `<button class="btn" data-act="code">LOAD FROM BACKUP CODE<small>Bring your player from another device</small></button>`}
      ${IOS_TAB && cur ? `<button class="btn ghost small" data-act="home">📲 PUT IT ON YOUR HOME SCREEN</button>` : ''}
      ${IOS_APP ? `<button class="btn ghost small" data-act="home">MISSING PLAYERS FROM SAFARI?</button>` : ''}
      ${qrCard(onPhone() ? 'PLAY ON ANOTHER PHONE' : 'PLAY ON YOUR PHONE', 'mini')}
      <div class="spacer"></div>`, {
      cont: () => this.title(),
      new: () => this.newGame(() => this.startScreen()),
      load: () => this.loadGame(() => this.startScreen()),
      code: () => this.importScreen(() => this.startScreen()),
      home: () => this.homeScreenHelp(() => this.startScreen()),
    }, false);
    fillQr();
  }

  newGame(back) {
    if (profiles().length >= MAX_PROFILES) { sfx.deny(); this.hud.toast(`${MAX_PROFILES} PLAYERS MAX · DELETE ONE FIRST`); return; }
    const go = () => {
      const n = cleanName($('nameIn').value);
      if (!n) { sfx.deny(); this.hud.toast('TYPE YOUR NAME FIRST'); return; }
      const sv = createProfile(n);
      if (!sv) { sfx.deny(); this.hud.toast('COULD NOT MAKE A NEW PLAYER'); return; }
      this.useSave(sv); sfx.fanfare(); this.hud.toast(`WELCOME, ${sv.name}!`); this.title();
    };
    this.screen(`<div class="spacer"></div><div class="h1">NEW GAME</div>
      <p class="sub">Who's batting? Your name goes on your save and up on the jumbotron.</p>
      ${this.nameInput()}
      <p class="sub fine">Starts at 0 ¢ on the first planet. Other players' saves stay safe.</p>
      <div class="spacer"></div>
      <button class="btn hot" data-act="ok">START ▶</button>
      <button class="btn ghost small" data-act="back">◀ BACK</button>`, { ok: go, back });
    this.wireName(go);
  }

  loadGame(back) {
    const ps = profiles();
    const ago = t => { const m = (Date.now() - t) / 60000; return m < 2 ? 'just now' : m < 60 ? `${m | 0} min ago` : m < 1440 ? `${(m / 60) | 0} hr ago` : `${(m / 1440) | 0} days ago`; };
    this.screen(`<button class="btn ghost back" data-act="back" style="width:auto">◀ BACK</button>
      <div class="h1">LOAD GAME</div><p class="sub">Tap a player to play as them.</p>
      ${ps.map(p => `<button class="crew prof ${p.active ? 'sel' : ''}" data-act="pick:${p.id}">
        <div class="avatar">${esc(p.name[0] || '?')}</div>
        <div><b>${esc(p.name)}</b><small>${fmt(p.coins)} ¢ · ${fmt(p.homers)} homers · longest ${fmt(p.longest)} ft<br>${p.unlocked}/${PLANETS.length} planets · ${p.runsWon} derby win${p.runsWon === 1 ? '' : 's'}</small>
        <div class="price">${p.active ? 'PLAYING NOW' : 'Last played ' + ago(p.last)}</div></div></button>`).join('')}
      <div class="row">
        <button class="btn" data-act="new">NEW GAME</button>
        <button class="btn" data-act="code">${HOME_APP ? 'FROM SAFARI' : 'PASTE A CODE'}</button>
      </div>`, {
      back,
      pick: (id) => { this.useSave(switchProfile(id)); sfx.select(); this.hud.toast(`WELCOME BACK, ${this.save.name}!`); this.title(); },
      new: () => this.newGame(() => this.loadGame(back)),
      code: () => this.importScreen(() => this.loadGame(back)),
    });
  }

  profileScreen() {
    const sv = this.save;
    const own = (k, list) => `${sv.owned[k].filter(id => list.some(x => x.id === id)).length}/${list.length}`;
    const stat = (n, v) => `<div><span>${n}</span><b>${v}</b></div>`;
    const bestRound = Math.max(0, ...Object.values(sv.best));
    this.screen(`<button class="btn ghost back" data-act="back" style="width:auto">◀ BACK</button>
      <div class="profhead"><div class="avatar big">${esc(sv.name[0] || '?')}</div><div><div class="h1">${esc(sv.name)}</div><p class="sub">${(DIFFS[sv.settings.diff] || DIFFS.pro).name} · ${fmt(sv.coins)} ¢</p></div></div>
      <div class="panel pstats">
        ${stat('HOMERS', fmt(sv.homers))}${stat('LONGEST HOMER', fmt(sv.longest) + ' FT')}${stat('BEST ROUND', fmt(bestRound) + ' FT')}
        ${stat('DERBY WINS', sv.runsWon)}${stat('PLANETS', `${sv.unlocked}/${PLANETS.length}`)}${stat('CREWS', own('crews', CREWS))}
        ${stat('BATS', own('bats', BATS))}${stat('BALLS', own('balls', BALLS))}${stat('COINS', fmt(sv.coins))}
      </div>
      <div class="row">
        <button class="btn" data-act="rename">RENAME</button>
        <button class="btn" data-act="switch">SWITCH PLAYER</button>
      </div>
      <div class="row">
        <button class="btn sun" data-act="new">NEW GAME</button>
        <button class="btn volt" data-act="backup">BACKUP CODE</button>
      </div>
      <div class="row">
        <button class="btn ghost" data-act="reset">RESET PROGRESS</button>
        <button class="btn ghost" data-act="del">DELETE PLAYER</button>
      </div>`, {
      back: () => this.title(),
      rename: () => this.renameScreen(),
      switch: () => this.loadGame(() => this.profileScreen()),
      new: () => this.newGame(() => this.profileScreen()),
      backup: () => this.backupScreen(() => this.profileScreen()),
      reset: () => this.confirm('RESET PROGRESS?', `${esc(sv.name)} goes back to 0 ¢ and the first planet. Everything bought is gone. This can't be undone.`, 'YES, RESET', () => { resetSave(); this.useSave(load()); this.hud.toast('FRESH START'); this.profileScreen(); }, () => this.profileScreen()),
      del: () => this.confirm('DELETE PLAYER?', `${esc(sv.name)} and all of their progress will be deleted from this device. This can't be undone.`, 'YES, DELETE', () => {
        const name = sv.name; this.useSave(deleteProfile(activeId()));
        this.hud.toast(`${name} DELETED`); this.startScreen();
      }, () => this.profileScreen()),
    });
  }
  renameScreen() {
    const go = () => {
      if (!renameProfile($('nameIn').value)) { sfx.deny(); this.hud.toast('TYPE A NAME FIRST'); return; }
      sfx.select(); this.hud.toast(`NOW PLAYING AS ${this.save.name}`); this.profileScreen();
    };
    this.screen(`<div class="spacer"></div><div class="h1">RENAME</div>
      <p class="sub">New name for this player. Progress stays the same.</p>
      ${this.nameInput(this.save.name)}
      <div class="spacer"></div>
      <button class="btn hot" data-act="ok">SAVE</button>
      <button class="btn ghost small" data-act="back">◀ BACK</button>`, { ok: go, back: () => this.profileScreen() });
    this.wireName(go);
  }
  confirm(title, text, yes, onYes, back) {
    this.screen(`<div class="spacer"></div><div class="h1">${title}</div><p class="sub">${text}</p><div class="spacer"></div>
      <button class="btn hot" data-act="yes">${yes}</button>
      <button class="btn" data-act="no">NO, KEEP IT</button>`, { yes: onYes, no: back });
  }
  // Copy a player code. In-app browsers (apps that open links inside themselves) often block the
  // Clipboard API or fake success, leaving the OLD clipboard behind, so try the classic copy first
  // with an iOS-friendly selection, then the modern API. SHARE is the backup that always works.
  async copyCode(code) {
    let ok = false;
    const ta = document.createElement('textarea');
    ta.value = code; ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px';
    document.body.appendChild(ta);
    ta.focus(); ta.select(); ta.setSelectionRange(0, code.length);
    try { ok = document.execCommand('copy'); } catch { }
    ta.remove();
    try { await navigator.clipboard.writeText(code); ok = true; } catch { }
    const t = $('codeOut'); if (t && t.style.display !== 'none') { t.focus(); t.setSelectionRange(0, code.length); }
    this.hud.toast(ok ? 'COPIED! IF PASTE SHOWS AN OLD CODE, USE SHARE' : 'TAP SHARE, OR HOLD THE CODE → COPY');
    return ok;
  }
  async shareCode(code) {
    try { await navigator.share({ text: code }); } catch (e) { if (e?.name !== 'AbortError') this.copyCode(code); }
  }
  shareBtn() { return navigator.share ? '<button class="btn" data-act="share">📤 SHARE CODE<small>Pick Copy, Notes or Messages</small></button>' : ''; }
  // Home-screen help. An icon that opens in Safari shares Safari's players; one opened "as a web app" gets its own separate save.
  homeScreenHelp(back) {
    const steps = `<li>In Safari, tap <b>Share</b> (or <b>•••</b> then Share).</li>
        <li>Tap <b>Add to Home Screen</b>.</li>
        <li>Turn <b>OFF</b> “Open as Web App”, then tap <b>Add</b>.</li>`;
    if (IOS_APP) {
      this.screen(`<div class="spacer"></div><div class="h1">YOUR PLAYERS</div>
        <p class="sub">This icon opens as a separate web app, and iPhone gives those <b>their own save</b>, apart from Safari. Fix it once and the icon shares Safari's players for good:</p>
        <div class="panel help"><ol>
          <li>Press and hold this icon → <b>Remove</b> → delete the bookmark.</li>
          <li>Open the game in <b>Safari</b>.</li>${steps}
        </ol></div>
        <p class="sub fine">Want to keep this icon? Bring a player in with a code instead.</p>
        <button class="btn" data-act="code">BRING A PLAYER FROM SAFARI</button>
        <button class="btn ghost small" data-act="back">◀ BACK</button>`, { code: () => this.importScreen(back), back });
      return;
    }
    const code = exportCode();
    this.screen(`<div class="spacer"></div><div class="h1">HOME SCREEN</div>
      <p class="sub">Put DINGERVERSE on your home screen so it opens right here in Safari, with <b>all your players</b>, saving both ways:</p>
      <div class="panel help"><ol>${steps}</ol></div>
      <p class="sub fine">Left “Open as Web App” on? Your players still come along the first time you open it, but after that the icon keeps its own separate save.</p>
      <textarea id="codeOut" class="code" readonly style="display:none">${code}</textarea>
      <button class="btn hot" data-act="back">GOT IT</button>
      <button class="btn ghost small" data-act="copy">COPY ${esc(this.save.name)}'S CODE</button>${navigator.share ? '<button class="btn ghost small" data-act="share">📤 SHARE CODE</button>' : ''}`, { copy: () => this.copyCode(code), share: () => this.shareCode(code), back });
    carryOn = true; carryInLink(); // Add to Home Screen from here takes the players along
  }
  // Toast + go for any loaded code
  arrived(r) {
    if (!r) { sfx.deny(); this.hud.toast('THAT CODE DID NOT WORK'); return false; }
    if (r.error === 'full') { sfx.deny(); this.hud.toast(`${MAX_PROFILES} PLAYERS MAX · DELETE ONE FIRST`); return false; }
    this.useSave(r.sv); sfx.fanfare();
    this.hud.toast(r.how === 'new' ? `WELCOME BACK, ${r.sv.name}!` : r.how === 'updated' ? `${r.sv.name} LOADED FROM THE CODE!` : `WELCOME BACK, ${r.sv.name}!`);
    return true;
  }
  backupScreen(back) {
    const code = exportCode();
    this.screen(`<div class="spacer"></div><div class="h1">BACKUP CODE</div>
      <p class="sub">Copy this code and keep it somewhere safe. On another phone or computer, go to <b>LOAD GAME → BACKUP CODE</b> and paste it to bring <b>${esc(this.save.name)}</b> over.</p>
      <textarea id="codeOut" class="code" readonly onfocus="this.setSelectionRange(0, this.value.length)">${code}</textarea>
      <button class="btn hot" data-act="copy">COPY CODE</button>
      ${this.shareBtn()}
      <p class="sub fine">Paste shows an old code? This app blocked the copy. Use SHARE, or press and hold the code → Select All → Copy.</p>
      <button class="btn ghost small" data-act="back">◀ BACK</button>`, {
      copy: () => this.copyCode(code),
      share: () => this.shareCode(code),
      back,
    });
  }
  importScreen(back) {
    const ok = () => { if (this.arrived(receiveCode($('codeIn').value))) this.title(); };
    this.screen(`<div class="spacer"></div><div class="h1">LOAD FROM CODE</div>
      <p class="sub">${HOME_APP ? 'Copied your player in Safari? Tap PASTE.' : 'Paste a backup code from Safari, another phone or a computer.'} If that player is already here, they're updated to the newest save.</p>
      <button class="btn hot" data-act="paste">📋 PASTE</button>
      <textarea id="codeIn" class="code" placeholder="…or press and hold here to paste a DV1- code" autocomplete="off" spellcheck="false"></textarea>
      <button class="btn" data-act="ok">LOAD PLAYER</button>
      <button class="btn ghost small" data-act="back">◀ BACK</button>`, {
      paste: async () => {
        let t = '';
        try { t = await navigator.clipboard.readText(); } catch { }
        if (!/DV1-/.test(t)) { sfx.deny(); this.hud.toast(t ? 'THAT ISN\'T A PLAYER CODE' : 'PRESS AND HOLD THE BOX, THEN PASTE'); $('codeIn').focus(); return; }
        $('codeIn').value = t.slice(t.indexOf('DV1-')); ok();
      },
      ok,
      back,
    });
  }
  // VOLUME: a slider for every part of the music and sound. Saved for this device.
  volumeScreen(back) {
    const st = this.save.settings, v = getVolumes();
    const pct = x => Math.round(x * 100);
    const row = ([id, name, note, only]) => only === 'holiday' && !isHoliday() ? '' : `
      <label class="volrow"><span class="vname">${name}<small>${note}</small></span>
        <input type="range" min="0" max="150" step="5" value="${pct(v[id])}" style="--p:${pct(v[id]) / 1.5}%" data-vol="${id}" aria-label="${name} volume">
        <b id="vp-${id}">${pct(v[id])}%</b></label>`;
    const off = (st.muted ? ['SOUND'] : []).concat(st.music ? [] : ['MUSIC']);
    this.screen(`<button class="btn ghost back" data-act="back" style="width:auto">◀ BACK</button>
      <div class="h1">VOLUME</div>
      <p class="sub">100% is how it was mixed. Slide up to 150% for more.</p>
      ${off.length ? `<p class="sub volwarn">${off.join(' and ')} ${off.length > 1 ? 'are' : 'is'} switched OFF on the main menu, so ${off.length > 1 ? 'those sliders stay' : 'that part stays'} quiet.</p>` : ''}
      <div class="panel vol">${row(['master', 'EVERYTHING', 'The whole game'])}</div>
      ${VOL_ROWS.map(([h, rows]) => `<div class="volh">${h}</div><div class="panel vol">${rows.map(row).join('')}</div>`).join('')}
      <div class="row">
        <button class="btn ghost" data-act="reset">RESET ALL</button>
        <button class="btn hot" data-act="back">DONE</button>
      </div>`, {
      back,
      reset: () => { try { localStorage.removeItem(VOL_KEY); } catch { } setVolumes(VOL_DEFAULT); this.hud.toast('VOLUME BACK TO NORMAL'); this.volumeScreen(back); },
    });
    const store = () => { try { localStorage.setItem(VOL_KEY, JSON.stringify(getVolumes())); } catch { } };
    for (const el of document.querySelectorAll('#screen [data-vol]')) {
      const id = el.dataset.vol;
      el.addEventListener('input', () => {
        initAudio();
        setVolumes({ ...getVolumes(), [id]: el.value / 100 });
        $('vp-' + id).textContent = el.value + '%';
        el.style.setProperty('--p', el.value / 1.5 + '%');
      });
      el.addEventListener('change', () => { store(); volumeSample(id); });
    }
  }

  // First play ever: show How to Play once before anything else.
  firstTime(next) { const sv = this.save; if (sv.seenHelp) return next(); sv.seenHelp = true; save(); this.help(next); }
  help(back) {
    this.screen(`
      <div class="h1">HOW TO PLAY</div>
      <div class="panel help"><ol>
        <li><b>Touch and drag</b> to move the yellow ring. Put it on the ball.</li>
        <li><b>Let go to swing.</b> Early = pull it, late = push it the other way.</li>
        <li>Ring <b>under</b> the ball lifts it. Ring <b>over</b> the ball = worm burner.</li>
        <li>Every homer becomes a ride. <b>Drag anywhere to steer</b>, hold <b>TURBO</b>. Smash glass, hit rings, grab coins.</li>
        <li>You get <b>${SWINGS} swings</b> a round. Every swing uses one, homer or not, and so does taking a strike. Taking a ball is free.</li>
        <li>The round ends when your swings run out. Make them count.</li>
        <li>3 homers in a row = <b>NUCLEAR</b>. Everything gets hotter.</li>
        <li><b>Listen to the music:</b> it builds with you. The fuzz guitar kicks in at the plate, a homer streak adds the synth hook, rides bring the big lead, and NUCLEAR plays it all. Every planet has its own sound. The menu music keeps rolling through the layers, and a <b>ballpark organ</b> plays chords there and a bugle “charge!” on every homer (turn it up or down on the 🔊 VOLUME page).</li>
        <li>Finish <b>challenge cards</b> for bonus feet.</li>
        <li>On a homer, <b>swipe up fast</b> to bat flip.</li>
        <li>Tap <b>🔊 VOLUME</b> on the main menu (or in TIMEOUT) to set how loud each thing is: the drums, guitar, synth, lead, crowd, game sounds and menu clicks each get their own slider.</li>
        <li>Every pitcher throws a <b>fastball</b> and a slower <b>changeup</b>. Too hard or too easy? Change <b>DIFFICULTY</b> on the main menu.</li>
        <li>Your <b>PLAYER</b> button on the main menu shows your stats and lets you rename, switch players, start a new game, or get a <b>backup code</b> to move your save to another phone.</li>
        <li>Tap <b>🔄 UPDATE</b> on the main menu to grab the newest version of the game. Your players and progress stay put.</li>
      </ol><p>Desktop: arrows aim, hold space and release to swing. In the ride: arrows steer, space is turbo.</p><p class="credit">3D models, characters and trail effects: Kenney (kenney.nl). Ball and bat textures: ambientCG.com. All CC0. Music made with Suno (suno.com). Thank you!</p></div>
      <button class="btn hot" data-act="back">GOT IT</button>`, { back });
  }

  crewPick(next, title = 'PICK YOUR CREW', who = null) {
    const sv = this.save;
    const crews = CREWS.map(c => {
      const own = sv.owned.crews.includes(c.id);
      const stat = (k) => `<span>${k.toUpperCase()}</span><u style="--v:${c.stats[k] * 20}%"></u>`;
      return `<button class="crew ${own ? '' : 'locked'} ${sv.crew === c.id ? 'sel' : ''}" data-act="${own ? 'pick' : 'buy'}:${c.id}">
        <img class="portrait" data-id="${c.id}" src="assets/chars/Previews/character-${c.skin}.png" alt="" style="background:${c.jersey}">
        <div><b>${c.name}</b><i>${c.slugger}</i><small>${own ? c.perk : `LOCKED · <span class="price">${c.price} ¢</span> in the Locker`}</small>
        <div class="stats">${['power', 'eye', 'timing', 'turbo'].map(stat).join('')}</div></div></button>`;
    }).join('');
    this.screen(`<button class="btn ghost back" data-act="back" style="width:auto">◀ BACK</button>
      <div class="h1">${who ? who + ': ' : ''}${title}</div>${crews}`, {
      back: () => this.title(),
      pick: (id) => { sfx.select(); if (!who) { sv.crew = id; save(); } next(CREWS.find(c => c.id === id)); },
      buy: () => { sfx.deny(); this.hud.toast('UNLOCK IN THE LOCKER'); },
    });
    // swap the flat pictures for the 3D locker portraits (cached after the first time)
    (async () => { for (const img of document.querySelectorAll('.crew .portrait[data-id]')) { try { const u = await crewThumb(CREWS.find(x => x.id === img.dataset.id), sv.bat); if (img.isConnected) img.src = u; } catch { } } })();
  }

  planetPick(title, next) {
    const sv = this.save;
    const cards = PLANETS.map((p, i) => {
      const lock = i >= sv.unlocked;
      return `<button class="pcard ${lock ? 'locked' : ''}" data-act="${lock ? 'no' : 'go'}:${i}" style="background:linear-gradient(160deg,${p.sky[1]},${p.sky[0]})">
        <div class="orb" style="background:${p.ground};box-shadow:inset -14px -10px 0 ${p.accent}"></div>
        ${sv.best[p.id] ? `<span class="best">BEST ${fmt(sv.best[p.id])}</span>` : ''}
        <b>${p.name}</b><small>${p.blurb}</small></button>`;
    }).join('');
    this.screen(`<button class="btn ghost back" data-act="back" style="width:auto">◀ BACK</button>
      <div class="h1">${title}</div><div class="grid">${cards}</div>
      <p class="sub">Clear a planet in a Derby Run to unlock the next one.</p>`, {
      back: () => this.title(), no: () => { sfx.deny(); this.hud.toast('BEAT IT IN A DERBY RUN FIRST'); },
      go: (i) => next(PLANETS[+i]),
    });
  }

  locker(tab) {
    const sv = this.save;
    const tabs = `<div class="chips">${['crews', 'bats', 'balls'].map(t => `<button class="chip ${t === tab ? 'on' : ''}" data-act="tab:${t}">${t.toUpperCase()}</button>`).join('')}</div>`;
    let body = '', pv = null;
    this._pv ||= {};
    if (tab === 'crews') {
      // live slugger on a turntable, then a grid of 3D portraits
      const c = CREWS.find(x => x.id === this._pv.crews) || CREWS.find(x => x.id === sv.crew) || CREWS[0];
      const own = sv.owned.crews.includes(c.id), on = sv.crew === c.id;
      pv = { tab, it: c };
      const bars = Object.entries(c.stats).map(([k, v]) => `<span>${k.toUpperCase()}</span><u style="--v:${v * 20}%"></u>`).join('');
      body = `<div class="ballhero crewhero" style="--team:${c.jersey};--trim:${c.trim}"><div class="ballstage crewstage" id="ballStage"></div><div class="bhinfo"><b>${c.name}</b><i>${c.slugger}</i><small>${c.blurb}</small>
        <div class="crewperk">★ ${c.perk}</div><div class="stats">${bars}</div>
        ${on ? '<div class="price">SELECTED ✓</div>' : `<button class="btn ${own ? 'sun' : 'hot'} small" data-act="${own ? 'eqc' : 'buyc'}:${c.id}">${own ? 'PICK THIS CREW' : `BUY · ${fmt(c.price)} ¢`}</button>`}</div></div>
        <div class="ballgrid crewgrid">${CREWS.map(x => {
          const o = sv.owned.crews.includes(x.id);
          return `<button class="ballcard crew3d ${x.id === c.id ? 'pv' : ''}" data-act="pv:${x.id}" style="--team:${x.jersey};--trim:${x.trim}"><img class="crewthumb" data-id="${x.id}" alt=""><b>${x.name}</b><span>${sv.crew === x.id ? 'SELECTED' : o ? 'OWNED' : fmt(x.price) + ' ¢'}</span></button>`;
        }).join('')}</div>`;
    } else {
      // balls + bats: live preview of the selected item, then a grid of 3D thumbnails
      const list = tab === 'bats' ? BATS : BALLS, key = tab === 'bats' ? 'bat' : 'ball';
      const it = list.find(b => b.id === this._pv[tab]) || list.find(b => b.id === sv[key]) || list[0];
      const own = sv.owned[tab].includes(it.id), on = sv[key] === it.id;
      pv = { tab, it };
      const perk = tab === 'bats' ? (it.bonus ? `<i>+${it.bonus * 2} MPH EXIT VELO</i>` : '<i>PURE STYLE</i>') : '';
      body = `<div class="ballhero"><div class="ballstage" id="ballStage"></div><div class="bhinfo"><b>${it.name}</b>${perk}<small>${it.desc}</small>
        ${on ? '<div class="price">EQUIPPED ✓</div>' : `<button class="btn ${own ? 'sun' : 'hot'} small" data-act="${own ? 'eq' : 'buy'}:${tab}.${it.id}">${own ? 'EQUIP' : `BUY · ${fmt(it.price)} ¢`}</button>`}</div></div>
        <div class="ballgrid">${list.map(b => {
          const o = sv.owned[tab].includes(b.id);
          return `<button class="ballcard ${tab === 'bats' ? 'bat' : ''} ${b.id === it.id ? 'pv' : ''}" data-act="pv:${b.id}"><img class="ballthumb" data-kind="${b.kind || b.id}" alt=""><b>${b.name}</b><span>${sv[key] === b.id ? 'EQUIPPED' : o ? 'OWNED' : fmt(b.price) + ' ¢'}</span></button>`;
        }).join('')}</div>`;
    }
    this.screen(`<button class="btn ghost back" data-act="back" style="width:auto">◀ BACK</button>
      <div class="h1">LOCKER ROOM</div><div class="coins">${fmt(sv.coins)} ¢</div>${tabs}${body}`, {
      back: () => this.title(), tab: (t) => this.locker(t),
      eqc: (id) => { sv.crew = id; save(); sfx.select(); this.locker(tab); },
      buyc: (id) => { const c = CREWS.find(x => x.id === id); this.buy(c.price, () => { sv.owned.crews.push(id); sv.crew = id; }, () => this.locker(tab)); },
      eq: (a) => { const [t, id] = a.split('.'); sv[t === 'bats' ? 'bat' : 'ball'] = id; save(); sfx.select(); this.locker(tab); },
      buy: (a) => { const [t, id] = a.split('.'); const it = (t === 'bats' ? BATS : BALLS).find(x => x.id === id); this.buy(it.price, () => { sv.owned[t].push(id); sv[t === 'bats' ? 'bat' : 'ball'] = id; }, () => this.locker(tab)); },
      pv: (id) => { this._pv[tab] = id; sfx.select(); this.locker(tab); },
    });
    if (pv && pv.tab === 'crews') {
      const stage = $('ballStage');
      (async () => {
        for (const img of document.querySelectorAll('.crewthumb')) { try { img.src = await crewThumb(CREWS.find(x => x.id === img.dataset.id), sv.bat); } catch (e) { console.error(e); } }
        if (stage.isConnected) mountCrewPreview(stage, pv.it, sv.bat);
      })();
    } else if (pv) {
      // thumbnails first (they share the preview renderer), then the live preview
      const stage = $('ballStage'), bats = pv.tab === 'bats';
      (async () => {
        for (const img of document.querySelectorAll('.ballthumb')) { try { img.src = await (bats ? batThumb : ballThumb)(img.dataset.kind); } catch { } }
        if (stage.isConnected) (bats ? mountBatPreview : mountPreview)(stage, bats ? pv.it.id : pv.it.kind);
      })();
    }
  }
  buy(price, give, done) {
    const sv = this.save;
    if (sv.coins < price) { sfx.deny(); this.hud.toast(`NEED ${fmt(price - sv.coins)} MORE ¢`); return; }
    sv.coins -= price; give(); save(); sfx.cash(); this.hud.toast('UNLOCKED!'); done();
  }

  minisMenu() {
    const sv = this.save;
    this.screen(`<button class="btn ghost back" data-act="back" style="width:auto">◀ BACK</button>
      <div class="h1">MINI-GAMES</div>
      <button class="btn hot" data-act="bomb">BOMB SQUAD<small>Hit the balls. Do NOT hit the bombs. Best: ${sv.minis.bomb || 0} homers</small></button>
      <button class="btn sun" data-act="glass">GLASS HOUSE<small>One ride. A whole city of glass. Best: ${sv.minis.glass || 0} smashes</small></button>
      <button class="btn volt" data-act="flip">FLIP OFF<small>Homer, then swipe up. Most bat flip spins in 6 pitches. Best: ${sv.minis.flip || 0}</small></button>`, {
      back: () => this.title(),
      bomb: () => this.startMini('bomb'), glass: () => this.startMini('glass'), flip: () => this.startMini('flip'),
    });
  }

  // ---------- RUN / ROUND FLOW ----------
  newRun(mode, crew, planetIdx = 0) {
    this.run = {
      mode, crew, planetIdx, boss: false, perks: new Set(), perkLog: new Set(), totalScore: 0, totalCoins: 0, rounds: [],
      deck: shuffle(CHALLENGES), bat: BATS.find(b => b.id === this.save.bat), ball: BALLS.find(b => b.id === this.save.ball),
    };
  }
  startRun(crew) { this.newRun('run', crew, 0); this.roundIntro(); }
  startQuick(planet, crew) { this.newRun('quick', crew, PLANETS.indexOf(planet)); this.roundIntro(); }

  planet() { return PLANETS[this.run.planetIdx]; }
  cycleDiff() {
    const st = this.save.settings;
    st.diff = DIFF_ORDER[(DIFF_ORDER.indexOf(st.diff || 'pro') + 1) % DIFF_ORDER.length];
    save(); if (this.mode === 'bat' && this.batting.cfg) this.batting.setReticleScale();
    this.hud.toast({ rookie: 'ROOKIE: slower pitches, bigger ring', pro: 'PRO: the normal game', allstar: 'ALL-STAR: faster pitches, tighter timing' }[st.diff]);
  }

  mods() {
    const r = this.run; if (!r) return {};
    const m = {};
    for (const p of r.perks) m[p] = true;
    m.junk = 1; m.rings = 1;
    m.nuclear = !!r.nuclear;
    if (r.crew?.id === 'ninja') m.slowmo = true; // Shadow League crew perk
    if (r.mode === 'mini' && r.mini === 'glass') { m.junk = 3; m.rings = 2; }
    if (r.mode === 'mini') m.easy = true;
    return m;
  }

  // Derby Run progress: the 5 planets, then this planet's steps (ROUND 1 › BOSS › BONUS › next planet).
  // stage: 'r1' | 'boss' | 'bonus'; done marks the current step as cleared.
  runMap(stage, done = false) {
    const r = this.run, at = r.planetIdx, next = PLANETS[at + 1];
    const steps = [['r1', 'ROUND 1'], ['boss', 'BOSS'], ['bonus', 'BONUS'], ['next', next ? next.short : 'FINISH']];
    const cur = steps.findIndex(x => x[0] === stage) + (done ? 1 : 0);
    return `<div class="runmap">
      <div class="rm-planets">${PLANETS.map((p, i) => `<i class="${i < at ? 'done' : i === at ? 'now' : ''}"><b>${i < at ? '✓' : i + 1}</b>${p.short}</i>`).join('')}</div>
      <div class="rm-steps">${steps.map((x, i) => `<span class="${i < cur ? 'done' : i === cur ? 'now' : ''}">${i < cur ? '✓ ' : ''}${x[1]}</span>`).join('<em>›</em>')}</div>
    </div>`;
  }
  // one plain sentence: what this round has to do
  goalLine() {
    const r = this.run, p = this.planet(), next = PLANETS[r.planetIdx + 1], t = `<b style="color:var(--sun)">${fmt(this.target())} FT</b>`;
    if (!r.boss) return `Hit ${t} of homers to face the boss.`;
    return next ? `Beat the boss: ${t} clears ${p.short} and opens ${next.short}.` : `Beat the final boss: ${t} wins the whole galaxy.`;
  }

  roundIntro() {
    const r = this.run, p = this.planet();
    this.menuMode(p);
    const pc = r.boss ? p.boss : p.pitcher;
    const label = r.mode === 'run' ? `PLANET ${r.planetIdx + 1}/5 · ${r.boss ? 'BOSS ROUND' : 'ROUND 1'}` : r.mode === 'versus' ? 'VERSUS' : 'QUICK DERBY';
    this.screen(`<div class="spacer"></div>
      <p class="sub">${label}</p>
      <div class="h1" style="font-size:clamp(34px,11vw,56px)">${p.name}</div>
      <div class="event" style="background:${r.boss ? 'var(--hot)' : 'var(--paper)'};color:${r.boss ? 'var(--paper)' : 'var(--ink)'}"><span>ON THE MOUND</span><b>${pc.name}</b><span>${pc.pitches.map(x => PITCHES[x].name).join(' · ')}</span></div>
      ${r.mode === 'run' ? this.runMap(r.boss ? 'boss' : 'r1') + `<p class="sub goal">${this.goalLine()}<br><span class="fine">${this.swingsMax()} swings · miss the target and the run ends</span></p>`
        : `<p class="sub">${p.blurb}</p>${r.mode !== 'versus' ? `<p class="sub">BEAT <b style="color:var(--sun)">${fmt(this.target())}</b> FT · ${this.swingsMax()} SWINGS</p>` : ''}`}
      <p class="sub">DIFFICULTY: ${(DIFFS[this.save.settings.diff] || DIFFS.pro).name}</p>
      <div class="spacer"></div>
      <button class="btn hot" data-act="play">PLAY BALL ▶</button>
      ${r.perks.size ? `<div class="owned"><span class="lbl">THIS ROUND:</span>${[...r.perks].map(id => `<span>${PERKS.find(x => x.id === id).name}</span>`).join('')}</div>` : ''}
      <button class="btn ghost small" data-act="menu">◀ MENU</button>`, {
      play: () => this.beginBatting(),
      menu: () => this.title(),
    });
    if (r.boss) sfx.horn();
  }
  target() { const p = this.planet(); return this.run.boss ? p.target[1] : p.target[0]; }
  swingsMax() { return SWINGS + (this.run.perks.has('extra') ? 2 : 0); }
  outsMax() { return this.planet().outs + (this.run.perks.has('extra') ? 2 : 0); }

  beginBatting() {
    const r = this.run, p = this.planet();
    this.closeScreen();
    this.mode = 'bat';
    this.hud.show(true);
    r.outsMax = this.outsMax(); r.outs = r.outsMax;
    r.swingsMax = r.mode === 'mini' ? 0 : this.swingsMax(); r.swings = r.swingsMax;
    r.score = 0; r.coins = 0; r.streak = 0; r.heat = 0; r.nuclear = false; r.homers = 0; r.cardPts = 0; r.longest = 0;
    if (!r.cards || r.mode !== 'versus') { r.cards = this.drawCards(3); r.refills = 5; }
    this.hud.setRound(r.mode === 'run' ? `${p.short} · ${r.boss ? 'BOSS' : 'R1'}` : r.mode === 'mini' ? r.miniName : p.short);
    this.refreshHud();
    this.hud.showCards(r.mode !== 'mini');
    this.hud.hint('DRAG TO AIM · RELEASE TO SWING');
    playMusic(p.id); musicIntensity(1); musicHeat(0);
    this.batting.enter(this.stadium.scene, this.batCfg());
    this.stadium.board(p.short, r.boss ? 'BOSS ROUND' : 'PLAY BALL');
  }

  batCfg() {
    const r = this.run, sv = this.save;
    return {
      planet: this.planet(), crew: r.crew, bat: r.bat, ball: r.ball, boss: r.boss,
      bighead: sv.settings.bighead || r.crew.id === 'nana',
      mods: () => this.mods(),
      ready: () => !this.paused && this.mode === 'bat',
      forcePitch: r.mode === 'mini' && r.mini === 'bomb' ? () => (Math.random() < 0.38 ? 'bomb' : null) : null,
      onResult: (res) => this.onBatResult(res),
      onEvent: (ev) => this.onEvent(ev),
    };
  }

  drawCards(n) {
    const r = this.run, out = [];
    for (let i = 0; i < n; i++) {
      if (!r.deck.length) r.deck = shuffle(CHALLENGES);
      const c = r.deck.pop(); out.push({ ...c, fresh: true });
    }
    return out;
  }
  cardMult() { return this.run.perks.has('cards') ? 1.5 : 1; }

  onEvent(ev) {
    const r = this.run; if (!r) return;
    if (ev.type === 'flip') {
      r.flips = (r.flips || 0) + ev.spins;
      const bonus = ev.spins * 50;
      if (r.mode !== 'mini') { this.addScore(bonus); }
    }
    this.checkCards(ev);
  }

  checkCards(ev) {
    const r = this.run; if (!r.cards || r.mode === 'mini') return;
    const done = r.cards.filter(c => { if (c.done) return false; try { return c.test(ev, r); } catch { return false; } });
    if (!done.length) return;
    const mult = this.cardMult();
    for (const c of done) {
      c.done = true;
      const pts = Math.round(c.pts * mult);
      r.cardPts += pts;
      this.addScore(pts);
      this.hud.cardDone(c.id);
      this.hud.callout(`${c.name} +${pts}`, 'good');
      sfx.cash();
      if (r.mode === 'versus') r.players[r.turn].cards++;
    }
    setTimeout(() => {
      if (!this.run || this.run !== r) return;
      const keep = r.cards.filter(c => !c.done);
      const want = Math.max(0, 3 - keep.length);
      const n = r.mode === 'versus' ? want : Math.min(want, r.refills ?? 0);
      r.refills = Math.max(0, (r.refills ?? 0) - n);
      r.cards = keep.concat(this.drawCards(n));
      this.hud.setCards(r.cards, this.cardMult());
    }, 900);
  }

  addScore(v) {
    const r = this.run;
    r.score += v;
    if (r.mode === 'versus') r.players[r.turn].score += v;
    this.refreshHud(true);
  }

  refreshHud(pop = false) {
    const r = this.run;
    if (r.mode === 'versus') {
      const pl = r.players[r.turn], other = r.players[1 - r.turn];
      this.hud.setScore(pl.score, other.score, `${other.name}`, pop);
      this.hud.setRound(`${pl.name} · INNING ${r.inning}/${r.innings}`);
    } else if (r.mode === 'mini') {
      this.hud.setScore(r.score, r.miniGoal, 'GOAL', pop);
    } else this.hud.setScore(r.score, this.target(), 'TARGET', pop);
    // one counter: rounds with a swing limit show only SWINGS LEFT; the dots are for mini-game lives/pitches
    if (r.swingsMax) this.hud.setOuts(0, 0); else this.hud.setOuts(r.outs, r.outsMax);
    this.hud.setSwings(r.swingsMax ? r.swings : null);
    this.hud.setCards(r.cards || [], this.cardMult());
    const need = r.perks.has('fuse') ? 2 : 3;
    this.hud.heat(Math.min(r.heat, need), need, r.nuclear);
  }

  onBatResult(res) {
    const r = this.run;
    if (!r || this.mode !== 'bat') return;
    if (r.swingsMax && r.mode !== 'mini' && res.type !== 'ball') { // homer, out, or strike (swinging or taken): one swing
      r.swings--;
      if (r.swings === 1) setTimeout(() => this.hud.callout('LAST SWING!', 'hot'), 500);
    }
    if (res.type === 'hr') {
      r.homers++; r.streak++; r.heat++; musicHeat(r.heat);
      this.save.homers++;
      const need = r.perks.has('fuse') ? 2 : 3;
      const hrEv = { type: 'hr', ev: res.res.ev, la: res.res.la, spray: res.res.spray, pitch: res.res.pitch, pitchMph: res.res.pitchMph, perfect: res.res.perfect, nuclear: r.nuclear };
      if (!r.nuclear && r.heat >= need) { r.nuclear = true; sfx.nuclear(); this.hud.callout(pick(CALLS.nuclear), 'hot'); this.flash('#ff5a1f'); musicIntensity(2); }
      this.checkCards(hrEv);
      this.refreshHud();
      if (r.mode === 'mini' && r.mini === 'bomb') { r.score += 1; r.pitches--; this.refreshHud(true); this.hud.callout('+1 DINGER', 'good'); return this.miniCheck(); }
      if (r.mode === 'mini' && r.mini === 'flip') { r.score = r.flips || 0; r.pitches--; this.refreshHud(true); return this.miniCheck(); }
      r.lastPerfect = res.res.perfect;
      // RIDE!
      this.mode = 'ride';
      this.flash('#ffffff', true); // light flash: the camera already matches, this just covers the scene swap
      // the ride is always the planet of the ballpark you're batting in
      const rp = this.stadium?.planet || this.planet();
      if (rp !== this.planet()) console.warn('ride planet', rp.id, 'differs from run planet', this.planet().id);
      musicRide(true);
      this.ride.start(res.launch, { planet: rp, crew: r.crew, ball: r.ball, mods: () => this.mods(), onDone: (rr) => this.afterRide(rr) });
      return;
    }
    if (r.mode === 'mini') {
      if (r.mini === 'bomb') {
        if (res.type === 'bomb') { r.lives--; this.hud.setOuts(r.lives, 3); r.outs = r.lives; }
        if (res.type !== 'bombtake') r.pitches--;
        return this.miniCheck();
      }
      if (r.mini === 'flip') { if (res.type !== 'ball') r.pitches--; r.outs = r.pitches; this.refreshHud(); return this.miniCheck(); }
    }
    if (res.type === 'ball') return;
    // an out
    r.outs--; r.streak = 0; r.heat = 0; musicHeat(0);
    if (r.nuclear) { r.nuclear = false; this.hud.callout('COOLED OFF', 'meh'); musicIntensity(1); }
    this.refreshHud();
    if (r.swingsMax ? r.swings <= 0 : r.outs <= 0) this.endHalf();
  }

  afterRide(rr) {
    const r = this.run, sv = this.save;
    this.ride.end(); musicRide(false);
    this.mode = 'bat';
    let total = rr.total;
    if (r.perks.has('twin') && r.lastPerfect) { const tw = Math.round(total * 0.5); total += tw; this.hud.callout(`TWIN DINGER +${fmt(tw)}`, 'hot'); }
    r.longest = Math.max(r.longest, rr.total);
    if (rr.total > sv.longest) { sv.longest = rr.total; if (sv.longest > 600) setTimeout(() => this.hud.callout('NEW RECORD!', 'huge'), 400); }
    const coinMult = r.perks.has('gold') ? 1.5 : 1;
    r.coins += Math.round((rr.coins * 3 + 10) * coinMult);
    this.addScore(total);
    this.stadium.board(sv.name && r.mode !== 'versus' ? `${sv.name} GOES YARD` : 'LAST DINGER', `${fmt(rr.total)} FT`);
    this.checkCards(rr);
    this.batting.reset();
    this.batting.state = 'idle'; this.batting.timer = 1.0;
    if (r.mode === 'mini' && r.mini === 'glass') { r.score = rr.smashes; return this.endMini(); }
    playMusic(this.planet().id);
    this.refreshHud();
    if (r.swingsMax && r.swings <= 0) this.endHalf();
  }

  pause() {
    if (this.mode === 'menu' || this.paused) return;
    this.paused = true; musicPause(true);
    if (this.mode === 'ride') this.ride.setTurbo(false);
    const st = this.save.settings;
    this.screen(`<div class="spacer"></div><div class="h1">TIMEOUT</div>
      <button class="btn hot" data-act="resume">RESUME</button>
      <div class="chips">
        <button class="chip ${st.muted ? '' : 'on'}" data-act="set:muted">SOUND</button>
        <button class="chip ${st.music ? 'on' : ''}" data-act="set:music">MUSIC</button>
        <button class="chip" data-act="vol" aria-label="Volume">🔊 VOLUME</button>
        <button class="chip on" data-act="set:diff">DIFFICULTY: ${(DIFFS[st.diff] || DIFFS.pro).name}</button>
      </div>
      <button class="btn" data-act="help">HOW TO PLAY</button>
      <button class="btn ghost" data-act="quit">QUIT TO MENU</button><div class="spacer"></div>`, {
      resume: () => this.resume(),
      help: () => this.help(() => { this.paused = false; this.pause(); }),
      vol: () => this.volumeScreen(() => { this.paused = false; this.pause(); }),
      set: (k) => { if (k === 'diff') this.cycleDiff(); else { if (k === 'muted') st.muted = !st.muted; else st[k] = !st[k]; this.soundChanged(); save(); this.applySettings(); } this.paused = false; this.pause(); },
      quit: () => { this.paused = false; this.title(); },
    });
  }
  resume() { this.paused = false; musicPause(false); this.closeScreen(); this.clock.getDelta(); }

  // ---------- round end ----------
  endHalf() {
    const r = this.run;
    if (r.mode === 'versus') return this.versusNext();
    if (r.mode === 'mini') return this.endMini();
    this.endRound();
  }

  stars(score) {
    const p = this.planet(), t = this.target();
    const lo = this.run.boss ? p.target[1] : p.target[0];
    return score >= lo * 1.6 ? 3 : score >= lo * 1.25 ? 2 : score >= lo ? 1 : 0;
  }

  endRound() {
    const r = this.run, p = this.planet(), sv = this.save;
    this.mode = 'menu';
    this.batting.state = 'off';
    this.hud.show(false);
    const stars = this.stars(r.score);
    const pass = stars > 0;
    const starCoins = stars * 40;
    const coins = r.coins + starCoins;
    sv.coins += coins; r.totalCoins += coins; r.totalScore += r.score;
    // perks only last one round: spent once the round is scored (a bonus stage doesn't count as a round)
    for (const id of r.perks) r.perkLog?.add(id);
    r.perks.clear();
    if (!sv.best[p.id] || r.score > sv.best[p.id]) sv.best[p.id] = r.score;
    if (r.mode === 'quick' && pass && sv.unlocked < PLANETS.length && PLANETS.indexOf(p) === sv.unlocked - 1 && r.boss) sv.unlocked++;
    save();
    r.rounds.push({ planet: p.short, boss: r.boss, score: r.score });
    pass ? (sfx.fanfare(), crowdRoar(1, 3)) : sfx.sad();
    const next = () => {
      if (r.mode === 'quick') return this.title();
      if (!pass) return this.runOver(false);
      this.perkPick(() => {
        if (!r.boss) { r.boss = true; this.roundIntro(); }
        else this.bonusStage();
      });
    };
    this.menuMode(p);
    this.screen(`<div class="spacer"></div><p class="sub">${p.name} · ${r.boss ? 'BOSS' : 'ROUND 1'}</p>
      <div class="big">${fmt(r.score)}<span style="font-size:.4em"> FT</span></div>
      <div class="stars">${[0, 1, 2].map(i => `<i class="${i < stars ? 'on' : ''}"></i>`).join('')}</div>
      <div class="h1" style="color:${pass ? 'var(--sun)' : 'var(--pink)'}">${pass ? (stars === 3 ? 'LEGENDARY!' : 'CLEARED!') : 'SHORT!'}</div>
      <div class="panel"><table class="tbl">
        <tr><td>Target</td><td>${fmt(this.target())} ft</td></tr>
        <tr><td>Homers</td><td>${r.homers}</td></tr>
        <tr><td>Longest</td><td>${fmt(r.longest)} ft</td></tr>
        <tr><td>Challenge cards</td><td>+${fmt(r.cardPts)} ft</td></tr>
        <tr><td>Coins</td><td>+${fmt(coins)} ¢</td></tr></table></div>
      ${r.mode === 'run' ? (pass ? this.runMap(r.boss ? 'boss' : 'r1', true) + `<p class="sub goal">${r.boss ? `NEXT: <b>BONUS STAGE</b>, then ${PLANETS[r.planetIdx + 1] ? `<b>${PLANETS[r.planetIdx + 1].short}</b>` : '<b>THE FINISH</b>'}` : `NEXT: <b>BOSS ROUND</b>, beat ${fmt(p.target[1])} FT`}</p>`
        : `<p class="sub goal">Needed <b>${fmt(this.target())} FT</b>, short by <b style="color:var(--pink)">${fmt(this.target() - r.score)} FT</b>. The run ends here.</p>`) : ''}
      <div class="spacer"></div>
      <button class="btn hot" data-act="next">${r.mode === 'quick' ? 'BACK TO MENU' : pass ? 'PICK A PERK ▶' : 'SEE THE DAMAGE'}</button>
      ${r.mode === 'quick' ? '<button class="btn" data-act="again">RUN IT BACK</button>' : ''}`, {
      next, again: () => { this.roundIntro(); },
    });
  }

  perkPick(next, title = 'PICK A PERK') {
    const r = this.run;
    const pool = shuffle(PERKS.filter(p => !r.perks.has(p.id) && !(p.id === 'slowmo' && r.crew?.id === 'ninja'))).slice(0, 3);
    if (!pool.length) return next();
    this.screen(`<div class="spacer"></div><div class="h1">${title}</div><p class="sub">Lasts for your next round only.</p>
      <div class="perks">${pool.map(p => `<button class="perk" data-act="take:${p.id}"><div class="ic">${PERK_ICON[p.icon] || '★'}</div><div><b>${p.name}</b><span>${p.desc}</span></div></button>`).join('')}</div>
      <div class="spacer"></div>`, {
      take: (id) => { r.perks.add(id); sfx.select(); next(); },
    });
    sfx.card();
  }

  bonusStage() {
    const r = this.run;
    const kind = r.planetIdx % 2 === 0 ? 'bomb' : 'glass';
    const info = kind === 'bomb' ? ['BOMB SQUAD', 'Hit 4 homers in 14 pitches. Bombs have a red outline and a lit fuse: LET THEM GO. Hit 3 bombs and you’re out.'] : ['GLASS HOUSE', 'One ride through a city of glass. Smash 10 things.'];
    this.menuMode(this.planet());
    const nx = PLANETS[r.planetIdx + 1];
    this.screen(`<div class="spacer"></div><p class="sub">BONUS STAGE</p><div class="h1">${info[0]}</div>
      ${this.runMap('bonus')}
      <div class="panel help">${info[1]}<br><br><b>Win it:</b> a free extra perk + 150 ¢.<br><b>Win or lose</b>, ${nx ? `you're off to ${nx.short} next` : 'the run is complete'}.</div>
      <div class="spacer"></div>
      <button class="btn hot" data-act="go">LET'S GO</button><button class="btn ghost" data-act="skip">SKIP</button>`, {
      go: () => this.startMini(kind, true), skip: () => this.nextPlanet(),
    });
  }

  nextPlanet() {
    const r = this.run, sv = this.save;
    r.planetIdx++; r.boss = false;
    if (r.planetIdx >= PLANETS.length) return this.runOver(true);
    if (sv.unlocked < r.planetIdx + 1) { sv.unlocked = r.planetIdx + 1; save(); this.hud.toast(`${PLANETS[r.planetIdx].short} UNLOCKED FOR QUICK DERBY`); }
    this.roundIntro();
  }

  runOver(won) {
    const r = this.run, sv = this.save;
    if (won) { sv.runsWon++; sv.coins += 500; save(); }
    this.menuMode(this.planet() || PLANETS[4]);
    if (won) sfx.fanfare();
    this.screen(`<div class="spacer"></div><div class="h1" style="font-size:clamp(36px,12vw,64px)">${won ? 'GALAXY CHAMPS!' : 'RUN OVER'}</div>
      <div class="big">${fmt(r.totalScore)}<span style="font-size:.4em"> FT</span></div>
      <div class="panel"><table class="tbl">${r.rounds.map(x => `<tr><td>${x.planet}${x.boss ? ' · BOSS' : ''}</td><td>${fmt(x.score)} ft</td></tr>`).join('')}
      <tr><td>Coins this run</td><td>+${fmt(r.totalCoins + (won ? 500 : 0))} ¢</td></tr></table></div>
      ${(() => { const used = new Set([...(r.perkLog || []), ...r.perks]); return used.size ? `<div class="owned"><span class="lbl">PERKS USED:</span>${[...used].map(id => `<span>${PERKS.find(x => x.id === id).name}</span>`).join('')}</div>` : ''; })()}
      <div class="spacer"></div>
      <button class="btn hot" data-act="again">NEW RUN</button><button class="btn" data-act="menu">MENU</button>`, {
      again: () => this.crewPick(c => this.startRun(c)), menu: () => this.title(),
    });
  }

  // ---------- MINI-GAMES ----------
  startMini(kind, inRun = false) {
    const crew = CREWS.find(c => c.id === this.save.crew);
    const saved = inRun ? this.run : null;
    if (!inRun) this.newRun('mini', crew, kind === 'glass' ? 0 : Math.floor(Math.random() * this.save.unlocked));
    else { this.run = { ...saved, mode: 'mini', parent: saved, perks: saved.perks }; }
    const r = this.run;
    r.mini = kind; r.boss = false;
    r.miniName = { bomb: 'BOMB SQUAD', glass: 'GLASS HOUSE', flip: 'FLIP OFF' }[kind];
    if (kind === 'glass') { r.planetIdx = 0; }
    this.setStadium(this.planet());
    this.beginBatting();
    r.cards = [];
    if (kind === 'bomb') { r.lives = 3; r.outs = 3; r.outsMax = 3; r.pitches = 14; r.miniGoal = 4; }
    if (kind === 'flip') { r.pitches = 6; r.outs = 6; r.outsMax = 6; r.miniGoal = 10; r.flips = 0; }
    if (kind === 'glass') {
      r.miniGoal = 10; r.outs = 1; r.outsMax = 1;
      this.batting.state = 'off';
      this.mode = 'ride'; this.flash('#ffffff');
      playMusic(PLANETS[0].id); musicRide(true);
      this.ride.start({ vh: 58, vy: 6, y: 14, spray: 0, fenceFt: 400 }, { planet: PLANETS[0], crew, ball: r.ball, mods: () => this.mods(), onDone: (rr) => this.afterRide(rr) });
    }
    this.hud.showCards(false);
    this.refreshHud();
    if (kind === 'bomb') this.hud.hint('BOMBS = RED OUTLINE + FUSE. DON’T SWING!');
    if (kind === 'flip') this.hud.hint('HOMER, THEN SWIPE UP FAST');
  }

  miniCheck() {
    const r = this.run;
    this.refreshHud();
    if (r.mini === 'bomb') { this.hud.setOuts(r.lives, 3); if (r.lives <= 0 || r.pitches <= 0 || r.score >= 99) this.endMini(); }
    if (r.mini === 'flip' && r.pitches <= 0) this.endMini();
  }

  endMini() {
    const r = this.run, sv = this.save;
    this.mode = 'menu'; this.batting.state = 'off'; this.hud.show(false);
    const won = r.score >= r.miniGoal;
    const k = r.mini;
    if (!sv.minis[k] || r.score > sv.minis[k]) sv.minis[k] = r.score;
    const parent0 = r.parent;
    sv.miniWon = sv.miniWon || {};
    // In-run bonus stages pay full. From the Mini-Games menu the 150 ¢ prize pays once; replays pay a little.
    const coins = parent0 ? (won ? 150 : 30 + r.score * 5) : (won && !sv.miniWon[k]) ? 150 : Math.min(40, 10 + r.score * 2);
    if (won) sv.miniWon[k] = true;
    sv.coins += coins; save();
    won ? sfx.fanfare() : sfx.sad();
    const unit = { bomb: 'HOMERS', glass: 'SMASHES', flip: 'SPINS' }[k];
    const parent = r.parent;
    this.menuMode(this.planet());
    this.screen(`<div class="spacer"></div><p class="sub">${r.miniName}</p>
      <div class="big">${r.score}<span style="font-size:.35em"> ${unit}</span></div>
      <div class="h1" style="color:${won ? 'var(--sun)' : 'var(--pink)'}">${won ? 'NAILED IT!' : 'SO CLOSE'}</div>
      <p class="sub">Goal ${r.miniGoal} · +${coins} ¢ · Best ${sv.minis[k]}</p><div class="spacer"></div>
      <button class="btn hot" data-act="next">${parent ? 'CONTINUE RUN ▶' : 'AGAIN'}</button>
      ${parent ? '' : '<button class="btn" data-act="menu">MENU</button>'}`, {
      next: () => {
        if (!parent) return this.startMini(k);
        this.run = parent; parent.totalCoins += coins;
        if (won) this.perkPick(() => this.nextPlanet(), 'BONUS PERK!'); else this.nextPlanet();
      },
      menu: () => this.title(),
    });
  }

  // ---------- VERSUS ----------
  versusSetup() {
    const players = [];
    const pickFor = (i) => this.crewPick(crew => {
      players.push({ name: `P${i + 1}`, crew, score: 0, cards: 0 });
      if (i === 0) pickFor(1);
      else this.planetPick('PICK THE PARK', p => this.startVersus(players, p));
    }, 'PICK A CREW', `P${i + 1}`);
    pickFor(0);
  }
  startVersus(players, planet) {
    this.newRun('versus', players[0].crew, PLANETS.indexOf(planet));
    const r = this.run;
    r.players = players; r.turn = 0; r.inning = 1; r.innings = 3;
    r.cards = this.drawCards(3);
    this.passPhone(() => this.roundIntroVersus());
  }
  roundIntroVersus() { this.beginBatting(); }
  passPhone(next) {
    const r = this.run, pl = r.players[r.turn];
    this.menuMode(this.planet());
    this.screen(`<div class="pass"><p class="sub">INNING ${r.inning} OF ${r.innings}</p>
      <div class="h1" style="font-size:clamp(44px,14vw,80px)">${pl.name}</div><p class="sub">${pl.crew.name} · GRAB THE PHONE</p>
      ${this.vsBoard()}</div><div class="spacer"></div><button class="btn hot" data-act="go">I'M UP ▶</button>
      <button class="btn ghost small" data-act="menu">◀ QUIT MATCH</button>`, { go: next, menu: () => this.title() });
  }
  vsBoard() {
    const [a, b] = this.run.players;
    return `<div class="vs" style="margin-top:20px"><div class="p" style="background:${a.crew.jersey}"><b>${a.name}</b><span>${fmt(a.score)}</span></div><div class="x">VS</div><div class="p" style="background:${b.crew.jersey}"><b>${b.name}</b><span>${fmt(b.score)}</span></div></div>`;
  }
  // called by beginBatting for versus: override crew per turn
  versusNext() {
    const r = this.run;
    this.mode = 'menu'; this.batting.state = 'off'; this.hud.show(false);
    if (r.turn === 1) r.inning++;
    r.turn = 1 - r.turn;
    if (r.inning > r.innings) return this.versusEnd();
    r.crew = r.players[r.turn].crew;
    this.passPhone(() => this.beginBatting());
  }
  versusEnd() {
    const r = this.run, [a, b] = r.players;
    const w = a.score === b.score ? null : a.score > b.score ? a : b;
    this.menuMode(this.planet());
    sfx.fanfare(); crowdRoar(1, 3);
    this.save.coins += 100; save();
    this.screen(`<div class="spacer"></div><div class="h1" style="font-size:clamp(40px,13vw,72px)">${w ? w.name + ' WINS!' : 'DEAD EVEN!'}</div>
      ${this.vsBoard()}<p class="sub">+100 ¢ for the house</p><div class="spacer"></div>
      <button class="btn hot" data-act="again">REMATCH</button><button class="btn" data-act="menu">MENU</button>`, {
      again: () => { a.score = 0; b.score = 0; this.startVersus([a, b], this.planet()); }, menu: () => this.title(),
    });
  }
}

// Versus: 6 swings per half-inning and the crew follows the current player.
const _begin = Game.prototype.beginBatting;
Game.prototype.beginBatting = function () {
  const r = this.run;
  if (r?.mode === 'versus') {
    r.crew = r.players[r.turn].crew;
    const cards = r.cards;
    _begin.call(this);
    r.outsMax = 3; r.outs = r.outsMax; r.cards = cards;
    r.swingsMax = 6; r.swings = r.swingsMax;
    this.refreshHud();
    return;
  }
  _begin.call(this);
};

// ---------- stay up to date ----------
// Some apps open links in their own browser and keep a cached copy of the game for days. tools/build_site.sh stamps
// BUILD and version.json on every deploy (and versions every script URL); if the live version is newer, reload
// onto a fresh URL. Only on a menu (never mid-round), at most once per version per session.
const BUILD = '20261209184743';
async function checkForUpdate() {
  if (BUILD === 'dev' || document.hidden || window.game?.mode !== 'menu') return;
  try {
    const v = (await (await fetch('version.json?t=' + Date.now(), { cache: 'no-store' })).json()).v;
    if (!v || v === BUILD || sessionStorage.getItem('dv-upd') === v) return;
    sessionStorage.setItem('dv-upd', v);
    const u = new URL(location.href); u.searchParams.set('v', v);
    location.replace(u.href);
  } catch { }
}
setTimeout(checkForUpdate, 4000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForUpdate(); });

window.addEventListener('error', e => { const d = document.createElement('div'); d.className = 'toast'; d.textContent = 'Oops: ' + (e.message || 'error'); document.body.appendChild(d); setTimeout(() => d.remove(), 4000); });
// ---------- "play on your phone" QR (shown on computers only) ----------
// The QR opens the game at the same address this page came from (the public site, or this Mac over home Wi-Fi).
// Anywhere else (e.g. the claude.ai preview), it points at the public site.
const HOME_URL = 'https://kyrob321.github.io/dingerverse/';
// iPhone gives a home-screen icon its own storage, separate from Safari. While playing in a Safari tab the active player's
// code rides in the page link (after #, which never goes to the server), so Add to Home Screen can carry it to the icon.
const IOS_TAB = navigator.standalone === false && window.top === window;
const IOS_APP = navigator.standalone === true; // iPhone icon opened as a web app (separate storage)
const HOME_APP = IOS_APP || matchMedia('(display-mode: standalone)').matches;
// Only while the home-screen steps are open, so a link shared from Safari never carries anyone's players.
let linkT = 0, carryOn = false;
function carryInLink() {
  if (!IOS_TAB || !carryOn) return;
  clearTimeout(linkT);
  linkT = setTimeout(() => {
    try { history.replaceState(history.state, '', location.pathname + location.search + (hasProfile() ? '#all=' + exportAll() : '')); } catch { }
  }, 600);
}
onSaved(carryInLink);
function stopCarry() {
  if (!carryOn) return;
  carryOn = false; clearTimeout(linkT);
  try { history.replaceState(history.state, '', location.pathname + location.search); } catch { }
}
// Private greeting links (?gift=…). The names live only here, encoded, so they don't show up as plain text in the page.
const GIFTS = { '6th8cbrf': 'TUVSUll8Q0hSSVNUTUFTLHxMSU5DT0xOIQ==' };
const GIFT = (() => { try { const k = new URLSearchParams(location.search).get('gift'); return k && GIFTS[k] ? { k, lines: atob(GIFTS[k]).split('|') } : null; } catch { return null; } })();
const PLAY_URL = (() => {
  const h = location.hostname;
  const gift = GIFT ? '?gift=' + GIFT.k : ''; // a gift link's QR keeps the greeting
  if (/\.github\.io$/.test(h) || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h)) return location.origin + location.pathname + gift;
  return HOME_URL + gift;
})();
const onPhone = () => matchMedia('(pointer: coarse)').matches;
function loadQrLib() {
  if (window.qrcode) return Promise.resolve();
  return new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
}
// Fills every .qrcode slot on the page with the QR (or the plain link if the library can't load).
async function fillQr() {
  let svg = null;
  try { await loadQrLib(); const q = window.qrcode(0, 'M'); q.addData(PLAY_URL); q.make(); svg = q.createSvgTag({ cellSize: 6, margin: 3, scalable: true }); } catch { }
  document.querySelectorAll('.qrcode').forEach(el => { if (svg) el.innerHTML = svg; else el.textContent = PLAY_URL; });
}
const qrCard = (head = 'PLAY ON YOUR PHONE', cls = '') => `<div class="qrcard ${cls}"><b>${head}</b><div class="qrcode"></div><span>Point a phone's camera here</span></div>`;
Game.prototype.phoneQr = function () {
  this.screen(`<div class="spacer"></div>${qrCard()}<div class="spacer"></div><button class="btn ghost small" data-act="back">◀ BACK</button>`, { back: () => this.title() });
  fillQr();
};

(async () => {
  const s = document.getElementById('screen');
  const desk = !onPhone();
  s.innerHTML = `<div class="wrap"><div class="spacer"></div><div class="logo"><span class="l1">DINGER</span><span class="l2">VERSE</span></div>${desk ? qrCard() : ''}<p class="sub" id="loadPct">LOADING THE GALAXY… 0%</p><div id="deskGo"></div><div class="spacer"></div></div>`;
  if (desk) fillQr();
  try { await loadAll(p => { const el = document.getElementById('loadPct'); if (el) el.textContent = `LOADING THE GALAXY… ${Math.round(p * 100)}%`; }); }
  catch (e) { console.error(e); const el = document.getElementById('loadPct'); if (el) el.textContent = 'Could not load models. Check your connection and reload.'; return; }
  preloadBalls(); preloadBats(); preloadCrews();
  // canvas signs (jumbotron, billboards) need the display fonts loaded before they're drawn
  try { await Promise.race([Promise.all([document.fonts.load('40px Bungee'), document.fonts.load('800 20px "Barlow Condensed"')]), new Promise(r => setTimeout(r, 2500))]); } catch { }
  // build the game now, behind the loading screen, so the intro can start the moment they tap
  window.game = new Game({ defer: true });
  let fromLink = null;
  const lm = location.hash.match(/^#(?:p|all)=(DV[1A]-.+)$/);
  if (lm && HOME_APP) { try { fromLink = receiveLink(decodeURIComponent(lm[1])); } catch { } if (fromLink?.sv) window.game.useSave(fromLink.sv); }
  else if (lm) { try { history.replaceState(history.state, '', location.pathname + location.search); } catch { } } // a reloaded Safari tab: tidy the address
  try { navigator.storage?.persist?.(); } catch { } // ask the browser not to clear the save
  if (desk) {
    // On a computer: let them scan, or play right here with mouse/keyboard.
    $('loadPct').textContent = 'READY!';
    $('deskGo').innerHTML = '<button class="btn hot" id="playHere">PLAY ON THIS COMPUTER ▶<small>mouse to aim · or arrows + space</small></button>';
    await new Promise(r => $('playHere').addEventListener('click', r, { once: true }));
    initAudio();
  } else {
    // On a phone: one tap to open the present (it also turns the sound on for the intro)
    $('loadPct').textContent = 'READY!';
    $('deskGo').innerHTML = '<button class="btn hot gift" id="playHere">🎁 OPEN YOUR PRESENT<small>tap to open</small></button>';
    await new Promise(r => $('playHere').addEventListener('click', r, { once: true }));
    initAudio();
  }
  // Christmas intro; the start screen and the menu music come in as it fades out
  stopMusic();
  await playIntro({ lines: GIFT?.lines, onFade: () => window.game.startScreen() });
  if (fromLink?.added + fromLink?.updated > 0) window.game.hud.toast(fromLink.added + fromLink.updated > 1 ? `${fromLink.added + fromLink.updated} PLAYERS CAME OVER FROM SAFARI!` : `${fromLink.sv.name} CAME OVER FROM SAFARI!`);
  if (!storageOk()) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = 'Heads up: this browser won’t save your progress between visits.'; document.body.appendChild(d); setTimeout(() => d.remove(), 6000); }
})();
