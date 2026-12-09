// RIDE THE HOMER: after a homer clears the fence, you steer the ball through the planet.
import * as THREE from 'three';
import { makeBall, Trails } from './balls.js?v=20261209115252';
import { part, toon, outline, skyTex, starField, windowTex, labelTex, shade, grassTex, lavaTex } from './toon.js?v=20261209115252';
import { mulberry, FT } from './stadium.js?v=20261209115252';
import { sfx, crowdLevel } from './audio.js?v=20261209115252';
import { CALLS } from './data.js?v=20261209115252';
import { Particles, vibrate } from './fx.js?v=20261209115252';
import * as A from './assets.js?v=20261209115252';
import { Snow } from './snow.js?v=20261209115252';

const CHUNK = 70;
const AHEAD = 7;
const pick = a => a[Math.floor(Math.random() * a.length)];
let lavaCache = null; // the Voronoi lava texture is slow to draw: build once
const LAVA = () => { if (!lavaCache) { lavaCache = lavaTex(); lavaCache.repeat.set(40, 40); } return lavaCache; };
const BILLBOARDS = ['EAT AT JOE’S', 'DINGER COLA', 'MOONSHOT INC', 'BIG BAT ENERGY', 'HOT DOGS 2$', 'TOUCH EM ALL', 'BOOM TOWN', 'NO PEPPER', 'CHEESE PIZZA', 'GO BIG'];

// Where and how fast the ride begins for a homer that crossed the fence with this launch. The batting view
// flies the ball into exactly this state, so the hand-off from the stadium to the ride has no jump.
// Every homer leaves the park high: over the stands and the scoreboard (top ≈ 45 m), never into the crowd.
export const HOMER_MIN_Y = 55;
// ground obstacles grow by this share of the lift: the taller ones reach the ball's path, the rest stay below it
export const SOLID_LIFT = 0.6;
export const TURBO_UNLOCK = 0.25; // share of the meter it must refill to after running dry
export function rideStartState(launch, crewId) {
  const speedMul = crewId === 'gator' ? 1.15 : 1;
  const y = Math.min(70, Math.max(HOMER_MIN_Y, launch.y + 4));
  return { y, v: Math.max(32, launch.vh * 1.35) * speedMul, vy: y >= 70 ? 0 : Math.max(3.5, launch.vy * 0.6) };
}
// Shape-true hitboxes for library models. A top-down height grid, measured once per model by casting rays straight
// down through its real geometry (outline shells excluded), in the model's own unit-scale space. The ball only
// BONKs where the rock or building actually is: not in the gaps of a rock cluster or the air beside a tapered spire.
const HGRID = 20, hmCache = new Map(), _ray = new THREE.Raycaster(), _down = new THREE.Vector3(0, -1, 0), _ro = new THREE.Vector3();
export function heightGrid(lib, key) {
  const id = lib + '/' + key; if (hmCache.has(id)) return hmCache.get(id);
  const o = A.get(lib, key, { scale: 1, outline: 0 }); o.updateMatrixWorld(true);
  const meshes = []; o.traverse(m => { if (m.isMesh) meshes.push(m); });
  const box = new THREE.Box3(); meshes.forEach(m => box.expandByObject(m));
  const g = { x0: box.min.x, z0: box.min.z, dx: (box.max.x - box.min.x) / HGRID, dz: (box.max.z - box.min.z) / HGRID, top: box.max.y, h: new Float32Array(HGRID * HGRID) };
  for (let i = 0; i < HGRID; i++) for (let j = 0; j < HGRID; j++) {
    _ro.set(g.x0 + (i + 0.5) * g.dx, box.max.y + 1, g.z0 + (j + 0.5) * g.dz);
    _ray.set(_ro, _down);
    const hit = _ray.intersectObjects(meshes, false)[0];
    g.h[i * HGRID + j] = hit ? hit.point.y : -1e9;
  }
  hmCache.set(id, g); return g;
}
// does a ball (world centre p, radius br) touch a model placed at (x, 0, z) with uniform scale s? It must overlap the
// surface by a little (fair to the player): about 40% of its radius.
function gridHit(g, x, z, s, p, br) {
  const u = (p.x - x) / s, w = (p.z - z) / s, y = p.y / s, r = br / s;
  if (y - r > g.top) return false;
  const reach = r * 0.6, sink = y - r * 0.6;
  const i0 = Math.max(0, Math.floor((u - reach - g.x0) / g.dx)), i1 = Math.min(HGRID - 1, Math.floor((u + reach - g.x0) / g.dx));
  const j0 = Math.max(0, Math.floor((w - reach - g.z0) / g.dz)), j1 = Math.min(HGRID - 1, Math.floor((w + reach - g.z0) / g.dz));
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (g.h[i * HGRID + j] > sink) return true;
  return false;
}
export const rideFov = aspect => aspect < 1 ? 78 : 64;
// ride camera offset behind the ball (in the ball's frame: x right, y up, z back)
export const rideCamOffset = (v, vx = 0, vy = 0) => new THREE.Vector3(-vx * 0.08, 2.6 + Math.max(0, -vy) * 0.05, 9 + v * 0.05);

export class Ride {
  constructor(game) { this.g = game; }

  // launch: { vh, vy, y, spray, fenceFt } ; cfg: { planet, crew, ball, mods(), onDone(res) }
  start(launch, cfg) {
    this.cfg = cfg;
    const planet = cfg.planet, m = cfg.mods();
    this.m = m;
    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.Fog(new THREE.Color(planet.fog), 120, 520);
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), new THREE.MeshBasicMaterial({ map: skyTex(planet.sky[0], planet.sky[1]), side: THREE.BackSide, fog: false, depthWrite: false })));
    if (['moon', 'void', 'lava'].includes(planet.id)) scene.add(starField(800));
    scene.add(new THREE.HemisphereLight(0xffffff, new THREE.Color(planet.ground).multiplyScalar(0.5), 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(-50, 100, 40); scene.add(sun);
    // ground: big scrolling plane
    const gtex = planet.world === 'city' ? grassTex('#3b3f4a', '#353943') : grassTex(planet.ground, shade(planet.ground, -0.07));
    gtex.repeat.set(60, 60);
    const groundCol = planet.world === 'lava' ? '#ff4d00' : '#ffffff';
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), planet.world === 'lava' ? new THREE.MeshBasicMaterial({ map: LAVA() }) : new THREE.MeshToonMaterial({ color: groundCol, map: gtex }));
    this.ground.rotation.x = -Math.PI / 2; scene.add(this.ground);
    this.particles = new Particles(scene);
    // ball
    this.ball = makeBall(cfg.ball.kind, 0.6);
    scene.add(this.ball);
    this.trails = new Trails(scene);
    this.snow = planet.world === 'city' ? new Snow(scene, { count: 2600, box: [110, 70, 220], size: 0.45, fall: 4, maxPx: 14 }) : null;
    this.fire = m.nuclear;
    // state (forward = −Z)
    const st = rideStartState(launch, cfg.crew.id);
    this.pos = new THREE.Vector3(0, st.y, 0);
    this.v = st.v;
    this.vy = st.vy;
    this.vx = 0;
    this.baseFt = launch.fenceFt;
    this.bounces = 0; this.dist = 0; this.smashes = 0; this.rings = 0; this.coins = 0; this.usedTurbo = false; this.bonusFt = 0;
    const turboStat = cfg.crew.stats.turbo;
    this.turboMax = (1.4 + turboStat * 0.3) * (m.jet ? 1.6 : 1);
    this.turbo = this.turboMax;
    this.turboRefill = cfg.crew.id === 'chrome' ? 0.5 : 0.25;
    this.turboActive = false; this.turboLock = false; // run it dry and it locks until the meter refills to TURBO_UNLOCK
    this.steer = new THREE.Vector2(); this.keys = {};
    this.turboOn = false;
    this.grav = 9.8 * planet.gravity * (m.moonshoes ? 0.75 : 1) * 0.55;
    this.glide = this.glidePath(); // before any chunk exists: floating things are placed around this path
    this.objs = []; this.chunks = new Map(); this.rnd = mulberry((Math.random() * 1e9) | 0);
    this.state = 'fly'; this.t = 0; this.endTimer = 0;
    this.wind = 0;
    // camera
    const cam = this.g.camera;
    // pick up the camera where the homer flight left it (offset given in the ball's frame), else the usual spot
    const off = launch.camOff ? new THREE.Vector3(...launch.camOff) : rideCamOffset(this.v);
    cam.fov = launch.camFov || rideFov(cam.aspect); cam.updateProjectionMatrix();
    this.camPos = this.pos.clone().add(off);
    cam.position.copy(this.camPos); cam.lookAt(this.pos.x, this.pos.y + 0.8, this.pos.z - 12); // place it now: the plate camera was just reset
    this.ensureChunks();
    this.g.hud.rideHud(true, this);
    crowdLevel(0.02);
    sfx.whoosh(1);
    if (launch.vh > 44) { this.g.hud.callout(pick(CALLS.big), 'hr'); }
  }

  end() {
    this.state = 'off';
    this.g.hud.rideHud(false);
    this.trails?.dispose(); this.trails = null;
    this.snow?.dispose(); this.snow = null;
    this.scene?.traverse(o => { if (o.geometry && !o.userData.shared) o.geometry.dispose?.(); });
    this.scene = null;
  }

  // ---------- input ----------
  onDown(x, y) { this.joy = { x, y }; }
  onMove(x, y) {
    if (!this.joy) this.joy = { x, y }; // finger already down when the ride started
    const R = 70;
    this.steer.set(THREE.MathUtils.clamp((x - this.joy.x) / R, -1, 1), THREE.MathUtils.clamp(-(y - this.joy.y) / R, -1, 1));
    this.g.hud.joy(this.joy, this.steer);
  }
  onUp() { this.joy = null; this.steer.set(0, 0); this.g.hud.joy(null); }
  setTurbo(on) { this.turboOn = on; if (on && !this.turboLock && this.turbo > 0.1) sfx.turbo(); }
  key(k, down) {
    this.keys[k] = down;
    if (k === ' ' || k === 'Shift') this.setTurbo(down);
    const K = this.keys;
    this.steer.set((K.ArrowRight || K.d ? 1 : 0) - (K.ArrowLeft || K.a ? 1 : 0), (K.ArrowUp || K.w ? 1 : 0) - (K.ArrowDown || K.s ? 1 : 0));
  }

  // Hands-off flight (no steering, no turbo, same physics as update): where the ball naturally goes.
  glidePath() {
    const pts = [], dt = 1 / 30; let y = this.pos.y, vy = this.vy, v = this.v, d = 0, t = 0;
    while (t < 30 && y > 0.6 && v > 9) {
      vy = THREE.MathUtils.clamp(vy - this.grav * dt, -26, 20);
      if (vy > 0) v -= vy * 0.28 * dt; else v -= vy * 0.16 * dt;
      v = Math.min(95, v - (1.0 + v * v * 0.0011 + Math.max(0, t - 16) * v * 0.07) * dt);
      y += vy * dt; if (y > 70) { y = 70; vy = Math.min(0, vy); }
      d += v * dt; t += dt; pts.push([d, y]);
    }
    return pts;
  }
  // How far to raise a floating thing at world z. Its usual height band (centred ~16 m, from when rides started
  // lower) is lifted to sit around the ball's natural path; once the ball glides down below that it is unchanged.
  lift(z) {
    const P = this.glide, d = -z;
    if (!P?.length || d >= P[P.length - 1][0]) return 0;
    let lo = 0, hi = P.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m][0] < d) lo = m; else hi = m; }
    return Math.max(0, P[hi][1] - 16);
  }
  // a floating spot: x across ±xw/2, height lo..lo+span (lifted to the ball's path), anywhere in the chunk
  spot(xw, lo, span, z0) {
    const R = this.rnd, x = (R() - 0.5) * xw, z = z0 - R() * CHUNK;
    return new THREE.Vector3(x, lo + R() * span + this.lift(z), z);
  }

  // ---------- world generation ----------
  ensureChunks() {
    const ci = Math.floor(-this.pos.z / CHUNK);
    for (let i = ci - 1; i <= ci + AHEAD; i++) if (i >= 0 && !this.chunks.has(i)) this.chunks.set(i, this.genChunk(i));
    for (const [i, grp] of this.chunks) if (i < ci - 1) {
      this.scene.remove(grp); this.chunks.delete(i);
      this.objs = this.objs.filter(o => o.chunk !== i);
    }
  }

  add(grp, mesh, kind, r, chunk, extra = {}) {
    grp.add(mesh);
    const o = { mesh, kind, r, chunk, alive: true, ...extra };
    this.objs.push(o); return o;
  }

  genChunk(i) {
    const grp = new THREE.Group(); this.scene.add(grp);
    const R = this.rnd, w = this.cfg.planet.world, m = this.m;
    const z0 = -i * CHUNK;
    const junk = m.junk || 1, ringMul = m.rings || 1;
    if (i === 0) { this.genStadiumBack(grp); }
    const band = (n) => (R() - 0.5) * n;
    // rings
    const nr = (i > 0 && R() < 0.75 * ringMul) ? 1 + (ringMul > 1 ? 1 : 0) : 0;
    for (let k = 0; k < nr; k++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.45, 8, 24), new THREE.MeshToonMaterial({ color: '#ffe600', emissive: '#ff9a00', emissiveIntensity: 0.6 }));
      outline(ring, 0.12);
      ring.position.copy(this.spot(24, 6, 22, z0));
      this.add(grp, ring, 'ring', 3.6, i);
    }
    // coins: an arc
    if (i > 0 && R() < 0.8) {
      const cx = band(26), cz = z0 - R() * CHUNK * 0.5, cy = 5 + R() * 20 + this.lift(cz);
      const geo = new THREE.CylinderGeometry(0.8, 0.8, 0.2, 14); geo.rotateX(Math.PI / 2);
      for (let k = 0; k < 6; k++) {
        const c = new THREE.Mesh(geo, toon('#ffd23d', { emissive: '#ff9a00', ei: 0.35 }));
        c.position.set(cx + Math.sin(k * 0.6) * 4, cy + Math.cos(k * 0.5) * 2, cz - k * 3.2);
        this.add(grp, c, 'coin', 1.2, i);
      }
    }
    if (w === 'city') this.genCity(grp, i, z0, junk);
    else if (w === 'moon') this.genMoon(grp, i, z0, junk);
    else if (w === 'lava') this.genLava(grp, i, z0, junk);
    else if (w === 'ice') this.genIce(grp, i, z0, junk);
    else this.genVoid(grp, i, z0, junk);
    return grp;
  }

  genStadiumBack(grp) {
    // outfield stands + crowd silhouettes right behind the start point, for the "leaving the park" moment
    const p = this.cfg.planet;
    for (let t = 0; t < 4; t++) {
      const st = part(new THREE.BoxGeometry(140, 2 + t * 3, 4), shade(p.stand, -0.05 * t), 0);
      st.position.set(0, (2 + t * 3) / 2, -6 - t * 4); grp.add(st);
    }
  }

  smashable(grp, mesh, r, i, pts, col) { return this.add(grp, mesh, 'smash', r, i, { pts, col }); }
  solid(grp, mesh, box, i) { return this.add(grp, mesh, 'solid', 0, i, { box }); }

  // library model as a solid: a box around its real footprint for the quick check, then its height grid decides
  modelSolid(grp, i, lib, key, opts, x, z) {
    const o = A.get(lib, key, opts);
    const g = heightGrid(lib, key), s = o.userData.size[1] / A.size(lib, key)[1];
    o.position.set(x, 0, z); grp.add(o);
    const box = new THREE.Box3(new THREE.Vector3(x + g.x0 * s, 0, z + g.z0 * s), new THREE.Vector3(x + (g.x0 + g.dx * HGRID) * s, g.top * s, z + (g.z0 + g.dz * HGRID) * s));
    const obj = this.solid(grp, o, box, i);
    obj.hit = (p, br) => gridHit(g, x, z, s, p, br);
    return obj;
  }
  modelSmash(grp, i, lib, key, opts, pos, pts, col, r) {
    const o = A.get(lib, key, opts);
    const [w, h] = o.userData.size;
    const holder = new THREE.Group(); o.position.y = -h / 2; holder.add(o);
    holder.position.copy(pos);
    return this.smashable(grp, holder, r || Math.max(w, h) * 0.55, i, pts, col);
  }

  genJunk(grp, i, z0, n) {
    const R = this.rnd;
    const keys = ['hot-dog', 'burger-cheese-double', 'pizza', 'soda-can', 'fries', 'corn-dog', 'taco', 'donut-chocolate', 'banana', 'cake-birthday', 'soda'];
    for (let k = 0; k < n; k++) {
      const key = keys[Math.floor(R() * keys.length)];
      const o = this.modelSmash(grp, i, 'junk', key, { width: 4 + R() * 3 }, this.spot(36, 6, 24, z0), 90, '#ffd23d', 3.2);
      o.spin = 1 + R() * 2;
    }
  }

  genCity(grp, i, z0, junk) {
    const R = this.rnd;
    if (i < 1) return;
    const sky = ['skyA', 'skyB', 'skyC', 'skyD', 'skyE'], mid = ['bldA', 'bldB', 'bldC', 'bldD', 'bldF', 'bldH', 'bldJ', 'bldL', 'bldN'];
    const tints = ['#ffb48f', '#ffe680', '#9cc4ff', '#ffffff', '#a6f0c6', '#ff9fbf'];
    for (let k = 0; k < 5; k++) {
      const side = k < 2 ? -1 : k < 4 ? 1 : 0;
      if (side === 0 && R() > 0.5) continue;
      const x = side === 0 ? (R() - 0.5) * 26 : side * (26 + R() * 22);
      const z = z0 - R() * CHUNK;
      const tall = side !== 0 && R() < 0.6;
      const o = this.modelSolid(grp, i, 'city', tall ? sky[Math.floor(R() * 5)] : mid[Math.floor(R() * 9)], { height: tall ? 45 + R() * 45 : 16 + R() * 18 + this.lift(z) * SOLID_LIFT, tint: tints[(k + i) % tints.length] }, x, z);
      // glass panes on the face toward the lane
      if (side !== 0) {
        const [w, h] = o.mesh.userData.size;
        for (let q = 0; q < 2 + junk; q++) {
          const pane = new THREE.Mesh(new THREE.BoxGeometry(0.3, 5, 6), new THREE.MeshToonMaterial({ color: '#7ee7ff', transparent: true, opacity: 0.75, emissive: '#3fd0ff', emissiveIntensity: 0.3 }));
          outline(pane, 0.1);
          pane.position.set(x - side * (w / 2 + 0.8), Math.min(h - 3, 6 + R() * Math.min(h - 8, 30) + this.lift(z)), z + (R() - 0.5) * w);
          this.smashable(grp, pane, 3.2, i, 60, '#7ee7ff');
        }
      }
    }
    if (R() < 0.45) {
      const z = z0 - R() * CHUNK, y = 10 + R() * 20 + this.lift(z);
      for (let s = -3; s <= 3; s++) {
        const pane = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4, 0.4), new THREE.MeshToonMaterial({ color: '#7ee7ff', transparent: true, opacity: 0.7, emissive: '#3fd0ff', emissiveIntensity: 0.3 }));
        outline(pane, 0.1); pane.position.set(s * 6, y, z);
        this.smashable(grp, pane, 3, i, 50, '#7ee7ff');
      }
    }
    if (R() < 0.6 * junk) {
      const tex = labelTex(pick(BILLBOARDS), pick(['#ffe600', '#ff5a1f', '#1f6bff', '#25c26e']), '#0e0b16');
      const bb = new THREE.Mesh(new THREE.BoxGeometry(12, 6, 0.5), [toon('#222'), toon('#222'), toon('#222'), toon('#222'), new THREE.MeshBasicMaterial({ map: tex }), toon('#222')]);
      outline(bb, 0.15);
      bb.position.copy(this.spot(34, 8, 22, z0));
      this.smashable(grp, bb, 5, i, 120, '#ffe600');
    }
    if (R() < 0.2) {
      const bl = part(new THREE.SphereGeometry(5, 18, 12), '#ff5a1f', 0.3);
      bl.scale.set(1, 1, 2.6);
      bl.position.copy(this.spot(40, 34, 10, z0));
      this.smashable(grp, bl, 7, i, 300, '#ff5a1f').pop = true;
    }
    if (R() < 0.35 * junk) this.genJunk(grp, i, z0, Math.round(1 + R() * 2 * junk));
  }

  genMoon(grp, i, z0, junk) {
    const R = this.rnd;
    if (i < 1) return;
    for (let k = 0; k < 3; k++) {
      const c = A.get('moon', R() < 0.5 ? 'craterLarge' : 'crater', { width: 14 + R() * 30, outline: 0.3, tint: '#b9c2ff' });
      c.position.set((R() - 0.5) * 120, -1, z0 - R() * CHUNK); c.rotation.y = R() * 6; grp.add(c);
    }
    for (let k = 0; k < Math.round(1 + junk * R() * 2); k++) {
      const o = this.modelSmash(grp, i, 'moon', R() < 0.5 ? 'satelliteDish' : 'satelliteDishLarge', { height: 5 }, this.spot(40, 6, 30, z0), 90, '#e8ecf5', 3.8);
      o.spin = 1;
    }
    if (R() < 0.45 * junk) {
      const craft = ['spaceCraft1', 'spaceCraft2', 'spaceCraft3', 'spaceCraft4', 'spaceCraft5', 'spaceCraft6'][Math.floor(R() * 6)];
      const o = this.modelSmash(grp, i, 'moon', craft, { width: 9, emissive: '#3fd0ff' }, this.spot(30, 12, 25, z0), 250, '#9de05a', 5);
      o.hover = R() * 6;
    }
    if (R() < 0.25) {
      const who = R() < 0.5 ? 'astronaut' : 'alien';
      const o = this.modelSmash(grp, i, 'moon', who, { height: 4 }, this.spot(30, 8, 20, z0), 150, '#ffffff', 2.6);
      o.spin = 0.8;
    }
    if (R() < 0.6) { const z = z0 - R() * CHUNK; this.modelSolid(grp, i, 'moon', R() < 0.5 ? 'rocksTall' : 'rocksTallOre', { height: 18 + R() * 30 + this.lift(z) * SOLID_LIFT, tint: '#a9b2ff' }, (R() - 0.5) * 50, z); }
    if (R() < 0.3) this.modelSolid(grp, i, 'moon', 'station', { height: 14 + R() * 8 }, (R() < 0.5 ? -1 : 1) * (30 + R() * 20), z0 - R() * CHUNK);
  }

  genLava(grp, i, z0, junk) {
    const R = this.rnd;
    if (i < 1) return;
    if (R() < 0.55) {
      const x = (R() - 0.5) * 30, z = z0 - R() * CHUNK, h = 18 + R() * 18 + this.lift(z) * SOLID_LIFT;
      const v = part(new THREE.ConeGeometry(h * 0.9, h, 10), '#3a1d16', 0.4); v.position.set(x, h / 2, z); grp.add(v);
      const cone = this.solid(grp, v, new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, h / 2, z), new THREE.Vector3(h * 1.8, h, h * 1.8)), i);
      cone.hit = (p, br) => p.y - br * 0.6 < h && Math.hypot(p.x - x, p.z - z) < h * 0.9 * (1 - Math.max(0, p.y - br * 0.6) / h) + br * 0.4;
      const plume = new THREE.Mesh(new THREE.CylinderGeometry(4, 2, 40, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xff6a00, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
      plume.position.set(x, h + 20, z); grp.add(plume);
      this.add(grp, plume, 'updraft', 5, i, { top: h + 40, bottom: h });
    }
    const spires = ['rock_tallA', 'rock_tallB', 'rock_tallC', 'stone_tallA', 'stone_tallC', 'rock_tallG', 'statue_obelisk'];
    for (let k = 0; k < 2; k++) {
      if (R() < 0.4) continue;
      const z = z0 - R() * CHUNK;
      this.modelSolid(grp, i, 'lava', spires[Math.floor(R() * spires.length)], { height: 15 + R() * 40 + this.lift(z) * SOLID_LIFT, tint: '#4a3038' }, (R() - 0.5) * 60, z);
    }
    const rocks = ['rock_largeA', 'rock_largeB', 'rock_largeC', 'rock_largeD'];
    for (let k = 0; k < Math.round(1 + junk * 2 * R()); k++) {
      const o = this.modelSmash(grp, i, 'lava', rocks[Math.floor(R() * 4)], { width: 4, tint: '#ffb070', emissive: '#ff3d00' }, this.spot(36, 6, 28, z0), 70, '#ff9a00', 2.6);
      o.spin = 2;
    }
    if (R() < 0.2 * junk) this.genJunk(grp, i, z0, 2);
  }

  genIce(grp, i, z0, junk) {
    const R = this.rnd;
    if (i < 1) return;
    const towers = [['ice-cream', 34], ['popsicle', 30], ['lollypop', 28], ['sundae', 22], ['ice-cream-cne', 30]];
    for (let k = 0; k < 2; k++) {
      if (R() < 0.35) continue;
      const [key, h] = towers[Math.floor(R() * towers.length)];
      const z = z0 - R() * CHUNK;
      this.modelSolid(grp, i, 'ice', key, { height: h * (0.8 + R() * 0.6) + this.lift(z) * SOLID_LIFT }, (R() - 0.5) * 70, z).bouncy = true;
    }
    const smash = [['snowman-hat', 6, 70], ['snowman', 5, 60], ['gingerbread-man', 5, 80], ['present-a-cube', 3, 60], ['present-b-round', 3, 60], ['nutcracker', 6, 90], ['candy-cane-red', 5, 50], ['reindeer', 5, 120]];
    for (let k = 0; k < Math.round(1 + junk * 2 * R()); k++) {
      const [key, h, pts] = smash[Math.floor(R() * smash.length)];
      const o = this.modelSmash(grp, i, 'ice', key, { height: h }, this.spot(40, 4, 26, z0), pts, '#ffffff', 3);
      o.hover = R() * 6;
    }
    if (R() < 0.5) for (let k = 0; k < 3; k++) {
      const o = this.modelSmash(grp, i, 'ice', 'snowflake-a', { width: 3, emissive: '#bdf0ff' }, this.spot(30, 8, 20, z0), 40, '#bdf0ff', 2);
      o.spin = 2;
    }
  }

  genVoid(grp, i, z0, junk) {
    const R = this.rnd;
    if (i < 1) return;
    for (let k = 0; k < Math.round(2 + junk * 2 * R()); k++) {
      const o = this.modelSmash(grp, i, 'moon', R() < 0.6 ? 'meteorFull' : 'meteorHalf', { width: 3 + R() * 3, tint: R() < 0.3 ? '#00e0c6' : '#8a94b0' }, this.spot(44, 6, 30, z0), 60, '#00e0c6', 2.8);
      o.spin = 1.5;
    }
    if (R() < 0.45) {
      const well = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(2.5, 16, 12), new THREE.MeshBasicMaterial({ color: 0x000000 }));
      const halo = new THREE.Mesh(new THREE.TorusGeometry(5, 0.4, 6, 30), new THREE.MeshBasicMaterial({ color: 0xff3df0 }));
      well.add(core, halo);
      well.position.copy(this.spot(40, 8, 22, z0));
      this.add(grp, well, 'well', 22, i, { spin: 2 });
    }
    if (R() < 0.22) {
      const wh = new THREE.Mesh(new THREE.TorusGeometry(6, 0.9, 10, 36), new THREE.MeshToonMaterial({ color: '#00e0c6', emissive: '#00e0c6', emissiveIntensity: 0.8 }));
      outline(wh, 0.2);
      const disk = new THREE.Mesh(new THREE.CircleGeometry(5.4, 30), new THREE.MeshBasicMaterial({ color: 0xff3df0, transparent: true, opacity: 0.5 }));
      wh.add(disk);
      wh.position.copy(this.spot(24, 10, 16, z0));
      this.add(grp, wh, 'worm', 6, i);
    }
    if (R() < 0.3 * junk) this.genJunk(grp, i, z0, 2);
  }

  // ---------- per frame ----------
  update(dt, rdt, t) {
    if (!this.scene || this.state === 'off') return;
    this.t += dt;
    const p = this.pos;
    this.turboActive = false;
    if (this.state === 'fly') {
      // turbo (fades out 12–18 s into a ride and stops refilling at 16 s, so every ride ends)
      // run the meter dry and turbo locks out (holding the button does nothing) until it refills to 25%
      const turbo = this.turboOn && this.turbo > 0 && !this.turboLock;
      if (turbo) {
        this.turbo = Math.max(0, this.turbo - dt); this.v += 40 * Math.max(0, 1 - Math.max(0, this.t - 12) / 6) * dt; this.usedTurbo = true;
        if (this.turbo <= 0) this.turboLock = true;
      } else if (this.t < 16) this.turbo = Math.min(this.turboMax, this.turbo + dt * this.turboRefill);
      if (this.turboLock && this.turbo >= this.turboMax * TURBO_UNLOCK) this.turboLock = false;
      this.turboActive = turbo;
      // glider-ish physics: climbing costs speed, diving gains
      const sy = this.steer.y, sx = this.steer.x;
      const lift = sy > 0 ? Math.min(1, Math.max(0, (this.v - 10) / 26)) : 1; // pulling up needs airspeed, like a glider
      this.vy += (sy * 22 * lift - this.grav) * dt;
      this.vy = THREE.MathUtils.clamp(this.vy, -26, 20);
      if (this.vy > 0) this.v -= this.vy * 0.28 * dt; else this.v -= this.vy * 0.16 * dt;
      this.v -= (1.0 + this.v * this.v * 0.0011 + Math.max(0, this.t - 16) * this.v * 0.07) * dt;
      this.v = Math.min(this.v, 95);
      this.vx = THREE.MathUtils.lerp(this.vx, sx * 26 + this.wind * Math.sin(this.t * 0.7), Math.min(1, dt * 4));
      p.x += this.vx * dt; p.y += this.vy * dt; p.z -= this.v * dt;
      p.x = THREE.MathUtils.clamp(p.x, -60, 60);
      if (p.y > 70) { p.y = 70; this.vy = Math.min(0, this.vy); }
      this.dist = -p.z;
      this.ball.position.copy(p);
      this.ball.rotation.x -= this.v * dt * 0.4;
      // trail
      this.ball.fx.tick(dt);
      this.trails.emit(this.cfg.ball.kind, p, 1);
      if (this.fire) { this.particles.trail(p, '#ff5a1f', 1.4, 0.5); this.particles.trail(p, '#ffe600', 1.0, 0.4); }
      if (turbo) { this.particles.trail(p, '#00e0ff', 1.1, 0.35); this.particles.trail(p, '#ffffff', 0.5, 0.25); }
      this.collide(dt);
      this.ground.position.set(Math.round(p.x / 120) * 120, 0, Math.round(p.z / 120) * 120); // follow the ball; snaps to whole texture tiles
      // ground
      if (p.y < 0.6) {
        const w = this.cfg.planet.world;
        if (w === 'lava') { this.crash('MELTED!'); }
        else if ((this.m.rubber || w === 'ice') && this.v > 14 && Math.abs(this.vy) > 3 && this.bounces < (this.m.rubber ? 8 : 4)) { this.bounces++; p.y = 0.6; this.vy = Math.abs(this.vy) * 0.65; this.v *= 0.82; sfx.bounce(); this.particles.burst(p, 10, { color: this.cfg.planet.dirt, speed: 6, size: 0.8 }); }
        else this.crash(null);
      }
      if (this.v < 9 && this.state === 'fly') this.crash(null);
    } else if (this.state === 'end') {
      // ball rolls to a stop
      this.v *= Math.pow(0.15, dt); this.vy -= this.grav * dt;
      p.z -= this.v * dt; p.y = Math.max(0.6, p.y + this.vy * dt);
      this.ball.position.copy(p);
      this.endTimer -= rdt;
      if (this.endTimer <= 0) { this.state = 'off'; this.cfg.onDone(this.result()); return; }
    }
    // animate objects
    for (const o of this.objs) {
      if (!o.alive) continue;
      if (o.kind === 'coin' || o.kind === 'ring') o.mesh.rotation.y += dt * (o.kind === 'coin' ? 4 : 1);
      if (o.spin) { o.mesh.rotation.x += dt * o.spin * 0.5; o.mesh.rotation.y += dt * o.spin; }
      if (o.hover !== undefined) o.mesh.position.y += Math.sin(t * 2 + o.hover) * dt * 1.5;
      if (o.kind === 'well') o.mesh.children[1].rotation.z += dt * 3;
      if (o.flying) { o.vel.y -= 20 * dt; o.mesh.position.addScaledVector(o.vel, dt); o.mesh.rotation.x += dt * 6; o.mesh.rotation.z += dt * 4; o.life -= dt; if (o.life <= 0) { o.mesh.visible = false; o.flying = false; } }
    }
    this.ensureChunks();
    this.snow?.update(dt, { x: p.x, y: p.y, z: p.z - 80 }); // box sits mostly ahead of the ball
    this.particles.update(dt);
    this.trails?.update(dt, this.g.camera, this.g.renderer.domElement.height);
    // camera
    const cam = this.g.camera;
    const want = p.clone().add(rideCamOffset(this.v, this.vx, this.vy));
    this.camPos.lerp(want, Math.min(1, dt * 6));
    cam.position.copy(this.camPos).add(this.g.shake.update(rdt));
    cam.lookAt(p.x, p.y + 0.8, p.z - 12);
    cam.rotation.z += -this.vx * 0.006;
    const fovWant = (cam.aspect < 1 ? 74 : 62) + Math.min(22, this.v * 0.18) + (this.turboActive ? 8 : 0);
    cam.fov = THREE.MathUtils.lerp(cam.fov, fovWant, dt * 3); cam.updateProjectionMatrix();
    this.g.hud.rideTick(this);
  }

  collide(dt) {
    const p = this.pos, m = this.m;
    const br = 0.7;
    for (const o of this.objs) {
      if (!o.alive) continue;
      const op = o.mesh.position;
      if (Math.abs(op.z - p.z) > 40) continue;
      if (o.kind === 'coin' && m.magnet) { const d = op.distanceTo(p); if (d < 16) op.lerp(p, dt * 6); }
      if (o.kind === 'ring' && m.magnet) { const d = op.distanceTo(p); if (d < 20) { op.x += (p.x - op.x) * dt * 1.5; op.y += (p.y - op.y) * dt * 1.5; } }
      if (o.kind === 'solid') {
        if (o.box.distanceToPoint(p) < br && (!o.hit || o.hit(p, br))) {
          if (m.wrecking) { this.smash(o, 150, '#888888'); continue; }
          if (m.rubber || o.bouncy) {
            if ((o.cool || 0) > this.t) continue; // one BOING per building
            o.cool = this.t + 0.6;
            const c = o.box.getCenter(new THREE.Vector3());
            this.vx = (p.x > c.x ? 1 : -1) * 30; p.x += (p.x > c.x ? 1 : -1) * 2.5;
            this.vy = Math.max(this.vy, 6); if (!m.rubber) this.v *= 0.92;
            sfx.bounce(); this.g.shake.kick(0.4); this.g.hud.callout('BOING!', 'good');
            this.bonusFt += 25;
          } else {
            this.v *= 0.62; this.vy = 4;
            const c = o.box.getCenter(new THREE.Vector3());
            p.x += (p.x > c.x ? 1 : -1) * 3; this.vx = (p.x > c.x ? 1 : -1) * 20;
            p.z += 2;
            sfx.thud(); this.g.shake.kick(0.9); vibrate(60);
            this.g.hud.callout('BONK!', 'bad');
            this.particles.burst(p, 16, { color: '#ffffff', speed: 8, size: 0.7 });
          }
        }
        continue;
      }
      const d = op.distanceTo(p);
      if (o.kind === 'well') {
        if (d < o.r) { const pull = op.clone().sub(p).normalize().multiplyScalar(30 * dt * (1 - d / o.r) * 3); this.vx += pull.x * 6; this.vy += pull.y * 4; }
        if (d < 3) { this.v += 18; this.vy = 6; sfx.ring(); this.g.hud.callout('SLINGSHOT!', 'hot'); this.bonusFt += 100; o.alive = false; o.mesh.visible = false; }
        continue;
      }
      if (o.kind === 'updraft') {
        if (Math.hypot(op.x - p.x, op.z - p.z) < o.r + 1 && p.y > o.bottom - 2 && p.y < o.top + 10) { this.vy = Math.min(24, this.vy + 60 * dt); if (!o.hit) { o.hit = true; this.g.hud.callout('ERUPTION!', 'hot'); sfx.boom(); this.g.shake.kick(0.6); } }
        continue;
      }
      if (d > o.r + br) continue;
      if (o.kind === 'ring') { o.alive = false; o.mesh.visible = false; this.v += 18; this.vy = Math.max(this.vy, 3); this.rings++; this.turbo = Math.min(this.turboMax, this.turbo + 0.6); sfx.ring(); this.g.hud.callout(pick(CALLS.ring), 'boost'); this.particles.burst(op, 30, { color: '#ffe600', speed: 10, size: 0.6, grav: 0 }); }
      else if (o.kind === 'coin') { o.alive = false; o.mesh.visible = false; this.coins++; sfx.coin(); this.particles.burst(op, 6, { color: '#ffd23d', speed: 5, size: 0.4, grav: 0 }); }
      else if (o.kind === 'worm') { o.alive = false; this.v += 10; p.z -= 120; this.bonusFt += 0; sfx.nuclear(); this.g.hud.callout('WORMHOLE! +350 FT', 'hot'); this.g.flash('#00e0c6'); this.ensureChunks(); }
      else if (o.kind === 'smash') this.smash(o, o.pts, o.col);
    }
  }

  smash(o, pts, col) {
    o.alive = false;
    const mult = this.m.wrecking ? 2 : 1;
    this.smashes++; this.bonusFt += pts * mult;
    this.v *= this.m.wrecking ? 0.99 : 0.94;
    sfx.smash(); vibrate(30);
    this.g.shake.kick(o.pop ? 1 : 0.45);
    this.g.hitStop(0.035);
    this.particles.burst(o.mesh.position, o.pop ? 70 : 34, { colors: [col, '#ffffff', '#0e0b16'], speed: o.pop ? 18 : 12, size: o.pop ? 1.2 : 0.7, grav: 14 });
    this.g.hud.callout(`${pick(CALLS.smash)} +${pts * mult}`, 'smash');
    o.flying = true; o.vel = new THREE.Vector3((Math.random() - 0.5) * 20, 10 + Math.random() * 8, -this.v * 0.6); o.life = 1.2;
    if (o.pop) { o.mesh.visible = false; o.flying = false; sfx.boom(); }
  }

  crash(msg) {
    if (this.state !== 'fly') return;
    this.state = 'end'; this.endTimer = 1.6;
    this.joy = null; this.turboOn = false;
    sfx.thud(); this.g.shake.kick(0.5);
    this.particles.burst(this.pos, 24, { color: msg ? '#ff5a1f' : this.cfg.planet.dirt, speed: 8, size: 1 });
    const total = this.totalFt();
    if (msg) this.g.hud.callout(msg, 'bad');
    this.g.hud.rideFinal(total);
    if (this.m.wrecking) this.v *= 0.5;
  }

  totalFt() { return Math.round(this.baseFt + this.dist / FT * 0.9 + this.bonusFt); }

  result() {
    return { type: 'ride', total: this.totalFt(), smashes: this.smashes, rings: this.rings, coins: this.coins, usedTurbo: this.usedTurbo };
  }
}
