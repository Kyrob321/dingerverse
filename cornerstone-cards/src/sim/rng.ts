// sfc32 PRNG. The simulation uses only this, never the built-in random source.
export type RngState = [number, number, number, number];

export function hashString(s: string): number {
  // FNV-1a 32-bit
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function seedState(...parts: (string | number)[]): RngState {
  const key = parts.join('|');
  const st: RngState = [hashString(key), hashString(key + '#b'), hashString(key + '#c'), hashString(key + '#d') || 1];
  const r = new Rng(st);
  for (let i = 0; i < 12; i++) r.u32();
  return r.state;
}

export class Rng {
  state: RngState;
  constructor(state: RngState) {
    this.state = [state[0] >>> 0, state[1] >>> 0, state[2] >>> 0, state[3] >>> 0];
  }
  static from(...parts: (string | number)[]): Rng {
    return new Rng(seedState(...parts));
  }
  u32(): number {
    let [a, b, c, d] = this.state;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    this.state = [a >>> 0, b >>> 0, c >>> 0, d >>> 0];
    return t >>> 0;
  }
  /** float in [0, 1) */
  next(): number {
    return this.u32() / 4294967296;
  }
  int(lo: number, hiInclusive: number): number {
    return lo + Math.floor(this.next() * (hiInclusive - lo + 1));
  }
  range(lo: number, hi: number): number {
    return lo + this.next() * (hi - lo);
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
  weighted<T>(items: readonly T[], weights: readonly number[]): T {
    let total = 0;
    for (const w of weights) total += Math.max(0, w);
    let r = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      r -= Math.max(0, weights[i]);
      if (r < 0) return items[i];
    }
    return items[items.length - 1];
  }
  /** approx normal(0,1) */
  normal(): number {
    let s = 0;
    for (let i = 0; i < 4; i++) s += this.next();
    return (s - 2) * Math.sqrt(3);
  }
  /** Poisson sample */
  poisson(mean: number): number {
    if (mean <= 0) return 0;
    if (mean > 40) return Math.max(0, Math.round(mean + this.normal() * Math.sqrt(mean)));
    const L = Math.exp(-mean);
    let k = 0;
    let p = 1;
    do { k++; p *= this.next(); } while (p > L);
    return k - 1;
  }
}
