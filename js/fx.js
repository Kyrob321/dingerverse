// Particles, shake, hit-stop, trails. Scene-agnostic.
import * as THREE from 'three';

const MAX = 900;
export class Particles {
  constructor(scene) {
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX * 3);
    this.col = new Float32Array(MAX * 3);
    this.size = new Float32Array(MAX);
    this.vel = new Float32Array(MAX * 3);
    this.life = new Float32Array(MAX);
    this.max = new Float32Array(MAX);
    this.grav = new Float32Array(MAX);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    const mat = new THREE.ShaderMaterial({
      vertexColors: true, transparent: true, depthWrite: false,
      uniforms: { scale: { value: window.innerHeight / 2 } },
      vertexShader: `attribute float size; varying vec3 vC; void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=size*300./-mv.z; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vC; void main(){ vec2 p=gl_PointCoord-.5; float d=max(abs(p.x),abs(p.y)); if(d>.5) discard; float edge=step(.36,d); gl_FragColor=vec4(mix(vC,vec3(0.055,0.043,0.086),edge),1.); }`,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.i = 0;
  }
  burst(at, n, { color = '#ffffff', colors = null, speed = 10, size = 0.4, life = 0.8, grav = 9.8, up = 0, spread = 1 } = {}) {
    const c = new THREE.Color();
    for (let k = 0; k < n; k++) {
      const i = this.i = (this.i + 1) % MAX;
      this.pos[i * 3] = at.x; this.pos[i * 3 + 1] = at.y; this.pos[i * 3 + 2] = at.z;
      const th = Math.random() * 6.283, ph = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.4 + Math.random() * 0.6);
      this.vel[i * 3] = Math.sin(ph) * Math.cos(th) * s * spread;
      this.vel[i * 3 + 1] = Math.cos(ph) * s + up;
      this.vel[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * s * spread;
      c.set(colors ? colors[k % colors.length] : color);
      this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
      this.size[i] = size * (0.6 + Math.random() * 0.8);
      this.life[i] = this.max[i] = life * (0.6 + Math.random() * 0.6);
      this.grav[i] = grav;
    }
  }
  trail(at, color, size = 0.3, life = 0.35) {
    const i = this.i = (this.i + 1) % MAX;
    const c = new THREE.Color(color);
    this.pos[i * 3] = at.x + (Math.random() - .5) * .2; this.pos[i * 3 + 1] = at.y + (Math.random() - .5) * .2; this.pos[i * 3 + 2] = at.z;
    this.vel[i * 3] = (Math.random() - .5) * 2; this.vel[i * 3 + 1] = Math.random() * 2; this.vel[i * 3 + 2] = (Math.random() - .5) * 2;
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.size[i] = size; this.life[i] = this.max[i] = life; this.grav[i] = -2;
  }
  update(dt) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { this.size[i] = 0; continue; }
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const k = this.life[i] / this.max[i];
      if (k < 0.3) this.size[i] *= 0.9;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.size.fill(0); }
}

export class Shake {
  constructor() { this.amt = 0; this.off = new THREE.Vector3(); }
  kick(a) { this.amt = Math.max(this.amt, a); }
  update(dt) {
    this.amt = Math.max(0, this.amt - dt * 3);
    const a = this.amt * this.amt;
    this.off.set((Math.random() - .5) * a, (Math.random() - .5) * a, (Math.random() - .5) * a * 0.5);
    return this.off;
  }
}

export function vibrate(ms) { try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms); } catch { } }
