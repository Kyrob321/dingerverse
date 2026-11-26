// Holiday dressing for the menus: a string of blinking lights across the top and light snow over the scene.
let el = null, cv = null, g = null, flakes = [], raf = 0, on = false, last = 0;
function build() {
  el = document.createElement('div'); el.id = 'xmas'; el.setAttribute('aria-hidden', 'true');
  const lights = document.createElement('div'); lights.className = 'lights';
  const cols = ['#ff2d4d', '#2bd96b', '#ffd23d', '#2b8cff', '#ff7eb6'];
  for (let i = 0; i < 16; i++) { const b = document.createElement('i'); b.style.setProperty('--c', cols[i % cols.length]); b.style.animationDelay = `${(i % 4) * 0.35}s`; b.style.setProperty('--y', `${Math.sin((i + 0.5) / 16 * Math.PI) * 16}px`); lights.appendChild(b); }
  cv = document.createElement('canvas'); g = cv.getContext('2d');
  el.append(cv, lights); document.body.appendChild(el);
}
function size() { const d = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * d; cv.height = innerHeight * d; g.setTransform(d, 0, 0, d, 0, 0); }
function loop(now) {
  if (!on) return;
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
  const W = innerWidth, H = innerHeight;
  if (cv.width !== Math.round(W * Math.min(2, devicePixelRatio || 1))) size();
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,.85)';
  for (const f of flakes) {
    f.y += f.v * dt; f.x += Math.sin(now / 1000 * f.w + f.p) * 14 * dt;
    if (f.y > H + 4) { f.y = -4; f.x = Math.random() * W; }
    g.globalAlpha = f.a; g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
  raf = requestAnimationFrame(loop);
}
export function xmasMenu(show) {
  if (show === on) return;
  if (!el) build();
  on = show; el.classList.toggle('on', show);
  cancelAnimationFrame(raf);
  if (show) {
    size();
    if (!flakes.length) flakes = Array.from({ length: 70 }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: 1 + Math.random() * 2.4, v: 18 + Math.random() * 40, w: 0.5 + Math.random(), p: Math.random() * 6, a: 0.5 + Math.random() * 0.5 }));
    last = performance.now(); raf = requestAnimationFrame(loop);
  }
}
