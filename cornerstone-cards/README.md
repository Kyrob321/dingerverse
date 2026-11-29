# Cornerstone Cards

A browser game where you (and up to two friends) each run a trading card game shop. The cards come from **Lanternfall**, a made-up card game of rival lantern-keepers. Under the fun is a real small-business lesson: margins, inventory, cash flow, payroll, taxes and the income statement.

- $0 to build, host and play. Static files only. No server, no accounts, no ads, no analytics.
- Works offline and from a double-clicked file (`dist/index.html`).
- Laptop first, phone supported.
- All art is drawn in code. All prices, rates and names are made-up teaching numbers.

The titles live in `src/data/config.ts` (`GAME_TITLE`, `TCG_NAME`), so renaming is one line each.

## Run it

```bash
npm install
npm run dev          # local dev server
npm run build        # typecheck + single-file build into dist/index.html + size check
npm test             # unit tests (Vitest) + license check
npm run balance      # 200 simulated 12-month games per strategy and realism -> reports/balance.md
npm run pace         # estimated active minutes per month and per year
npm run browser-test # Playwright smoke test (needs a Chromium; see below) -> reports/browser-test.md
```

Or skip all of that: **double-click `dist/index.html`**. It is one self-contained file and runs from `file://` with local saves.

`npm run browser-test` uses a globally installed `playwright` (it is deliberately not a project dependency). Install one with `npm i -g playwright && npx playwright install chromium` if you want to run it yourself.

## How to play

Each day has three parts:

1. **Plan** (clock stopped): check stock, set prices, pick what you work on, set up events. Your plan carries over from yesterday, so most days are one tap.
2. **Run**: **Live** (12 shop hours in about 2.5 minutes, walk around, change things while it runs) or **Auto** (the same simulation in about 3 seconds). "Auto until the next live day" runs a batch. The calendar stars about two **recommended live days** a month: release days, release tournaments, big nights.
3. **Close**: count the till and read the day summary.

Months close silently (bills paid, a small "Month closed" toast). Every **three months** there is a quarter-end report: count, bills, income statement (a column per month), profit vs cash, report card, and a visit from the Old Shopkeeper. Every number has **Explain this**: tap it to see the ledger entries behind it.

Controls (laptop): `WASD` / arrows walk, click a tile to walk there, `E` or click a fixture to use it, `Space` pause, `1` `2` `3` speed, `P` prices, `B` books, `G` glossary, `Tab` walk to the next fixture, `Esc` close, `?` help, mouse wheel zoom.
Phone: tap a tile to walk, tap a fixture to use it, panels open as a bottom sheet, pinch to zoom.

Things to try: the weekly order and par levels (Order tab), pricing against the market (Prices), opening boxes for singles (Singles), Friday game night fee vs prizes (Events), hiring a part-timer (Staff), rearranging the shop for appeal (Shop), and the term cards (Cards).

Game lengths: Full year (12 months, about 2 hours of active play), Season (6), Practice (3). Realism: Easy, Normal, Real.

## Play together (asynchronous, no codes)

Each person plays their own shop on their own device, whenever they like. Shops compete for the same town's customers.

1. One person picks **New game → Head to head** (or Head to head to head), sets the other seat to **Human**, and starts. This creates a shared town.
2. The friend opens the game on their device, goes to **Load game → Towns you can join**, and taps **Join**. No code to type.
3. At every month close each shop shares a small snapshot (prices vs market, selection, appeal, service, reputation, profit). Your customers compare you with what they remember of each rival: their last finished month. If a rival is behind, you will see "Rival data is from month X".
4. Standings rank shops by **total profit**, not sales.

Computer rivals are scripted from the town seed and difficulty, so they look the same on every device. They do not react to the humans.

Shared towns and cross-device saves need the host page to provide shared storage (next section). Without it the game is "this device only" and everything else still works.

## How saves sync once hosted

The game never calls a network API itself. It looks for one hook: `window.__remoteKV`, an object with

```ts
get(path: string): Promise<unknown>
set(path: string, json: unknown): Promise<void>
list(prefix: string): Promise<string[]>
del(path: string): Promise<void>
```

If the hosting page sets it before the game script runs (for example, backed by the Claude artifact database), the game uses it:

- Private saves: `saves/<slotId>` (gzip+base64 JSON) and `saves-meta/<slotId>` (small meta for the Load list).
- Shared towns: `towns/<townId>` and `towns/<townId>/snapshots/<shopId>`.

Saves are always written locally first (IndexedDB, then localStorage, then memory) and pushed to the cloud at phase boundaries, on pause, when the tab is hidden, and at most every 20 seconds. If two devices played the same save, the game shows "This game was played on <device> at <time>… Keep that one, keep this one, or keep both". Saves are versioned with migrations, and a save the game cannot read is kept, never deleted.

Everything read from shared storage is validated and clamped, and shown with `textContent` only.

## Export a save file

**Settings → Export my latest game to a file** downloads a `.json`. **Import a save file** brings it back as a new slot. Use this for safekeeping in "this device only" mode (Safari can clear site data after seven days without a visit) or to move a game by hand.

## Host it for free (not done for you)

The build is a single static file plus a manifest, icon and service worker.

- **Cloudflare Pages (Free plan)**: create a Pages project, upload the `dist/` folder (or connect the repo with build command `npm run build` and output `dist`). The Free plan lists unlimited static requests and bandwidth.
- **GitHub Pages**: push `dist/` to a `gh-pages` branch (or use the Pages action) in a public repository on GitHub Free. Soft limit of 100 GB bandwidth a month, far more than two players need.

The service worker only registers over http(s); it is skipped on `file://`.

## Project layout

```
src/sim/     pure, deterministic simulation (no DOM, no Phaser), integer cents, seeded sfc32 PRNG
src/data/    config constants, card sets, glossary, missions, Old Shopkeeper templates
src/scene/   Phaser 3 isometric scene, procedural art, A* walking
src/ui/      DOM panels, menus, pop-ups
src/save/    LocalSaveStore, CloudSaveStore over RemoteKV, SyncedStore, TownStore, migrations
src/bots/    balance strategies and scripted computer rivals
tests/       Vitest unit tests and balance runs
reports/     balance.md, browser-test.md, screens/
```

## Licenses

Runtime: Phaser 3.90.0 (MIT). Dev: Vite 7, vite-plugin-singlefile, Vitest, TypeScript (MIT / Apache-2.0). `npm test` fails if any installed package is not MIT, ISC, Apache-2.0 or BSD-style.
