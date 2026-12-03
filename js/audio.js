// Synthesized audio: no files. SFX, crowd, per-planet music loop.
let ctx = null, master = null, sfxBus = null, musicBus = null, crowdGain = null;
let muted = false, musicOn = true;
let noiseBuf = null;

export function initAudio() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }
  // iOS: play through the silent switch (Safari 17+).
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch { return; }
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; // the saved Sound setting, set before the first tap
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 6;
  master.connect(comp).connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = musicOn ? 0.32 : 0; musicBus.connect(master); // saved Music setting
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startCrowd();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  playMusic(wantedMusic);
}

export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.9; if (m && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel?.(); }
export function setMusic(on) { musicOn = on; if (musicBus) musicBus.gain.value = on ? 0.32 : 0; }
export const isMuted = () => muted;

function now() { return ctx.currentTime; }
function noise(dur, { type = 'bandpass', f = 1000, q = 1, gain = 0.5, attack = 0.002, f2 = null, bus = sfxBus, when = 0 } = {}) {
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
function tone(freq, dur, { type = 'square', gain = 0.2, f2 = null, when = 0, attack = 0.005, bus = sfxBus } = {}) {
  if (!ctx) return;
  const t = now() + when;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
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

// ---- crowd bed ----
function startCrowd() {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.5;
  crowdGain = ctx.createGain(); crowdGain.gain.value = 0.03;
  s.connect(f).connect(crowdGain).connect(sfxBus); s.start();
}
export function crowdRoar(level = 1, dur = 2.5) {
  if (!ctx || !crowdGain) return;
  const t = now();
  crowdGain.gain.cancelScheduledValues(t);
  crowdGain.gain.setValueAtTime(crowdGain.gain.value, t);
  crowdGain.gain.linearRampToValueAtTime(0.03 + 0.35 * level, t + 0.25);
  crowdGain.gain.exponentialRampToValueAtTime(0.03, t + dur);
}
export function crowdLevel(v) { if (crowdGain) crowdGain.gain.setTargetAtTime(v, now(), 0.3); }

// ---- music: step sequencer, one groove per planet ----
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

let wantedMusic = 'menu';
export function playMusic(id) {
  wantedMusic = id;
  if (!ctx) return;
  groove = GROOVES[id] || GROOVES.menu;
  if (seqTimer) return;
  nextT = now() + 0.05; step = 0;
  seqTimer = setInterval(schedule, 25);
}
export function stopMusic() { clearInterval(seqTimer); seqTimer = null; }
export function musicIntensity(v) { intensity = v; }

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
