// Locker-room crew previews: the crew's slugger on a diamond-plate turntable (ambientCG, CC0), taking practice
// swings with the equipped bat inside their aura. Shares the ball preview's renderer.
import * as THREE from 'three';
import { previewer, Trails, PREVIEW_BOOST, tex, glowTex, ballsReady } from './balls.js?v=20261209105635';
import { SwingRibbon } from './bats.js?v=20261209105635';
import { buildBatter, setBatterPose, setHeroPose, snapPose, blendPose } from './blocky.js?v=20261209105635';
import { CREW_SPRITES } from './gear.js?v=20261209105635';
import { BATS } from './data.js?v=20261209105635';
import { skinReady } from './assets.js?v=20261209105635';

const W = 240, H = 320; // hero canvas size (portrait)
let CV = null;
function stage() {
  if (CV) return CV;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 60);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a2b6b, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-2, 4, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 2.2); rim.position.set(2.5, 2, -3); scene.add(rim);
  // glow behind the batter in the crew colour
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: '#ffffff', transparent: true, depthWrite: false, opacity: 0.55 }));
  glow.scale.set(4.2, 4.2, 1); glow.position.set(0, 1.25, -1.6); scene.add(glow);
  // turntable: diamond plate disc with a glowing trim ring
  const table = new THREE.Group(); scene.add(table);
  const plate = tex('plate_color', { rep: [2, 2] }), norm = tex('plate_normal', { color: false, rep: [2, 2] });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.02, 0.2, 40),
    [new THREE.MeshStandardMaterial({ color: '#9aa0b4', metalness: 0.7, roughness: 0.45 }),
     new THREE.MeshStandardMaterial({ map: plate, normalMap: norm, metalness: 0.75, roughness: 0.4 }),
     new THREE.MeshStandardMaterial({ color: '#2a2438' })]);
  disc.position.y = -0.1; table.add(disc);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.99, 0.035, 8, 48), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.005; table.add(ring);
  const spin = new THREE.Group(); table.add(spin);
  CV = { scene, cam, glow, ring, table, disc, spin, trails: new Trails(scene, PREVIEW_BOOST), ribbon: null, batter: null, key: null, crew: null };
  return CV;
}
function setCrew(crew, batId) {
  const C = stage(), key = crew.id + '/' + batId;
  if (C.key === key) return C;
  if (C.batter) C.spin.remove(C.batter);
  const bat = BATS.find(b => b.id === batId) || BATS[0];
  C.batter = buildBatter(crew, bat, false);
  // batter faces +X; turn them toward the camera, a little open
  C.batter.rotation.y = -Math.PI / 2 + 0.25;
  C.batter.position.set(0.15, 0, 0);
  C.spin.add(C.batter);
  C.glow.material.color.set(crew.trim);
  C.ring.material.color.set(crew.trim);
  const bfx = C.batter.userData.bat.fx;
  C.ribbon?.dispose(); C.ribbon = new SwingRibbon(C.scene, bfx.ribbon, Math.max(0.5, bfx.ribbonA), 18);
  C.trails.clear(); C.key = key; C.crew = crew;
  return C;
}
// One loop (seconds): hero pose → step into the stance → load → swing → follow-through → back to hero.
const CYCLE = 5.2, FACE = -Math.PI / 2, SIDE = -Math.PI + 0.35;
const sm = k => k * k * (3 - 2 * k);
function pose(C, t) {
  const u = t % CYCLE, b = C.batter, breathe = 0.5 + 0.5 * Math.sin(t * 2.2);
  let rot = FACE, swing = false;
  if (u < 2.0) setHeroPose(b, breathe);
  else if (u < 2.6) {
    const k = sm((u - 2.0) / 0.6);
    setHeroPose(b, breathe); const A = snapPose(b); setBatterPose(b, 0, -1); const B = snapPose(b);
    blendPose(b, A, B, k); rot = FACE + (SIDE - FACE) * k;
  } else if (u < 3.05) { setBatterPose(b, sm((u - 2.6) / 0.45), -1); rot = SIDE; }
  else if (u < 4.2) { setBatterPose(b, 1, Math.min(1.6, (u - 3.05) / 0.3)); rot = SIDE; swing = u < 3.5; }
  else {
    const k = sm((u - 4.2) / 1.0);
    setBatterPose(b, 1, 1.6); const A = snapPose(b); setHeroPose(b, breathe); const B = snapPose(b);
    blendPose(b, A, B, k); rot = SIDE + (FACE - SIDE) * k;
  }
  b.rotation.y = rot + 0.25;
  return swing;
}

const thumbs = {};
// Head-and-shoulders portrait for the crew grid (cached per crew + bat).
export async function crewThumb(crew, batId) {
  const k = crew.id + '/' + batId;
  if (thumbs[k]) return thumbs[k];
  await ballsReady(); await skinReady(crew.skin);
  const P = previewer(); P.size(160, 160);
  const C = setCrew(crew, batId);
  C.trails.clear(); C.ribbon.clear();
  C.spin.rotation.y = 0; setHeroPose(C.batter, 0.5); C.batter.rotation.y = FACE + 0.45; C.batter.userData.gear?.tick?.(0.3);
  C.disc.visible = C.ring.visible = C.glow.visible = false;
  C.cam.aspect = 1; C.cam.fov = 30; C.cam.updateProjectionMatrix();
  C.cam.position.set(0.15, 1.75, 2.7); C.cam.lookAt(0.05, 1.5, 0);
  P.renderer.render(C.scene, C.cam);
  C.disc.visible = C.ring.visible = C.glow.visible = true;
  return (thumbs[k] = P.renderer.domElement.toDataURL('image/png'));
}

// Live hero preview, mounted into el until el leaves the page.
export function mountCrewPreview(el, crew, batId) {
  const P = previewer(), C = setCrew(crew, batId);
  P.size(W, H);
  C.cam.aspect = W / H; C.cam.fov = 30; C.cam.updateProjectionMatrix();
  C.cam.position.set(0, 1.45, 5.6); C.cam.lookAt(0, 1.0, 0);
  el.appendChild(P.renderer.domElement);
  cancelAnimationFrame(P.raf);
  let last = performance.now(), t = 0;
  const tip = new THREE.Vector3(), mid = new THREE.Vector3(), at = new THREE.Vector3();
  const loop = now => {
    if (!P.renderer.domElement.isConnected) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    C.spin.rotation.y = 0.2 * Math.sin(t * 0.5);
    C.disc.rotation.y = t * 0.4;
    const swinging = pose(C, t);
    const g = C.batter.userData.gear; g?.tick?.(t);
    C.scene.updateMatrixWorld(true);
    const bfx = C.batter.userData.bat.fx;
    if (swinging) { bfx.tip.getWorldPosition(tip); bfx.mid.getWorldPosition(mid); C.ribbon.push(mid, tip); if (bfx.trail) C.trails.emit(bfx.trail, tip, 0.35, 'bat'); } else C.trails.last.bat = null;
    bfx.tick?.(dt);
    C.ribbon.update(dt);
    if (g?.aura) { at.set((Math.random() - 0.5) * 1.0, 0.1 + Math.random() * 1.9, (Math.random() - 0.5) * 0.6); C.trails.emit(g.aura, at, 0.85, null); }
    C.trails.update(dt, C.cam, P.renderer.domElement.height);
    P.renderer.render(C.scene, C.cam);
    P.raf = requestAnimationFrame(loop);
  };
  P.raf = requestAnimationFrame(loop);
}

export function preloadCrews() {
  tex('plate_color', { rep: [2, 2] }); tex('plate_normal', { color: false, rep: [2, 2] });
  for (const n of CREW_SPRITES) tex('fx_' + n, { color: false });
}
export const _stage = () => CV; // dev/test hook
