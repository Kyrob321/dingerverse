// SyncedStore: write local immediately, push to the cloud debounced, one write at a time per slot.
// Never overwrites a newer cloud save silently: the conflict callback decides.
import { CLOUD_PUSH_MIN_INTERVAL_MS } from '../data/config';
import type { CloudSaveStore } from './cloud';
import type { LocalSaveStore } from './local';
import type { SaveBlob, SlotMeta } from './types';
import { newId } from './util';

export type Resolution = 'mine' | 'theirs' | 'both';
export interface Conflict { slotId: string; mine: SlotMeta; theirs: SlotMeta }
export type ListedSlot = SlotMeta & { where: 'synced' | 'local' | 'cloud'; needsUpdate?: boolean };
export type SyncStatus = 'synced' | 'pending' | 'offline' | 'local-only';

export interface SyncedOpts {
  now?: () => number;
  onConflict?: (c: Conflict) => Promise<Resolution>;
  onStatus?: (s: SyncStatus) => void;
  /** called when the cloud copy replaced the current game ("keep that one") */
  onReplaced?: (blob: SaveBlob) => void;
  minIntervalMs?: number;
}

export class SyncedStore {
  synced: Record<string, number> = {};
  dirty = new Map<string, SaveBlob>();
  private chain: Promise<unknown> = Promise.resolve();
  private lastPush = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  cloudOk = false;
  status: SyncStatus = 'local-only';
  private ready: Promise<void>;

  constructor(public local: LocalSaveStore, public cloud: CloudSaveStore, public opts: SyncedOpts = {}) {
    this.ready = this.local.getItem('syncRevs').then((v) => { if (v) { try { this.synced = JSON.parse(v); } catch { /* ignore */ } } });
  }

  private now(): number { return this.opts.now ? this.opts.now() : Date.now(); }
  private setStatus(s: SyncStatus): void { this.status = s; this.opts.onStatus?.(s); }

  async init(): Promise<boolean> {
    await this.ready;
    this.cloudOk = await this.cloud.available();
    this.setStatus(this.cloudOk ? 'synced' : 'local-only');
    return this.cloudOk;
  }

  private async saveRevs(): Promise<void> { await this.local.setItem('syncRevs', JSON.stringify(this.synced)); }

  /** Save locally now and queue a cloud push. `push: 'now'` pushes immediately (phase boundaries, pause, hide). */
  async save(blob: SaveBlob, push: 'now' | 'debounced' | 'none' = 'debounced'): Promise<void> {
    await this.ready;
    await this.local.write(blob.meta.slotId, blob);
    this.dirty.set(blob.meta.slotId, blob);
    if (push === 'none' || !this.cloudOk) { if (this.cloudOk) this.setStatus('pending'); return; }
    this.setStatus('pending');
    if (push === 'now') { await this.flush(); return; }
    const wait = Math.max(0, (this.opts.minIntervalMs ?? CLOUD_PUSH_MIN_INTERVAL_MS) - (this.now() - this.lastPush));
    if (wait === 0) { await this.flush(); return; }
    if (!this.timer) this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, wait);
  }

  /** Push every dirty slot, one write at a time. */
  flush(): Promise<void> {
    const run = async () => {
      if (this.timer) { clearTimeout(this.timer); this.timer = null; }
      if (!this.cloudOk) { this.cloudOk = await this.cloud.available(); if (!this.cloudOk) { this.setStatus(this.dirty.size ? 'offline' : 'local-only'); return; } }
      for (const [slotId, blob] of [...this.dirty]) {
        const base = this.synced[slotId] ?? 0;
        const res = await this.cloud.write(slotId, blob, base) as { ok: boolean; conflict?: SlotMeta; offline?: boolean; tooBig?: boolean };
        this.lastPush = this.now();
        if (res.ok) {
          if (this.dirty.get(slotId) === blob) this.dirty.delete(slotId);
          this.synced[slotId] = blob.meta.rev;
          await this.saveRevs();
        } else if (res.conflict) {
          await this.resolve({ slotId, mine: blob.meta, theirs: res.conflict }, blob);
        } else if (res.offline) {
          this.setStatus('offline');
          return;
        } else if (res.tooBig) {
          this.dirty.delete(slotId); // stays on this device only
        }
      }
      this.setStatus(this.dirty.size ? 'pending' : 'synced');
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => undefined);
    return p;
  }

  private async resolve(c: Conflict, mine: SaveBlob): Promise<void> {
    const choice: Resolution = this.opts.onConflict ? await this.opts.onConflict(c) : 'both';
    if (choice === 'mine') {
      mine.meta.rev = Math.max(mine.meta.rev, c.theirs.rev) + 1;
      mine.meta.savedAt = this.now();
      await this.local.write(c.slotId, mine);
      const r = await this.cloud.write(c.slotId, mine, c.theirs.rev);
      if (r.ok) { this.synced[c.slotId] = mine.meta.rev; this.dirty.delete(c.slotId); await this.saveRevs(); }
      return;
    }
    const theirs = await this.cloud.read(c.slotId);
    if (choice === 'both') {
      const forkId = newId('slot');
      const forked: SaveBlob = { meta: { ...mine.meta, slotId: forkId, label: `${mine.meta.label ?? mine.meta.name} (copy)`, rev: 1, savedAt: this.now() }, state: { ...mine.state, slotId: forkId } };
      await this.local.write(forkId, forked);
      const r = await this.cloud.write(forkId, forked, 0);
      if (r.ok) this.synced[forkId] = 1;
      this.opts.onReplaced?.(forked);
    }
    this.dirty.delete(c.slotId);
    if (theirs) {
      await this.local.write(c.slotId, theirs);
      this.synced[c.slotId] = theirs.meta.rev;
      if (choice === 'theirs') this.opts.onReplaced?.(theirs);
    }
    await this.saveRevs();
  }

  /** Every slot this device can see: local and cloud merged by slot id, newest first. */
  async list(): Promise<ListedSlot[]> {
    await this.ready;
    const local = await this.local.list();
    const cloud = this.cloudOk ? await this.cloud.list() : [];
    const by = new Map<string, ListedSlot>();
    for (const m of local) by.set(m.slotId, { ...m, where: 'local' });
    for (const m of cloud) {
      const l = by.get(m.slotId);
      if (!l) by.set(m.slotId, { ...m, where: 'cloud' });
      else {
        const newer = m.rev > l.rev ? m : l;
        by.set(m.slotId, { ...newer, where: 'synced' });
      }
    }
    return [...by.values()].sort((a, b) => b.savedAt - a.savedAt);
  }

  /** Load the newer copy of a slot. */
  async load(slotId: string): Promise<SaveBlob | null> {
    await this.ready;
    const l = await this.local.read(slotId);
    const cm = this.cloudOk ? await this.cloud.readMeta(slotId) : null;
    if (cm && cm !== 'offline' && (!l || cm.rev > l.meta.rev)) {
      const c = await this.cloud.read(slotId);
      if (c) { await this.local.write(slotId, c); this.synced[slotId] = c.meta.rev; await this.saveRevs(); return c; }
    }
    if (l && cm && cm !== 'offline' && cm.rev === l.meta.rev) { this.synced[slotId] = l.meta.rev; await this.saveRevs(); }
    return l;
  }

  /** On start and when the tab regains focus: pull newer cloud copies of slots we are not editing. */
  async pull(): Promise<number> {
    if (!this.cloudOk) this.cloudOk = await this.cloud.available();
    if (!this.cloudOk) return 0;
    let n = 0;
    const local = new Map((await this.local.list()).map((m) => [m.slotId, m]));
    for (const m of await this.cloud.list()) {
      if (this.dirty.has(m.slotId)) continue;
      const l = local.get(m.slotId);
      if (!l || m.rev > l.rev) {
        const c = await this.cloud.read(m.slotId);
        if (c) { await this.local.write(m.slotId, c); this.synced[m.slotId] = c.meta.rev; n++; }
      }
    }
    await this.saveRevs();
    return n;
  }

  async remove(slotId: string): Promise<void> {
    this.dirty.delete(slotId);
    await this.local.remove(slotId);
    if (this.cloudOk) await this.cloud.remove(slotId);
    delete this.synced[slotId];
    await this.saveRevs();
  }

  async rename(slotId: string, label: string): Promise<void> {
    const b = await this.load(slotId);
    if (!b) return;
    b.meta.label = label.slice(0, 40);
    b.meta.rev++;
    b.meta.savedAt = this.now();
    await this.save(b, 'now');
  }
}
