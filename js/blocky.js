// Batter + pitcher built on Kenney's CC0 "Blocky Characters" (node-rigged: legs, torso, arms, head).
// Swing and pitching motions are procedural on those joints; idle / reactions use the pack's own clips.
import * as THREE from 'three';
import { character } from './assets.js?v=20261209184743';
import { makeBat } from './bats.js?v=20261209184743';
import { part } from './toon.js?v=20261209184743';
import { dressCrew } from './gear.js?v=20261209184743';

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

// Two-handed grip. Blocky arms are rigid boxes hinged at the shoulder, so each arm is aimed straight at its spot on the
// bat handle (fist centre on the bat), and the hands are nudged until both arms can reach. Right-handed: left hand
// at the bottom by the knob, right hand stacked above it. gripY = metres up the bat from the hands origin.
const ARM_FIST = { 'arm-left': new THREE.Vector3(0.2, -0.82, 0), 'arm-right': new THREE.Vector3(-0.2, -0.82, 0) };
const _t = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
function gripPoint(hands, y, out) { hands.updateMatrix(); return out.set(0, y, 0).applyMatrix4(hands.matrix); }
const _qa = new THREE.Quaternion();
function gripArms(root, arms = ['arm-left', 'arm-right'], nudge = true, w = null) {
  const { c, hands, gripY } = root.userData, P = c.parts;
  const ys = arms.map(n => gripY[n === 'arm-left' ? 0 : 1]);
  if (nudge) for (let it = 0; it < 8; it++) {
    const shift = _e.set(0, 0, 0);
    arms.forEach((n, i) => {
      const arm = P[n], L = ARM_FIST[n].length();
      _d.subVectors(gripPoint(hands, ys[i], _t), arm.position); const dist = _d.length();
      shift.addScaledVector(_d.normalize(), (L - dist) / arms.length);
    });
    hands.position.add(shift);
    if (shift.lengthSq() < 1e-8) break;
  }
  arms.forEach((n, i) => {
    const arm = P[n];
    _d.subVectors(gripPoint(hands, ys[i], _t), arm.position).normalize();
    _qa.setFromUnitVectors(_e.copy(ARM_FIST[n]).normalize(), _d);
    if (w && w[i] < 1) arm.quaternion.slerp(_qa, w[i]); else arm.quaternion.copy(_qa);
  });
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
  root.userData.gripY = [0.0, 0.17]; root.userData.armFist = ARM_FIST; root.userData.batY = batMesh.position.y;
  setBatterPose(root, 0, -1);
  return root;
}

// Swing keyframes in the body frame (torso's parent: +z toward the plate, +x toward the pitcher, -x toward the catcher,
// units = model units, shoulders at y≈1.8). hands = grip origin, dir = bat direction (knob → barrel), yaw = torso turn.
// Swing keys are in swingT (0 → 1.1); the game makes contact at swingT 0.6, so the bat is level over the plate there.
const BK = (t, pos, dir, yaw) => ({ t, pos: new THREE.Vector3(...pos), q: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize()), yaw });
const STANCE = BK(0, [-0.45, 1.55, 0.45], [-0.8, 1, -0.15], -0.35);
const LOADED = BK(0, [-0.6, 1.6, 0.38], [-1, 0.8, -0.25], -0.7);
const SWING = [LOADED,
  BK(0.3, [-0.25, 1.3, 0.55], [-0.9, 0.25, -0.3], -0.25),   // hands drop and drive, barrel lags flat behind
  BK(0.6, [0.12, 1.15, 0.62], [0.25, -0.08, 1], 0.6),        // contact: bat level over the plate
  BK(0.8, [0.45, 1.25, 0.45], [0.95, 0.15, 0.2], 1.3),       // extension toward the pitcher
  BK(1.1, [0.42, 1.75, -0.1], [-0.35, 0.45, -1], 1.9)];      // finish: wrapped over the front shoulder
const HERO = BK(0, [-0.55, 1.45, 0.65], [-0.15, 0.85, -0.5], 0);
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _yq = new THREE.Quaternion(), _Y = new THREE.Vector3(0, 1, 0);
function placeBat(root, pos, q, yaw) {
  const { c, hands } = root.userData, torso = c.parts.torso;
  torso.rotation.y = yaw;
  _yq.setFromAxisAngle(_Y, -yaw);
  hands.position.copy(pos).sub(torso.position).applyQuaternion(_yq);
  hands.quaternion.copy(_yq).multiply(q);
}
function blendKeys(A, B, k) {
  _p.lerpVectors(A.pos, B.pos, k); _q.slerpQuaternions(A.q, B.q, k);
  return lerp(A.yaw, B.yaw, k);
}

export function setBatterPose(root, load = 0, swingT = -1) {
  const { c } = root.userData;
  const P = c.parts;
  restore(c, JOINTS);
  const legL = P['leg-left'], legR = P['leg-right'];
  legL.rotation.z = 0.18; legR.rotation.z = -0.18;
  if (swingT < 0) {
    // stance → loaded: hands by the back shoulder, bat cocked
    const yaw = blendKeys(STANCE, LOADED, load);
    placeBat(root, _p, _q, yaw);
    legL.rotation.z = 0.18 + 0.45 * load;
    c.holder.position.y = -0.03 * load;
  } else {
    const t = Math.min(SWING[SWING.length - 1].t, swingT);
    let i = 0; while (i < SWING.length - 2 && t > SWING[i + 1].t) i++;
    const A = SWING[i], B = SWING[i + 1], k = THREE.MathUtils.clamp((t - A.t) / (B.t - A.t), 0, 1);
    const yaw = blendKeys(A, B, k);
    placeBat(root, _p, _q, yaw);
    const s = ease(Math.min(1, swingT / 0.8));
    legL.rotation.z = lerp(0.6, 0.12, Math.min(1, s * 2));
    legR.rotation.z = -0.18; legR.rotation.y = s * 0.6;
    c.holder.position.y = 0;
  }
  root.userData.twoHands = true;
  gripArms(root);
}

// Locker pose: standing tall facing forward, bat resting on the right shoulder. b = breathing 0..1.
export function setHeroPose(root, b = 0) {
  const { c, handsRest } = root.userData;
  const P = c.parts;
  restore(c, JOINTS);
  // right fist low in front of the chest, barrel leaning back onto the right shoulder
  placeBat(root, HERO.pos, HERO.q, 0.05 * b);
  P['arm-left'].rotation.set(0.05 * b, 0, 0.12);
  P['leg-left'].rotation.z = 0.08; P['leg-right'].rotation.z = -0.08;
  P.head.rotation.y = -0.1 + 0.08 * b;
  c.holder.position.y = 0.01 * b;
  root.userData.twoHands = false;
  gripArms(root, ['arm-right']);
  return handsRest;
}
// Snapshot / blend of a batter's joint state (for smooth moves between the locker pose and the stance).
const SNAP = [...JOINTS];
export function snapPose(root) {
  const { c, hands } = root.userData, torso = c.parts.torso;
  // bat in the body frame (undo the torso turn) so blends move it along a short, natural arc
  const yaw = torso.rotation.y; _yq.setFromAxisAngle(_Y, yaw);
  const bp = hands.position.clone().applyQuaternion(_yq).add(torso.position), bq = _yq.clone().multiply(hands.quaternion);
  return { q: SNAP.map(n => c.parts[n].quaternion.clone()), p: SNAP.map(n => c.parts[n].position.clone()), bp, bq, yaw, y: c.holder.position.y, two: root.userData.twoHands ? 1 : 0 };
}
export function blendPose(root, A, B, k) {
  const { c } = root.userData;
  SNAP.forEach((n, i) => { c.parts[n].quaternion.slerpQuaternions(A.q[i], B.q[i], k); c.parts[n].position.lerpVectors(A.p[i], B.p[i], k); });
  c.holder.position.y = lerp(A.y, B.y, k);
  _p.lerpVectors(A.bp, B.bp, k); _q.slerpQuaternions(A.bq, B.bq, k);
  placeBat(root, _p, _q, lerp(A.yaw, B.yaw, k));
  // keep the fists on the handle while blending: right hand always, left hand fading on/off the bat
  gripArms(root, ['arm-right'], true);
  gripArms(root, ['arm-left'], false, [lerp(A.two ?? 0, B.two ?? 0, k)]);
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
