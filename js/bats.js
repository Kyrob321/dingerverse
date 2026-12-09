// Locker-room bats: a lathe-turned bat with its own material per bat (ambientCG wood, drawn shine maps),
// a glowing swing ribbon and a sprite trail off the barrel. Reuses the ball module's textures, trails and preview renderer.
import * as THREE from 'three';
import { tex, glossCap, chromeCap, goldCap, iceCap, glowTex, Trails, PREVIEW_BOOST, previewer, ballsReady } from './balls.js?v=20261209105635';

// radius, height (metres) from knob to end cap
const PROFILE = [[0, 0], [0.037, 0], [0.039, 0.018], [0.024, 0.034], [0.021, 0.12], [0.021, 0.3], [0.025, 0.43], [0.033, 0.55], [0.041, 0.66], [0.046, 0.78], [0.047, 0.88], [0.044, 0.925], [0.03, 0.948], [0, 0.952]];
const lathe = (pts, seg = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
let _geo = null, _grip = null, _barrel = null;
const batGeo = () => _geo || (_geo = lathe(PROFILE));
const gripGeo = () => _grip || (_grip = lathe([[0.0225, 0.04], [0.0245, 0.045], [0.0245, 0.32], [0.026, 0.33], [0.0225, 0.335]], 24));
const barrelGeo = () => _barrel || (_barrel = lathe(PROFILE.filter(([, y]) => y >= 0.43).map(([r, y]) => [r, y]), 24));
for (const g of [batGeo, gripGeo, barrelGeo]) g(); // built once, shared by every bat
[_geo, _grip, _barrel].forEach(g => g.userData = { shared: true });

const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
let _tape = null, _candy = null;
// grip tape: dark wrap with diagonal seams
const tapeTex = col => (_tape ||= {})[col] || (_tape[col] = canvasTex(64, 128, (g, w, h) => {
  g.fillStyle = col; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 3;
  for (let y = -w; y < h + w; y += 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + w * 0.5); g.stroke(); }
}));
// candy cane: diagonal red/white stripes with a thin green pinstripe
const candyTex = () => _candy || (_candy = canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = '#fffaf4'; g.fillRect(0, 0, w, h);
  for (let y = -w * 2; y < h + w; y += 64) {
    g.fillStyle = '#e8132f'; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + w); g.lineTo(w, y + w + 26); g.lineTo(0, y + 26); g.fill();
    g.fillStyle = '#25a244'; g.beginPath(); g.moveTo(0, y + 36); g.lineTo(w, y + w + 36); g.lineTo(w, y + w + 42); g.lineTo(0, y + 42); g.fill();
  }
}));

const add = (o, ...k) => { o.add(...k); return k[0]; };
const OUT = () => new THREE.MeshBasicMaterial({ color: 0x0e0b16, side: THREE.BackSide });
const halo = (col, k = 1.7, a = 0.32) => { const m = new THREE.Mesh(barrelGeo(), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false })); m.scale.set(k, 1.02, k); m.position.y = -0.005; return m; };

const LOOK = {
  ash: { mat: () => new THREE.MeshToonMaterial({ map: tex('wood_ash', { rep: [1, 1] }) }), grip: '#1b1b22', ribbon: '#ffffff', ribbonA: 0.3 },
  candy: { mat: () => new THREE.MeshMatcapMaterial({ map: candyTex(), matcap: glossCap() }), grip: '#25a244', ribbon: '#ff2d4d', trail: 'candy' },
  gold: { mat: () => new THREE.MeshMatcapMaterial({ map: tex('gold_detail', { rep: [1, 2] }), matcap: goldCap() }), grip: '#2a1a08', ribbon: '#ffd23d', trail: 'gold', glow: '#ffe600' },
  maple: {
    mat: () => new THREE.MeshMatcapMaterial({ map: tex('wood_maple', { rep: [1, 1] }), matcap: glossCap() }), grip: '#0b0b0f', ribbon: '#ffd23d', ribbonA: 0.45, trail: 'gold',
    extra(g) { // two gold bands below the barrel
      for (const y of [0.5, 0.53]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.031, 0.012, 24), new THREE.MeshMatcapMaterial({ matcap: goldCap() })); b.position.y = y; b.scale.setScalar(y === 0.5 ? 0.98 : 1.04); g.add(b); }
    },
  },
  neon: {
    mat: () => new THREE.MeshBasicMaterial({ color: '#d8fdff' }), grip: '#14141c', ribbon: '#00e0ff', ribbonA: 0.8, trail: 'neon', glow: '#00e0ff',
    extra(g, fx) { fx.halo = add(g, halo('#00e0ff', 1.9, 0.38)); },
    tick(fx) { fx.halo.material.opacity = 0.32 + Math.sin(fx.t * 9) * 0.08; },
  },
  lava: {
    mat: () => new THREE.MeshToonMaterial({ map: tex('lava_color', { rep: [1, 2] }), emissive: '#ff5a00', emissiveMap: tex('lava_glow', { rep: [1, 2] }), emissiveIntensity: 2.2 }),
    grip: '#1a0a05', ribbon: '#ff5a1f', ribbonA: 0.75, trail: 'magma', glow: '#ff7a00',
    extra(g, fx) { fx.halo = add(g, halo('#ff5a00', 1.6, 0.22)); },
    tick(fx, dt) { const m = fx.body.material; m.map.offset.y -= dt * 0.08; m.emissiveMap.offset.y = m.map.offset.y; m.emissiveIntensity = 1.9 + Math.sin(fx.t * 7) * 0.4; },
  },
  ice: {
    mat: () => new THREE.MeshMatcapMaterial({ map: tex('ice_color', { rep: [1, 2] }), matcap: iceCap(), color: '#e8fbff', transparent: true, opacity: 0.94 }),
    grip: '#0c2a3a', ribbon: '#7ee7ff', ribbonA: 0.7, trail: 'frost', glow: '#7ee7ff',
    extra(g, fx) { fx.halo = add(g, halo('#bff4ff', 1.5, 0.2)); },
  },
  saber: {
    mat: () => new THREE.MeshMatcapMaterial({ matcap: chromeCap() }), grip: '#16161e', ribbon: '#ff3df0', ribbonA: 0.9, trail: 'plasma', glow: '#ff3df0',
    extra(g, fx) {
      fx.body.visible = false; // hilt + blade instead of a wooden barrel
      const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.46, 20), new THREE.MeshMatcapMaterial({ matcap: chromeCap() })); hilt.position.y = 0.2; g.add(hilt);
      const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 20), new THREE.MeshMatcapMaterial({ matcap: chromeCap(), color: '#ff9cf0' })); guard.position.y = 0.44; g.add(guard);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.56, 16), new THREE.MeshBasicMaterial({ color: '#ffffff' })); core.position.y = 0.73; g.add(core);
      fx.blade = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.6, 16), new THREE.MeshBasicMaterial({ color: '#ff3df0', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
      fx.blade.position.y = 0.73; g.add(fx.blade);
      fx.zap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.62, 16, 1, true), new THREE.MeshBasicMaterial({ map: tex('fx_spark_05', { color: false }), color: '#00e0ff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      fx.zap.position.y = 0.73; g.add(fx.zap);
    },
    tick(fx, dt) { fx.zap.rotation.y += dt * 9; fx.blade.material.opacity = 0.5 + Math.sin(fx.t * 25) * 0.1; },
  },
};

// Returns a Group standing on its knob (y = 0) with the end cap at ~0.95 m. bat.fx: tip/mid markers, trail kind, ribbon colour.
export function makeBat(kind) {
  const L = LOOK[kind] || LOOK.ash;
  const g = new THREE.Group();
  const fx = { kind, t: 0, trail: L.trail, ribbon: L.ribbon, ribbonA: L.ribbonA ?? 0.6 };
  fx.body = add(g, new THREE.Mesh(batGeo(), L.mat()));
  const out = new THREE.Mesh(batGeo(), OUT()); out.scale.set(1.3, 1.012, 1.3); out.position.y = -0.006; g.add(out);
  if (kind !== 'saber') { const grip = new THREE.Mesh(gripGeo(), new THREE.MeshToonMaterial({ map: tapeTex(L.grip) })); g.add(grip); }
  if (L.glow) { fx.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: L.glow, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); fx.glow.scale.set(0.35, 0.35, 1); fx.glow.position.y = 0.8; g.add(fx.glow); }
  L.extra?.(g, fx);
  if (kind === 'saber') out.visible = false;
  fx.tip = new THREE.Object3D(); fx.tip.position.y = 0.93; g.add(fx.tip);
  fx.mid = new THREE.Object3D(); fx.mid.position.y = 0.5; g.add(fx.mid);
  fx.tick = dt => { fx.t += dt; L.tick?.(fx, dt); };
  g.fx = fx;
  return g;
}

// Fading ribbon swept by the barrel during a swing (additive, one colour per bat).
const RVS = `attribute float a; varying float vA; void main(){ vA=a; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const RFS = `uniform vec3 col; varying float vA; void main(){ gl_FragColor=vec4(col, vA); }`;
export class SwingRibbon {
  constructor(scene, color = '#ffffff', alpha = 0.6, n = 26) {
    // brighter and longer-lived than it started: the swing should leave a bold arc
    this.n = Math.max(n, 26); this.alpha = Math.min(1, alpha * 1.4); this.life = 0.34; this.samples = [];
    this.pos = new Float32Array(n * 2 * 3); this.a = new Float32Array(n * 2);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('a', new THREE.BufferAttribute(this.a, 1));
    const idx = []; for (let i = 0; i < n - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    g.setIndex(idx); g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({ uniforms: { col: { value: new THREE.Color(color) } }, vertexShader: RVS, fragmentShader: RFS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    scene.add(this.mesh);
  }
  push(a, b) { this.samples.unshift({ a: a.clone(), b: b.clone(), age: 0 }); if (this.samples.length > this.n) this.samples.length = this.n; }
  update(dt) {
    for (const s of this.samples) s.age += dt;
    while (this.samples.length && this.samples[this.samples.length - 1].age > this.life) this.samples.pop();
    const S = this.samples;
    S.forEach((s, i) => {
      s.a.toArray(this.pos, i * 6); s.b.toArray(this.pos, i * 6 + 3);
      const k = Math.max(0, 1 - s.age / this.life) * this.alpha;
      this.a[i * 2] = k * 0.3; this.a[i * 2 + 1] = k;
    });
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.a.needsUpdate = true;
    this.geo.setDrawRange(0, S.length > 1 ? (S.length - 1) * 6 : 0);
  }
  clear() { this.samples.length = 0; this.geo.setDrawRange(0, 0); }
  dispose() { this.mesh.parent?.remove(this.mesh); this.geo.dispose(); this.mat.dispose(); }
}

// ---- locker previews (share the ball preview's renderer) ----
let BV = null;
function batStage() {
  if (BV) return BV;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 50); cam.position.set(0, 0, 4.4); cam.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x554466, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-2, 3, 3); scene.add(sun);
  const pivot = new THREE.Group(); scene.add(pivot);
  BV = { scene, cam, pivot, trails: new Trails(scene, PREVIEW_BOOST), ribbon: null, bat: null, kind: null };
  return BV;
}
function setBat(kind) {
  const B = batStage();
  if (B.kind === kind) return B;
  if (B.bat) B.pivot.remove(B.bat);
  B.bat = makeBat(kind); B.bat.scale.set(3.2, 2.3, 3.2); B.pivot.add(B.bat); B.kind = kind;
  B.ribbon?.dispose(); B.ribbon = new SwingRibbon(B.scene, B.bat.fx.ribbon, Math.max(0.5, B.bat.fx.ribbonA), 18);
  B.trails.clear();
  return B;
}
const thumbs = {};
export async function batThumb(kind) {
  if (thumbs[kind]) return thumbs[kind];
  await ballsReady();
  const B = setBat(kind), P = previewer(); P.size(200, 200);
  B.ribbon.clear(); B.trails.clear();
  B.pivot.position.set(-0.74, -0.79, 0); B.pivot.rotation.set(0, 0, -0.75); B.bat.rotation.set(0, 0.6, 0);
  B.bat.fx.tick(0.016);
  B.cam.position.set(0, 0, 3.35); B.cam.lookAt(0, 0, 0);
  P.renderer.render(B.scene, B.cam);
  return (thumbs[kind] = P.renderer.domElement.toDataURL('image/png'));
}
// Live preview: the bat swings back and forth through the frame, leaving its ribbon and trail.
export function mountBatPreview(el, kind) {
  const B = setBat(kind), P = previewer(); P.size(200, 200);
  el.appendChild(P.renderer.domElement);
  cancelAnimationFrame(P.raf);
  let last = performance.now(), t = 0;
  const tip = new THREE.Vector3(), mid = new THREE.Vector3();
  const loop = now => {
    if (!P.renderer.domElement.isConnected) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    B.cam.position.set(0, 0, 3.7); B.cam.lookAt(0, 0, 0);
    B.pivot.position.set(0, -1.15, 0);
    B.pivot.rotation.set(0, 0, Math.sin(t * 2.4) * 1.15);
    B.bat.rotation.set(0, t * 1.2, 0);
    B.bat.fx.tick(dt);
    B.scene.updateMatrixWorld(true);
    B.bat.fx.tip.getWorldPosition(tip); B.bat.fx.mid.getWorldPosition(mid);
    B.ribbon.push(mid, tip); B.ribbon.update(dt);
    if (B.bat.fx.trail) B.trails.emit(B.bat.fx.trail, tip, 0.5);
    B.trails.update(dt, B.cam, P.renderer.domElement.height);
    P.renderer.render(B.scene, B.cam);
    P.raf = requestAnimationFrame(loop);
  };
  P.raf = requestAnimationFrame(loop);
}
export function preloadBats() { for (const k of Object.keys(LOOK)) makeBat(k); }
