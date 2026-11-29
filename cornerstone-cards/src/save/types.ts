import type { GameState, Snapshot, TownRecord } from '../sim/types';

export interface SlotMeta {
  slotId: string;
  name: string; // shop name
  mode: string; // "Solo", "Head to head", ...
  gameDate: string;
  day: number;
  profitCents: number;
  savedAt: number;
  device: string;
  rev: number;
  bytes: number;
  saveVersion: number;
  townId?: string;
  realism?: string;
  label?: string; // player-given slot name
}

export interface SaveBlob { meta: SlotMeta; state: GameState }

export interface SaveStore {
  id: 'local' | 'cloud';
  available(): Promise<boolean>;
  list(): Promise<SlotMeta[]>;
  read(slotId: string): Promise<SaveBlob | null>;
  write(slotId: string, blob: SaveBlob, baseRev: number): Promise<{ ok: boolean; conflict?: SlotMeta }>;
  remove(slotId: string): Promise<void>;
}

/** The host page supplies this later as window.__remoteKV. Values are JSON. */
export interface RemoteKV {
  get(path: string): Promise<unknown>;
  set(path: string, json: unknown): Promise<void>;
  list(prefix: string): Promise<string[]>;
  del(path: string): Promise<void>;
}

export interface TownSummary { townId: string; name: string; shops: number; open: number; length: string; realism: string; createdAt: number }

export interface TownStore {
  listTowns(): Promise<TownSummary[]>;
  createTown(t: TownRecord): Promise<void>;
  getTown(id: string): Promise<TownRecord | null>;
  claimSlot(townId: string, slot: number): Promise<boolean>;
  putSnapshot(townId: string, shopId: string, s: Snapshot): Promise<void>;
  getSnapshots(townId: string): Promise<Snapshot[]>;
  subscribe?(townId: string, cb: (s: Snapshot[]) => void): () => void;
}
