// Crew gear: each crew's signature accessories (blocky, toon-shaded, riding the rig's joints so they swing
// with the batter) plus a particle aura recipe for the locker. Sprites are Kenney's Particle Pack (CC0).
import * as THREE from 'three';
import { toon, outline as hull, canvasTex } from './toon.js?v=20261209115252';
import { addRecipes, chromeCap } from './balls.js?v=20261209115252';

const _v = new THREE.Vector3();
// A joint's mesh bounds in its own units, plus helpers that place boxes by fractions of those bounds.
function box(root, node) {
  root.updateMatrixWorld(true);
  const ws = node.getWorldScale(_v).x;
  if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
  const bb = node.geometry.boundingBox, S = new THREE.Vector3(); bb.getSize(S);
  const at = (fx, fy, fz) => new THREE.Vector3(bb.min.x + fx * S.x, bb.min.y + fy * S.y, bb.min.z + fz * S.z);
  return { ws, bb, S, at, t: k => k / ws };
}
// add a part sized as fractions (sx of width, sy of height, sz of depth) centred at fractional point (fx, fy, fz)
function add(node, B, geo, color, f, opts, outline = 0.02) {
  const m = new THREE.Mesh(geo, opts?.material || toon(color, opts || {}));
  if (outline) hull(m, B.t(outline));
  m.position.copy(B.at(...f));
  node.add(m);
  return m;
}
const cube = (B, sx, sy, sz) => new THREE.BoxGeometry(sx * B.S.x, sy * B.S.y, sz * B.S.z);

// A flat decal (canvas) facing +X or -X on the helmet sides, or +Z on the front.
function decal(node, B, draw, size, f, ry) {
  const t = canvasTex(128, 128, draw);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size * B.S.y, size * B.S.y), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.position.copy(B.at(...f)); m.rotation.y = ry; m.renderOrder = 1;
  node.add(m);
  return m;
}

const LOOKS = {
  // Bonecrushers: tusks + spiked iron shoulder pads
  bone(r, P) {
    const H = box(r, P.head);
    for (const s of [0.3, 0.7]) {
      const tusk = add(P.head, H, cube(H, 0.1, 0.2, 0.08), '#fff6dc', [s, 0.2, 1.02]);
      tusk.rotation.z = s < 0.5 ? 0.25 : -0.25;
    }
    for (const arm of ['arm-left', 'arm-right']) {
      const A = box(r, P[arm]);
      const pad = add(P[arm], A, cube(A, 1.5, 0.22, 1.4), '#3b3b46', [0.5, 0.93, 0.5]);
      for (const dz of [-0.25, 0.25]) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.16 * A.S.x, 0.5 * A.S.x, 4), toon('#e8e8f0'));
        sp.position.set(0, 0.11 * A.S.y + 0.2 * A.S.x, dz * A.S.z); pad.add(sp);
      }
    }
    return { aura: 'crew_bone' };
  },
  // Salty Dogs: eye patch, gold hoop, skull-and-bones on the helmet
  iron(r, P) {
    const H = box(r, P.head);
    add(P.head, H, cube(H, 0.26, 0.2, 0.04), '#111111', [0.3, 0.48, 1.01], null, 0);
    add(P.head, H, cube(H, 1.04, 0.05, 1.04), '#111111', [0.5, 0.6, 0.5], null, 0).rotation.z = -0.35;
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.09 * H.S.x, 0.022 * H.S.x, 6, 14), toon('#ffd23d', { emissive: '#6a4a00', ei: 0.5 }));
    hoop.position.copy(H.at(1.03, 0.25, 0.55)); hoop.rotation.y = Math.PI / 2; P.head.add(hoop);
    const skull = (g, w) => {
      g.strokeStyle = '#fff'; g.lineWidth = 14; g.lineCap = 'round';
      g.beginPath(); g.moveTo(26, 100); g.lineTo(102, 34); g.moveTo(26, 34); g.lineTo(102, 100); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 54, 30, 0, 7); g.fill(); g.fillRect(46, 66, 36, 26);
      g.fillStyle = '#111'; g.beginPath(); g.arc(52, 54, 8, 0, 7); g.arc(76, 54, 8, 0, 7); g.fill(); g.fillRect(56, 80, 4, 12); g.fillRect(68, 80, 4, 12);
    };
    for (const side of [1, -1]) decal(P.head, H, skull, 0.36, [side > 0 ? 1.06 : -0.06, 0.88, 0.48], side * Math.PI / 2);
    return { aura: 'crew_iron' };
  },
  // Grave Shift: glowing eyes and a loose necktie
  rattle(r, P) {
    const H = box(r, P.head), T = box(r, P.torso);
    const glow = { material: new THREE.MeshBasicMaterial({ color: '#b6ff5c' }) };
    for (const s of [0.3, 0.7]) add(P.head, H, cube(H, 0.16, 0.1, 0.04), null, [s, 0.47, 1.02], glow, 0);
    const knot = add(P.torso, T, cube(T, 0.18, 0.1, 0.08), '#a0122a', [0.5, 0.9, 1.03]);
    const tie = add(P.torso, T, cube(T, 0.14, 0.5, 0.05), '#c8163a', [0.56, 0.6, 1.04]);
    tie.rotation.z = -0.18; knot.rotation.z = 0.1;
    return { aura: 'crew_rattle', glow: '#b6ff5c' };
  },
  // Chrome Cyclones: chrome helmet, visor bar and an antenna with a blinking tip
  chrome(r, P) {
    const H = box(r, P.head);
    const visor = add(P.head, H, cube(H, 0.92, 0.14, 0.05), null, [0.5, 0.48, 1.02], { material: new THREE.MeshBasicMaterial({ color: '#ff2d6f' }) }, 0);
    const stalk = add(P.head, H, new THREE.CylinderGeometry(0.025 * H.S.x, 0.025 * H.S.x, 0.4 * H.S.y, 6), '#c7d0dc', [0.78, 1.25, 0.5], null, 0);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.07 * H.S.x, 10, 8), new THREE.MeshBasicMaterial({ color: '#ff2d6f' }));
    tip.position.y = 0.22 * H.S.y; stalk.add(tip);
    return { aura: 'crew_chrome', helmet: new THREE.MeshMatcapMaterial({ matcap: chromeCap() }), tick: t => { tip.material.color.set(Math.sin(t * 6) > 0 ? '#ff2d6f' : '#5a0a24'); visor.material.color.setHSL(0.94, 1, 0.5 + 0.12 * Math.sin(t * 3)); } };
  },
  // Gramps Squad: round specs, big white mustache, bow tie
  nana(r, P) {
    const H = box(r, P.head), T = box(r, P.torso);
    const frame = toon('#3a2a1a');
    for (const s of [0.3, 0.7]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13 * H.S.x, 0.025 * H.S.x, 6, 16), frame);
      ring.position.copy(H.at(s, 0.5, 1.03)); P.head.add(ring);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.12 * H.S.x, 16), new THREE.MeshBasicMaterial({ color: '#cfefff', transparent: true, opacity: 0.35 }));
      lens.position.copy(H.at(s, 0.5, 1.025)); P.head.add(lens);
    }
    add(P.head, H, cube(H, 0.16, 0.03, 0.03), '#3a2a1a', [0.5, 0.5, 1.03], null, 0);
    add(P.head, H, cube(H, 0.56, 0.11, 0.07), '#f4f4f4', [0.5, 0.27, 1.03]);
    for (const s of [-1, 1]) add(P.torso, T, cube(T, 0.16, 0.12, 0.06), '#ff7eb6', [0.5 + s * 0.09, 0.9, 1.03]).rotation.z = s * 0.3;
    return { aura: 'crew_nana' };
  },
  // Crash Test Crew: target decals on the helmet and chest
  gator(r, P) {
    const H = box(r, P.head), T = box(r, P.torso);
    const target = g => {
      g.fillStyle = '#111'; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill();
      g.fillStyle = '#ffc61a'; g.beginPath(); g.moveTo(64, 64); g.arc(64, 64, 50, 0, Math.PI / 2); g.fill();
      g.beginPath(); g.moveTo(64, 64); g.arc(64, 64, 50, Math.PI, Math.PI * 1.5); g.fill();
    };
    for (const side of [1, -1]) decal(P.head, H, target, 0.34, [side > 0 ? 1.06 : -0.06, 0.88, 0.5], side * Math.PI / 2);
    decal(P.torso, T, target, 0.32, [0.5, 0.62, 1.04], 0);
    return { aura: 'crew_gator' };
  },
  // Shadow League: face mask and a red headband whose tails flutter behind
  ninja(r, P) {
    const H = box(r, P.head);
    add(P.head, H, cube(H, 1.04, 0.36, 1.04), '#22222e', [0.5, 0.2, 0.5], null, 0.015);
    add(P.head, H, cube(H, 1.06, 0.1, 1.06), '#ff2d2d', [0.5, 0.66, 0.5], null, 0.015);
    const tails = [];
    for (const s of [-1, 1]) {
      const tl = add(P.head, H, cube(H, 0.1, 0.07, 0.55), '#ff2d2d', [0.5 + s * 0.08, 0.64, -0.25]);
      tl.geometry.translate(0, 0, -0.2 * H.S.z); tails.push(tl);
    }
    return { aura: 'crew_ninja', tick: t => tails.forEach((tl, i) => { tl.rotation.x = 0.35 + 0.25 * Math.sin(t * 7 + i * 1.7); tl.rotation.y = 0.2 * (i ? 1 : -1) + 0.1 * Math.sin(t * 5 + i); }) };
  },
};

// Dress a built character (root from character(), with .parts) as this crew. Returns { aura, tick, helmet, glow }.
export function dressCrew(root, parts, crew) {
  const fn = LOOKS[crew.id];
  return (fn && fn(root, parts)) || {};
}

// Aura recipes: emitted around the batter in the locker (p = a point near the body, s = size scale).
const RR = a => a[(Math.random() * a.length) | 0];
addRecipes({
  crew_bone: (T, p, s) => {
    T.get('flame_05', true).emit(p, { col: RR(['#ff5a1f', '#ffb300']), size: 0.9 * s, life: 0.7, spread: 0.6 * s, rise: 1.4 * s, grow: 0.5, jit: 1.2 * s });
    if (Math.random() < 0.4) T.get('dirt_02', false).emit(p, { col: '#6b4a2a', size: 0.9 * s, life: 0.8, spread: 0.8 * s, rise: 0.4 * s, grow: 1.8, alpha: 0.6, jit: 1.4 * s });
  },
  crew_iron: (T, p, s) => {
    T.get('star_04', true).emit(p, { col: RR(['#ffd23d', '#fff2a8']), size: 0.6 * s, life: 0.9, spread: 0.6 * s, rise: 0.7 * s, spin: 4, twinkle: true, jit: 1.6 * s });
    if (Math.random() < 0.5) T.get('circle_05', true).emit(p, { col: '#4fa8ff', size: 0.35 * s, life: 1.1, spread: 0.3 * s, rise: 0.9 * s, alpha: 0.7, jit: 1.6 * s });
  },
  crew_rattle: (T, p, s) => T.get('smoke_07', true).emit(p, { col: RR(['#5cff6a', '#b6ff5c', '#1e9e46']), size: 1.2 * s, life: 1.2, spread: 0.3 * s, rise: 0.6 * s, grow: 1.8, spin: 1, alpha: 0.45, jit: 1.4 * s }),
  crew_chrome: (T, p, s) => {
    if (Math.random() < 0.5) T.get('spark_05', true).emit(p, { col: RR(['#00e0ff', '#ff2d6f', '#ffffff']), size: 0.9 * s, life: 0.14, jit: 1.6 * s });
    T.get('circle_05', true).emit(p, { col: '#00e0ff', size: 0.25 * s, life: 0.8, spread: 0.5 * s, rise: 1 * s, jit: 1.4 * s });
  },
  crew_nana: (T, p, s) => {
    if (Math.random() < 0.7) T.get('symbol_01', true).emit(p, { col: RR(['#ff7eb6', '#ff4d8d', '#ffc2dc']), size: 0.7 * s, life: 1.3, rise: 0.8 * s, spread: 0.2 * s, jit: 1.5 * s });
    T.get('star_06', true).emit(p, { col: '#ffffff', size: 0.35 * s, life: 0.9, spread: 0.4 * s, twinkle: true, jit: 1.6 * s });
  },
  crew_gator: (T, p, s) => {
    T.get('smoke_04', false).emit(p, { col: '#b9b4c4', size: 1.0 * s, life: 0.9, spread: 0.6 * s, rise: 0.5 * s, grow: 1.7, alpha: 0.45, jit: 1.4 * s });
    if (Math.random() < 0.35) T.get('star_04', true).emit(p, { col: RR(['#ffc61a', '#ffffff']), size: 0.7 * s, life: 0.35, spread: 2 * s, spin: 6, jit: 1.2 * s });
  },
  crew_ninja: (T, p, s) => {
    T.get('smoke_07', true).emit(p, { col: RR(['#5a2a8a', '#3a1a5a', '#7a1030']), size: 1.3 * s, life: 1.0, spread: 0.4 * s, rise: 0.5 * s, grow: 1.6, spin: 1, alpha: 0.35, jit: 1.4 * s });
    if (Math.random() < 0.6) T.get('circle_05', true).emit(p, { col: '#ff2d2d', size: 0.25 * s, life: 0.7, spread: 0.6 * s, rise: 0.8 * s, jit: 1.4 * s });
  },
});
export const CREW_SPRITES = ['flame_05', 'dirt_02', 'star_04', 'circle_05', 'smoke_07', 'spark_05', 'symbol_01', 'star_06', 'smoke_04'];
