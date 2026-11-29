// CloudSaveStore: a thin layer over RemoteKV. Paths: saves/<slotId>, saves-meta/<slotId>.
// The game never calls a network API itself; RemoteKV comes from window.__remoteKV (set by the host page) or a fake in tests.
import { SAVE_SIZE_LIMIT_BYTES } from '../data/config';
import type { RemoteKV, SaveBlob, SaveStore, SlotMeta } from './types';
import { attempt, gunzipJson, gzipJson } from './util';

export function validMeta(x: unknown): SlotMeta | null {
  if (!x || typeof x !== 'object') return null;
  const m = x as Record<string, unknown>;
  const str = (v: unknown, max = 80) => (typeof v === 'string' ? v.slice(0, max) : '');
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  if (typeof m.slotId !== 'string' || !/^[\w-]{1,64}$/.test(m.slotId)) return null;
  return {
    slotId: m.slotId, name: str(m.name, 40), mode: str(m.mode, 30), gameDate: str(m.gameDate, 40), day: Math.round(num(m.day)),
    profitCents: Math.round(num(m.profitCents)), savedAt: num(m.savedAt), device: str(m.device, 40), rev: Math.round(num(m.rev)),
    bytes: Math.round(num(m.bytes)), saveVersion: Math.round(num(m.saveVersion)), townId: typeof m.townId === 'string' ? m.townId.slice(0, 64) : undefined,
    realism: str(m.realism, 10) || undefined, label: typeof m.label === 'string' ? m.label.slice(0, 40) : undefined,
  };
}

export class CloudSaveStore implements SaveStore {
  id = 'cloud' as const;
  constructor(private kv: RemoteKV | null) {}
  async available(): Promise<boolean> {
    if (!this.kv) return false;
    const r = await attempt(() => this.kv!.list('saves-meta/'));
    return r.ok;
  }
  async list(): Promise<SlotMeta[]> {
    if (!this.kv) return [];
    const keys = await attempt(() => this.kv!.list('saves-meta/'));
    if (!keys.ok || !Array.isArray(keys.v)) return [];
    const out: SlotMeta[] = [];
    for (const k of keys.v.slice(0, 64)) {
      if (typeof k !== 'string') continue;
      const r = await attempt(() => this.kv!.get(k));
      if (r.ok) { const m = validMeta(r.v); if (m) out.push(m); }
    }
    return out.sort((a, b) => b.savedAt - a.savedAt);
  }
  async readMeta(slotId: string): Promise<SlotMeta | null | 'offline'> {
    if (!this.kv) return 'offline';
    const r = await attempt(() => this.kv!.get('saves-meta/' + slotId));
    if (!r.ok) return 'offline';
    return validMeta(r.v);
  }
  async read(slotId: string): Promise<SaveBlob | null> {
    if (!this.kv) return null;
    const r = await attempt(() => this.kv!.get('saves/' + slotId));
    if (!r.ok || !r.v) return null;
    try {
      const v = (await gunzipJson(r.v)) as SaveBlob | null;
      if (!v || typeof v !== 'object' || !v.meta || !v.state) return null;
      const meta = validMeta(v.meta);
      if (!meta) return null;
      return { meta, state: v.state };
    } catch { return null; }
  }
  /** Writes only if the cloud copy is not newer than `baseRev`. */
  async write(slotId: string, blob: SaveBlob, baseRev: number): Promise<{ ok: boolean; conflict?: SlotMeta; offline?: boolean; tooBig?: boolean }> {
    if (!this.kv) return { ok: false, offline: true };
    const cur = await this.readMeta(slotId);
    if (cur === 'offline') return { ok: false, offline: true };
    if (cur && cur.rev > baseRev) return { ok: false, conflict: cur };
    const packed = await gzipJson(blob);
    const size = 'z' in packed ? Math.ceil((packed.z.length * 3) / 4) : packed.j.length;
    if (size > SAVE_SIZE_LIMIT_BYTES) return { ok: false, tooBig: true };
    const meta = { ...blob.meta, bytes: size };
    const a = await attempt(() => this.kv!.set('saves/' + slotId, packed));
    if (!a.ok) return { ok: false, offline: true };
    const b = await attempt(() => this.kv!.set('saves-meta/' + slotId, meta));
    if (!b.ok) return { ok: false, offline: true };
    return { ok: true };
  }
  async remove(slotId: string): Promise<void> {
    if (!this.kv) return;
    await attempt(() => this.kv!.del('saves/' + slotId));
    await attempt(() => this.kv!.del('saves-meta/' + slotId));
  }
}

/** In-memory RemoteKV for tests. Can be switched offline and can add latency. */
export class FakeRemoteKV implements RemoteKV {
  data = new Map<string, string>();
  online = true;
  calls = 0;
  delayMs = 0;
  private async gate(): Promise<void> {
    this.calls++;
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    if (!this.online) throw new Error('offline');
  }
  async get(path: string) { await this.gate(); const v = this.data.get(path); return v === undefined ? null : JSON.parse(v); }
  async set(path: string, json: unknown) { await this.gate(); this.data.set(path, JSON.stringify(json)); }
  async list(prefix: string) { await this.gate(); return [...this.data.keys()].filter((k) => k.startsWith(prefix)); }
  async del(path: string) { await this.gate(); this.data.delete(path); }
}
