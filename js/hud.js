// In-game HUD (DOM overlay). All text set via textContent.
const $ = id => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = $('hud');
    this.calls = $('callouts');
    this.lastCall = 0; this.callStack = 0;
  }
  show(on) { this.el.hidden = !on; if (!on) { this.calls.innerHTML = ''; } }

  callout(text, cls = '') {
    const now = performance.now();
    if (now - this.lastCall < 350) this.callStack = (this.callStack + 1) % 4; else this.callStack = 0;
    this.lastCall = now;
    const d = document.createElement('div');
    d.className = 'call ' + cls;
    d.textContent = text;
    d.style.top = (this.callStack * 58) + 'px';
    this.calls.appendChild(d);
    // shrink to fit narrow phones (Bungee is wide; some calls are long)
    const max = innerWidth * 0.94, w = d.offsetWidth;
    if (w > max) d.style.fontSize = (parseFloat(getComputedStyle(d).fontSize) * max / w) + 'px';
    setTimeout(() => d.remove(), 1300);
  }

  setRound(text) { $('hRound').textContent = text; }
  setOuts(left, total) {
    const o = $('hOuts'); o.innerHTML = '';
    for (let i = 0; i < total; i++) { const b = document.createElement('i'); if (i >= left) b.className = 'gone'; o.appendChild(b); }
  }
  setSwings(n) {
    const e = $('hSwings'); if (!e) return;
    e.hidden = n == null; if (n == null) return;
    e.innerHTML = `<b>${n}</b> SWING${n === 1 ? '' : 'S'} LEFT`; e.classList.toggle('low', n <= 3);
  }
  setScore(v, target, label = 'TARGET', pop = false) {
    const s = $('hScore'); s.textContent = Math.round(v).toLocaleString();
    if (pop) { s.classList.remove('pop'); void s.offsetWidth; s.classList.add('pop'); }
    $('hTarget').textContent = target ? target.toLocaleString() : '—';
    $('hTargetLbl').textContent = label;
    $('hBar').style.width = target ? Math.min(100, v / target * 100) + '%' : '0%';
    $('hBar2').style.display = 'none';
  }
  setCards(cards, mult = 1) {
    const c = $('hCards'); c.innerHTML = '';
    for (const card of cards) {
      const d = document.createElement('div'); d.className = 'ccard' + (card.fresh ? ' new' : '');
      card.fresh = false;
      const b = document.createElement('b'); b.textContent = card.name;
      const t = document.createElement('span'); t.textContent = card.text;
      const e = document.createElement('em'); e.textContent = '+' + Math.round(card.pts * mult);
      d.append(b, t, e); d.dataset.id = card.id; c.appendChild(d);
    }
  }
  cardDone(id) { const d = document.querySelector(`.ccard[data-id="${id}"]`); if (d) d.classList.add('done'); }
  showCards(on) { $('hCards').hidden = !on; }
  heat(n, need, nuclear) {
    const h = $('hHeat'); h.classList.toggle('nuke', nuclear);
    h.querySelector('span').textContent = nuclear ? 'NUCLEAR' : 'HEAT';
    [...h.querySelectorAll('i')].forEach((b, i) => { b.classList.toggle('on', i < n); b.style.display = i < need ? '' : 'none'; });
  }
  pitchTag(name, mph, col) {
    const p = $('hPitch');
    if (!name) { p.hidden = true; return; }
    p.hidden = false; p.innerHTML = '';
    const s = document.createElement('small'); s.textContent = name; s.style.color = col;
    p.append(s, document.createTextNode(mph + ' MPH'));
  }
  exitStats(ev, la, perfect) {
    const e = $('hExit'); e.hidden = false; e.className = 'exit' + (perfect ? ' perfect' : '');
    e.innerHTML = '';
    const b = document.createElement('b'); b.textContent = ev + ' MPH';
    e.append(b, document.createElement('br'), document.createTextNode(la + '° LAUNCH'));
    clearTimeout(this._ex); this._ex = setTimeout(() => e.hidden = true, 2600);
  }
  hint(text) { const h = $('hHint'); h.hidden = !text; if (text) h.textContent = text; }
  flipPrompt(on) { $('hFlip').hidden = !on; }

  // ride
  rideHud(on, ride) {
    $('rHud').hidden = !on;
    for (const id of ['hCards', 'hHeat', 'hPitch', 'hExit', 'hHint']) $(id).style.visibility = on ? 'hidden' : '';
    $('joy').hidden = true;
    if (on) { document.querySelector('.rdist').classList.remove('final'); $('rHint').hidden = false; setTimeout(() => $('rHint').hidden = true, 3500); }
  }
  rideTick(r) {
    $('rFt').textContent = r.totalFt().toLocaleString();
    $('rSmash').textContent = r.smashes + ' SMASH';
    $('rRings').textContent = r.rings + ' RINGS';
    $('rCoins').textContent = r.coins + ' ¢';
    $('rSpeed').style.height = Math.min(100, r.v / 90 * 100) + '%';
    const t = $('turboBtn');
    t.classList.toggle('on', !!r.turboActive);
    t.classList.toggle('empty', r.turboLock || r.turbo < 0.1);
    if (t._lock !== r.turboLock) { t._lock = r.turboLock; t.classList.toggle('locked', r.turboLock); t.firstElementChild.textContent = r.turboLock ? 'CHARGING' : 'TURBO'; }
    $('turboRing').style.strokeDashoffset = 100 - (r.turbo / r.turboMax) * 100;
  }
  rideFinal(total) { const d = document.querySelector('.rdist'); d.classList.add('final'); $('rFt').textContent = total.toLocaleString(); }
  joy(at, steer) {
    const j = $('joy');
    if (!at) { j.hidden = true; return; }
    j.hidden = false; j.style.left = at.x + 'px'; j.style.top = at.y + 'px';
    j.firstElementChild.style.transform = `translate(${steer.x * 40}px, ${-steer.y * 40}px)`;
  }
  toast(text) {
    document.querySelectorAll('.toast.hudtoast').forEach(o => o.remove()); // newest replaces the last one
    const t = document.createElement('div'); t.className = 'toast hudtoast'; t.textContent = text;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
  }
}
