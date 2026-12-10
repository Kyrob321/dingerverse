// SFX and crowd are synthesized. Music is layered Suno loops (assets/music), with the old
// synth sequencer kept as a fallback if they can't load.
let ctx = null, master = null, sfxBus = null, musicBus = null, crowdGain = null;
let fxBus = null, crowdBus = null, uiBus = null, curBus = null, organBus = null;
let muted = false, musicOn = true;
// VOLUME page: one level per thing, 0-1.5 (1 = as mixed). SOUND / MUSIC chips still mute on top.
export const VOL_DEFAULT = { master: 1, music: 1, stomp: 1, riff: 1, hook: 1, lead: 1, bells: 1, organ: 1, sfx: 1, crowd: 1, ui: 1 };
const VOL = { ...VOL_DEFAULT };
let noiseBuf = null;

export function initAudio() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }
  // iOS: play through the silent switch (Safari 17+).
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { return; }
  master = ctx.createGain(); master.gain.value = 0.9 * VOL.master;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 6;
  master.connect(comp).connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = muted ? 0 : 1; sfxBus.connect(master); // SOUND chip: effects + crowd + clicks
  fxBus = ctx.createGain(); fxBus.connect(sfxBus); crowdBus = ctx.createGain(); crowdBus.connect(sfxBus); uiBus = ctx.createGain(); uiBus.connect(sfxBus);
  curBus = fxBus;
  musicBus = ctx.createGain(); musicBus.gain.value = musicOn ? MUSIC_VOL * VOL.music : 0; musicBus.connect(master); // MUSIC chip, on its own
  organBus = ctx.createGain(); organBus.gain.value = VOL.organ; organBus.connect(musicBus); // ballpark organ: part of the music
  applyVol();
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startCrowd();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  playMusic(wantedMusic);
}

const MUSIC_VOL = 0.7;
export function setMuted(m) { muted = m; if (sfxBus) sfxBus.gain.value = m ? 0 : 1; if (m) speechSynthesis?.cancel?.(); }
export function setMusic(on) { musicOn = on; if (musicBus) musicBus.gain.value = on ? MUSIC_VOL * VOL.music : 0; }
export function setVolumes(v = {}) {
  for (const k in VOL_DEFAULT) { const x = +v[k]; VOL[k] = Number.isFinite(x) ? Math.max(0, Math.min(1.5, x)) : VOL_DEFAULT[k]; }
  applyVol();
}
export const getVolumes = () => ({ ...VOL });
function applyVol() {
  if (!ctx) return;
  const t = now(), k = 0.03;
  master.gain.setTargetAtTime(0.9 * VOL.master, t, k);
  musicBus.gain.setTargetAtTime(musicOn ? MUSIC_VOL * VOL.music : 0, t, k);
  fxBus.gain.setTargetAtTime(VOL.sfx, t, k);
  crowdBus.gain.setTargetAtTime(VOL.crowd, t, k);
  uiBus.gain.setTargetAtTime(VOL.ui, t, k);
  if (organBus) organBus.gain.setTargetAtTime(VOL.organ, t, k);
  applyMix(0.1);
}
// a short sample of one thing, so a slider can be heard while it moves
export function volumeSample(id) {
  if (!ctx) return;
  if (id === 'sfx') sfx.crack(1);
  else if (id === 'crowd') crowdRoar(0.6, 1.2);
  else if (id === 'ui') sfx.select();
  else if (id === 'bells') { for (let i = 0; i < 6; i++) tone(2600 + Math.random() * 2200, 0.12, { type: 'sine', gain: 0.03 * VOL.bells, when: i * 0.12, bus: musicBus }); }
  else if (id === 'organ') organPhrase(CHARGE);
  else if (id === 'master') { sfx.select(); }
}
export const isMuted = () => muted;

function now() { return ctx.currentTime; }
function noise(dur, { type = 'bandpass', f = 1000, q = 1, gain = 0.5, attack = 0.002, f2 = null, bus = curBus, when = 0 } = {}) {
  if (!ctx) return;
  const t = now() + when;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(fl).connect(g).connect(bus);
  s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function tone(freq, dur, { type = 'square', gain = 0.2, f2 = null, when = 0, attack = 0.005, bus = curBus } = {}) {
  if (!ctx) return;
  const t = now() + when;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}

// ---- ballpark organ: synthesized drawbar organ (no files). Notes are semitones from E4; the key is E minor / G major. ----
const hz = (n) => 329.63 * 2 ** (n / 12);
const DRAW = [[0.5, 0.45], [1, 1], [2, 0.7], [3, 0.3], [4, 0.2]]; // [harmonic of the note, level]: 16' 8' 4' 2⅔' 2'
function organNote(n, dur, { when = 0, gain = 0.05, bus = organBus } = {}) {
  if (!ctx || !bus) return;
  const t = now() + when, f = hz(n);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3800;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.012);
  g.gain.setValueAtTime(gain * 0.9, t + Math.max(0.02, dur - 0.06)); g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
  lp.connect(g).connect(bus);
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); // slow vibrato, like the rotating speaker
  lfo.frequency.value = 6.2; lg.gain.value = 7; lfo.connect(lg); lfo.start(t); lfo.stop(t + dur + 0.1);
  for (const [h, lv] of DRAW) {
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f * h; og.gain.value = lv * 0.3;
    lg.connect(o.detune); o.connect(og).connect(lp); o.start(t); o.stop(t + dur + 0.1);
  }
  noise(0.02, { type: 'highpass', f: 3000, gain: gain * 0.5, bus, when }); // key click
}
// a phrase: [semitones[], beats] pairs ([] = rest); 125 BPM like the music
function organPhrase(ph, { when = 0, gain = 0.05, bus = organBus } = {}) {
  let t = when;
  for (const [ns, beats] of ph) {
    const d = beats * BEAT;
    for (const n of [].concat(ns)) organNote(n, Math.max(0.08, d * 0.92), { when: t, gain: gain / Math.sqrt([].concat(ns).length), bus });
    t += d;
  }
}
const CHARGE = [[-5, 0.5], [0, 0.5], [3, 0.5], [7, 1], [[], 0.5], [3, 0.5], [7, 2]]; // "da da da DA ... da DAAA" (B3 E4 G4 B4 ... G4 B4)
const SAD_ORGAN = [[10, 0.5], [7, 0.5], [3, 0.5], [-2, 2]];

export const sfx = {
  charge() { organPhrase(CHARGE, { when: 0.5, gain: 0.07 }); }, // homer sting, after the crack
  organSad() { organPhrase(SAD_ORGAN, { gain: 0.06 }); },
  crack(power = 1) { // bat on ball
    noise(0.08, { type: 'highpass', f: 1800, gain: 0.9 * power });
    tone(1400, 0.05, { type: 'triangle', gain: 0.5 * power, f2: 500 });
    noise(0.35 * power, { type: 'bandpass', f: 600, q: 0.7, gain: 0.35 * power, f2: 200 });
    if (power > 0.9) tone(90, 0.4, { type: 'sine', gain: 0.6, f2: 40 });
  },
  foul() { noise(0.06, { type: 'highpass', f: 2500, gain: 0.4 }); tone(800, 0.04, { type: 'triangle', gain: 0.2 }); },
  whiff() { noise(0.25, { type: 'bandpass', f: 300, f2: 1200, q: 2, gain: 0.35, attack: 0.05 }); },
  mitt() { noise(0.07, { type: 'lowpass', f: 900, gain: 0.7 }); tone(120, 0.08, { type: 'sine', gain: 0.4 }); },
  pitch() { noise(0.3, { type: 'bandpass', f: 500, f2: 2200, q: 3, gain: 0.12, attack: 0.1 }); },
  whoosh(len = 0.6) { noise(len, { type: 'bandpass', f: 400, f2: 2400, q: 1.5, gain: 0.4, attack: len * 0.4 }); },
  smash() {
    noise(0.5, { type: 'highpass', f: 3000, gain: 0.6 });
    for (let i = 0; i < 6; i++) tone(2000 + Math.random() * 4000, 0.15, { type: 'triangle', gain: 0.08, when: i * 0.03 + Math.random() * 0.05 });
    tone(80, 0.25, { type: 'sine', gain: 0.5, f2: 40 });
  },
  boom() { noise(0.9, { type: 'lowpass', f: 1200, f2: 60, gain: 1 }); tone(70, 0.8, { type: 'sine', gain: 0.8, f2: 25 }); },
  coin() { tone(988, 0.07, { gain: 0.12 }); tone(1319, 0.18, { gain: 0.12, when: 0.06 }); },
  ring() { tone(523, 0.12, { type: 'sawtooth', gain: 0.1, f2: 1046 }); tone(784, 0.2, { type: 'square', gain: 0.08, when: 0.05, f2: 1568 }); },
  turbo() { noise(0.4, { type: 'bandpass', f: 200, f2: 900, q: 4, gain: 0.3 }); },
  click() { tone(660, 0.04, { gain: 0.1 }); },
  select() { tone(523, 0.06, { gain: 0.12 }); tone(784, 0.1, { gain: 0.12, when: 0.05 }); },
  deny() { tone(180, 0.18, { type: 'sawtooth', gain: 0.15, f2: 120 }); },
  dice() { for (let i = 0; i < 8; i++) noise(0.03, { type: 'bandpass', f: 2500 + Math.random() * 1500, q: 4, gain: 0.35, when: i * 0.07 + Math.random() * 0.04 }); },
  card() { noise(0.12, { type: 'highpass', f: 3500, gain: 0.25, f2: 6000 }); },
  cash() { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 0.12, { gain: 0.12, when: i * 0.06 })); },
  nuclear() { tone(110, 1.2, { type: 'sawtooth', gain: 0.25, f2: 880 }); noise(1.2, { type: 'bandpass', f: 200, f2: 3000, gain: 0.3, attack: 0.6 }); },
  horn() { [0, 0.25].forEach(w => { tone(233, 0.22, { type: 'sawtooth', gain: 0.2, when: w }); tone(294, 0.22, { type: 'sawtooth', gain: 0.15, when: w }); }); tone(349, 0.6, { type: 'sawtooth', gain: 0.22, when: 0.5 }); tone(440, 0.6, { type: 'sawtooth', gain: 0.15, when: 0.5 }); },
  fanfare() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.16, { type: 'square', gain: 0.12, when: i * 0.1 })); },
  sad() { [392, 370, 349, 330].forEach((f, i) => tone(f, 0.35, { type: 'triangle', gain: 0.15, when: i * 0.3 })); },
  thud() { tone(60, 0.3, { type: 'sine', gain: 0.6, f2: 30 }); noise(0.2, { type: 'lowpass', f: 400, gain: 0.4 }); },
  bounce() { tone(300, 0.15, { type: 'sine', gain: 0.4, f2: 700 }); },
  flip() { tone(400, 0.08, { type: 'triangle', gain: 0.1, f2: 900 }); },
  // Christmas intro
  rocket() { tone(500, 1.0, { type: 'sine', gain: 0.12, f2: 2400, attack: 0.05 }); noise(1.0, { type: 'bandpass', f: 800, f2: 4000, q: 3, gain: 0.25, attack: 0.1 }); },
  crackle(n = 14) { for (let i = 0; i < n; i++) noise(0.04, { type: 'highpass', f: 3000 + Math.random() * 3000, gain: 0.3 + Math.random() * 0.3, when: Math.random() * 0.7 }); },
  bells(when = 0) { for (let i = 0; i < 10; i++) { const w = when + i * 0.11 + Math.random() * 0.02; tone(2637, 0.25, { type: 'triangle', gain: 0.06, when: w }); tone(3520, 0.18, { type: 'sine', gain: 0.04, when: w + 0.01 }); } },
  // "We Wish You a Merry Christmas" (traditional), first two lines, music-box style
  carol(when = 0) {
    const N = { D4: 294, E4: 330, Fs4: 370, G4: 392, A4: 440, B4: 494, C5: 523, D5: 587 };
    const tune = [['D4', 1], ['G4', 1], ['G4', .5], ['A4', .5], ['G4', .5], ['Fs4', .5], ['E4', 1], ['E4', 1], ['E4', 1], ['A4', 1], ['A4', .5], ['B4', .5], ['A4', .5], ['G4', .5], ['Fs4', 1], ['D4', 1], ['D4', 1], ['B4', 1], ['B4', .5], ['C5', .5], ['B4', .5], ['A4', .5], ['G4', 1], ['E4', 1], ['D4', .5], ['D4', .5], ['E4', 1], ['A4', 1], ['Fs4', 1], ['G4', 2]];
    let t = when; const beat = 0.3;
    for (const [n, d] of tune) { tone(N[n] * 2, d * beat * 1.6, { type: 'triangle', gain: 0.14, when: t }); tone(N[n] * 4, d * beat, { type: 'sine', gain: 0.04, when: t }); t += d * beat; }
  },
};

// menu sounds go on their own bus (MENU CLICKS slider)
for (const k of ['click', 'select', 'deny', 'cash']) {
  const f = sfx[k];
  sfx[k] = (...a) => { curBus = uiBus; try { f(...a); } finally { curBus = fxBus; } };
}

// ---- crowd bed ----
function startCrowd() {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.5;
  crowdGain = ctx.createGain(); crowdGain.gain.value = 0.012;
  s.connect(f).connect(crowdGain).connect(crowdBus); s.start();
}
export function crowdRoar(level = 1, dur = 2.5) {
  if (!ctx || !crowdGain) return;
  const t = now();
  crowdGain.gain.cancelScheduledValues(t);
  crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
  crowdGain.gain.linearRampToValueAtTime(0.012 + 0.35 * level, t + 0.25);
  crowdGain.gain.exponentialRampToValueAtTime(0.012, t + dur);
}
export function crowdLevel(v) { if (crowdGain) crowdGain.gain.setTargetAtTime(v, now(), 0.3); }

// ---- music: layered Suno loops (assets/music, built by tools/music/build_loops.py) ----
// Four instrumental layers at 125 BPM, all started on one clock, each looping at its own length
// (8/12/20/28 bars), so the full mix only repeats every 840 bars (~27 min). The game turns
// layers up and down; a per-planet "flavor" chain tints the whole music bus.
const BEAT = 0.48; // s at 125 BPM
const LAYERS = { stomp: 8, riff: 12, hook: 20, lead: 28 }; // bars
const MIX = { stomp: 1, riff: 0.8, hook: 0.7, lead: 0.75 };
const FLAVOR = { // lp: low-pass Hz, shelf: high-shelf dB, drive: 0-1 grit, wet/time/fb: echo
  menu: { lp: 4200, shelf: -1, drive: 0, wet: 0.08, time: BEAT * 0.75, fb: 0.25 },  // a little softer than play
  city: { lp: 20000, shelf: 0, drive: 0, wet: 0, time: BEAT / 2, fb: 0.2 },        // straight
  moon: { lp: 2600, shelf: -2, drive: 0, wet: 0.3, time: BEAT, fb: 0.4 },         // muffled, spacey
  lava: { lp: 9000, shelf: 1, drive: 0.6, wet: 0.06, time: BEAT / 2, fb: 0.15 },   // gritty
  ice: { lp: 20000, shelf: 5, drive: 0, wet: 0.18, time: BEAT / 4, fb: 0.32 },     // bright, shimmery
  void: { lp: 1700, shelf: -3, drive: 0.12, wet: 0.4, time: BEAT * 1.5, fb: 0.5 }, // dark, echoey
};
// Menu music rolls through these 8-bar sections one after another, so it keeps building and changing instead of
// repeating one pattern. g = layer levels, org = ballpark organ (chord stabs; 'charge' ends with the bugle call).
const MENU_SECS = [
  { g: { stomp: 0.85, hook: 0.45 } },
  { g: { stomp: 0.85, riff: 0.5 } },
  { g: { stomp: 0.85, hook: 0.5, lead: 0.4 } },
  { g: { stomp: 0.85, riff: 0.45, hook: 0.3 }, org: 'stabs' },
  { g: { stomp: 0.85, lead: 0.5 } },
  { g: { stomp: 0.85, riff: 0.5, hook: 0.45 } },
  { g: { stomp: 0.85, hook: 0.4, lead: 0.3 }, org: 'charge' },
  { g: { stomp: 0.85, riff: 0.55, lead: 0.45 } },
];
const SEC_LEN = 8 * 4 * BEAT; // s per section
const ORG_PROG = [[0, 3, 7], [0, 3, 7], [-4, 0, 3], [-4, 0, 3], [3, 7, 10], [3, 7, 10], [-2, 2, 5], [-2, 2, 5]]; // Em Em C C G G D D (bar by bar)
const M = { sec: 0, scene: 'menu', planet: 'city', ride: false, heat: 0, nuclear: false, paused: false, on: false, holiday: false };
let loops = null, loadState = 'idle', fxIn = null, fxNodes = null, loopT0 = 0, bellTimer = null, bellT = 0;

function buildFx() {
  fxIn = ctx.createGain();
  const clean = ctx.createGain(), dirty = ctx.createGain(), shaper = ctx.createWaveShaper();
  const curve = new Float32Array(2048);
  for (let i = 0; i < curve.length; i++) { const x = i / 1023.5 - 1; curve[i] = Math.tanh(4 * x) / Math.tanh(4) * 0.8; }
  shaper.curve = curve; shaper.oversample = '2x';
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7;
  const shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 5000;
  const delay = ctx.createDelay(2), fb = ctx.createGain(), wet = ctx.createGain(), echoLp = ctx.createBiquadFilter();
  echoLp.type = 'lowpass'; echoLp.frequency.value = 4500;
  fxIn.connect(clean).connect(lp); fxIn.connect(shaper).connect(dirty).connect(lp);
  lp.connect(shelf).connect(musicBus);
  shelf.connect(delay).connect(echoLp).connect(fb).connect(delay);
  echoLp.connect(wet).connect(musicBus);
  fxNodes = { clean, dirty, lp, shelf, delay, fb, wet };
}

function wantedGains() {
  const g = mixGains();
  for (const id in g) g[id] *= VOL[id];
  return g;
}
function mixGains() {
  const g = { stomp: 0, riff: 0, hook: 0, lead: 0 };
  if (!M.on) return g;
  if (M.scene === 'menu') { Object.assign(g, MENU_SECS[M.sec % MENU_SECS.length].g); return g; } // menus: a rolling arrangement
  g.stomp = MIX.stomp;
  if (M.ride) { g.hook = MIX.hook; g.lead = MIX.lead; }             // homer ride: soaring
  else { g.riff = MIX.riff; if (M.heat >= 1) g.hook = MIX.hook * 0.85; } // at-bat: riff; hook joins on a streak
  if (M.nuclear) Object.assign(g, MIX);                             // NUCLEAR: everything
  return g;
}

function applyMix(fade = 0.35) {
  if (!ctx || !fxNodes) return;
  const t = now(), k = fade / 3;
  if (loops) { const g = wantedGains(); for (const id in loops) loops[id].gain.gain.setTargetAtTime(g[id], t, k); }
  const f = FLAVOR[M.scene === 'menu' ? 'menu' : M.planet] || FLAVOR.city, n = fxNodes;
  const lp = M.paused ? Math.min(f.lp, 600) : f.lp; // TIMEOUT: muffled
  n.lp.frequency.setTargetAtTime(lp, t, k * 2);
  n.shelf.gain.setTargetAtTime(f.shelf, t, k * 2);
  n.clean.gain.setTargetAtTime(1 - f.drive, t, k * 2);
  n.dirty.gain.setTargetAtTime(f.drive * 1.1, t, k * 2);
  n.wet.gain.setTargetAtTime(f.wet, t, k * 2);
  n.fb.gain.setTargetAtTime(f.fb, t, k * 2);
  n.delay.delayTime.setTargetAtTime(f.time, t, 0.05);
}

async function loadLoops() {
  if (loadState !== 'idle') return;
  loadState = 'loading';
  buildFx();
  try {
    const bufs = await Promise.all(Object.keys(LAYERS).map(async id => {
      const r = await fetch(`assets/music/${id}.m4a?v=20261209184743`);
      if (!r.ok) throw new Error(id + ' ' + r.status);
      return [id, await decode(await r.arrayBuffer())];
    }));
    loopT0 = now() + 0.15;
    loops = {};
    for (const [id, buf] of bufs) {
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = buf; src.loop = true;
      const want = LAYERS[id] * 4 * BEAT * buf.sampleRate;
      // AAC decoders trim the encoder priming; if one doesn't, skip it so the loop stays bar-true
      const lead = buf.length > want + 8 ? Math.min(2112 * buf.sampleRate / 48000, buf.length - want) : 0;
      src.loopStart = lead / buf.sampleRate; src.loopEnd = (lead + want) / buf.sampleRate;
      gain.gain.value = 0;
      src.connect(gain).connect(fxIn);
      src.start(loopT0, src.loopStart);
      loops[id] = { src, gain };
    }
    loadState = 'ready';
    legacyStop();
    applyMix(1.2);
  } catch (e) {
    console.warn('music loops failed, using the synth music', e);
    loadState = 'failed';
    if (M.on) legacyPlay(M.scene === 'menu' ? 'menu' : M.planet);
  }
}
function decode(ab) { return new Promise((ok, no) => { const p = ctx.decodeAudioData(ab, ok, no); if (p && p.then) p.then(ok, no); }); }

// holiday edition: sleigh bells on the eighths, in time with the loops (synthesized, no file)
function bellTick() {
  if (!ctx || loadState !== 'ready') return;
  const sec = Math.floor(Math.max(0, now() - loopT0) / SEC_LEN) % MENU_SECS.length;
  if (sec !== M.sec) { M.sec = sec; if (M.scene === 'menu') applyMix(1.6); } // slow crossfade into the next section
  const e8 = BEAT / 2;
  if (bellT < now()) bellT = loopT0 + Math.ceil((now() - loopT0) / e8) * e8;
  while (bellT < now() + 0.15) {
    const i0 = Math.round((bellT - loopT0) / e8), i = i0 % 8, w = bellT - now();
    if (M.on && M.scene === 'menu' && !M.paused && w >= 0) {
      const bar = Math.floor(i0 / 8), sb = bar % 8, st = i0 % 8, so = MENU_SECS[Math.floor(bar / 8) % MENU_SECS.length].org;
      if (so && st === 0 && so === 'charge' && sb === 6) organPhrase(CHARGE, { when: w, gain: 0.05 });
      else if (so && !(so === 'charge' && sb >= 6) && (st === 0 || st === 3 || st === 6)) organPhrase([[ORG_PROG[sb], st === 0 ? 1.2 : 0.7]], { when: w, gain: 0.07 });
    }
    const on = M.on && M.holiday && !M.paused, lvl = (M.scene === 'menu' ? 0.35 : 1) * VOL.bells;
    if (on && w >= 0) {
      const acc = i === 2 || i === 6 ? 1 : i % 2 ? 0.45 : 0.7; // backbeat shake
      for (let j = 0; j < 3; j++) tone(2600 + Math.random() * 2200, 0.06 + 0.08 * acc, { type: 'sine', gain: 0.022 * acc * lvl, when: w + j * 0.014, bus: fxIn });
    }
    bellT += e8;
  }
}

let wantedMusic = 'menu';
export function playMusic(id) {
  wantedMusic = id; M.on = true;
  if (id === 'menu') { M.scene = 'menu'; M.ride = false; } else { M.scene = 'bat'; M.planet = FLAVOR[id] ? id : 'city'; M.ride = false; }
  if (!ctx) return;
  if (loadState === 'idle') loadLoops();
  if (loadState === 'failed') legacyPlay(id);
  applyMix();
  if (!bellTimer) bellTimer = setInterval(bellTick, 50);
}
export function stopMusic() { M.on = false; legacyStop(); applyMix(0.15); }
export function musicIntensity(v) { intensity = v; M.nuclear = v >= 2; applyMix(v >= 2 ? 0.2 : 0.6); }
export function musicRide(on) { M.ride = !!on; applyMix(on ? 0.25 : 0.5); }
export function musicHeat(n) { M.heat = n; applyMix(0.5); }
export function musicPause(on) { M.paused = !!on; applyMix(0.3); }
export function setHoliday(on) { M.holiday = !!on; }
export const isHoliday = () => M.holiday;

// ---- legacy music: the old synth step sequencer, used only if the Suno loops fail to load ----
const GROOVES = {
  menu: { bpm: 124, root: 45, scale: [0, 3, 5, 7, 10], bass: [0, 0, 7, 0, 10, 0, 7, 5], lead: [12, -1, 15, -1, 17, 15, 12, -1, 10, -1, 12, -1, 7, -1, -1, -1] },
  city: { bpm: 132, root: 43, scale: [0, 2, 4, 7, 9], bass: [0, 0, 12, 0, 7, 0, 10, 12], lead: [12, 14, 16, -1, 19, -1, 16, 14, 12, -1, 9, -1, 7, -1, -1, -1] },
  moon: { bpm: 104, root: 41, scale: [0, 2, 3, 7, 8], bass: [0, -1, 0, 7, -1, 3, -1, 5], lead: [15, -1, -1, 14, -1, -1, 12, -1, 10, -1, -1, 7, -1, -1, -1, -1] },
  lava: { bpm: 148, root: 40, scale: [0, 1, 4, 5, 7], bass: [0, 0, 0, 1, 0, 0, 7, 6], lead: [12, -1, 13, 12, -1, 16, -1, 17, 16, -1, 13, -1, 12, -1, -1, -1] },
  ice: { bpm: 120, root: 48, scale: [0, 2, 4, 7, 11], bass: [0, 7, 12, 7, 5, 9, 12, 9], lead: [19, 16, 12, 16, 23, -1, 19, -1, 17, 14, 11, 14, 19, -1, -1, -1] },
  void: { bpm: 116, root: 38, scale: [0, 3, 6, 7, 10], bass: [0, -1, -1, 0, 6, -1, 3, -1], lead: [12, -1, -1, -1, 18, -1, 15, -1, -1, -1, 13, -1, 12, -1, -1, -1] },
};
let seqTimer = null, step = 0, groove = null, nextT = 0, intensity = 1;
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

function legacyPlay(id) {
  groove = GROOVES[id] || GROOVES.menu;
  if (seqTimer) return;
  nextT = now() + 0.05; step = 0;
  seqTimer = setInterval(schedule, 25);
}
function legacyStop() { clearInterval(seqTimer); seqTimer = null; }

function schedule() {
  if (!ctx || !groove) return;
  const spb = 60 / groove.bpm / 4; // 16ths
  while (nextT < now() + 0.12) {
    const s = step % 16, w = nextT - now();
    // drums
    if (s % 4 === 0) { tone(150, 0.18, { type: 'sine', gain: 0.9, f2: 45, when: w, bus: musicBus }); }
    if (s % 8 === 4) noise(0.14, { type: 'bandpass', f: 1800, q: 0.8, gain: 0.55, when: w, bus: musicBus });
    if (intensity > 0 && s % 2 === 1) noise(0.03, { type: 'highpass', f: 7000, gain: 0.18, when: w, bus: musicBus });
    // bass
    const b = groove.bass[(s >> 1) % 8];
    if (b >= 0 && s % 2 === 0) tone(mtof(groove.root + b), spb * 1.8, { type: 'sawtooth', gain: 0.22, when: w, bus: musicBus });
    // lead (only when intensity high)
    const l = groove.lead[s];
    if (intensity > 1 && l >= 0) tone(mtof(groove.root + 24 + l), spb * 1.6, { type: 'square', gain: 0.07, when: w, bus: musicBus });
    nextT += spb; step++;
  }
}

// dev check (tests): what the music engine is doing right now
export function musicDebug() {
  return { loadState, ...M, ctx: ctx?.state, t0: loopT0, gains: loops ? Object.fromEntries(Object.entries(loops).map(([k, v]) => [k, +v.gain.gain.value.toFixed(3)])) : null, lp: fxNodes ? Math.round(fxNodes.lp.frequency.value) : null, legacy: !!seqTimer, musicBus: musicBus ? musicBus.gain.value : null, sfxBus: sfxBus ? sfxBus.gain.value : null };
}
