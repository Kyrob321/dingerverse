// Batting: pitches, the aim-and-release swing, contact model, batted-ball flight.
import * as THREE from 'three';
import { PITCHES, CALLS, DIFFS, PLANETS } from './data.js';
import { buildBatter, buildPitcher, setBatterPose, setPitcherPose, play as playClip, tick as tickChar } from './blocky.js';
import { FT, dirFromSpray, fenceFeet } from './stadium.js';
import { part, toon } from './toon.js';
import { makeBall, setBomb } from './balls.js';
import { SwingRibbon } from './bats.js';
import { sfx, crowdRoar } from './audio.js';
import { vibrate } from './fx.js';
import { rideStartState, rideFov, rideCamOffset } from './ride.js';

const ZONE = { x0: -0.24, x1: 0.24, y0: 0.5, y1: 1.08 };
const RELEASE = new THREE.Vector3(-0.45, 1.85, -16.9);
const CONTACT_Z = -0.35;
// Pitches travel slower than their mph label (a friendlier, more readable pace). The factor comes from the
// difficulty setting (DIFFS.pace): PRO 0.65 → fastball ~0.63 s, changeup ~0.74 s.
// Windup timeline, seconds → pitcher pose (see setPitcherPose): set, leg kick, balance hold (length varies), drive to release.
function windKeys() { const hold = 0.3 + Math.random() * 0.3; return [[0, 0], [0.45, 0.18], [1.0, 0.42], [1.0 + hold, 0.58], [1.32 + hold, 0.78]]; }
function windPose(keys, sec) {
  for (let i = 1; i < keys.length; i++) if (sec <= keys[i][0]) { const [a, pa] = keys[i - 1], [b, pb] = keys[i]; return pa + (pb - pa) * (sec - a) / (b - a); }
  return 0.78;
}
export const DRAG = 0.0045;
const pick = a => a[Math.floor(Math.random() * a.length)];

// Batted-ball flight with drag. Returns samples + where it crosses the fence.
export function simulateHit(ev, la, spray, g, fenceFt) {
  const v = ev * 0.44704, a = la * Math.PI / 180;
  const dir = dirFromSpray(spray);
  let d = 0, y = 0.9, vh = v * Math.cos(a), vy = v * Math.sin(a);
  const dt = 1 / 120, pts = [];
  let cross = null, t = 0;
  const fence = fenceFt * FT;
  while (t < 14) {
    const s = Math.hypot(vh, vy);
    vh -= DRAG * s * vh * dt; vy -= (g + DRAG * s * vy) * dt;
    d += vh * dt; y += vy * dt; t += dt;
    pts.push({ t, d, y, vh, vy });
    if (!cross && d >= fence) cross = { t, d, y, vh, vy };
    if (y <= 0) break;
  }
  const last = pts[pts.length - 1];
  return { pts, cross, carryFt: last.d / FT, dir, hangTime: last.t };
}

// A homer never comes back down on screen: it climbs from the bat to the fence on a smooth curve and arrives at
// exactly the height, speed and climb angle the ride starts with (rideStartState), so the ride carries straight on.
// (d, y) curve: cubic Bezier whose control heights never decrease, so the ball only ever rises.
// per planet step (planet index; boss +0.5): faster pitches, tighter timing window, more break, fewer strikes
export const HEAT = { speed: 0.07, win: 0.04, brk: 0.15, zone: 0.015 };

export function homerPath(res, crewId) {
  const c = res.sim.cross;
  const st = rideStartState({ vh: c.vh, vy: c.vy, y: c.y }, crewId);
  const D = c.d, Hc = st.y, la = THREE.MathUtils.degToRad(Math.max(4, res.la));
  const end = Math.atan2(st.vy, st.v);
  const L = D / 3;
  const P0 = new THREE.Vector2(0, 0.9), P3 = new THREE.Vector2(D, Hc);
  const P2 = new THREE.Vector2(D - Math.cos(end) * L, Math.max(P0.y, Hc - Math.sin(end) * L));
  let l1 = L; if (P0.y + Math.sin(la) * l1 > P2.y) l1 = (P2.y - P0.y) / Math.sin(la);
  const P1 = new THREE.Vector2(Math.cos(la) * l1, P0.y + Math.sin(la) * l1);
  const pts = [], N = 240; let len = 0;
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = 1 - t;
    const p = new THREE.Vector2(u * u * u * P0.x + 3 * u * u * t * P1.x + 3 * u * t * t * P2.x + t * t * t * P3.x, u * u * u * P0.y + 3 * u * u * t * P1.y + 3 * u * t * t * P2.y + t * t * t * P3.y);
    if (i) len += p.distanceTo(pts[i - 1].p);
    pts.push({ p, s: len });
  }
  return { pts, len, v0: res.ev * 0.44704 * 1.15, v1: st.v, st };
}
function pathAt(path, s) {
  const P = path.pts; let lo = 0, hi = P.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].s < s) lo = m; else hi = m; }
  const a = P[lo], b = P[hi], k = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
  return { d: a.p.x + (b.p.x - a.p.x) * k, y: a.p.y + (b.p.y - a.p.y) * k };
}
const smooth = (a, b, x) => { const k = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

export class Batting {
  constructor(game) {
    this.g = game;
    this.reticleGrp = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffe600, transparent: true, opacity: 0.95, depthTest: false }));
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false }));
    const shadow = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.08, 40), new THREE.MeshBasicMaterial({ color: 0x0e0b16, transparent: true, opacity: 0.6, depthTest: false }));
    ring.renderOrder = 11; ring2.renderOrder = 11; shadow.renderOrder = 10;
    this.reticleGrp.add(shadow, ring, ring2);
    this.reticleRing = ring;
    // strike-zone frame
    const zw = ZONE.x1 - ZONE.x0, zh = ZONE.y1 - ZONE.y0;
    const zg = new THREE.EdgesGeometry(new THREE.PlaneGeometry(zw, zh));
    this.zone = new THREE.LineSegments(zg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthTest: false }));
    this.zone.position.set((ZONE.x0 + ZONE.x1) / 2, (ZONE.y0 + ZONE.y1) / 2, CONTACT_Z);
    this.zone.renderOrder = 9;
    this.ret = new THREE.Vector2(0, 0.79);
    this.state = 'off';
  }

  // cfg: { planet, crew, bat, ball, bighead, mods(fn), onResult }
  enter(scene, cfg) {
    this.scene = scene; this.cfg = cfg;
    this.pending = null; this.hit = null; this.flyBat = null; this.ballToMitt = false; this.down = false; this.swingT = -1; // nothing left over from a quit round
    const { planet, crew, bat } = cfg;
    if (this.batter) this.batter.parent?.remove(this.batter);
    this.batter = buildBatter(crew, bat, cfg.bighead);
    this.batter.position.set(-1.02, 0, -0.1);
    scene.add(this.batter);
    const pc = cfg.boss ? planet.boss : planet.pitcher;
    this.pitcherCfg = pc;
    this.pitcher = buildPitcher(pc, cfg.bighead, !!cfg.boss);
    this.pitcher.position.set(0, 0.25, -18.44);
    scene.add(this.pitcher);
    // catcher + ump silhouettes
    this.extras = [];
    // ball
    const bfx = this.batter.userData.bat.fx;
    this.ribbon?.dispose();
    this.ribbon = new SwingRibbon(scene, bfx.ribbon, bfx.ribbonA);
    this._tip = new THREE.Vector3(); this._mid = new THREE.Vector3();
    this.ball = makeBall(cfg.ball.kind, 0.075);
    this.ball.visible = false; scene.add(this.ball);
    // a hit ball gets a gold glow (same size on screen at any distance) and a shadow on the grass,
    // so it never gets lost against snow or sky and you can see where it comes down
    if (!this.halo) {
      // tracker ring: gold with a dark outline, readable on white snow, bright sky or grass
      const rc = document.createElement('canvas'); rc.width = rc.height = 128; const rg = rc.getContext('2d');
      const glow = rg.createRadialGradient(64, 64, 10, 64, 64, 62); glow.addColorStop(0, 'rgba(255,194,26,.45)'); glow.addColorStop(1, 'rgba(255,194,26,0)');
      rg.fillStyle = glow; rg.fillRect(0, 0, 128, 128);
      rg.lineWidth = 14; rg.strokeStyle = 'rgba(14,11,22,.9)'; rg.beginPath(); rg.arc(64, 64, 40, 0, 7); rg.stroke();
      rg.lineWidth = 7; rg.strokeStyle = '#ffd21a'; rg.beginPath(); rg.arc(64, 64, 40, 0, 7); rg.stroke();
      this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(rc), transparent: true, depthWrite: false, depthTest: false, sizeAttenuation: false }));
      this.halo.renderOrder = 8;
      const c = document.createElement('canvas'); c.width = c.height = 64; const g2 = c.getContext('2d');
      const gr = g2.createRadialGradient(32, 32, 0, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
      this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
      this.shadow.rotation.x = -Math.PI / 2;
    }
    this.halo.visible = this.shadow.visible = false;
    scene.add(this.halo, this.shadow);
    this.trails = this.g.trails;
    scene.add(this.reticleGrp, this.zone);
    this.particles = this.g.particles;
    this.state = 'idle';
    this.timer = 0.6;
    this.load = 0; this.down = false; this.swingT = -1;
    this.swingCount = 0;
    this.setReticleScale();
    this.resetCamera();
  }

  exit() {
    this.state = 'off';
    for (const o of [this.batter, this.pitcher, this.ball, this.halo, this.shadow, this.reticleGrp, this.zone, ...(this.extras || [])]) o?.parent?.remove(o);
    this.ribbon?.dispose(); this.ribbon = null;
  }

  diff() { return DIFFS[this.g.save?.settings?.diff] || DIFFS.pro; }
  // Planet heat: pitchers get nastier the deeper you go (planet order), a boss half a step more.
  // Black Hole boss (tier 4.5): pitches ~31% faster, ~67% more break, timing window 18% tighter.
  heat() {
    const i = Math.max(0, PLANETS.findIndex(p => p.id === this.cfg.planet?.id));
    const tier = i + (this.cfg.boss ? 0.5 : 0);
    return { tier, speed: 1 + HEAT.speed * tier, win: 1 - HEAT.win * tier, brk: 1 + HEAT.brk * tier, zone: HEAT.zone * tier };
  }
  setReticleScale() {
    const m = this.cfg.mods();
    let r = 0.135 + this.cfg.crew.stats.eye * 0.012;
    if (m.barrel) r *= 1.3;
    if (this.cfg.crew.id === 'iron') r *= 1.25;
    r *= this.diff().ret;
    this.retR = r;
    this.reticleGrp.scale.setScalar(r);
  }

  resetCamera() {
    const cam = this.g.camera;
    const aspect = cam.aspect;
    const hfov = aspect < 1 ? 46 : 40;
    cam.fov = Math.min(80, 2 * Math.atan(Math.tan(hfov * Math.PI / 360) / aspect) * 180 / Math.PI);
    if (aspect >= 1) cam.fov = 40;
    cam.updateProjectionMatrix();
    this.camHome = new THREE.Vector3(0.05, aspect < 1 ? 1.45 : 1.55, aspect < 1 ? 3.0 : 3.6);
    this.camLook = new THREE.Vector3(0, aspect < 1 ? 1.05 : 1.2, -12);
    cam.position.copy(this.camHome); cam.lookAt(this.camLook);
    this.camMode = 'home';
  }

  // ---------- input ----------
  onDown(x, y) {
    if (this.state === 'flip') { this.flipStart = { x, y, t: performance.now() }; return; }
    if (!['idle', 'windup', 'pitch'].includes(this.state) || this.swingT >= 0) return;
    this.down = true; this.dragFrom = { x, y }; this.retFrom = this.ret.clone();
  }
  onMove(x, y) {
    if (!this.down) return;
    const s = 0.0042 * (420 / Math.max(320, Math.min(innerWidth, innerHeight)));
    this.ret.x = THREE.MathUtils.clamp(this.retFrom.x + (x - this.dragFrom.x) * s, ZONE.x0 - 0.3, ZONE.x1 + 0.3);
    this.ret.y = THREE.MathUtils.clamp(this.retFrom.y - (y - this.dragFrom.y) * s, ZONE.y0 - 0.3, ZONE.y1 + 0.3);
  }
  onUp(x, y) {
    if (this.state === 'flip' && this.flipStart) {
      const dy = this.flipStart.y - y, dt = (performance.now() - this.flipStart.t) / 1000;
      if (dy > 40) this.doFlip(dy / Math.max(0.05, dt));
      this.flipStart = null; return;
    }
    if (!this.down) return;
    this.down = false;
    if (this.state === 'pitch') this.swing();
    else { this.load = 0; if (this.state === 'windup' || this.state === 'idle') this.g.hud.callout('WAIT FOR THE PITCH', 'meh'); } // released early: cancel, no penalty
  }
  key(k, down) {
    const step = 0.06;
    if (!down) { if (k === ' ' && this.down) this.onUp(0, 0); return; }
    if (k === 'ArrowLeft' || k === 'a') this.ret.x -= step;
    if (k === 'ArrowRight' || k === 'd') this.ret.x += step;
    if (k === 'ArrowUp' || k === 'w') this.ret.y += step;
    if (k === 'ArrowDown' || k === 's') this.ret.y -= step;
    if (k === ' ' && !this.down) { if (this.state === 'flip') { this.doFlip(2600); return; } this.down = true; this.dragFrom = { x: 0, y: 0 }; this.retFrom = this.ret.clone(); }
  }

  // ---------- pitching ----------
  throwPitch(forceType) {
    const pc = this.pitcherCfg;
    const m = this.cfg.mods();
    const type = forceType || pick(pc.pitches);
    const P = PITCHES[type];
    const Ht = this.heat();
    let mph = (P.mph + (Math.random() * 4 - 2)) * (0.92 + 0.08 * pc.speed) * Ht.speed;
    const D = this.diff();
    const inZone = Math.random() < Math.max(m.easy ? 0.85 : 0, D.zone - Ht.zone);
    let px, py;
    if (inZone) { px = THREE.MathUtils.lerp(ZONE.x0 + 0.04, ZONE.x1 - 0.04, Math.random()); py = THREE.MathUtils.lerp(ZONE.y0 + 0.05, ZONE.y1 - 0.05, Math.random()); }
    else {
      const side = Math.floor(Math.random() * 4);
      px = side === 0 ? ZONE.x0 - 0.12 - Math.random() * 0.15 : side === 1 ? ZONE.x1 + 0.12 + Math.random() * 0.15 : THREE.MathUtils.lerp(ZONE.x0, ZONE.x1, Math.random());
      py = side === 2 ? ZONE.y0 - 0.12 - Math.random() * 0.15 : side === 3 ? ZONE.y1 + 0.1 + Math.random() * 0.12 : THREE.MathUtils.lerp(ZONE.y0, ZONE.y1, Math.random());
    }
    const T = (RELEASE.distanceTo(new THREE.Vector3(px, py, CONTACT_Z))) / (mph * 0.44704 * 0.95 * D.pace);
    this.pitch = { type, P, mph: Math.round(mph), px, py, T, inZone: px > ZONE.x0 - 0.04 && px < ZONE.x1 + 0.04 && py > ZONE.y0 - 0.04 && py < ZONE.y1 + 0.04, t: 0, brk: new THREE.Vector2(P.brk[0], P.brk[1]).multiplyScalar(Ht.brk) };
    this.ball.visible = true;
    setBomb(this.ball, !!P.bomb);
    this.g.hud.pitchTag(P.name, this.pitch.mph, P.col);
    sfx.pitch();
  }

  pitchPos(t, out) {
    const p = this.pitch;
    const s = Math.min(1.25, t / p.T);
    const end = new THREE.Vector3(p.px, p.py, CONTACT_Z);
    out.lerpVectors(RELEASE, end, s);
    // break: quadratic, finishing at plate
    out.x += p.brk.x * (s * s - s);
    out.y += p.brk.y * (s * s - s) + 0.35 * (s - s * s); // slight arc
    return s;
  }

  // ---------- swing + contact ----------
  swing() {
    this.swingT = 0; this.swingCount++;
    sfx.whiff();
    const m = this.cfg.mods();
    const p = this.pitch;
    const swingDelay = 0.12;
    const tContact = p.t + swingDelay;
    const err = tContact - p.T; // − early, + late (seconds)
    // ball position at plate
    const dx = (p.px - this.ret.x) / this.retR, dy = (p.py - this.ret.y) / this.retR;
    const dist = Math.hypot(dx, dy);
    const st = this.cfg.crew.stats;
    const D = this.diff();
    const Ht = this.heat();
    let win = (0.105 + st.timing * 0.006) * D.win * Ht.win;
    let perfWin = (0.006 + st.timing * 0.0022) * D.win * Ht.win;
    if (this.cfg.crew.id === 'rattle') perfWin *= 2;
    if (m.slowmo) { win *= 1.15; }
    const res = { pitch: p.type, pitchMph: p.mph, err, dist, dx, dy };
    if (p.P.bomb) {
      if (Math.abs(err) < win && dist < 1.3) { res.kind = 'bomb'; }
      else res.kind = 'whiff';
      this.pending = { at: swingDelay, res }; return;
    }
    if (Math.abs(err) > win || dist > 1.18) { res.kind = 'whiff'; res.why = Math.abs(err) > win ? ((Math.abs(err) < win * 1.35 ? 'SO CLOSE · ' : '') + (err < 0 ? 'TOO EARLY' : 'TOO LATE')) : Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? 'BALL WAS HIGHER' : 'BALL WAS LOWER') : (dx > 0 ? 'BALL WAS RIGHT' : 'BALL WAS LEFT'); this.pending = { at: swingDelay, res }; return; }
    const tq = 1 - Math.pow(Math.abs(err) / win, 1.6);
    const pq = 1 - Math.min(1, dist) ** 2 * 0.55;
    const q = Math.max(0, tq * pq);
    const perfect = Math.abs(err) < perfWin && dist < 0.33;
    let ev = 64 + 52 * q + (st.power - 3) * 3 + this.cfg.bat.bonus * 2;
    if (this.cfg.crew.id === 'bone' && this.swingCount % 3 === 0) { ev += 12; res.mega = true; }
    if (perfect) ev += 7;
    if (m.nuclear) ev += 6;
    ev += (Math.random() - 0.5) * 3;
    ev = THREE.MathUtils.clamp(ev, 35, 126);
    let la = 26 + dy * 30 + (Math.random() - 0.5) * 6 - (1 - tq) * 8;
    if (perfect) la = THREE.MathUtils.clamp(la, 24, 33);
    let spray = THREE.MathUtils.clamp(err / win * 44 + dx * 6 + (Math.random() - 0.5) * 6, -60, 60);
    Object.assign(res, { kind: 'contact', ev: Math.round(ev), la: Math.round(la), spray, perfect, q });
    this.pending = { at: swingDelay, res };
  }

  resolve(res) {
    const planet = this.cfg.planet, m = this.cfg.mods();
    const hud = this.g.hud;
    this.ball.visible = res.kind === 'contact' || res.kind === 'bomb';
    if (res.kind === 'bomb') {
      sfx.boom(); vibrate(200); this.g.shake.kick(1.2);
      this.particles.burst(this.ball.position, 80, { colors: ['#ff5a1f', '#ffe600', '#222222'], speed: 12, size: 0.5 });
      hud.callout('KA-BOOM!', 'bad'); this.ball.visible = false;
      this.finish({ type: 'bomb', out: true }, 1.4); return;
    }
    if (res.kind === 'whiff') {
      hud.callout(pick(CALLS.whiff), 'bad');
      if (res.why) setTimeout(() => hud.callout(res.why, 'meh'), 380); // teach: what went wrong
      playClip(this.pitcher, 'emote-yes', true);
      this.ballToMitt = true;
      this.state = 'whiff'; this.timer = 0.9;
      this.lastRes = { type: 'out', why: 'whiff', pitch: res.pitch };
      return;
    }
    // contact!
    const g = 9.8 * planet.gravity * (m.moonshoes ? 0.75 : 1);
    const fFt = fenceFeet(planet, THREE.MathUtils.clamp(res.spray, -45, 45));
    const sim = simulateHit(res.ev, res.la, res.spray, g, fFt);
    const fair = Math.abs(res.spray) <= 45;
    const hr = fair && sim.cross && sim.cross.y > 3.4;
    if (fair && !hr && sim.cross) {
      const c = sim.cross, ci = sim.pts.findIndex(q => q.t >= c.t - 1e-6), pts = sim.pts.slice(0, ci + 1);
      let d = c.d, y = c.y, vh = -Math.max(2, c.vh * 0.25), vy = Math.min(0, c.vy) * 0.3, t = c.t;
      while (y > 0 && pts.length < 2000) { vy -= g / 120; d += vh / 120; y += vy / 120; t += 1 / 120; pts.push({ t, d, y: Math.max(0, y), vh, vy }); }
      sim.pts = pts; sim.carryFt = c.d / FT; sim.hangTime = t; sim.wallIdx = ci;
    }
    res.sim = sim; res.hr = hr; res.fenceFt = fFt;
    if (hr) res.path = homerPath(res, this.cfg.crew?.id);
    const power = THREE.MathUtils.clamp((res.ev - 60) / 60, 0.2, 1);
    sfx.crack(power);
    this.g.hitStop(res.perfect ? 0.14 : 0.06);
    this.g.shake.kick(res.perfect ? 0.9 : 0.4 * power);
    vibrate(res.perfect ? [30, 30, 60] : 25);
    this.particles.burst(new THREE.Vector3(res.spray * 0.004, 0.9, CONTACT_Z), res.perfect ? 50 : 18, { colors: ['#ffffff', '#ffe600', this.cfg.bat.glow || '#ffffff'], speed: res.perfect ? 9 : 5, size: 0.12, grav: 4 });
    hud.exitStats(res.ev, res.la, res.perfect);
    if (res.perfect) hud.callout(pick(CALLS.perfect), 'perfect');
    if (res.mega) hud.callout('MEGA SWING!', 'hot');
    this.hit = { res, t: 0 };
    this.state = 'flight';
    if (hr) {
      crowdRoar(1, 4); this.g.stadium.crowd.userData.hype = 1;
      playClip(this.pitcher, 'emote-no', true);
      hud.callout(pick(CALLS.hr), 'hr');
      const nm = this.g.run?.mode !== 'versus' && this.g.save?.name;
      this.flipWindow = 1.1; this.state = 'flip'; this.flipped = false;
      hud.flipPrompt(true);
      this.g.slowmo = 0.3;
    } else {
      crowdRoar(0.25, 1.5);
      if (!fair) hud.callout('FOUL BALL', 'bad');
    }
  }

  doFlip(vel) {
    if (this.flipped) return;
    this.flipped = true;
    this.g.hud.flipPrompt(false);
    const spins = THREE.MathUtils.clamp(Math.round(vel / 700), 1, 6);
    this.flipSpins = spins;
    const bat = this.batter.userData.bat;
    const wp = new THREE.Vector3(); bat.getWorldPosition(wp);
    this.scene.attach(bat);
    this.flyBat = { obj: bat, vy: 4 + spins * 1.1, vx: -1.2, spin: spins * 2 * Math.PI / ((4 + spins * 1.1) * 2 / 9.8), t: 0 };
    sfx.flip();
    this.g.hud.callout(spins >= 4 ? `${spins}× BAT FLIP!!` : `BAT FLIP ×${spins}`, spins >= 3 ? 'hot' : 'good');
    this.cfg.onEvent?.({ type: 'flip', spins });
  }

  finish(result, delay = 0.8) {
    this.state = 'done'; this.timer = delay; this.lastRes = result;
  }

  // ---------- per-frame ----------
  update(dt, rdt, t) {
    if (this.state === 'off') return;
    const u = this.batter.userData;
    // reticle follows (only visible while you can swing)
    this.reticleGrp.position.set(this.ret.x, this.ret.y, CONTACT_Z);
    this.reticleGrp.quaternion.copy(this.g.camera.quaternion);
    const canAim = ['idle', 'windup', 'pitch'].includes(this.state) && this.swingT < 0;
    this.reticleGrp.visible = canAim;
    this.zone.visible = canAim;
    this.reticleRing.material.color.set(this.down ? '#ff5a1f' : '#ffe600');

    tickChar(this.pitcher, dt);
    // batter anim
    if (this.down) this.load = Math.min(1, this.load + rdt * 5); else if (this.swingT < 0) this.load = Math.max(0, this.load - rdt * 3);
    if (this.swingT >= 0) this.swingT = Math.min(1.6, this.swingT + dt / 0.2);
    setBatterPose(this.batter, this.load, this.swingT);
    this.gearT = (this.gearT || 0) + dt; this.batter.userData.gear?.tick?.(this.gearT);
    // bat: idle shimmer, plus a ribbon and trail off the barrel while swinging
    const bat = this.batter.userData.bat, bfx = bat.fx;
    bfx.tick(dt);
    if (this.swingT >= 0 && this.swingT < 1.15 && bat.parent === this.batter.userData.hands) {
      this.batter.updateMatrixWorld(true);
      bfx.tip.getWorldPosition(this._tip); bfx.mid.getWorldPosition(this._mid);
      this.ribbon.push(this._mid, this._tip);
      if (bfx.trail) this.trails.emit(bfx.trail, this._tip, 0.3, 'bat');
    } else if (this.trails?.last) this.trails.last.bat = null; // next swing starts a fresh streak
    this.ribbon.update(dt);
    

    if (this.pending) { this.pending.at -= dt; if (this.pending.at <= 0) { const r = this.pending.res; this.pending = null; this.resolve(r); } }

    if (this.flyBat) {
      const f = this.flyBat; f.t += dt;
      f.vy -= 9.8 * dt;
      f.obj.position.y += f.vy * dt; f.obj.position.x += f.vx * dt;
      f.obj.rotation.z += f.spin * dt;
      if (f.obj.position.y < 0.05) { f.obj.position.y = 0.05; f.obj.rotation.z = Math.PI / 2; this.flyBat = null; sfx.thud(); }
    }

    switch (this.state) {
      case 'idle':
        setPitcherPose(this.pitcher, 0);
        this.timer -= rdt;
        if (this.timer <= 0 && this.cfg.ready()) { this.state = 'windup'; this.wind = 0; this.windSec = 0; this.windKeys = windKeys(); this.g.hud.pitchTag(null); }
        break;
      case 'windup': {
        this.windSec += dt;
        this.wind = windPose(this.windKeys, this.windSec);
        setPitcherPose(this.pitcher, this.wind);
        if (this.wind >= 0.78) { this.wind = 0.78; this.state = 'pitch'; this.throwPitch(this.cfg.forcePitch?.()); }
        break;
      }
      case 'pitch': {
        const p = this.pitch;
        this.wind += dt / 0.95; setPitcherPose(this.pitcher, this.wind);
        let ts = 1;
        if (this.cfg.mods().slowmo && p.t / p.T > 0.7 && p.t / p.T < 1.05) ts = 0.5;
        p.t += dt * ts;
        const s = this.pitchPos(p.t, this.ball.position);
        this.ball.rotation.x += dt * 30;
        this.ball.fx.tick(dt);
        if (this.ball.visible && !p.P.bomb) this.trails.emit(this.cfg.ball.kind, this.ball.position, 0.11);
        if (p.P.bomb) this.particles.trail(this.ball.position.clone().add(new THREE.Vector3(0, 0.09, 0)), '#ffe600', 0.06, 0.2);
        if (s >= 1.18 && !this.pending) {
          // ball got by
          sfx.mitt(); this.ball.visible = false;
          if (this.swingT < 0) {
            if (p.P.bomb) { this.g.hud.callout('GOOD EYE', 'good'); this.finish({ type: 'bombtake' }, 0.5); }
            else if (p.inZone) { this.g.hud.callout('STRIKE!', 'bad'); this.finish({ type: 'strike', pitch: p.type }, 0.7); }
            else { this.g.hud.callout('BALL', 'meh'); this.finish({ type: 'ball' }, 0.5); }
          }
        }
        break;
      }
      case 'whiff': {
        const p = this.pitch; p.t += dt;
        this.pitchPos(p.t, this.ball.position);
        this.ball.visible = p.t / p.T < 1.18;
        this.timer -= dt;
        if (this.timer <= 0) { sfx.mitt(); this.finish({ type: 'strike', pitch: p.type, swung: true }, 0.3); }
        break;
      }
      case 'flip':
        this.flipWindow -= rdt;
        this.updateFlight(dt);
        if (this.flipWindow <= 0) { this.g.hud.flipPrompt(false); this.g.slowmo = 1; this.state = 'flight'; }
        break;
      case 'flight':
        this.updateFlight(dt);
        break;
      case 'done':
        this.timer -= rdt;
        if (this.timer <= 0) {
          const r = this.lastRes; this.state = 'idle'; this.timer = 0.35;
          this.reset();
          this.cfg.onResult(r);
        }
        break;
    }
  }

  reset() {
    this.swingT = -1; this.load = 0; this.ball.visible = false; this.ball.scale.setScalar(1); this.hit = null; this.pending = null;
    if (this.halo) this.halo.visible = this.shadow.visible = false;
    this.g.slowmo = 1;
    this.g.hud.flipPrompt(false);
    // re-attach bat if flipped
    const bat = this.batter.userData.bat;
    if (bat.parent !== this.batter.userData.hands) { this.batter.userData.hands.add(bat); bat.position.set(0, this.batter.userData.batY ?? 0, 0); bat.rotation.set(0, 0, 0); }
    this.flyBat = null;
    playClip(this.pitcher, 'idle');
    this.resetCamera();
  }

  updateFlight(dt) {
    const h = this.hit; if (!h) return;
    const { res } = h;
    const sim = res.sim;
    h.t += dt * (res.hr ? 1.25 : Math.max(1.6, sim.hangTime / 2.6)); // outs play all the way down, never cut off mid-air
    const pts = sim.pts;
    let i = Math.min(pts.length - 1, Math.floor(h.t * 120)), p;
    if (res.hr) {
      // climb along the homer path, easing from bat speed down to ride speed
      const P = res.path; h.s = h.s || 0;
      h.s = Math.min(P.len, h.s + THREE.MathUtils.lerp(P.v0, P.v1, h.s / P.len) * dt);
      p = pathAt(P, h.s); h.k = h.s / P.len;
    } else p = pts[i];
    const pos = sim.dir.clone().multiplyScalar(p.d); pos.y = p.y; pos.z += CONTACT_Z;
    this.ball.position.copy(pos);
    this.ball.fx.tick(dt);
    if (!res.hr && sim.wallIdx && i >= sim.wallIdx && !h.wall) { h.wall = true; sfx.thud(); this.particles.burst(pos, 14, { color: '#ffffff', speed: 4, size: 0.35 }); }
    // a homer swells to ride size (0.075 → 0.6 m) as it leaves the park, so the ride's big ball isn't a jump
    const grow = res.hr ? smooth(0.3, 0.97, h.k) : 0;
    this.ball.scale.setScalar(1 + 7 * grow);
    const out = 1 - smooth(0.55, 0.85, res.hr ? h.k : 0); // homers hand the glow over to the ride's big ball
    this.halo.visible = this.ball.visible && out > 0.01; this.halo.position.copy(pos);
    this.halo.material.opacity = 0.95 * out; this.halo.scale.setScalar(0.085 + 0.008 * Math.sin(h.t * 12));
    this.shadow.visible = this.ball.visible && out > 0.01 && pos.y < 60;
    this.shadow.position.set(pos.x, 0.04, pos.z);
    const sh = 1.2 + pos.y * 0.03; this.shadow.scale.set(sh, sh, 1);
    this.shadow.material.opacity = out * Math.max(0.25, 1 - pos.y / 60);
    if (this.ball.visible) this.trails.emit(this.cfg.ball.kind, pos, THREE.MathUtils.lerp(0.16 + Math.min(0.5, h.t * 0.25), 1, grow));
    const nuclear = this.cfg.mods().nuclear;
    if (nuclear) { this.particles.trail(pos, '#ff5a1f', 0.6, 0.5); this.particles.trail(pos, '#ffe600', 0.4, 0.4); }
    else if (res.perfect) this.particles.trail(pos, '#ffffff', 0.35, 0.35);
    // camera: chase from behind the plate, rising
    const cam = this.g.camera;
    const k = Math.min(1, h.t / 0.9);
    const behind = sim.dir.clone().multiplyScalar(-10 - p.d * 0.05);
    const want = pos.clone().add(behind).add(new THREE.Vector3(0, 3 + p.y * 0.25, 0));
    // homers: over the last stretch, slide into the ride camera (same offset behind the ball, looking ahead)
    const w = res.hr ? smooth(0.45, 0.92, h.k) : 0;
    const fwd = sim.dir, right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
    if (w > 0) {
      const o = rideCamOffset(res.path.v1, 0, 0);
      want.lerp(pos.clone().addScaledVector(right, o.x).add(new THREE.Vector3(0, o.y, 0)).addScaledVector(fwd, -o.z), w);
    }
    if (h.t > 0.25 || w > 0) {
      cam.position.lerp(want, Math.min(1, dt * (res.hr ? THREE.MathUtils.lerp(3.5, 6, w) : 2.2)));
      const look = pos.clone().lerp(pos.clone().addScaledVector(fwd, 12).add(new THREE.Vector3(0, 0.8, 0)), w);
      this._look = this._look ? this._look.lerp(look, Math.min(1, dt * 8)) : look;
      cam.lookAt(this._look);
      if (res.hr) { cam.fov = THREE.MathUtils.lerp(cam.fov, THREE.MathUtils.lerp(62, rideFov(cam.aspect), w), dt * 2.5); cam.updateProjectionMatrix(); }
    } else this._look = this.camLook.clone();
    // ended? (homers hand over to the ride at the fence, still climbing)
    if (res.hr && h.k >= 1 && this.state !== 'done') {
      this.g.hud.flipPrompt(false); this.g.slowmo = 1;
      const c = sim.cross, rel = cam.position.clone().sub(pos);
      const camOff = [rel.dot(right), rel.y, -rel.dot(fwd)];
      this.finish({ type: 'hr', res, flipSpins: this.flipped ? this.flipSpins : 0, launch: { vh: c.vh, vy: c.vy, y: c.y, spray: res.spray, fenceFt: res.fenceFt, camOff, camFov: cam.fov } }, 0.0);
      this.timer = 0; this.hit = null;
      return;
    }
    if (!res.hr && i >= pts.length - 1 && this.state !== 'done') {
      const why = Math.abs(res.spray) > 45 ? 'FOUL BALL' : res.la < 8 ? pick(['WORM BURNER', 'ROLLED OVER', 'GROUNDED OUT']) : res.la > 52 ? pick(['POPPED UP', 'SKY HIGH POP']) : (sim.wallIdx ? 'OFF THE WALL!' : pick(['CAN OF CORN', 'LAZY FLY', 'LINED OUT']));
      // say how far it went and how far the wall is, so a deep fly can't be mistaken for a homer
      const ft = Math.round(sim.carryFt), shortBy = Math.max(0, Math.round(res.fenceFt - ft));
      if (Math.abs(res.spray) <= 45) this.g.hud.callout(res.la >= 8 && ft > 120 ? `${why} · ${ft} FT${sim.wallIdx ? '' : ` · ${shortBy} SHORT`}` : why, 'meh');
      this.particles.burst(pos, 10, { color: this.cfg.planet.dirt, speed: 3, size: 0.4 });
      this.finish({ type: 'out', why, res }, 0.6);
    }
  }
}
