// Layout edit mode (between days): select a fixture, move it to a tile, rotate, remove or add.
import type { App } from '../app';
import { FIXTURE_INFO, validateLayout, fixtureAt, layoutAppeal } from '../sim/layout';
import type { Fixture, FixtureKind } from '../sim/types';

export function canEdit(app: App): boolean { return !!app.state && app.state.phase === 'plan'; }

export function startEdit(app: App): void {
  if (!canEdit(app)) { app.toast('You can rearrange the shop between days, in the Plan phase.'); return; }
  app.edit = { selected: null };
  app.setTab('shop');
}

export function stopEdit(app: App): void { app.edit = null; app.refreshAll(); }

function tryLayout(app: App, next: Fixture[]): boolean {
  const v = validateLayout(next);
  if (!v.ok) { app.toast(v.problems[0]); return false; }
  const before = layoutAppeal(app.state!.shop.layout).score;
  app.state!.shop.layout = next;
  const after = layoutAppeal(next).score;
  if (after !== before) app.toast(`Appeal ${before} → ${after}`);
  app.refreshAll();
  return true;
}

export function editTile(app: App, x: number, y: number): void {
  const s = app.state;
  if (!s || !app.edit) return;
  const hit = fixtureAt(s.shop.layout, x, y);
  const sel = app.edit.selected ? s.shop.layout.find((f) => f.id === app.edit!.selected) : null;
  if (hit && (!sel || hit.id !== sel.id)) {
    if (!FIXTURE_INFO[hit.kind].movable) { app.toast(`The ${FIXTURE_INFO[hit.kind].label.toLowerCase()} cannot move.`); return; }
    app.edit.selected = hit.id;
    app.refreshAll();
    return;
  }
  if (sel) {
    const next = s.shop.layout.map((f) => (f.id === sel.id ? { ...f, x, y } : f));
    if (tryLayout(app, next)) { app.edit.selected = null; app.refreshAll(); }
  }
}

export function rotateSelected(app: App): void {
  const s = app.state;
  if (!s || !app.edit?.selected) return;
  const next = s.shop.layout.map((f) => (f.id === app.edit!.selected ? { ...f, w: f.h, h: f.w, rot: (f.rot ? 0 : 1) as 0 | 1 } : f));
  tryLayout(app, next);
}

export function removeSelected(app: App): void {
  const s = app.state;
  if (!s || !app.edit?.selected) return;
  const f = s.shop.layout.find((x) => x.id === app.edit!.selected);
  if (!f || !FIXTURE_INFO[f.kind].removable) { app.toast('That fixture is needed. Move it instead.'); return; }
  if (tryLayout(app, s.shop.layout.filter((x) => x.id !== f.id))) { app.edit.selected = null; app.refreshAll(); }
}

export function addFixture(app: App, kind: FixtureKind): void {
  const s = app.state;
  if (!s) return;
  const info = FIXTURE_INFO[kind];
  if (s.shop.layout.filter((f) => f.kind === kind).length >= info.max) { app.toast(`You already have the most ${info.label.toLowerCase()}s that fit.`); return; }
  for (let y = 1; y < 10; y++) for (let x = 1; x < 13; x++) {
    const f: Fixture = { id: `${kind}${Date.now() % 100000}${x}${y}`, kind, x, y, w: info.w, h: info.h, rot: 0 };
    const next = [...s.shop.layout, f];
    if (validateLayout(next).ok) { tryLayout(app, next); app.edit = { selected: f.id }; app.refreshAll(); return; }
  }
  app.toast('No room for that. Remove or move something first.');
}
