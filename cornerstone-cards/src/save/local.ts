// LocalSaveStore: IndexedDB, falling back to localStorage, then memory. Always written first.
import type { SaveBlob, SaveStore, SlotMeta } from './types';

interface KV { get(k: string): Promise<string | null>; set(k: string, v: string): Promise<void>; del(k: string): Promise<void>; keys(prefix: string): Promise<string[]> }

export class MemoryKV implements KV {
  m = new Map<string, string>();
  async get(k: string) { return this.m.get(k) ?? null; }
  async set(k: string, v: string) { this.m.set(k, v); }
  async del(k: string) { this.m.delete(k); }
  async keys(p: string) { return [...this.m.keys()].filter((k) => k.startsWith(p)); }
}

class LocalStorageKV implements KV {
  constructor(private ls: Storage, private ns = 'cc:') {}
  async get(k: string) { return this.ls.getItem(this.ns + k); }
  async set(k: string, v: string) { this.ls.setItem(this.ns + k, v); }
  async del(k: string) { this.ls.removeItem(this.ns + k); }
  async keys(p: string) { const out: string[] = []; for (let i = 0; i < this.ls.length; i++) { const k = this.ls.key(i); if (k && k.startsWith(this.ns + p)) out.push(k.slice(this.ns.length)); } return out; }
}

class IdbKV implements KV {
  private dbp: Promise<IDBDatabase>;
  constructor(idb: IDBFactory) {
    this.dbp = new Promise((resolve, reject) => {
      const req = idb.open('cornerstone-cards', 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('kv'); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  private async tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.dbp;
    return new Promise((resolve, reject) => {
      const t = db.transaction('kv', mode);
      const r = fn(t.objectStore('kv'));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  async get(k: string) { const v = await this.tx('readonly', (s) => s.get(k)); return typeof v === 'string' ? v : null; }
  async set(k: string, v: string) { await this.tx('readwrite', (s) => s.put(v, k)); }
  async del(k: string) { await this.tx('readwrite', (s) => s.delete(k)); }
  async keys(p: string) { const all = (await this.tx('readonly', (s) => s.getAllKeys())) as IDBValidKey[]; return all.map(String).filter((k) => k.startsWith(p)); }
}

async function pickKV(): Promise<{ kv: KV; kind: 'idb' | 'ls' | 'memory' }> {
  const g = globalThis as { indexedDB?: IDBFactory; localStorage?: Storage };
  try {
    if (g.indexedDB) {
      const kv = new IdbKV(g.indexedDB);
      await kv.set('probe', '1');
      return { kv, kind: 'idb' };
    }
  } catch { /* fall through */ }
  try {
    if (g.localStorage) { g.localStorage.setItem('cc:probe', '1'); return { kv: new LocalStorageKV(g.localStorage), kind: 'ls' }; }
  } catch { /* fall through */ }
  return { kv: new MemoryKV(), kind: 'memory' };
}

export class LocalSaveStore implements SaveStore {
  id = 'local' as const;
  private kvp: Promise<{ kv: KV; kind: string }>;
  constructor(kv?: KV) { this.kvp = kv ? Promise.resolve({ kv, kind: 'custom' }) : pickKV(); }
  async kind(): Promise<string> { return (await this.kvp).kind; }
  async available() { return true; }
  async list(): Promise<SlotMeta[]> {
    const { kv } = await this.kvp;
    const out: SlotMeta[] = [];
    for (const k of await kv.keys('meta:')) {
      try { const m = JSON.parse((await kv.get(k)) ?? 'null'); if (m && typeof m.slotId === 'string') out.push(m); } catch { /* skip unreadable meta */ }
    }
    return out.sort((a, b) => b.savedAt - a.savedAt);
  }
  async read(slotId: string): Promise<SaveBlob | null> {
    const { kv } = await this.kvp;
    const raw = await kv.get('save:' + slotId);
    if (!raw) return null;
    try { return JSON.parse(raw) as SaveBlob; } catch { return null; }
  }
  /** Raw text, for slots that need an update: kept as-is, never deleted. */
  async readRaw(slotId: string): Promise<string | null> { const { kv } = await this.kvp; return kv.get('save:' + slotId); }
  async write(slotId: string, blob: SaveBlob): Promise<{ ok: boolean }> {
    const { kv } = await this.kvp;
    const text = JSON.stringify(blob);
    blob.meta.bytes = text.length;
    await kv.set('save:' + slotId, text);
    await kv.set('meta:' + slotId, JSON.stringify(blob.meta));
    return { ok: true };
  }
  async writeMeta(meta: SlotMeta): Promise<void> { const { kv } = await this.kvp; await kv.set('meta:' + meta.slotId, JSON.stringify(meta)); }
  async remove(slotId: string) { const { kv } = await this.kvp; await kv.del('save:' + slotId); await kv.del('meta:' + slotId); }
  async getItem(k: string): Promise<string | null> { const { kv } = await this.kvp; return kv.get('x:' + k); }
  async setItem(k: string, v: string): Promise<void> { const { kv } = await this.kvp; await kv.set('x:' + k, v); }
}
