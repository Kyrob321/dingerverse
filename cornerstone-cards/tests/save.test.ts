import { describe, expect, test } from 'vitest';
import { LocalSaveStore, MemoryKV } from '../src/save/local';
import { CloudSaveStore, FakeRemoteKV } from '../src/save/cloud';
import { SyncedStore, Resolution } from '../src/save/synced';
import { LocalTownStore, ClaudeArtifactTownStore, validateSnapshot, validateTown, fetchRivals } from '../src/save/town';
import { migrate, NeedsUpdateError } from '../src/save/migrate';
import { newGame } from '../src/sim/state';
import { autoRunDay, nextDay } from '../src/sim/day';
import { makeSnapshot } from '../src/sim/metrics';
import { SAVE_VERSION } from '../src/data/config';
import type { SaveBlob } from '../src/save/types';
import type { GameState, TownSlot } from '../src/sim/types';
import v1fixture from './fixtures/save-v1.json';

function game(slotId = 'slot-a', seed = 's'): GameState {
  return newGame({ seed, slotId, realism: 'normal', length: 'full', shopName: 'Test Shop', emblem: 0, color: 0, takeLoan: true });
}
function blob(st: GameState, rev: number, device = 'Laptop', savedAt = rev * 1000): SaveBlob {
  return { meta: { slotId: st.slotId, name: st.shop.name, mode: 'Solo', gameDate: `day ${st.day}`, day: st.day, profitCents: 0, savedAt, device, rev, bytes: 0, saveVersion: SAVE_VERSION }, state: JSON.parse(JSON.stringify(st)) };
}
function device(kv: FakeRemoteKV | null, onConflict?: (c: unknown) => Promise<Resolution>) {
  const local = new LocalSaveStore(new MemoryKV());
  const cloud = new CloudSaveStore(kv);
  let t = 0;
  const store = new SyncedStore(local, cloud, { now: () => ++t, onConflict: onConflict as never, minIntervalMs: 30 });
  return { local, cloud, store };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('save and load', () => {
  test('local round trip keeps the whole state, including mid-day', async () => {
    const st = game();
    autoRunDay(st); nextDay(st);
    const { store } = device(null);
    await store.init();
    await store.save(blob(st, 1), 'now');
    const back = await store.load('slot-a');
    expect(back!.state).toEqual(JSON.parse(JSON.stringify(st)));
    expect(store.status).toBe('local-only');
  });

  test('migrates a version 1 save fixture', () => {
    const st = migrate(v1fixture);
    expect(st.v).toBe(SAVE_VERSION);
    expect(st.flags).toEqual({});
    expect(st.shop.buylist.cashPct).toBe(50);
    expect(Array.isArray(st.moments)).toBe(true);
  });

  test('refuses saves from a newer version or with missing parts, without throwing anything else', () => {
    expect(() => migrate({ v: SAVE_VERSION + 1 })).toThrow(NeedsUpdateError);
    expect(() => migrate({ v: 1 })).toThrow(NeedsUpdateError);
    expect(() => migrate('nonsense')).toThrow(NeedsUpdateError);
  });
});

describe('SyncedStore with FakeRemoteKV', () => {
  test('pushes to the cloud, and another device sees and loads it', async () => {
    const kv = new FakeRemoteKV();
    const a = device(kv), b = device(kv);
    await a.store.init(); await b.store.init();
    const st = game();
    await a.store.save(blob(st, 1), 'now');
    expect(kv.data.has('saves/slot-a')).toBe(true);
    expect(kv.data.has('saves-meta/slot-a')).toBe(true);
    const list = await b.store.list();
    expect(list.map((x) => x.slotId)).toEqual(['slot-a']);
    expect(list[0].where).toBe('cloud');
    const got = await b.store.load('slot-a');
    expect(got!.state.shop.name).toBe('Test Shop');
  });

  test('offline: saves locally, reports offline, and syncs on reconnect', async () => {
    const kv = new FakeRemoteKV();
    const a = device(kv);
    await a.store.init();
    kv.online = false;
    const st = game();
    await a.store.save(blob(st, 1), 'now');
    expect(a.store.status).toBe('offline');
    expect(await a.local.read('slot-a')).not.toBeNull();
    expect(kv.data.size).toBe(0);
    kv.online = true;
    await a.store.flush();
    expect(a.store.status).toBe('synced');
    expect(kv.data.has('saves/slot-a')).toBe(true);
  });

  test('debounces pushes: many quick saves, few cloud writes', async () => {
    const kv = new FakeRemoteKV();
    const a = device(kv);
    await a.store.init();
    const st = game();
    await a.store.save(blob(st, 1), 'now');
    const before = kv.calls;
    for (let i = 2; i < 12; i++) await a.store.save(blob(st, i), 'debounced');
    expect(kv.calls).toBe(before); // nothing pushed yet
    await sleep(80);
    await a.store.flush();
    const meta = JSON.parse(kv.data.get('saves-meta/slot-a')!);
    expect(meta.rev).toBe(11);
    expect(kv.calls - before).toBeLessThan(12);
  });

  test('two devices edit the same slot: the dialog decides, and "keep both" forks a new slot', async () => {
    const kv = new FakeRemoteKV();
    const seen: unknown[] = [];
    const a = device(kv);
    const b = device(kv, async (c) => { seen.push(c); return 'both'; });
    await a.store.init(); await b.store.init();
    const st = game();
    await a.store.save(blob(st, 1, 'Laptop'), 'now');
    await b.store.load('slot-a'); // device B starts from rev 1
    const stA = JSON.parse(JSON.stringify(st)); stA.shop.name = 'From A';
    await a.store.save(blob(stA, 2, 'Laptop'), 'now'); // A moves on to rev 2
    const stB = JSON.parse(JSON.stringify(st)); stB.shop.name = 'From B';
    await b.store.save(blob(stB, 2, 'Desk computer'), 'now'); // B also wrote rev 2 from base 1 -> conflict
    expect(seen.length).toBe(1);
    const c = seen[0] as { theirs: { device: string } };
    expect(c.theirs.device).toBe('Laptop');
    // the cloud copy was not overwritten silently
    expect((await new CloudSaveStore(kv).read('slot-a'))!.state.shop.name).toBe('From A');
    const metas = await b.store.list();
    expect(metas.length).toBe(2);
    const names = await Promise.all(metas.map(async (m) => (await b.store.load(m.slotId))!.state.shop.name));
    expect(names.sort()).toEqual(['From A', 'From B']);
  });

  test('"keep this one" overwrites the cloud with a higher rev; "keep that one" takes the cloud copy', async () => {
    const kv = new FakeRemoteKV();
    const a = device(kv);
    let pick: Resolution = 'mine';
    let replaced: SaveBlob | null = null;
    const local = new LocalSaveStore(new MemoryKV());
    const b = { store: new SyncedStore(local, new CloudSaveStore(kv), { onConflict: async () => pick, onReplaced: (x) => { replaced = x; } }) };
    await a.store.init(); await b.store.init();
    const st = game();
    await a.store.save(blob(st, 1), 'now');
    await b.store.load('slot-a');
    const sa = { ...st, shop: { ...st.shop, name: 'A' } };
    await a.store.save(blob(sa, 2), 'now');
    const sb = { ...st, shop: { ...st.shop, name: 'B' } };
    await b.store.save(blob(sb, 2), 'now');
    const cloudMeta = JSON.parse(kv.data.get('saves-meta/slot-a')!);
    expect(cloudMeta.rev).toBe(3);
    expect((await new CloudSaveStore(kv).read('slot-a'))!.state.shop.name).toBe('B');
    // now A is behind; A picks "keep that one" through its own dialog
    pick = 'theirs';
    const a2 = { store: new SyncedStore(a.local, new CloudSaveStore(kv), { onConflict: async () => 'theirs', onReplaced: (x) => { replaced = x; } }) };
    await a2.store.init();
    a2.store.synced['slot-a'] = 2;
    await a2.store.save(blob({ ...sa, day: 5 }, 3), 'now');
    expect(replaced).not.toBeNull();
    expect(replaced!.state.shop.name).toBe('B');
  });

  test('Continue picks the newest save; Load game lists local and cloud without duplicates', async () => {
    const kv = new FakeRemoteKV();
    const a = device(kv);
    await a.store.init();
    await a.store.save(blob(game('slot-1'), 1, 'Laptop', 1000), 'now');
    await a.store.save(blob(game('slot-2'), 1, 'Laptop', 5000), 'now');
    // a local-only slot
    await a.local.write('slot-3', blob(game('slot-3'), 1, 'Laptop', 3000));
    const list = await a.store.list();
    expect(list.map((x) => x.slotId)).toEqual(['slot-2', 'slot-3', 'slot-1']);
    expect(new Set(list.map((x) => x.slotId)).size).toBe(3);
    expect(list.find((x) => x.slotId === 'slot-3')!.where).toBe('local');
    expect(list.find((x) => x.slotId === 'slot-2')!.where).toBe('synced');
  });

  test('a corrupted cloud save never crashes and never deletes the local copy', async () => {
    const kv = new FakeRemoteKV();
    const a = device(kv);
    await a.store.init();
    await a.store.save(blob(game(), 1), 'now');
    kv.data.set('saves/slot-a', JSON.stringify({ z: '!!!not-base64' }));
    kv.data.set('saves-meta/slot-a', JSON.stringify({ slotId: 'slot-a', rev: 99 }));
    const got = await a.store.load('slot-a');
    expect(got).not.toBeNull();
    expect(await a.local.read('slot-a')).not.toBeNull();
    kv.data.set('saves-meta/bad', '"junk"');
    expect((await a.store.list()).length).toBeGreaterThan(0);
  });
});

describe('TownStore', () => {
  const slots: TownSlot[] = [
    { kind: 'human', name: 'One', emblem: 0, color: 1, shopId: 'shop0' },
    { kind: 'human', name: 'Two', emblem: 1, color: 2, shopId: 'shop1' },
    { kind: 'computer', name: 'Bot', emblem: 2, color: 3, shopId: 'shop2', difficulty: 'normal' },
  ];

  test('two shops write snapshots and each reads the other\'s', async () => {
    const shared = { towns: new Map(), snaps: new Map() };
    const t1 = new LocalTownStore(shared, 'alice'), t2 = new LocalTownStore(shared, 'bob');
    const g1 = newGame({ seed: 'town', slotId: 'a', realism: 'normal', length: 'full', shopName: 'One', emblem: 0, color: 1, takeLoan: true, slots, townId: 'town-1', mySlot: 0 });
    await t1.createTown(g1.town);
    expect(await t1.claimSlot('town-1', 0)).toBe(true);
    expect(await t2.claimSlot('town-1', 0)).toBe(false); // taken
    expect(await t2.claimSlot('town-1', 1)).toBe(true);
    expect((await t2.listTowns())[0].open).toBe(0);
    const g2 = newGame({ seed: 'town', slotId: 'b', realism: 'normal', length: 'full', shopName: 'Two', emblem: 1, color: 2, takeLoan: true, slots, townId: 'town-1', mySlot: 1 });
    for (let i = 0; i < 28; i++) { autoRunDay(g1); nextDay(g1); autoRunDay(g2); nextDay(g2); }
    await t1.putSnapshot('town-1', g1.shopId, makeSnapshot(g1, 1));
    await t2.putSnapshot('town-1', g2.shopId, makeSnapshot(g2, 2));
    const r1 = await fetchRivals(t1, 'town-1', g1.shopId, []);
    const r2 = await fetchRivals(t2, 'town-1', g2.shopId, []);
    expect(r1.snapshots.map((s) => s.shopId)).toEqual(['shop1']);
    expect(r2.snapshots.map((s) => s.shopId)).toEqual(['shop0']);
    expect(r1.fromMonth).toBe(0);
    expect(JSON.stringify(makeSnapshot(g1, 1)).length).toBeLessThan(2048);
  });

  test('missing or stale snapshots fall back to the cache and report the month', async () => {
    const kv = new FakeRemoteKV();
    const store = new ClaudeArtifactTownStore(kv, 'me');
    const g = game();
    const snap = { ...makeSnapshot(g, 1), townId: 'town-x', shopId: 'shop9', month: 2 };
    kv.online = false;
    const r = await fetchRivals(store, 'town-x', 'shop0', [snap]);
    expect(r.offline).toBe(true);
    expect(r.fromMonth).toBe(2);
    expect(r.snapshots.length).toBe(1);
    kv.online = true;
    const r2 = await fetchRivals(store, 'town-x', 'shop0', []);
    expect(r2.snapshots.length).toBe(0);
    expect(r2.fromMonth).toBe(-1);
  });

  test('malformed store data is rejected, clamped, and never crashes', async () => {
    expect(validateSnapshot(null)).toBeNull();
    expect(validateSnapshot({ v: 1, townId: 'a b c', shopId: 'x' })).toBeNull();
    const s = validateSnapshot({ v: 1, townId: 't', shopId: 's', name: '<img src=x onerror=alert(1)>'.repeat(5), priceIndex: 99, selection: -5, reputation: 'lots', cumProfit: Infinity, events: 'nope' })!;
    expect(s.priceIndex).toBe(3);
    expect(s.selection).toBe(0);
    expect(s.reputation).toBe(50);
    expect(s.cumProfit).toBe(0);
    expect(s.name.length).toBeLessThanOrEqual(40);
    expect(validateTown({ v: 1, townId: 't', seed: 's', length: 'forever', realism: 'normal', slots: [] })).toBeNull();
    const kv = new FakeRemoteKV();
    kv.data.set('towns/t1', JSON.stringify({ hello: 'world' }));
    kv.data.set('towns/t1/snapshots/s1', JSON.stringify([1, 2, 3]));
    const store = new ClaudeArtifactTownStore(kv, 'me');
    expect(await store.getTown('t1')).toBeNull();
    expect(await store.getSnapshots('t1')).toEqual([]);
    expect(await store.listTowns()).toEqual([]);
  });

  test('every remote call times out softly', async () => {
    const kv = new FakeRemoteKV();
    kv.delayMs = 200;
    const { attempt } = await import('../src/save/util');
    const r = await attempt(() => kv.list('x'), 20);
    expect(r.ok).toBe(false);
  });
});
