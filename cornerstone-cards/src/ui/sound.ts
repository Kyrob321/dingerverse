// Tiny synthesized blips. Off by default. No audio files.
let ctx: AudioContext | null = null;

export function blip(on: boolean, kind: 'tap' | 'coin' | 'open' | 'card' | 'warn'): void {
  if (!on) return;
  try {
    const AC = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = ctx ?? new AC();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const f = { tap: 660, coin: 990, open: 520, card: 780, warn: 220 }[kind];
    o.type = kind === 'warn' ? 'square' : 'sine';
    o.frequency.setValueAtTime(f, ctx.currentTime);
    if (kind === 'coin' || kind === 'card') o.frequency.exponentialRampToValueAtTime(f * 1.5, ctx.currentTime + 0.08);
    g.gain.setValueAtTime(0.06, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.2);
  } catch { /* sound is optional */ }
}
