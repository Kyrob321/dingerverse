// Christmas intro: a firework rocket goes up, explodes, and its sparks fly together to spell the greeting.
// Plain 2D canvas over everything; tap to skip ahead, tap again (or wait) to start the game.
import { sfx } from './audio.js?v=20261209105635';

const COLS = ['#ff2d4d', '#ff5a1f', '#ffd23d', '#ffffff', '#2bd96b', '#7ef9ff'];
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = k => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);

export function playIntro({ lines = ['MERRY', 'CHRISTMAS!'], onFade = null } = {}) {
  return new Promise(done => {
    const cv = document.createElement('canvas'); cv.id = 'intro';
    document.body.appendChild(cv);
    const g = cv.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 0, H = 0;
    const size = () => { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size();

    // ---- text layout: a 3-line greeting goes on 2 lines on wide screens; 2-line greetings stay 2 lines ----
    const wide = W / H > 1.1;
    const rows = wide && lines.length === 3 ? [lines[0] + ' ' + lines[1], lines[2]] : lines;
    const rowCol = rows.length === 3 ? ['#ff2d4d', '#ffd23d', '#2bd96b'] : ['#ff2d4d', '#2bd96b'];
    const layout = () => {
      const out = []; let y = H * (wide ? 0.36 : 0.3);
      rows.forEach((txt, i) => {
        const last = i === rows.length - 1;
        g.font = '100px Bungee';
        const w100 = g.measureText(txt).width;
        let fs = Math.min((W * (last ? 0.86 : 0.9)) / w100 * 100, H * (last ? 0.17 : 0.13));
        out.push({ txt, fs, y: y + fs * 0.5, col: rowCol[i] });
        y += fs * 1.18;
      });
      return out;
    };
    const L = layout();
    // sample the text into target points
    const off = document.createElement('canvas'); off.width = W; off.height = H;
    const og = off.getContext('2d'); og.textAlign = 'center'; og.textBaseline = 'middle';
    L.forEach((r, i) => { og.font = `${r.fs}px Bungee`; og.fillStyle = '#fff'; og.fillText(r.txt, W / 2, r.y); });
    const img = og.getImageData(0, 0, W, H).data;
    const step = Math.max(3, Math.round(Math.min(W, H) / 120));
    const targets = [];
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) if (img[(y * W + x) * 4 + 3] > 128) {
      const row = L.reduce((best, r, i) => Math.abs(r.y - y) < Math.abs(L[best].y - y) ? i : best, 0);
      targets.push({ x: x + rnd(-0.6, 0.6), y: y + rnd(-0.6, 0.6), col: L[row].col });
    }
    targets.sort(() => Math.random() - 0.5);
    const tgt = targets.slice(0, 2200);

    // ---- scene ----
    const stars = Array.from({ length: 90 }, () => ({ x: Math.random() * W, y: Math.random() * H * 0.8, r: rnd(0.4, 1.6), p: Math.random() * 6 }));
    const snow = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: rnd(1, 3), v: rnd(20, 55), d: Math.random() * 6 }));
    const ox = W / 2, oy = H * (wide ? 0.42 : 0.4); // explosion point
    const unit = Math.min(W, H) / 400;
    let sparks = [];   // the big burst (some of these become the letters)
    let extra = [];    // side fireworks + rocket trail
    const burst = (x, y, n, sp, cols, life = 1.4) => { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = rnd(0.2, 1) * sp * unit; extra.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, l0: life, col: cols[(Math.random() * cols.length) | 0], r: rnd(1, 2.4) }); } };

    let t = 0, last = performance.now(), boomed = false, formed = false, ending = false, fade = 1, shake = 0, flash = 0, nextFw = 3.4, crackled = 0, sang = false;
    const BOOM = 1.05, GATHER = 1.75, FORM = 3.0, AUTO = 9.5;
    sfx.rocket();

    const explode = () => {
      boomed = true; shake = 1; flash = 1;
      sfx.boom(); sfx.crackle(20);
      const n = Math.max(tgt.length, 900);
      sparks = Array.from({ length: n }, (_, i) => {
        const a = Math.random() * Math.PI * 2, s = Math.pow(Math.random(), 0.6) * 16 * unit;
        return { x: ox, y: oy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, col: COLS[(Math.random() * COLS.length) | 0], t: tgt[i] || null, delay: Math.random() * 0.5, r: rnd(1.6, 3.2), fx: 0, fy: 0 };
      });
      rings.push({ r: 0, a: 1 }, { r: 0, a: 0.7, slow: true });
    };
    const rings = [];

    let closed = false;
    const close = () => { if (closed) return; closed = true; cv.remove(); removeEventListener('keydown', key); done(); };
    // the fade runs on animation frames; if those are paused (tab in the background) close anyway
    const finish = () => { if (ending) return; ending = true; onFade?.(); setTimeout(close, 900); };
    let skipAt = 0; // wall-clock, so a slow phone (or a paused frame loop) can't swallow the second tap
    const tap = e => { e.preventDefault(); if (t < FORM) { t = FORM; skipAt = performance.now(); if (!boomed) explode(); } else if (t > FORM + 0.4 || performance.now() - skipAt > 400) finish(); };
    cv.addEventListener('pointerdown', tap);
    const key = e => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') tap(e); };
    addEventListener('keydown', key);

    const loop = now => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
      if (!boomed && t >= BOOM) explode();
      if (boomed && crackled < 2 && t > BOOM + 0.35 + crackled * 0.35) { crackled++; sfx.crackle(10); }
      if (t >= FORM && !sang) { sang = true; sfx.fanfare(); sfx.bells(0.1); sfx.carol(0.9); }
      if (t > AUTO) finish();
      if (closed) return;
      if (ending) { fade -= dt * 2.2; if (fade <= 0) { close(); return; } }

      // background
      const sx = shake > 0 ? rnd(-1, 1) * 14 * shake * unit : 0, sy = shake > 0 ? rnd(-1, 1) * 14 * shake * unit : 0;
      shake = Math.max(0, shake - dt * 1.6);
      g.setTransform(dpr, 0, 0, dpr, sx * dpr, sy * dpr);
      g.globalAlpha = fade; g.globalCompositeOperation = 'source-over';
      const bg = g.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.4, Math.max(W, H) * 0.8);
      bg.addColorStop(0, '#24145a'); bg.addColorStop(1, '#07061a');
      g.fillStyle = bg; g.fillRect(-40, -40, W + 80, H + 80);
      for (const s of stars) { g.fillStyle = `rgba(255,255,255,${0.35 + 0.35 * Math.sin(t * 3 + s.p)})`; g.fillRect(s.x, s.y, s.r, s.r); }
      g.fillStyle = 'rgba(255,255,255,.8)';
      for (const f of snow) { f.y += f.v * dt; f.x += Math.sin(t + f.d) * 12 * dt; if (f.y > H + 5) { f.y = -5; f.x = Math.random() * W; } g.beginPath(); g.arc(f.x, f.y, f.r, 0, 7); g.fill(); }

      g.globalCompositeOperation = 'lighter';
      // rocket
      if (!boomed) {
        const k = ease(t / BOOM), rx = ox + Math.sin(t * 9) * 3, ry = H + 20 - (H + 20 - oy) * k;
        for (let i = 0; i < 3; i++) extra.push({ x: rx + rnd(-2, 2), y: ry + rnd(0, 6), vx: rnd(-0.4, 0.4) * unit, vy: rnd(0.5, 2) * unit, life: 0.5, l0: 0.5, col: '#ffd23d', r: rnd(1, 2.2) });
        glow(rx, ry, 10 * unit, '#fff6c0');
      }
      // shockwave rings
      for (const r of rings) {
        r.r += dt * (r.slow ? 260 : 520) * unit; r.a -= dt * (r.slow ? 0.8 : 1.4);
        if (r.a > 0) { g.strokeStyle = `rgba(255,236,170,${r.a})`; g.lineWidth = 6 * unit * r.a; g.beginPath(); g.arc(ox, oy, r.r, 0, 7); g.stroke(); }
      }
      // sparks: fly out, then the lettered ones swoop into place
      for (const p of sparks) {
        p.vx *= Math.pow(0.12, dt); p.vy *= Math.pow(0.12, dt); p.vy += 1.4 * unit * dt * 10;
        p.fx += p.vx * dt * 60; p.fy += p.vy * dt * 60;
        let x = ox + p.fx, y = oy + p.fy, col = p.col, a = 1;
        if (p.t) {
          const k = ease((t - GATHER - p.delay) / 1.0);
          x += (p.t.x - x) * k; y += (p.t.y - y) * k;
          if (k > 0.6) col = p.t.col;
          if (t > FORM + 0.6) a = 0.55 + 0.45 * Math.sin(t * 6 + p.delay * 20);
        } else {
          a = Math.max(0, 1 - (t - BOOM) / 2.2);
        }
        if (a <= 0) continue;
        const big = p.t ? 1 + 1.2 * Math.max(0, 1 - (t - GATHER - p.delay)) : 1 + Math.max(0, 1.5 - (t - BOOM));
        const r = p.r * Math.min(2.5, big) * Math.max(1, unit * 0.8);
        g.globalAlpha = a * fade; g.fillStyle = col;
        g.fillRect(x - r / 2, y - r / 2, r, r);
      }
      g.globalAlpha = fade;
      // side fireworks once the words are up
      if (t > nextFw && !ending) {
        nextFw = t + rnd(0.45, 0.9);
        const cols = [COLS[(Math.random() * 5) | 0], '#ffffff'];
        burst(rnd(W * 0.12, W * 0.88), rnd(H * 0.08, H * 0.3), 70, 7, cols, 1.3);
        if (Math.random() < 0.5) sfx.crackle(5);
      }
      extra = extra.filter(p => (p.life -= dt) > 0);
      for (const p of extra) {
        p.vx *= Math.pow(0.3, dt); p.vy *= Math.pow(0.3, dt); p.vy += 0.9 * unit * dt * 10;
        p.x += p.vx * dt * 60; p.y += p.vy * dt * 60;
        g.globalAlpha = Math.min(1, p.life / p.l0 * 1.5) * fade; g.fillStyle = p.col;
        g.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r);
      }
      // crisp words on top, with a glow and a little pop
      g.globalCompositeOperation = 'source-over';
      if (t > FORM) {
        const k = ease((t - FORM) / 0.5), pop = 1 + 0.15 * Math.sin(Math.min(1, (t - FORM) / 0.5) * Math.PI);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        for (const r of L) {
          g.save(); g.translate(W / 2, r.y); g.scale(pop, pop);
          g.globalAlpha = k * fade;
          g.font = `${r.fs}px Bungee`;
          g.lineJoin = 'round'; g.lineWidth = r.fs * 0.14; g.strokeStyle = '#0e0b16'; g.strokeText(r.txt, 0, 0);
          g.shadowColor = r.col; g.shadowBlur = 24 * unit;
          g.fillStyle = r.col; g.fillText(r.txt, 0, 0);
          g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.35)'; g.fillText(r.txt, 0, -r.fs * 0.04);
          g.restore();
        }
        if (t > FORM + 1.2) {
          g.globalAlpha = (0.55 + 0.45 * Math.sin(t * 4)) * fade;
          g.font = `${Math.round(18 * Math.max(1, unit))}px Bungee`; g.fillStyle = '#ffffff';
          g.fillText('TAP TO PLAY ▶', W / 2, H * 0.9);
        }
      }
      if (boomed && t < BOOM + 0.8) { const k = (t - BOOM) / 0.8; g.globalCompositeOperation = 'lighter'; g.globalAlpha = (1 - k) * fade; glow(ox, oy, (40 + 160 * k) * unit, '#ff7a2d'); glow(ox, oy, (20 + 60 * k) * unit, '#fff3c4'); g.globalCompositeOperation = 'source-over'; }
      if (flash > 0) { g.globalAlpha = flash * fade; g.fillStyle = '#fffbe6'; g.fillRect(-40, -40, W + 80, H + 80); flash = Math.max(0, flash - dt * 2.8); }
      g.globalAlpha = 1;
      requestAnimationFrame(loop);
    };
    function glow(x, y, r, col) { const gr = g.createRadialGradient(x, y, 0, x, y, r * 3); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r * 3, y - r * 3, r * 6, r * 6); }
    requestAnimationFrame(loop);
  });
}
