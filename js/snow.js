// Falling snow for the city (stadium and ride). Flakes live in a box that wraps around a moving centre,
// so they fill the view however far the ball flies, and still stream past with real parallax.
import * as THREE from 'three';

let flakeTex = null;
function tex() {
  if (flakeTex) return flakeTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  flakeTex = new THREE.CanvasTexture(c);
  return flakeTex;
}

export class Snow {
  // box: [width, height, depth] around the centre; size: flake size in metres
  // maxPx: biggest a flake may draw (CSS px), so one drifting past the lens never becomes a white blob that looks like the ball
  constructor(scene, { count = 1800, box = [120, 60, 120], size = 0.35, fall = 3.2, maxPx = 10 } = {}) {
    this.box = box; this.fall = fall; this.n = count;
    this.pos = new Float32Array(count * 3); this.phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.pos[i * 3] = (Math.random() - 0.5) * box[0];
      this.pos[i * 3 + 1] = Math.random() * box[1];
      this.pos[i * 3 + 2] = (Math.random() - 0.5) * box[2];
      this.phase[i] = Math.random() * 6.28;
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = new THREE.PointsMaterial({ size, map: tex(), transparent: true, depthWrite: false, opacity: 0.9, sizeAttenuation: true, fog: true });
    const cap = maxPx * Math.min(2, window.devicePixelRatio || 1);
    this.mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>\n  gl_PointSize = min(gl_PointSize, ${cap.toFixed(1)});`);
    };
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.t = 0;
  }
  // c: point the snow box is centred on (x, z); y is measured from the ground up
  update(dt, c) {
    this.t += dt;
    const [W, H, D] = this.box, P = this.pos, base = Math.max(0, c.y - H * 0.5);
    for (let i = 0; i < this.n; i++) {
      const k = i * 3;
      P[k + 1] -= this.fall * dt * (0.7 + (i % 5) * 0.12);
      P[k] += Math.sin(this.t * 0.9 + this.phase[i]) * 0.6 * dt;
      // wrap into the box around the centre
      let dx = P[k] - c.x; if (dx > W / 2) P[k] -= W; else if (dx < -W / 2) P[k] += W;
      let dz = P[k + 2] - c.z; if (dz > D / 2) P[k + 2] -= D; else if (dz < -D / 2) P[k + 2] += D;
      if (P[k + 1] < base) P[k + 1] += H; else if (P[k + 1] > base + H) P[k + 1] -= H;
    }
    this.geo.attributes.position.needsUpdate = true;
  }
  dispose() { this.points.parent?.remove(this.points); this.geo.dispose(); this.mat.dispose(); }
}
