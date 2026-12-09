// Loads the Blender-built CC0 model libraries (Kenney packs) and hands out toon-styled clones.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OUTLINE } from './toon.js?v=20261209115252';

const loader = new GLTFLoader();
// Models ship as base64 text (*.glb.txt): the artifact host serves text but not .glb. Decode, then parse.
async function loadGlb(url) {
  const res = await fetch(url + '.txt');
  if (!res.ok) throw new Error('model ' + url + ': HTTP ' + res.status);
  const bin = atob((await res.text()).trim());
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  // Hide createImageBitmap while the parser is built so GLTFLoader uses <img> for embedded textures
  // (img-src blob: is allowed on the artifact host; fetch(blob:) may not be).
  const cib = self.createImageBitmap;
  try { self.createImageBitmap = undefined; return loader.parseAsync(buf.buffer, url.slice(0, url.lastIndexOf('/') + 1)); }
  finally { self.createImageBitmap = cib; }
}
const texLoader = new THREE.TextureLoader();
const LIBS = ['city', 'moon', 'ice', 'junk', 'lava'];
const lib = {};          // lib[name][key] = Object3D (template)
let manifest = {};
let charGltf = null;
const skins = {};

let grad = null;
function gradientMap() {
  if (grad) return grad;
  const d = new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
  grad = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  return grad;
}

export async function loadAll(onProgress) {
  let done = 0; const total = LIBS.length + 2;
  const tick = () => onProgress?.(++done / total);
  const mp = fetch('assets/manifest.json').then(r => r.json()).then(j => { manifest = j; tick(); });
  const libs = LIBS.map(name => loadGlb(`assets/${name}.glb`).then(g => {
    lib[name] = {};
    g.scene.traverse(o => { if (o.isMesh && o.parent === g.scene) lib[name][o.name] = o; });
    // some exports wrap meshes in a node of the same name
    for (const c of g.scene.children) if (!lib[name][c.name]) lib[name][c.name] = c;
    tick();
  }));
  const ch = loadGlb('assets/chars/character.glb').then(g => { charGltf = g; tick(); });
  await Promise.all([mp, ch, ...libs]);
}

export const has = (l, k) => !!lib[l]?.[k];
export const keys = l => Object.keys(lib[l] || {});
export const size = (l, k) => manifest[l]?.[k]?.size || [1, 1, 1];

const matCache = new Map();
function toonFrom(m, tint, emissive) {
  const key = m.uuid + (tint || '') + (emissive || '');
  if (matCache.has(key)) return matCache.get(key);
  const t = new THREE.MeshToonMaterial({ gradientMap: gradientMap(), map: m.map || null, color: m.color ? m.color.clone() : new THREE.Color(1, 1, 1), transparent: m.transparent, opacity: m.opacity });
  if (tint) t.color.multiply(new THREE.Color(tint));
  if (emissive) { t.emissive = new THREE.Color(emissive); t.emissiveIntensity = 0.5; }
  matCache.set(key, t);
  return t;
}

// opts: { height | width | scale, tint, outline (world units), emissive }
export function get(l, k, opts = {}) {
  const src = lib[l]?.[k];
  if (!src) return new THREE.Group();
  const o = src.clone(true);
  o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
  const [w, h] = size(l, k);
  let s = opts.scale || 1;
  if (opts.height) s = opts.height / h; else if (opts.width) s = opts.width / w;
  const wrap = new THREE.Group();
  const meshes = []; o.traverse(m => { if (m.isMesh) meshes.push(m); });
  meshes.forEach(m => {
    m.userData.shared = true; // geometry belongs to the library; never dispose per ride
    m.material = Array.isArray(m.material) ? m.material.map(x => toonFrom(x, opts.tint, opts.emissive)) : toonFrom(m.material, opts.tint, opts.emissive);
    if (opts.outline !== 0) {
      const hull = new THREE.Mesh(m.geometry, OUTLINE);
      hull.userData.shared = true;
      // outline thickness in model space: world thickness / scale
      m.geometry.computeBoundingSphere();
      const r = m.geometry.boundingSphere.radius || 1;
      hull.scale.setScalar(1 + (opts.outline ?? Math.min(0.6, Math.max(0.03, 0.012 * h * s))) / s / r);
      hull.position.copy(m.geometry.boundingSphere.center).multiplyScalar(-(hull.scale.x - 1));
      hull.raycast = () => {};
      m.add(hull);
    }
  });
  o.scale.setScalar(s);
  wrap.add(o);
  wrap.userData.size = [w * s, h * s, size(l, k)[2] * s];
  return wrap;
}

// ---------- characters (Kenney Blocky Characters, node-rigged) ----------
const skinWait = {};
// resolves once a character skin texture has loaded (for still renders)
export const skinReady = letter => { skin(letter); return skinWait[letter]; };
export function skin(letter) {
  if (!skins[letter]) {
    let done; skinWait[letter] = new Promise(r => { done = r; });
    const t = texLoader.load(`assets/chars/Textures/texture-${letter}.png`, () => done(), undefined, () => done());
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    skins[letter] = new THREE.MeshToonMaterial({ map: t, gradientMap: gradientMap() });
  }
  return skins[letter];
}

// Returns { root, parts: {torso, head, 'arm-left', ...}, mixer, actions, height }
export function character(letter, { height = 1.9, bighead = false } = {}) {
  const scene = charGltf.scene.clone(true);
  scene.traverse(o => { if (o.isMesh) o.userData.shared = true; });
  const parts = {};
  const mat = skin(letter);
  const all = []; scene.traverse(o => all.push(o));
  all.forEach(o => {
    if (o.name) parts[o.name] = o;
    if (o.isMesh) {
      o.material = mat;
      const hull = new THREE.Mesh(o.geometry, OUTLINE);
      o.geometry.computeBoundingSphere();
      const r = o.geometry.boundingSphere.radius || 1;
      hull.scale.setScalar(1 + 0.07 / r);
      hull.position.copy(o.geometry.boundingSphere.center).multiplyScalar(-(hull.scale.x - 1));
      o.add(hull);
    }
  });
  const box = new THREE.Box3().setFromObject(scene);
  const h = box.max.y - box.min.y;
  const root = new THREE.Group();
  const holder = new THREE.Group(); holder.add(scene);
  holder.scale.setScalar(height / h);
  root.add(holder);
  if (bighead && parts.head) parts.head.scale.multiplyScalar(1.5);
  const mixer = new THREE.AnimationMixer(scene);
  const actions = {};
  for (const clip of charGltf.animations) actions[clip.name] = mixer.clipAction(clip);
  // rest pose snapshot so procedural posing can start from it
  const rest = {};
  for (const k in parts) rest[k] = { p: parts[k].position.clone(), q: parts[k].quaternion.clone() };
  return { root, holder, parts, mixer, actions, rest, scale: height / h };
}
