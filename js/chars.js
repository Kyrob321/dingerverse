// Chunky low-poly characters built from primitives, animated procedurally.
import * as THREE from 'three';
import { part, toon, outline } from './toon.js?v=20261209184743';

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const sph = (r, ws = 14, hs = 10) => new THREE.SphereGeometry(r, ws, hs);
const cyl = (r1, r2, h, s = 10) => new THREE.CylinderGeometry(r1, r2, h, s);

function pivot(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

export function buildBat(col, glow) {
  const g = new THREE.Group();
  const handle = part(cyl(0.022, 0.028, 0.45), '#3a2416', 0.012);
  handle.position.y = 0.22;
  const barrel = part(cyl(0.045, 0.028, 0.5), col, 0.014, glow ? { emissive: glow, ei: 0.8 } : undefined);
  barrel.position.y = 0.68;
  const knob = part(cyl(0.035, 0.035, 0.03), '#3a2416', 0.01);
  g.add(handle, barrel, knob);
  if (glow) {
    const halo = new THREE.Mesh(cyl(0.075, 0.05, 0.55), new THREE.MeshBasicMaterial({ color: glow, transparent: true, opacity: 0.25, depthWrite: false }));
    halo.position.y = 0.68; g.add(halo);
  }
  return g;
}

// Batter rig. Faces +X (toward the plate from the left batter's box).
export function buildBatter(crew, bat, bighead = false) {
  const root = new THREE.Group();
  const hips = pivot(root, 0, 0.95, 0);
  const pants = '#f4f1ea';
  // legs
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = pivot(hips, 0, 0, s * 0.16);
    const thigh = part(box(0.2, 0.5, 0.2), pants, 0.03); thigh.position.y = -0.25; hip.add(thigh);
    const knee = pivot(hip, 0, -0.5, 0);
    const shin = part(box(0.18, 0.45, 0.18), crew.jersey, 0.03); shin.position.y = -0.22; knee.add(shin);
    const shoe = part(box(0.3, 0.1, 0.18), '#111111', 0.025); shoe.position.set(0.06, -0.45, 0); knee.add(shoe);
    legs.push({ hip, knee });
  }
  const torso = pivot(hips, 0, 0.02, 0);
  const chest = part(box(0.36, 0.62, 0.56), crew.jersey, 0.035); chest.position.y = 0.32; torso.add(chest);
  const belt = part(box(0.38, 0.08, 0.58), crew.trim, 0.02); belt.position.y = 0.02; torso.add(belt);
  // number stripe
  const stripe = part(box(0.37, 0.07, 0.57), crew.trim, 0); stripe.position.y = 0.5; torso.add(stripe);
  // head
  const hs = bighead ? 2.1 : 1;
  const neck = pivot(torso, 0, 0.68, 0);
  const head = new THREE.Group(); head.scale.setScalar(hs); head.position.y = 0.1 * hs; neck.add(head);
  const skull = part(crew.robot ? box(0.3, 0.3, 0.3) : sph(0.17), crew.skin, 0.03);
  skull.position.y = 0.08; head.add(skull);
  if (crew.snout) { const sn = part(box(0.3, 0.1, 0.14), crew.skin, 0.02); sn.position.set(0.2, 0.03, 0); head.add(sn); }
  if (crew.beard) { const bd = part(box(0.12, 0.22, 0.26), crew.beard, 0.02); bd.position.set(0.11, -0.04, 0); head.add(bd); }
  if (crew.hair) { const hr = part(box(0.16, 0.3, 0.26), crew.hair, 0.02); hr.position.set(-0.12, -0.02, 0); head.add(hr); }
  // eyes (looking toward pitcher = -Z when batter faces +X... eyes on the side facing camera-ish)
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(sph(0.03, 8, 6), toon('#111111'));
    eye.position.set(0.15, 0.1, s * 0.06 - 0.02); head.add(eye);
  }
  const helm = part(new THREE.SphereGeometry(0.19, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), crew.helmet, 0.03);
  helm.position.y = 0.1; head.add(helm);
  const brim = part(box(0.16, 0.025, 0.2), crew.helmet, 0.015); brim.position.set(0.18, 0.11, 0); head.add(brim);
  const flap = part(box(0.1, 0.12, 0.04), crew.helmet, 0.015); flap.position.set(0, 0.04, -0.19); head.add(flap);
  // arms: both from shoulders, hands meet at bat handle
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = pivot(torso, 0, 0.55, s * 0.32);
    const up = part(box(0.14, 0.36, 0.14), crew.jersey, 0.025); up.position.y = -0.18; sh.add(up);
    const el = pivot(sh, 0, -0.36, 0);
    const fo = part(box(0.12, 0.32, 0.12), crew.skin, 0.025); fo.position.y = -0.16; el.add(fo);
    const glove = part(box(0.13, 0.13, 0.13), crew.trim, 0.02); glove.position.y = -0.35; el.add(glove);
    arms.push({ sh, el });
  }
  // bat lives in a "hands" pivot attached to torso so swing = torso + hands rotation
  const hands = pivot(torso, 0.25, 0.42, 0);
  const batMesh = buildBat(bat.col, bat.glow);
  hands.add(batMesh);
  root.userData = { hips, torso, legs, arms, hands, bat: batMesh, neck, head, t: 0 };
  setBatterPose(root, 0);
  return root;
}

// pose: 0 = stance, 1 = loaded, 'swing' via swingT 0..1
export function setBatterPose(root, load = 0, swingT = -1) {
  const u = root.userData;
  const { torso, hands, legs, arms, hips } = u;
  // stance
  legs[0].hip.rotation.z = 0.15; legs[1].hip.rotation.z = -0.1;
  legs[0].knee.rotation.z = -0.3; legs[1].knee.rotation.z = -0.25;
  hips.position.y = 0.92 - 0.04 * load;
  let tw, bt, bz;
  if (swingT < 0) {
    // bat up over back shoulder, cocked
    tw = -0.35 - 0.35 * load;           // torso twist (around Y), negative = away from pitcher
    bt = 1.9 + 0.2 * load;              // bat tilt back
    bz = 0.5;
    legs[1].hip.rotation.x = -0.25 * load; // stride leg lift
  } else {
    const s = easeSwing(swingT);
    tw = -0.7 + s * 3.3;
    bt = 2.1 - s * 0.6;
    bz = 0.5 - s * 0.9;
    legs[1].hip.rotation.x = 0;
    hips.rotation.y = s * 0.9;
  }
  if (swingT < 0) hips.rotation.y = 0;
  torso.rotation.y = tw;
  hands.rotation.set(bt * 0.15, 0, bt);
  hands.rotation.x = bz;
  // arms point to the hands
  for (const a of arms) { a.sh.rotation.z = -1.0; a.el.rotation.z = -0.9; a.sh.rotation.x = 0.0; }
}
function easeSwing(t) { return t < 1 ? 1 - Math.pow(1 - t, 3) : 1; }

// Pitcher rig. Faces +Z (toward home).
export function buildPitcher(p, bighead = false) {
  const root = new THREE.Group();
  const hips = pivot(root, 0, 1.0, 0);
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = pivot(hips, s * 0.17, 0, 0);
    const th = part(box(0.22, 0.52, 0.22), '#f4f1ea', 0.03); th.position.y = -0.26; hip.add(th);
    const knee = pivot(hip, 0, -0.52, 0);
    const sh = part(box(0.2, 0.46, 0.2), p.jersey, 0.03); sh.position.y = -0.23; knee.add(sh);
    const shoe = part(box(0.2, 0.1, 0.32), '#111111', 0.025); shoe.position.set(0, -0.46, 0.06); knee.add(shoe);
    legs.push({ hip, knee });
  }
  const torso = pivot(hips, 0, 0.02, 0);
  const chest = part(box(0.62, 0.66, 0.4), p.jersey, 0.035); chest.position.y = 0.34; torso.add(chest);
  const hs = bighead ? 2 : 1.25;
  const neck = pivot(torso, 0, 0.72, 0);
  const head = new THREE.Group(); head.scale.setScalar(hs); head.position.y = 0.12 * hs; neck.add(head);
  const skull = part(sph(0.18), p.skin, 0.03); skull.position.y = 0.06; head.add(skull);
  const cap = part(new THREE.SphereGeometry(0.19, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), p.jersey, 0.025); cap.position.y = 0.1; head.add(cap);
  const brim = part(box(0.22, 0.025, 0.18), p.jersey, 0.015); brim.position.set(0, 0.1, 0.17); head.add(brim);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(sph(0.032, 8, 6), toon('#111111'));
    eye.position.set(s * 0.065, 0.08, 0.15); head.add(eye);
    const brow = new THREE.Mesh(box(0.08, 0.02, 0.02), toon('#111111'));
    brow.position.set(s * 0.065, 0.135, 0.165); brow.rotation.z = s * 0.35; head.add(brow);
  }
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = pivot(torso, s * 0.4, 0.58, 0);
    const up = part(box(0.15, 0.38, 0.15), p.jersey, 0.025); up.position.y = -0.19; sh.add(up);
    const el = pivot(sh, 0, -0.38, 0);
    const fo = part(box(0.13, 0.34, 0.13), p.skin, 0.025); fo.position.y = -0.17; el.add(fo);
    if (s < 0) { const mitt = part(box(0.2, 0.22, 0.1), '#7a3e12', 0.02); mitt.position.y = -0.38; el.add(mitt); }
    arms.push({ sh, el });
  }
  const ball = part(sph(0.05, 10, 8), '#ffffff', 0.012);
  ball.position.y = -0.4; arms[1].el.add(ball);
  root.userData = { hips, torso, legs, arms, ball, neck };
  setPitcherPose(root, 0);
  return root;
}

// t: 0 idle, 0..1 windup→release (release at 0.78), >1 follow through
export function setPitcherPose(root, t) {
  const { hips, torso, legs, arms } = root.userData;
  const L = legs[0], R = legs[1], gloveArm = arms[0], throwArm = arms[1];
  hips.position.y = 1.0; hips.position.z = 0; torso.rotation.set(0, 0, 0);
  L.hip.rotation.set(0, 0, 0); L.knee.rotation.set(0, 0, 0); R.hip.rotation.set(0, 0, 0); R.knee.rotation.set(0, 0, 0);
  gloveArm.sh.rotation.set(0.3, 0, 0.2); gloveArm.el.rotation.set(-1.2, 0, 0);
  throwArm.sh.rotation.set(0.3, 0, -0.2); throwArm.el.rotation.set(-1.2, 0, 0);
  if (t <= 0) return;
  if (t < 0.45) { // leg kick
    const k = t / 0.45;
    L.hip.rotation.x = -1.4 * k; L.knee.rotation.x = 1.6 * k;
    torso.rotation.y = -0.9 * k;
    hips.position.y = 1.0 + 0.05 * k;
  } else if (t < 0.78) { // stride + arm back
    const k = (t - 0.45) / 0.33;
    L.hip.rotation.x = -1.4 + 1.0 * k; L.knee.rotation.x = 1.6 - 1.4 * k;
    hips.position.z = 0.5 * k;
    torso.rotation.y = -0.9 + 0.4 * k;
    throwArm.sh.rotation.set(-2.6 * k, 0, -0.6 * k); throwArm.el.rotation.x = -0.6;
  } else { // release + follow
    const k = Math.min(1, (t - 0.78) / 0.3);
    L.hip.rotation.x = -0.4 + 0.1 * k; L.knee.rotation.x = 0.2;
    R.hip.rotation.x = 0.6 * k; R.knee.rotation.x = 0.9 * k;
    hips.position.z = 0.5 + 0.2 * k;
    torso.rotation.y = -0.5 + 0.9 * k; torso.rotation.x = 0.5 * k;
    throwArm.sh.rotation.set(-2.6 + 3.6 * k, 0, -0.6 + 0.4 * k); throwArm.el.rotation.x = -0.2;
  }
}

// Crowd: instanced little fans in team colours, bounce on homers.
export function buildCrowd(positions, colors) {
  const geo = new THREE.BoxGeometry(0.7, 1.1, 0.5);
  const mat = new THREE.MeshToonMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, positions.length);
  const headGeo = new THREE.SphereGeometry(0.3, 8, 6);
  const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshToonMaterial({ color: 0xffffff }), positions.length);
  const skins = ['#f2c7a5', '#c98e5a', '#8a5a3a', '#e0a679', '#79c84a', '#6ed3ff'];
  const c = new THREE.Color(), m = new THREE.Matrix4();
  positions.forEach((p, i) => {
    m.makeTranslation(p.x, p.y, p.z); mesh.setMatrixAt(i, m);
    m.makeTranslation(p.x, p.y + 0.85, p.z); heads.setMatrixAt(i, m);
    mesh.setColorAt(i, c.set(colors[i % colors.length]));
    heads.setColorAt(i, c.set(skins[(i * 7) % skins.length]));
  });
  const g = new THREE.Group(); g.add(mesh, heads);
  g.userData = { mesh, heads, positions, phase: positions.map(() => Math.random() * 6.28), hype: 0 };
  return g;
}
const _m = new THREE.Matrix4();
export function animateCrowd(g, t, dt) {
  const u = g.userData;
  u.hype = Math.max(0, u.hype - dt * 0.4);
  const amp = 0.05 + u.hype * 0.9;
  u.positions.forEach((p, i) => {
    const y = p.y + Math.max(0, Math.sin(t * (6 + u.hype * 6) + u.phase[i])) * amp;
    _m.makeTranslation(p.x, y, p.z); u.mesh.setMatrixAt(i, _m);
    _m.makeTranslation(p.x, y + 0.85, p.z); u.heads.setMatrixAt(i, _m);
  });
  u.mesh.instanceMatrix.needsUpdate = true; u.heads.instanceMatrix.needsUpdate = true;
}
