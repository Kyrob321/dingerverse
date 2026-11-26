// Batter + pitcher built on Kenney's CC0 "Blocky Characters" (node-rigged: legs, torso, arms, head).
// Swing and pitching motions are procedural on those joints; idle / reactions use the pack's own clips.
import * as THREE from 'three';
import { character } from './assets.js';
import { makeBat } from './bats.js';
import { part } from './toon.js';
import { dressCrew } from './gear.js';

const lerp = THREE.MathUtils.lerp;
const ease = t => t < 1 ? 1 - Math.pow(1 - t, 3) : 1;

const _v = new THREE.Vector3();
// world-units-per-local-unit of a joint (root at identity), and its mesh bounds in local units
function frame(root, node) {
  root.updateMatrixWorld(true);
  const ws = node.getWorldScale(_v).x;
  if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
  return { ws, bb: node.geometry.boundingBox };
}
function hat(root, head, color, big = 1, mat = null) {
  const { ws, bb } = frame(root, head);
  const w = (bb.max.x - bb.min.x), h = (bb.max.y - bb.min.y), d = (bb.max.z - bb.min.z);
  const t = 0.03 / ws;
  const helm = part(new THREE.BoxGeometry(w * 1.1, h * 0.34, d * 1.1), color, t);
  helm.position.set((bb.max.x + bb.min.x) / 2, bb.max.y - h * 0.08, (bb.max.z + bb.min.z) / 2);
  const brim = part(new THREE.BoxGeometry(w * 1.1, h * 0.09, d * 0.45 * big), color, t * 0.7);
  brim.position.set(helm.position.x, bb.max.y - h * 0.22, bb.max.z + d * 0.2);
  if (mat) { helm.material = mat; brim.material = mat; }
  head.add(helm, brim);
}

function restore(c, names) { for (const n of names) { const r = c.rest[n]; if (r) { c.parts[n].position.copy(r.p); c.parts[n].quaternion.copy(r.q); } } }
const JOINTS = ['torso', 'arm-left', 'arm-right', 'leg-left', 'leg-right', 'head'];

// Batter faces +X (toward the plate) from the left-hand box. Pitcher is at +X in the batter's local frame.
export function buildBatter(crew, bat, bighead = false) {
  const c = character(crew.skin, { height: 1.95, bighead });
  c.holder.rotation.y = Math.PI / 2;
  const hands = new THREE.Group();
  const tf = frame(c.root, c.parts.torso);
  const tb = tf.bb;
  hands.position.set(tb.min.x * 0.35, tb.min.y + (tb.max.y - tb.min.y) * 0.32, tb.max.z + (tb.max.z - tb.min.z) * 0.45);
  hands.scale.setScalar(1 / tf.ws);
  c.parts.torso.add(hands);
  const batMesh = makeBat(bat.id);
  batMesh.scale.set(1.5, 1.08, 1.5);
  batMesh.position.y = -0.12;
  hands.add(batMesh);
  const gear = dressCrew(c.root, c.parts, crew);
  hat(c.root, c.parts.head, crew.helmet || '#ff5a1f', 1, gear.helmet);
  const root = c.root;
  root.userData = { c, hips: c.holder, hands, bat: batMesh, kind: 'blocky', gear };
  root.userData.handsRest = hands.position.clone(); root.userData.tb = tb;
  setBatterPose(root, 0, -1);
  return root;
}

export function setBatterPose(root, load = 0, swingT = -1) {
  const { c, hands, handsRest } = root.userData;
  const P = c.parts;
  restore(c, JOINTS);
  if (handsRest) hands.position.copy(handsRest);
  const legL = P['leg-left'], legR = P['leg-right'], armL = P['arm-left'], armR = P['arm-right'], torso = P.torso;
  legL.rotation.z = 0.18; legR.rotation.z = -0.18;
  if (swingT < 0) {
    // stance → loaded
    torso.rotation.y = -0.35 - 0.35 * load;
    hands.rotation.set(-0.25 - 0.15 * load, 0, 0.55 + 0.2 * load, 'YXZ');
    legL.rotation.z = 0.18 + 0.45 * load;
    armL.rotation.set(-1.75, 0, -0.55); armR.rotation.set(-1.95, 0, 0.35);
    c.holder.position.y = -0.03 * load;
  } else {
    const s = ease(Math.min(1, swingT));
    torso.rotation.y = lerp(-0.7, 2.0, s);
    // bat: from cocked-up to flat through the zone, then wrapped around
    const k1 = Math.min(1, s / 0.55), k2 = Math.max(0, (s - 0.55) / 0.45);
    const rx = lerp(lerp(-0.4, Math.PI / 2, k1), Math.PI / 2 + 0.5, k2);
    const ry = lerp(lerp(0, -0.8, k1), -1.5, k2);
    const rz = lerp(0.75, 0, k1);
    hands.rotation.set(rx, ry, rz, 'YXZ');
    armL.rotation.set(lerp(-1.75, -1.5, s), 0, lerp(-0.55, -0.2, s));
    armR.rotation.set(lerp(-1.95, -1.4, s), 0, lerp(0.35, 0.6, s));
    legL.rotation.z = lerp(0.6, 0.12, Math.min(1, s * 2));
    legR.rotation.z = -0.18; legR.rotation.y = s * 0.6;
    c.holder.position.y = 0;
  }
}

// Locker pose: standing tall facing forward, bat resting on the right shoulder. b = breathing 0..1.
export function setHeroPose(root, b = 0) {
  const { c, hands, handsRest, tb } = root.userData;
  const P = c.parts;
  restore(c, JOINTS);
  const w = tb.max.x - tb.min.x, h = tb.max.y - tb.min.y, d = tb.max.z - tb.min.z;
  hands.position.set(tb.min.x - w * 0.05, tb.min.y + h * 0.62, tb.max.z + d * 0.35);
  hands.rotation.set(-0.55, 0, 0.5, 'YXZ');
  P['arm-right'].rotation.set(-1.15, 0, -0.15);
  P['arm-left'].rotation.set(0.05 * b, 0, 0.12);
  P['leg-left'].rotation.z = 0.08; P['leg-right'].rotation.z = -0.08;
  P.torso.rotation.y = 0.05 * b; P.head.rotation.y = -0.1 + 0.08 * b;
  c.holder.position.y = 0.01 * b;
  return handsRest;
}
// Snapshot / blend of a batter's joint state (for smooth moves between the locker pose and the stance).
const SNAP = [...JOINTS];
export function snapPose(root) {
  const { c, hands } = root.userData;
  return { q: SNAP.map(n => c.parts[n].quaternion.clone()), p: SNAP.map(n => c.parts[n].position.clone()), hq: hands.quaternion.clone(), hp: hands.position.clone(), y: c.holder.position.y };
}
export function blendPose(root, A, B, k) {
  const { c, hands } = root.userData;
  SNAP.forEach((n, i) => { c.parts[n].quaternion.slerpQuaternions(A.q[i], B.q[i], k); c.parts[n].position.lerpVectors(A.p[i], B.p[i], k); });
  hands.quaternion.slerpQuaternions(A.hq, B.hq, k); hands.position.lerpVectors(A.hp, B.hp, k);
  c.holder.position.y = lerp(A.y, B.y, k);
}

// Pitcher faces +Z (toward home).
export function buildPitcher(pc, bighead = false, boss = false) {
  const c = character(pc.skin || 'q', { height: boss ? 2.5 : 2.05, bighead });
  hat(c.root, c.parts.head, pc.jersey || '#1f6bff', 1.2);
  // ball in the throwing hand
  const af = frame(c.root, c.parts['arm-right']);
  const ball = part(new THREE.SphereGeometry(0.09 / af.ws, 10, 8), '#ffffff', 0.02 / af.ws);
  ball.position.set((af.bb.min.x + af.bb.max.x) / 2, af.bb.min.y - 0.04 / af.ws, (af.bb.min.z + af.bb.max.z) / 2 + 0.06 / af.ws);
  c.parts['arm-right'].add(ball);
  const root = c.root;
  root.userData = { c, ball, mode: 'idle', kind: 'blocky' };
  play(root, 'idle');
  return root;
}

export function play(root, name, once = false) {
  const { c } = root.userData;
  const a = c.actions[name]; if (!a) return;
  if (root.userData.current === name && !once) return;
  c.mixer.stopAllAction();
  a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = once; a.play();
  root.userData.current = name; root.userData.mode = 'clip';
}

export function tick(root, dt) { const u = root.userData; if (u.mode === 'clip') u.c.mixer.update(dt); }

// t: 0 idle, 0..0.78 windup → release, >0.78 follow through.
// Windup phases: come set (hands at chest) → leg kick → balance hold at the top → drive + arm whip.
export function setPitcherPose(root, t) {
  const u = root.userData, { c } = u, P = c.parts;
  if (t <= 0) { if (u.mode !== 'clip') play(root, 'idle'); return; }
  if (u.mode === 'clip') { c.mixer.stopAllAction(); u.mode = 'pose'; u.current = null; }
  restore(c, JOINTS);
  const legL = P['leg-left'], legR = P['leg-right'], armL = P['arm-left'], armR = P['arm-right'], torso = P.torso;
  c.holder.position.z = 0;
  const sm = k => k * k * (3 - 2 * k);
  if (t < 0.18) {
    // come set: hands meet at the chest
    const k = sm(t / 0.18);
    armL.rotation.x = -1.1 * k; armR.rotation.x = -1.0 * k; armL.rotation.z = -0.35 * k; armR.rotation.z = 0.35 * k;
    torso.rotation.y = -0.15 * k;
  } else if (t < 0.42) {
    // leg kick: knee up, turn away from the plate, hands rise
    const k = sm((t - 0.18) / 0.24);
    legL.rotation.x = -1.65 * k;
    torso.rotation.y = lerp(-0.15, -0.9, k);
    armL.rotation.x = lerp(-1.1, -1.4, k); armR.rotation.x = lerp(-1.0, -1.3, k); armL.rotation.z = -0.35; armR.rotation.z = 0.35;
    c.holder.position.y = 0.07 * k;
  } else if (t < 0.58) {
    // balance point: hold it, tiny bob
    const k = (t - 0.42) / 0.16;
    legL.rotation.x = -1.65 - Math.sin(k * Math.PI) * 0.12;
    torso.rotation.y = -0.9;
    armL.rotation.x = -1.4; armR.rotation.x = -1.3; armL.rotation.z = -0.35; armR.rotation.z = 0.35;
    c.holder.position.y = 0.07 + Math.sin(k * Math.PI) * 0.02;
  } else if (t < 0.78) {
    // drive: stride toward the plate, throwing arm comes over the top
    const k = (t - 0.58) / 0.2;
    legL.rotation.x = lerp(-1.65, -0.4, k);
    torso.rotation.y = lerp(-0.9, -0.5, k);
    armR.rotation.x = lerp(-0.6, 2.6, k * k); armR.rotation.z = lerp(0.35, -0.3, k);
    armL.rotation.x = lerp(-1.4, -1.5, k); armL.rotation.z = lerp(-0.35, 0, k);
    c.holder.position.y = lerp(0.07, 0, k);
    c.holder.position.z = 0.4 * k;
  } else {
    const k = Math.min(1, (t - 0.78) / 0.3);
    legL.rotation.x = -0.3;
    legR.rotation.x = lerp(0, 0.9, k);
    torso.rotation.y = lerp(-0.5, 0.5, k); torso.rotation.x = 0.35 * k;
    armR.rotation.x = lerp(2.6, -1.2, Math.min(1, k * 1.6)); armR.rotation.z = -0.3 + 0.3 * k;
    armL.rotation.x = lerp(-1.5, 0.3, k);
    c.holder.position.z = 0.4 + 0.25 * k;
    if (u.ball) u.ball.visible = false;
  }
  if (t < 0.78 && u.ball) u.ball.visible = true;
}
