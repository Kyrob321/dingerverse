import { REMOTE_TIMEOUT_MS } from '../data/config';

/** Run a promise with a timeout. Never throws: returns `fallback` on error or timeout. */
export async function soft<T>(p: () => Promise<T>, fallback: T, ms = REMOTE_TIMEOUT_MS): Promise<T> {
  try {
    return await Promise.race([
      p(),
      new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
    ]);
  } catch {
    return fallback;
  }
}

/** Like soft, but tells you whether it worked. */
export async function attempt<T>(p: () => Promise<T>, ms = REMOTE_TIMEOUT_MS): Promise<{ ok: true; v: T } | { ok: false }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const v = await Promise.race([
      p(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); }),
    ]);
    return { ok: true, v };
  } catch {
    return { ok: false };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(b: string): Uint8Array {
  const s = atob(b);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function gzipJson(v: unknown): Promise<{ z: string } | { j: string }> {
  const text = JSON.stringify(v);
  if (typeof CompressionStream === 'undefined') return { j: text };
  const cs = new CompressionStream('gzip');
  const stream = new Blob([text]).stream().pipeThrough(cs);
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  return { z: toB64(buf) };
}

export async function gunzipJson(v: unknown): Promise<unknown> {
  if (!v || typeof v !== 'object') return null;
  const o = v as { z?: unknown; j?: unknown };
  if (typeof o.j === 'string') return JSON.parse(o.j);
  if (typeof o.z === 'string') {
    if (typeof DecompressionStream === 'undefined') return null;
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([fromB64(o.z) as BlobPart]).stream().pipeThrough(ds);
    return JSON.parse(await new Response(stream).text());
  }
  return null;
}

export async function compressedSize(v: unknown): Promise<number> {
  const z = await gzipJson(v);
  return 'z' in z ? Math.ceil((z.z.length * 3) / 4) : z.j.length;
}

let idCounter = 0;
/** Ids for slots and towns. Uses crypto when present; this is UI code, not the simulation. */
export function newId(prefix: string): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  let r = '';
  if (c?.getRandomValues) { const a = new Uint32Array(2); c.getRandomValues(a); r = a[0].toString(36) + a[1].toString(36); }
  else r = Date.now().toString(36) + (idCounter++).toString(36);
  return `${prefix}-${r}`;
}
