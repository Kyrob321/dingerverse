// Builds a ballpark scene for a planet. Plate at origin, centre field toward −Z. 1 unit = 1 metre.
import * as THREE from 'three';
import { part, toon, skyTex, starField, grassTex, shade, windowTex, labelTex, canvasTex, outline } from './toon.js?v=20261209184743';
import { buildCrowd, animateCrowd } from './chars.js?v=20261209184743';
import * as A from './assets.js?v=20261209184743';

export const FT = 0.3048;
export const dirFromSpray = (deg) => { const r = deg * Math.PI / 180; return new THREE.Vector3(Math.sin(r), 0, -Math.cos(r)); };

export function fenceFeet(planet, sprayDeg) {
  const c = planet.fence, l = planet.fence * 0.82;
  const k = Math.min(1, Math.abs(sprayDeg) / 45);
  return c - (c - l) * Math.pow(k, 1.4);
}

export function buildStadium(planet) {
  const scene = new THREE.Scene();
  const fogCol = new THREE.Color(planet.fog);
  scene.fog = new THREE.Fog(fogCol, 160, 700);
  // sky dome
  const sky = new THREE.Mesh(new THREE.SphereGeometry(950, 24, 16), new THREE.MeshBasicMaterial({ map: skyTex(planet.sky[0], planet.sky[1]), side: THREE.BackSide, fog: false, depthWrite: false }));
  scene.add(sky);
  if (['moon', 'void', 'lava'].includes(planet.id)) scene.add(starField(planet.id === 'lava' ? 200 : 900));
  // lights
  const hemi = new THREE.HemisphereLight(0xffffff, new THREE.Color(planet.ground).multiplyScalar(0.6), 1.4);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-60, 120, 80); scene.add(sun);

  // ground
  const gt = grassTex(planet.ground, shade(planet.ground, -0.06));
  gt.repeat.set(30, 30);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 48), new THREE.MeshToonMaterial({ color: 0xffffff, map: gt }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  // infield dirt
  const dirt = new THREE.Mesh(new THREE.CircleGeometry(29, 40, Math.PI * 1.25, Math.PI * 0.5), toon(planet.dirt));
  dirt.rotation.x = -Math.PI / 2; dirt.position.y = 0.02; scene.add(dirt);
  const diamond = new THREE.Mesh(new THREE.PlaneGeometry(19.4, 19.4), new THREE.MeshToonMaterial({ map: gt }));
  diamond.rotation.set(-Math.PI / 2, 0, Math.PI / 4); diamond.position.set(0, 0.03, -13.7); scene.add(diamond);
  // bases
  const base = (x, z) => { const b = part(new THREE.BoxGeometry(0.4, 0.08, 0.4), '#ffffff', 0.02); b.position.set(x, 0.05, z); b.rotation.y = Math.PI / 4; scene.add(b); };
  base(19.4 * 0.7071, -19.4 * 0.7071); base(0, -27.4); base(-19.4 * 0.7071, -19.4 * 0.7071);
  // plate + box
  const plate = new THREE.Mesh(new THREE.CircleGeometry(0.3, 5), toon('#ffffff'));
  plate.rotation.set(-Math.PI / 2, 0, Math.PI / 2); plate.position.y = 0.04; scene.add(plate);
  const homeDirt = new THREE.Mesh(new THREE.CircleGeometry(4, 24), toon(planet.dirt));
  homeDirt.rotation.x = -Math.PI / 2; homeDirt.position.y = 0.025; scene.add(homeDirt);
  // chalk lines
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const s of [-1, 1]) {
    const L = fenceFeet(planet, 45) * FT;
    const ln = new THREE.Mesh(new THREE.PlaneGeometry(0.12, L), lineMat);
    ln.rotation.x = -Math.PI / 2; ln.rotation.z = s * Math.PI / 4;
    ln.position.set(s * Math.sin(Math.PI / 4) * L / 2, 0.035, -Math.cos(Math.PI / 4) * L / 2);
    scene.add(ln);
  }
  // mound
  const mound = part(new THREE.CylinderGeometry(2.2, 2.8, 0.25, 20), planet.dirt, 0);
  mound.position.set(0, 0.12, -18.44); scene.add(mound);

  // fence + stands
  const fenceGrp = new THREE.Group(); scene.add(fenceGrp);
  const crowdPos = [];
  const N = 46;
  const fenceH = 3.2;
  for (let i = 0; i < N; i++) {
    const a0 = -45 + 90 * i / N, a1 = -45 + 90 * (i + 1) / N, am = (a0 + a1) / 2;
    const d = fenceFeet(planet, am) * FT;
    const p0 = dirFromSpray(a0).multiplyScalar(fenceFeet(planet, a0) * FT);
    const p1 = dirFromSpray(a1).multiplyScalar(fenceFeet(planet, a1) * FT);
    const len = p0.distanceTo(p1);
    const seg = part(new THREE.BoxGeometry(len + 0.1, fenceH, 0.5), i % 2 ? planet.accent : shade(planet.accent, -0.1), 0.05);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    seg.position.set(mid.x, fenceH / 2, mid.z);
    seg.lookAt(new THREE.Vector3(0, fenceH / 2, 0)); seg.rotateY(Math.PI / 2 + Math.PI / 2);
    fenceGrp.add(seg);
    // yellow top rail
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 0.25, 0.55), toon('#ffe600'));
    rail.position.set(mid.x, fenceH + 0.1, mid.z); rail.quaternion.copy(seg.quaternion); fenceGrp.add(rail);
    // stands: 3 tiers stepping up and back
    for (let t = 0; t < 4; t++) {
      const off = 6 + t * 4;
      const sp = dirFromSpray(am).multiplyScalar(d + off);
      const step = part(new THREE.BoxGeometry(len * (d + off) / d + 0.2, 2 + t * 3, 4), shade(planet.stand, -0.05 * t), 0);
      step.position.set(sp.x, (2 + t * 3) / 2, sp.z);
      step.quaternion.copy(seg.quaternion);
      fenceGrp.add(step);
      if (i % 1 === 0) for (let k = 0; k < 3; k++) {
        const along = (k - 1) / 3;
        const pa = dirFromSpray(am + along * (a1 - a0)).multiplyScalar(d + off);
        crowdPos.push(new THREE.Vector3(pa.x, 2 + t * 3 + 0.55, pa.z));
      }
    }
  }
  // foul poles
  for (const s of [-1, 1]) {
    const p = dirFromSpray(s * 45).multiplyScalar(fenceFeet(planet, 45) * FT);
    const pole = part(new THREE.CylinderGeometry(0.25, 0.25, 26, 8), '#ffe600', 0.06);
    pole.position.set(p.x, 13, p.z); scene.add(pole);
  }
  // distance markers
  for (const a of [-45, -22, 0, 22, 45]) {
    const ft = Math.round(fenceFeet(planet, a));
    const p = dirFromSpray(a).multiplyScalar(fenceFeet(planet, a) * FT - 0.3);
    const tex = labelTex(String(ft), planet.accent, '#ffffff', 256, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.2), new THREE.MeshBasicMaterial({ map: tex }));
    m.position.set(p.x, 1.6, p.z); m.lookAt(0, 1.6, 0); scene.add(m);
  }
  const crowd = buildCrowd(crowdPos, [planet.accent, '#ffffff', planet.stand === '#1a1f28' ? '#ff3df0' : '#ffe600', '#ff5a1f', '#111111']);
  scene.add(crowd);

  // jumbotron in centre
  const boardCanvas = document.createElement('canvas'); boardCanvas.width = 512; boardCanvas.height = 256;
  const boardTex = new THREE.CanvasTexture(boardCanvas); boardTex.colorSpace = THREE.SRGBColorSpace;
  const cf = fenceFeet(planet, 0) * FT;
  const boardFrame = part(new THREE.BoxGeometry(40, 22, 2), '#111111', 0.2);
  boardFrame.position.set(0, 34, -cf - 34); scene.add(boardFrame);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(37, 18.5), new THREE.MeshBasicMaterial({ map: boardTex, fog: false }));
  screen.position.set(0, 34, -cf - 32.9); scene.add(screen);
  for (const s of [-1, 1]) { const leg = part(new THREE.BoxGeometry(2, 24, 2), '#333333', 0.1); leg.position.set(s * 14, 12, -cf - 34); scene.add(leg); }
  function board(top, big, col = planet.accent) {
    const g = boardCanvas.getContext('2d');
    g.fillStyle = '#0e0b16'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = col; g.fillRect(0, 0, 512, 64);
    g.fillStyle = '#ffffff'; g.font = '40px Bungee, Impact'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let ts = 40; while (g.measureText(top).width > 490 && ts > 16) { ts -= 3; g.font = `${ts}px Bungee, Impact`; }
    g.fillText(top, 256, 34);
    g.fillStyle = '#ffe600'; g.font = '92px Bungee, Impact';
    let s = 92; while (g.measureText(big).width > 480 && s > 20) { s -= 6; g.font = `${s}px Bungee, Impact`; }
    g.fillText(big, 256, 160);
    // LED dot overlay
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let y = 0; y < 256; y += 4) g.fillRect(0, y, 512, 1);
    boardTex.needsUpdate = true;
  }
  board(planet.short, 'DERBY TIME');

  // light towers
  for (const s of [-1, 1]) {
    const p = dirFromSpray(s * 38).multiplyScalar(fenceFeet(planet, 38) * FT + 22);
    const tw = part(new THREE.BoxGeometry(1.2, 40, 1.2), '#333333', 0.1); tw.position.set(p.x, 20, p.z); scene.add(tw);
    const head = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 1), new THREE.MeshBasicMaterial({ color: 0xfffbe0, fog: false }));
    head.position.set(p.x, 41, p.z); head.lookAt(0, 0, 0); scene.add(head);
    outline(head, 0.3);
  }

  // planet decor
  const decor = new THREE.Group(); scene.add(decor);
  const anim = [];
  buildDecor(planet, decor, anim, cf);

  // pitcher sight screen glow targets etc. — none.
  const t0 = performance.now();
  function update(t, dt) {
    animateCrowd(crowd, t, dt);
    for (const a of anim) a(t, dt);
  }
  return { scene, update, crowd, board, sun };
}

const CITY_TINTS = ['#ffb48f', '#ffe680', '#9cc4ff', '#ffffff', '#a6f0c6', '#ff9fbf'];
// place a library model facing the plate
function placeAt(g, obj, p, y = 0) { obj.position.set(p.x, y, p.z); obj.lookAt(0, y, 0); g.add(obj); return obj; }

function buildDecor(planet, g, anim, cf) {
  const R = cf + 80;
  const rnd = mulberry(planet.id.length * 97);
  const pickk = (a) => a[Math.floor(rnd() * a.length)];
  if (planet.world === 'city') {
    const sky = ['skyA', 'skyB', 'skyC', 'skyD', 'skyE'], mid = ['bldA', 'bldB', 'bldC', 'bldD', 'bldF', 'bldH', 'bldJ', 'bldL', 'bldN'], low = ['lowA', 'lowB', 'lowC', 'lowD', 'lowE', 'lowF', 'lowG', 'lowH'];
    for (let i = 0; i < 40; i++) {
      const a = -82 + rnd() * 164, d = R + 20 + rnd() * 200;
      const tall = d > R + 70;
      const key = tall ? pickk(sky) : pickk(mid);
      const h = tall ? 90 + rnd() * 110 : 30 + rnd() * 30;
      placeAt(g, A.get('city', key, { height: h, tint: CITY_TINTS[i % CITY_TINTS.length] }), dirFromSpray(a).multiplyScalar(d));
    }
    for (let i = 0; i < 30; i++) {
      const a = -88 + rnd() * 176, d = R + 240 + rnd() * 200;
      placeAt(g, A.get('city', pickk(low), { height: 80 + rnd() * 140, tint: CITY_TINTS[(i + 2) % CITY_TINTS.length], outline: 0 }), dirFromSpray(a).multiplyScalar(d));
    }
  } else if (planet.world === 'moon') {
    const earth = new THREE.Mesh(new THREE.SphereGeometry(70, 32, 20), new THREE.MeshBasicMaterial({ map: earthTex(), fog: false }));
    earth.position.set(-260, 320, -700); g.add(earth);
    anim.push((t) => earth.rotation.y = t * 0.05);
    for (let i = 0; i < 26; i++) {
      const a = -85 + rnd() * 170, d = R + rnd() * 220;
      placeAt(g, A.get('moon', rnd() < 0.5 ? 'craterLarge' : 'crater', { width: 30 + rnd() * 50, outline: 0.4, tint: '#b9c2ff' }), dirFromSpray(a).multiplyScalar(d), -2);
    }
    const props = [['stationLarge', 40], ['station', 26], ['satelliteDishLarge', 34], ['rocksTall', 30], ['spaceCraft2', 24], ['spaceCraft5', 24], ['rocksTallOre', 34], ['satelliteDish', 24]];
    for (let i = 0; i < 14; i++) {
      const [k, h] = props[i % props.length];
      const a = -70 + i * 10 + rnd() * 6, d = R + 30 + rnd() * 140;
      placeAt(g, A.get('moon', k, { height: h * (0.8 + rnd() * 0.6) }), dirFromSpray(a).multiplyScalar(d));
    }
    // a UFO cruising over the outfield
    const ufo = A.get('moon', 'spaceCraft6', { width: 26, emissive: '#3fd0ff' });
    g.add(ufo);
    anim.push((t) => { ufo.position.set(Math.sin(t * 0.25) * 160, 90 + Math.sin(t * 0.7) * 10, -cf - 120 + Math.cos(t * 0.25) * 60); ufo.rotation.y = t * 0.6; });
  } else if (planet.world === 'lava') {
    for (let i = 0; i < 9; i++) {
      const a = -75 + i * 18 + rnd() * 6, d = R + 60 + rnd() * 160;
      const p = dirFromSpray(a).multiplyScalar(d);
      const h = 60 + rnd() * 90;
      const v = part(new THREE.ConeGeometry(h * 0.8, h, 10, 1, true), '#3a1d16', 0.8);
      v.position.set(p.x, h / 2, p.z); g.add(v);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.12, h * 0.12, 2, 10), new THREE.MeshBasicMaterial({ color: 0xff6a00, fog: false }));
      top.position.set(p.x, h - 3, p.z); g.add(top);
      const plume = new THREE.Mesh(new THREE.SphereGeometry(h * 0.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3d00, transparent: true, opacity: 0.7 }));
      plume.position.set(p.x, h + 5, p.z); g.add(plume);
      const ph = rnd() * 6;
      anim.push((t) => { const k = (Math.sin(t * 1.5 + ph) + 1) / 2; plume.scale.setScalar(0.6 + k); plume.position.y = h + 5 + k * 20; });
    }
    const spires = ['rock_tallA', 'rock_tallB', 'rock_tallC', 'stone_tallA', 'stone_tallC', 'rock_tallG', 'statue_obelisk'];
    for (let i = 0; i < 22; i++) {
      const a = -85 + rnd() * 170, d = R + 10 + rnd() * 120;
      const o = placeAt(g, A.get('lava', pickk(spires), { height: 25 + rnd() * 55, tint: i % 4 ? '#5a3a40' : '#ff7a3a' }), dirFromSpray(a).multiplyScalar(d));
      o.rotation.y += rnd() * 6;
    }
    const head = placeAt(g, A.get('lava', 'statue_head', { height: 70, tint: '#ff9a5a' }), dirFromSpray(-30).multiplyScalar(R + 110));
    const lavaSea = new THREE.Mesh(new THREE.RingGeometry(R + 20, 900, 48), new THREE.MeshBasicMaterial({ color: 0xff4d00 }));
    lavaSea.rotation.x = -Math.PI / 2; lavaSea.position.y = 0.2; g.add(lavaSea);
  } else if (planet.world === 'ice') {
    const treats = [['ice-cream', 130], ['sundae', 90], ['popsicle', 110], ['lollypop', 100], ['ice-cream-cne', 110], ['cupcake', 70], ['donut-sprinkles', 60]];
    for (let i = 0; i < 22; i++) {
      const [k, h] = treats[i % treats.length];
      const a = -82 + rnd() * 164, d = R + 40 + rnd() * 140;
      const o = placeAt(g, A.get('ice', k, { height: h * (0.8 + rnd() * 0.7) }), dirFromSpray(a).multiplyScalar(d));
      o.rotation.y += rnd() * 6;
    }
    for (let i = 0; i < 30; i++) {
      const a = -88 + rnd() * 176, d = R + rnd() * 90;
      placeAt(g, A.get('ice', pickk(['tree-snow-a', 'tree-snow-b', 'tree-snow-c']), { height: 14 + rnd() * 16 }), dirFromSpray(a).multiplyScalar(d));
    }
    placeAt(g, A.get('ice', 'snowman-hat', { height: 60 }), dirFromSpray(28).multiplyScalar(R + 70));
    placeAt(g, A.get('ice', 'candy-cane-red', { height: 50 }), dirFromSpray(-40).multiplyScalar(R + 50));
    placeAt(g, A.get('ice', 'candy-cane-green', { height: 46 }), dirFromSpray(50).multiplyScalar(R + 60));
  } else if (planet.world === 'void') {
    const bh = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 20), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(150, 18, 8, 64), new THREE.MeshBasicMaterial({ color: 0xff3df0, fog: false }));
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(190, 6, 6, 64), new THREE.MeshBasicMaterial({ color: 0x00e0c6, fog: false }));
    ring.rotation.x = 1.25; ring2.rotation.x = 1.25;
    bh.add(core, ring, ring2); bh.position.set(80, 260, -820); g.add(bh);
    anim.push((t) => { ring.rotation.z = t * 0.3; ring2.rotation.z = -t * 0.2; });
    for (let i = 0; i < 34; i++) {
      const rock = A.get('moon', pickk(['meteorFull', 'meteorHalf', 'meteorFull', 'rocks']), { width: 8 + rnd() * 24, tint: i % 4 ? '#7a8aa8' : '#00e0c6' });
      const a = -80 + rnd() * 160, d = R + rnd() * 250;
      const p = dirFromSpray(a).multiplyScalar(d);
      rock.position.set(p.x, 30 + rnd() * 140, p.z); g.add(rock);
      const sp = rnd() * 2;
      anim.push((t) => { rock.rotation.x = t * sp * 0.3; rock.rotation.y = t * sp * 0.2; });
    }
    const portal = placeAt(g, A.get('moon', 'portal', { height: 60, emissive: '#ff3df0' }), dirFromSpray(0).multiplyScalar(R + 160));
    const st = placeAt(g, A.get('moon', 'stationLarge', { height: 40, tint: '#6a6f88' }), dirFromSpray(-45).multiplyScalar(R + 60));
  }
}

function earthTex() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#1f6bff'; g.fillRect(0, 0, w, h);
    const r = mulberry(7);
    g.fillStyle = '#25c26e';
    for (let i = 0; i < 18; i++) { g.beginPath(); g.ellipse(r() * w, r() * h, 8 + r() * 26, 6 + r() * 16, r() * 3, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 20; i++) { g.beginPath(); g.ellipse(r() * w, r() * h, 10 + r() * 20, 2 + r() * 4, 0, 0, 7); g.fill(); }
  });
}

export function mulberry(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
