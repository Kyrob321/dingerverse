// Toon look: 3-step shading, black inverted-hull outlines, canvas textures.
import * as THREE from 'three';

let grad = null;
function gradientMap() {
  if (grad) return grad;
  const data = new Uint8Array([90, 90, 90, 255, 180, 180, 180, 255, 255, 255, 255, 255]);
  grad = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter;
  grad.needsUpdate = true;
  return grad;
}

const matCache = new Map();
export function toon(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!opts.unique && matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...opts.mat });
  if (opts.emissive) { m.emissive = new THREE.Color(opts.emissive); m.emissiveIntensity = opts.ei ?? 0.6; }
  if (!opts.unique) matCache.set(key, m);
  return m;
}

export const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x0e0b16, side: THREE.BackSide });

// Adds a black hull behind a mesh. thickness in world units.
export function outline(mesh, t = 0.04) {
  const g = mesh.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const r = g.boundingSphere.radius || 1;
  const o = new THREE.Mesh(g, OUTLINE);
  const s = 1 + t / r;
  o.scale.setScalar(s);
  o.raycast = () => {};
  mesh.add(o);
  return mesh;
}

// Convenience: toon mesh with outline.
export function part(geo, color, t = 0.04, opts) {
  const m = new THREE.Mesh(geo, toon(color, opts));
  if (t) outline(m, t);
  return m;
}

// ---------- canvas textures ----------
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function skyTex(top, bottom, stars = false) {
  return canvasTex(8, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, top); gr.addColorStop(1, bottom);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

export function starField(count = 600, radius = 900, color = 0xffffff) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    pos[i * 3] = s * Math.cos(th) * radius;
    pos[i * 3 + 1] = Math.abs(u) * radius * 0.9 + 20;
    pos[i * 3 + 2] = s * Math.sin(th) * radius;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ color, size: 2.2, sizeAttenuation: false, fog: false }));
}

// Grass with mow stripes.
export function grassTex(c1, c2) {
  const t = canvasTex(256, 256, (g, w, h) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? c1 : c2; g.fillRect(0, i * 32, w, 32); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Lava sea: dark crust plates with glowing cracks (tiles seamlessly).
export function lavaTex() {
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ffd000'; g.fillRect(0, 0, w, h);
    const R = mulberry(7), pts = [];
    for (let i = 0; i < 14; i++) pts.push([R() * w, R() * h]);
    const img = g.getImageData(0, 0, w, h), d = img.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let a = 1e9, b = 1e9;
      for (const [px, py] of pts) for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        const dx = x - px - ox * w, dy = y - py - oy * h, dd = dx * dx + dy * dy;
        if (dd < a) { b = a; a = dd; } else if (dd < b) b = dd;
      }
      const edge = Math.sqrt(b) - Math.sqrt(a), i = (y * w + x) * 4;
      if (edge < 3) { d[i] = 255; d[i + 1] = 200 + edge * 15; d[i + 2] = 40; }
      else if (edge < 7) { d[i] = 255; d[i + 1] = 90; d[i + 2] = 0; }
      else { const k = Math.min(1, (edge - 7) / 30); d[i] = 120 - 60 * k; d[i + 1] = 30 - 12 * k; d[i + 2] = 30; }
    }
    g.putImageData(img, 0, 0);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {}; c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt)));
  return '#' + c.getHexString();
}

// Skyscraper window texture.
export function windowTex(base, lit) {
  const t = canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let y = 6; y < h; y += 14) for (let x = 6; x < w; x += 14) {
      g.fillStyle = Math.random() < 0.55 ? lit : shade(base, -0.12);
      g.fillRect(x, y, 8, 9);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Text label sprite (for billboards, distance markers).
export function labelTex(text, bg, fg, w = 512, h = 256, font = 'Bungee') {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#0e0b16'; g.lineWidth = 16; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = h * 0.42;
    g.font = `${size}px ${font}, Impact, sans-serif`;
    while (g.measureText(text).width > w * 0.86 && size > 10) { size -= 4; g.font = `${size}px ${font}, Impact, sans-serif`; }
    g.fillText(text, w / 2, h / 2 + 4);
  });
}

// Ball skins.
export function ballTex(kind) {
  return canvasTex(256, 128, (g, w, h) => {
    if (kind === 'melon') {
      g.fillStyle = '#2f9e44'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#145a24';
      for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 14, h * .3, x - 10, h * .7, x + 6, h); g.lineTo(x + 16, h); g.bezierCurveTo(x, h * .7, x + 24, h * .3, x + 12, 0); g.fill(); }
    } else if (kind === 'disco') {
      for (let y = 0; y < h; y += 12) for (let x = 0; x < w; x += 12) {
        const v = 150 + Math.random() * 105 | 0;
        g.fillStyle = Math.random() < .08 ? '#ff3df0' : Math.random() < .08 ? '#00e0ff' : `rgb(${v},${v},${v + 10})`;
        g.fillRect(x, y, 11, 11);
      }
    } else if (kind === 'eye') {
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ff3b3b'; g.lineWidth = 2;
      for (let i = 0; i < 18; i++) { g.beginPath(); g.moveTo(Math.random() * w, Math.random() * h); g.quadraticCurveTo(Math.random() * w, Math.random() * h, w * .75, h / 2); g.stroke(); }
      g.fillStyle = '#1f6bff'; g.beginPath(); g.arc(w * .75, h / 2, 26, 0, 7); g.fill();
      g.fillStyle = '#000'; g.beginPath(); g.arc(w * .75, h / 2, 13, 0, 7); g.fill();
    } else if (kind === 'planet') {
      g.fillStyle = '#1f6bff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#25c26e';
      for (let i = 0; i < 14; i++) { g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 30, 8 + Math.random() * 18, Math.random() * 3, 0, 7); g.fill(); }
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
    } else {
      g.fillStyle = '#fbfaf5'; g.fillRect(0, 0, w, h);
      // seam with V stitches on both sides
      const Y = x => h / 2 + Math.sin(x / w * Math.PI * 2) * h * 0.3;
      g.strokeStyle = '#d8c9b8'; g.lineWidth = 2; g.beginPath();
      for (let x = 0; x <= w; x += 4) x ? g.lineTo(x, Y(x)) : g.moveTo(x, Y(x));
      g.stroke();
      g.strokeStyle = '#e0242b'; g.lineWidth = 2.6; g.lineCap = 'round';
      for (let x = 2; x < w; x += 7) {
        const y = Y(x), a = Math.atan2(Y(x + 1) - y, 1), nx = -Math.sin(a), ny = Math.cos(a), tx = Math.cos(a), ty = Math.sin(a);
        for (const side of [-1, 1]) { g.beginPath(); g.moveTo(x + nx * side * 2, y + ny * side * 2); g.lineTo(x + nx * side * 9 - tx * 3, y + ny * side * 9 - ty * 3); g.stroke(); }
      }
    }
  });
}

// Free a scene's GPU memory: geometries, materials and their textures. Safe for shared assets, since three re-uploads on next use.
export function disposeScene(root) {
  const seen = new Set();
  root.traverse(o => {
    o.geometry?.dispose?.();
    if (o.isInstancedMesh) o.dispose?.();
    for (const m of [].concat(o.material || [])) {
      if (!m || seen.has(m)) continue; seen.add(m);
      for (const k in m) if (m[k]?.isTexture) m[k].dispose();
      m.dispose();
    }
  });
}
