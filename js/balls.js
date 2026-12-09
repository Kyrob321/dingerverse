// Locker-room ball skins. Surface textures are ambientCG (CC0); trail sprites are Kenney's Particle Pack (CC0).
// makeBall() builds the mesh (used for the pitch, the batted ball and the ride); Trails draws each ball's trail.
import * as THREE from 'three';
import { ballTex } from './toon.js?v=20261209105635';

const BASE = 'assets/balls/';
const loader = new THREE.TextureLoader();
const texCache = {}, ready = {};
export function tex(name, { color = true, rep = null } = {}) {
  const key = name + (rep ? ':' + rep.join('x') : '');
  if (texCache[key]) return texCache[key];
  let done; const p = new Promise(r => { done = r; });
  ready[key] = p;
  const t = loader.load(BASE + name + '.png', () => done(), undefined, () => done());
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (rep) t.repeat.set(rep[0], rep[1]);
  return (texCache[key] = t);
}
export const ballsReady = () => Promise.all(Object.values(ready));

// ---- matcaps (drawn here, so shiny balls need no lights) ----
const capCache = {};
function reflectCap(id, sky, horizon, ground, spec = '#ffffff') {
  if (capCache[id]) return capCache[id];
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  // ground below, sky as a big ellipse on top: the curved horizon reads as a polished sphere
  const gr = g.createLinearGradient(0, 60, 0, 128); gr.addColorStop(0, ground); gr.addColorStop(1, horizon);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const sk = g.createLinearGradient(0, 0, 0, 78); sk.addColorStop(0, sky); sk.addColorStop(1, horizon);
  g.fillStyle = sk; g.beginPath(); g.ellipse(64, 20, 96, 58, 0, 0, Math.PI * 2); g.fill();
  const v = g.createRadialGradient(64, 64, 34, 64, 64, 66); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.6)');
  g.fillStyle = v; g.fillRect(0, 0, 128, 128);
  const s = g.createRadialGradient(44, 36, 0, 44, 36, 20); s.addColorStop(0, spec); s.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = s; g.fillRect(0, 0, 128, 128);
  const s2 = g.createRadialGradient(88, 96, 0, 88, 96, 14); s2.addColorStop(0, 'rgba(255,255,255,.45)'); s2.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = s2; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (capCache[id] = t);
}
export const glossCap = () => {
  if (capCache.gloss) return capCache.gloss;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const r = g.createRadialGradient(52, 46, 6, 64, 64, 66); r.addColorStop(0, '#ffffff'); r.addColorStop(0.55, '#d9d9e4'); r.addColorStop(1, '#5a566e');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const s = g.createRadialGradient(40, 32, 0, 40, 32, 12); s.addColorStop(0, '#ffffff'); s.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = s; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (capCache.gloss = t);
};
function radialCap(id, stops, rim = null) {
  if (capCache[id]) return capCache[id];
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const r = g.createRadialGradient(50, 44, 2, 64, 64, 66);
  stops.forEach(([k, col]) => r.addColorStop(k, col));
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  if (rim) { const e = g.createRadialGradient(64, 64, 50, 64, 64, 64); e.addColorStop(0, 'rgba(0,0,0,0)'); e.addColorStop(1, rim); g.fillStyle = e; g.fillRect(0, 0, 128, 128); }
  const sp = g.createRadialGradient(42, 34, 0, 42, 34, 13); sp.addColorStop(0, '#ffffff'); sp.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sp; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (capCache[id] = t);
}
export const chromeCap = () => reflectCap('chrome', '#e8f4ff', '#ffffff', '#3a3548');
export const goldCap = () => radialCap('gold', [[0, '#fffbe6'], [0.25, '#ffe066'], [0.6, '#f0a800'], [0.85, '#8a4f00'], [1, '#3d2200']], 'rgba(255,230,140,.85)');
export const iceCap = () => radialCap('ice', [[0, '#ffffff'], [0.35, '#c8f6ff'], [0.75, '#4fc3ef'], [1, '#155a8a']], 'rgba(220,250,255,.9)');
export const plasmaCap = () => radialCap('plasma', [[0, '#ffffff'], [0.3, '#ffb8f6'], [0.7, '#ff3df0'], [1, '#5b0f8a']], 'rgba(0,224,255,.9)');

// ---- the balls ----
const LOOK = {
  ball: {
    mat: () => new THREE.MeshToonMaterial({ map: ballTex('ball'), normalMap: tex('leather_normal', { color: false, rep: [3, 2] }), normalScale: new THREE.Vector2(0.9, 0.9) }),
  },
  melon: { mat: () => new THREE.MeshMatcapMaterial({ map: ballTex('melon'), matcap: glossCap() }) },
  disco: {
    geo: r => new THREE.IcosahedronGeometry(r, 3),
    mat: () => new THREE.MeshMatcapMaterial({ map: ballTex('disco'), matcap: chromeCap(), flatShading: true }),
    glow: '#bfefff', glowA: 0.35,
  },
  eye: { mat: () => new THREE.MeshMatcapMaterial({ map: ballTex('eye'), matcap: glossCap() }) },
  gold: { mat: () => new THREE.MeshMatcapMaterial({ map: tex('gold_detail', { rep: [2, 1] }), matcap: goldCap() }), glow: '#ffd23d', glowA: 0.4 },
  planet: {
    mat: () => new THREE.MeshToonMaterial({ map: ballTex('planet') }),
    extra(m, r) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r * 1.45, r * 2.05, 48), new THREE.MeshBasicMaterial({ map: ringTex(), side: THREE.DoubleSide, transparent: true }));
      ring.rotation.x = Math.PI / 2 - 0.45;
      const air = new THREE.Mesh(new THREE.SphereGeometry(r * 1.14, 24, 16), new THREE.MeshBasicMaterial({ color: '#5fb4ff', transparent: true, opacity: 0.28, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.add(ring, air);
      return { ring };
    },
    tick(fx, dt) { fx.ring.rotation.z += dt * 0.6; },
  },
  magma: {
    mat: () => new THREE.MeshToonMaterial({ map: tex('lava_color', { rep: [2, 1] }), emissive: '#ff5a00', emissiveMap: tex('lava_glow', { rep: [2, 1] }), emissiveIntensity: 2.2 }),
    glow: '#ff6a00', glowA: 0.6,
    tick(fx, dt, m) { const t = m.material.map; t.offset.x += dt * 0.05; m.material.emissiveMap.offset.x = t.offset.x; m.material.emissiveIntensity = 1.9 + Math.sin(fx.t * 7) * 0.4; },
  },
  frost: {
    mat: () => new THREE.MeshMatcapMaterial({ map: tex('ice_color', { rep: [2, 1] }), matcap: iceCap(), color: '#e8fbff' }),
    glow: '#7ee7ff', glowA: 0.5,
  },
  plasma: {
    mat: () => new THREE.MeshMatcapMaterial({ matcap: plasmaCap() }),
    noOutline: true, glow: '#ff3df0', glowA: 0.55,
    extra(m, r) {
      const shell = (name, col, k) => new THREE.Mesh(new THREE.SphereGeometry(r * k, 24, 16), new THREE.MeshBasicMaterial({ map: tex(name, { color: false }), color: col, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      const a = shell('fx_twirl_02', '#ff3df0', 1.2), b = shell('fx_spark_05', '#00e0ff', 1.32);
      m.add(a, b);
      return { a, b };
    },
    tick(fx, dt) { fx.a.rotation.y += dt * 5; fx.a.rotation.z += dt * 2; fx.b.rotation.y -= dt * 3.5; fx.b.rotation.x += dt * 2.5; fx.glow.material.opacity = 0.5 + Math.sin(fx.t * 20) * 0.12; },
  },
};

let _ring = null;
function ringTex() {
  if (_ring) return _ring;
  const c = document.createElement('canvas'); c.width = 128; c.height = 8; const g = c.getContext('2d');
  ['#ffd84a', '#ff9f1c', '#fff3c4', '#ff5a1f', '#ffd84a', '#fff3c4'].forEach((col, i) => { g.fillStyle = col; g.fillRect(i * 22, 0, 22, 8); });
  _ring = new THREE.CanvasTexture(c); _ring.colorSpace = THREE.SRGBColorSpace;
  return _ring;
}

let _glow = null;
export function glowTex() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.55)'); r.addColorStop(0.7, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return (_glow = new THREE.CanvasTexture(c));
}
const OUTLINE_MAT = () => new THREE.MeshBasicMaterial({ color: 0x0e0b16, side: THREE.BackSide });
const BOMB_MAT = new THREE.MeshToonMaterial({ color: '#222222' });

// r = radius in metres. Returns a Mesh; per-ball state lives on mesh.fx (not userData, so clones stay cheap).
export function makeBall(kind, r) {
  const L = LOOK[kind] || LOOK.ball;
  const geo = L.geo ? L.geo(r) : new THREE.SphereGeometry(r, 24, 16);
  const m = new THREE.Mesh(geo, L.mat());
  const fx = { kind, r, t: 0, base: m.material };
  if (!L.noOutline) { fx.outline = new THREE.Mesh(geo, OUTLINE_MAT()); fx.outline.scale.setScalar(1.22); m.add(fx.outline); }
  if (L.glow) {
    fx.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: L.glow, transparent: true, opacity: L.glowA ?? 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    fx.glow.scale.setScalar(r * 3.6); m.add(fx.glow);
  }
  if (L.extra) Object.assign(fx, L.extra(m, r));
  fx.tick = (dt) => { fx.t += dt; L.tick?.(fx, dt, m); };
  m.fx = fx;
  return m;
}

// Bomb pitches borrow the ball: paint it black with a red outline, hide the glow/extras.
export function setBomb(m, on) {
  const fx = m.fx; if (!fx) return;
  m.material = on ? BOMB_MAT : fx.base;
  for (const c of m.children) if (c !== fx.outline) c.visible = !on;
  fx.outline?.material.color.set(on ? '#ff2d2d' : '#0e0b16');
}

// ---- sprite trails ----
const VS = `attribute float size; attribute float alpha; attribute float rot; uniform float scale;
varying vec3 vC; varying float vA; varying float vR;
void main(){ vC=color; vA=alpha; vR=rot; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=size*scale/-mv.z; gl_Position=projectionMatrix*mv; }`;
const FS = `uniform sampler2D map; varying vec3 vC; varying float vA; varying float vR;
void main(){ vec2 p=gl_PointCoord-.5; float c=cos(vR), s=sin(vR); p=vec2(c*p.x-s*p.y, s*p.x+c*p.y)*1.41+.5;
  if(p.x<0.||p.x>1.||p.y<0.||p.y>1.) discard; float a=texture2D(map,p).r*vA; if(a<.01) discard; gl_FragColor=vec4(vC,a); }`;

class SpriteFx {
  constructor(scene, name, additive, max = 240, owner = null) {
    this.max = max; this.i = 0; this.owner = owner;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max); this.rot = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.life0 = new Float32Array(max);
    this.s0 = new Float32Array(max); this.grow = new Float32Array(max); this.spin = new Float32Array(max);
    this.grav = new Float32Array(max); this.a0 = new Float32Array(max); this.tw = new Uint8Array(max);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    g.setAttribute('rot', new THREE.BufferAttribute(this.rot, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex('fx_' + name, { color: false }) }, scale: { value: 400 } },
      vertexShader: VS, fragmentShader: FS, vertexColors: true, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 2;
    scene.add(this.points);
  }
  emit(p, o) {
    const i = this.i = (this.i + 1) % this.max, c = _c.set(o.col || '#ffffff'), sp = o.spread || 0;
    this.pos[i * 3] = p.x + (Math.random() - .5) * (o.jit || 0); this.pos[i * 3 + 1] = p.y + (Math.random() - .5) * (o.jit || 0); this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = (Math.random() - .5) * sp; this.vel[i * 3 + 1] = (Math.random() - .5) * sp + (o.rise || 0); this.vel[i * 3 + 2] = (Math.random() - .5) * sp;
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    const B = this.owner?.boost;
    this.s0[i] = this.size[i] = o.size * (B ? B.size : 1) * (0.8 + Math.random() * 0.4);
    this.life[i] = this.life0[i] = o.life * (B ? B.life : 1) * (0.8 + Math.random() * 0.4);
    this.a0[i] = this.alpha[i] = o.alpha ?? 1; this.rot[i] = Math.random() * 6.28;
    this.grow[i] = o.grow ?? 1; this.spin[i] = (Math.random() - .5) * 2 * (o.spin || 0); this.grav[i] = o.grav || 0; this.tw[i] = o.twinkle ? 1 : 0;
  }
  update(dt, scale) {
    this.mat.uniforms.scale.value = scale;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { if (this.alpha[i]) { this.alpha[i] = 0; this.size[i] = 0; } continue; }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.life0[i]); // 1 → 0
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.s0[i] * (1 + (this.grow[i] - 1) * (1 - k));
      this.rot[i] += this.spin[i] * dt;
      this.alpha[i] = this.a0[i] * Math.min(1, k * 2.2) * (this.tw[i] ? 0.55 + 0.45 * Math.sin(this.life[i] * 40 + i) : 1);
    }
    for (const n of ['position', 'size', 'alpha', 'rot', 'color']) this.geo.attributes[n].needsUpdate = true;
  }
  clear() { this.life.fill(0); this.alpha.fill(0); this.size.fill(0); this.geo.attributes.alpha.needsUpdate = this.geo.attributes.size.needsUpdate = true; }
  dispose() { this.points.parent?.remove(this.points); this.geo.dispose(); this.mat.dispose(); }
}
const _c = new THREE.Color();
const R = a => a[(Math.random() * a.length) | 0];

// s = size scale (1 for the ride's 0.6 m ball). Each recipe emits a puff or two per frame.
const RECIPES = {
  ball: (T, p, s) => T.get('circle_05', true).emit(p, { col: '#ffffff', size: 1.0 * s, life: 0.22, alpha: 0.35, grow: 1.6 }),
  melon: (T, p, s) => {
    T.get('dirt_02', false).emit(p, { col: R(['#ff4d6d', '#ff2e55', '#ff8fa3']), size: 1.3 * s, life: 0.45, spread: 2.5 * s, grav: 6 * s, spin: 3 });
    if (Math.random() < 0.45) T.get('circle_05', false).emit(p, { col: '#151515', size: 0.45 * s, life: 0.6, spread: 4 * s, grav: 9 * s });
  },
  disco: (T, p, s) => T.get('star_06', true).emit(p, { col: R(['#ff3df0', '#00e0ff', '#ffe600', '#ffffff']), size: 1.4 * s, life: 0.75, spread: 3 * s, spin: 4, twinkle: true, jit: 0.6 * s }),
  eye: (T, p, s) => T.get('smoke_04', true).emit(p, { col: R(['#9b5cff', '#ff3b3b', '#6a2cff']), size: 1.7 * s, life: 0.5, grow: 1.9, spin: 2, alpha: 0.8 }),
  gold: (T, p, s) => {
    T.get('star_04', true).emit(p, { col: R(['#ffd23d', '#fff2a8', '#ffb300']), size: 1.5 * s, life: 0.45, spread: 4 * s, spin: 6, jit: 0.5 * s });
    if (Math.random() < 0.35) T.get('star_06', true).emit(p, { col: '#ffffff', size: 1.0 * s, life: 0.6, spread: 4 * s, twinkle: true });
  },
  planet: (T, p, s) => {
    T.get('star_04', true).emit(p, { col: R(['#ffffff', '#bfe3ff', '#ffe600']), size: 0.8 * s, life: 0.9, spread: 3 * s, twinkle: true, jit: 0.8 * s });
    T.get('circle_05', true).emit(p, { col: '#1f6bff', size: 1.6 * s, life: 0.3, alpha: 0.4, grow: 1.5 });
  },
  magma: (T, p, s) => {
    T.get(R(['flame_03', 'flame_05']), true).emit(p, { col: R(['#ff5a1f', '#ffb300', '#ff3d00']), size: 2.2 * s, life: 0.45, spread: 1.4 * s, spin: 2, grow: 0.6, rise: 3 * s });
    if (Math.random() < 0.35) T.get('smoke_04', false).emit(p, { col: '#2a1410', size: 1.9 * s, life: 0.9, grow: 2, rise: 2 * s, alpha: 0.55 });
  },
  frost: (T, p, s) => {
    T.get('twirl_02', true).emit(p, { col: R(['#7ee7ff', '#d8f6ff']), size: 1.7 * s, life: 0.5, spin: 5, grow: 1.4, alpha: 0.85 });
    if (Math.random() < 0.5) T.get('star_06', true).emit(p, { col: '#ffffff', size: 0.8 * s, life: 0.9, spread: 2.5 * s, grav: 2 * s, twinkle: true });
  },
  candy: (T, p, s) => T.get('star_04', true).emit(p, { col: R(['#ff2d4d', '#ffffff', '#ff2d4d']), size: 1.2 * s, life: 0.45, spread: 2.5 * s, spin: 5, twinkle: true }),
  neon: (T, p, s) => T.get('circle_05', true).emit(p, { col: R(['#00e0ff', '#7ef9ff']), size: 1.1 * s, life: 0.35, grow: 0.4, alpha: 0.9 }),
  plasma: (T, p, s) => {
    T.get('twirl_02', true).emit(p, { col: R(['#ff3df0', '#c03dff']), size: 1.9 * s, life: 0.4, spin: 8, grow: 1.5 });
    if (Math.random() < 0.55) T.get('spark_05', true).emit(p, { col: R(['#00e0ff', '#ffffff', '#ff3df0']), size: 1.8 * s, life: 0.18, jit: 1.2 * s });
    if (Math.random() < 0.3) T.get('magic_04', true).emit(p, { col: '#ffffff', size: 1.0 * s, life: 0.35, spread: 4 * s, spin: 6 });
  },
};

// other modules (crew auras) can add their own recipes
export const addRecipes = o => Object.assign(RECIPES, o);

// Upgraded ball/bat trails are drawn bigger, last longer, and fill in the gap since the last frame,
// so a fast ball leaves one solid streak instead of a dotted line. (Crew auras added later keep their own look.)
const BOOSTED = new Set(Object.keys(RECIPES).filter(k => k !== 'ball'));
export const TRAIL_BOOST = { size: 1.5, life: 1.7, step: 0.35, maxFill: 6 };
// locker previews: the item barely moves there, so a lighter boost keeps it from hiding inside its own trail
export const PREVIEW_BOOST = { size: 1.15, life: 1.2, step: 0.35, maxFill: 3 };

export class Trails {
  constructor(scene, boost = TRAIL_BOOST) { this.scene = scene; this.sys = {}; this.boost = null; this.cfg = boost; this.last = {}; }
  get(name, additive) { const k = name + (additive ? '+' : ''); return this.sys[k] || (this.sys[k] = new SpriteFx(this.scene, name, additive, 700, this)); }
  // key: one per emitter (ball vs bat tip), so gap filling never joins two different emitters
  emit(kind, p, s = 1, key = kind) {
    const f = RECIPES[kind] || RECIPES.ball;
    if (!BOOSTED.has(kind)) { f(this, p, s); return; }
    const C = this.boost = this.cfg;
    // fill in between last frame's spot and this one (skipped after a jump, e.g. a new pitch)
    const L = key == null ? null : this.last[key], d = L ? L.distanceTo(p) : 0, step = C.step * s * 2;
    if (L && d > step && d < 40 * s) {
      const n = Math.min(C.maxFill, Math.floor(d / step));
      for (let k = 1; k <= n; k++) f(this, _v.lerpVectors(L, p, k / (n + 1)), s);
    }
    f(this, p, s);
    this.boost = null;
    if (key != null) (this.last[key] ||= new THREE.Vector3()).copy(p);
  }
  // camera + drawing-buffer height turn sprite sizes into world units
  update(dt, camera, heightPx) {
    const scale = heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    for (const k in this.sys) this.sys[k].update(dt, scale);
  }
  clear() { for (const k in this.sys) this.sys[k].clear(); this.last = {}; }
  dispose() { for (const k in this.sys) this.sys[k].dispose(); this.sys = {}; this.last = {}; }
}
const _v = new THREE.Vector3();

// ---- locker preview: one small renderer, reused ----
let PV = null;
export function previewer() {
  if (PV) return PV;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(200, 200, false);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 50); cam.position.set(0, 0.25, 4.4); cam.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x554466, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-2, 3, 3); scene.add(sun);
  PV = { renderer, scene, cam, trails: new Trails(scene, PREVIEW_BOOST), ball: null, kind: null, raf: 0,
    // the canvas is shared by the ball, bat and crew previews; each sets its own size
    size(w, h) { const c = renderer.domElement; if (c.width !== Math.round(w * renderer.getPixelRatio()) || c.height !== Math.round(h * renderer.getPixelRatio())) renderer.setSize(w, h, false); } };
  return PV;
}
function setPreviewBall(kind) {
  const P = previewer();
  if (P.kind === kind) return P;
  if (P.ball) { P.scene.remove(P.ball); P.ball.geometry.dispose(); }
  P.ball = makeBall(kind, 0.6); P.kind = kind; P.scene.add(P.ball); P.trails.clear();
  return P;
}
const thumbs = {};
// Still image of a ball for the locker list (cached).
export async function ballThumb(kind) {
  if (thumbs[kind]) return thumbs[kind];
  await ballsReady();
  const P = setPreviewBall(kind); P.size(200, 200);
  P.trails.clear(); P.ball.position.set(0, 0, 0);
  if (kind === 'eye') P.ball.rotation.set(0.15, Math.PI + 0.35, 0); else P.ball.rotation.set(0.5, 0.6, 0);
  const cam = P.cam.position.clone(); P.cam.position.set(0, 0.2, 2.9); P.cam.lookAt(0, 0, 0);
  P.renderer.render(P.scene, P.cam);
  thumbs[kind] = P.renderer.domElement.toDataURL('image/png');
  P.cam.position.copy(cam); P.cam.lookAt(0, 0, 0);
  return thumbs[kind];
}
// Live spinning, looping ball with its trail, mounted into el until el leaves the page.
export function mountPreview(el, kind) {
  const P = setPreviewBall(kind); P.size(200, 200);
  el.appendChild(P.renderer.domElement);
  cancelAnimationFrame(P.raf);
  let last = performance.now(), t = 0;
  const loop = (now) => {
    if (!P.renderer.domElement.isConnected) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    const b = P.ball;
    b.position.set(Math.sin(t * 1.6) * 0.55, Math.sin(t * 3.2) * 0.22, Math.cos(t * 1.6) * 0.6 - 0.3);
    b.rotation.x -= dt * 6; b.rotation.y += dt * 1.5;
    b.fx.tick(dt);
    P.trails.emit(kind, b.position, 1);
    P.trails.update(dt, P.cam, P.renderer.domElement.height);
    P.renderer.render(P.scene, P.cam);
    P.raf = requestAnimationFrame(loop);
  };
  P.raf = requestAnimationFrame(loop);
}

// Start fetching every ball texture and trail sprite (call once at boot; resolves when all are in).
export function preloadBalls() {
  for (const k of Object.keys(LOOK)) makeBall(k, 0.1);
  for (const n of ['circle_05', 'dirt_02', 'star_06', 'star_04', 'smoke_04', 'spark_05', 'flame_03', 'flame_05', 'twirl_02', 'magic_04']) tex('fx_' + n, { color: false });
  return ballsReady();
}
export const _preview = () => PV; // dev/test hook
