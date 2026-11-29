# Morning report: Cornerstone Cards

The game lives in `cornerstone-cards/`. The repo already held another game (Dingerverse) at its root, so I left that untouched.

## Start playing

- **One command:** `cd cornerstone-cards && npm install && npm run dev`, then open the printed local address.
- **No install:** double-click `cornerstone-cards/dist/index.html`. It is a single 1.4 MB file and runs from `file://`, offline, with saves on that device.

## What works

Every milestone M0 to M8 is done. M9 is partly done (details under "What I cut").

- **Shop scene:** an isometric 14×11 shop with all the required fixtures. Every texture is drawn in code: floor, walls, fixtures, characters, packs, boxes, card faces, emblems and the Old Shopkeeper's portrait. You can walk with WASD or the arrow keys, click a tile, or tap on a phone; paths use A*. Objects are depth-sorted. Customers come in, browse, queue at the till and leave, with mood icons that use shape as well as color. Part-timers stand at their jobs. There is zoom (wheel, pinch or buttons) and a "what's happening" ticker.
- **Day loop:** each day is Plan, then Live (about 150 s at 1x, with 1/2/3x speed and pause) or Auto (about 3 s), then Close. "Auto until the next live day" runs a batch of days. About two days a month are starred as recommended live days. Months close silently with a small toast. The quarter-end report has 7 steps: count, bills, income statement with a column per month, profit vs cash, report card, the Old Shopkeeper's visit, and next quarter. Rewind (once a month, 3 on Easy) now asks you to confirm first.
- **Economy:** money is always integer cents and every transaction goes through a double-entry ledger. The game covers:
  - weekly wholesale orders paid on delivery, plus par levels with an optional Monday top-up order
  - a new set every 42 days, each one a seeded hit or flop
  - dead stock and a clearance bin with markdowns, and write-offs at month close
  - singles from opening boxes (staff time), a bulk bin, and Flippers who hunt underpriced cards
  - Friday game night (fee, prize packs, a runner, profit per player) and the release-day tournament (packs opened, judges, folding tables)
  - a supply lottery on new sets, and a learn-to-play table that wins new players (with customer acquisition cost shown)
  - named regulars who remember how you treated them, and part-timers with schedules and jobs
  - seasons, school days and the after-school rush
  - rent, utilities, insurance, software, loan amortization, sales tax, payroll tax, quarterly income tax estimates, card fees and shrinkage
- **Lessons:** 40 term cards. Each one pops up once per save, the first time it matters, with an example that uses your own numbers. During a live day it shows as a toast chip instead of blocking play. Also: a Glossary with a progress bar, "Explain this" on every income statement line, on cash, on account balances and on margins, a profit-vs-cash reconciliation, report cards, and Old Shopkeeper notes built from rule-based templates. There are 18 missions with titles as rewards.
- **Modes and saves:**
  - **Game setup:** Solo (0 to 2 computer rivals), Head to head, and Head to head to head, with a Human or Computer choice for each seat. Lengths are Full, Season or Practice; realism is Easy, Normal or Real. The menu has Continue, New game, Load game (rename and delete), Settings, Glossary and Year in review.
  - **Save stores:** `SaveStore`, `SyncedStore` and `TownStore` use exactly the interfaces in the handoff. `CloudSaveStore` and `ClaudeArtifactTownStore` reach outside the page only through `window.__remoteKV`.
  - **Syncing:** a conflict dialog offers "keep that one / keep this one / keep both". Snapshots are queued while offline and retried, and the game shows "Rival data is from month X" when rival data is old.
  - **Safety:** saves are versioned with migrations. Settings has export and import of a save file. There are no codes anywhere.
- **Platforms:** laptop layout with a right-hand drawer; phone layout with a bottom sheet in portrait and a side sheet in landscape, 44 px tap targets, and safe-area insets. Also: scalable text, reduce motion, optional sound blips, visible focus rings, and keyboard shortcuts (Space, 1/2/3, P, B, G, Tab, Esc, ?, E).

## Test results (exact)

- **`npm test`:** 32/32 unit tests pass. They cover:
  - cents-only money and the loan check: $10,000 at 8% for 36 months = $313.36
  - books that reconcile every month: inventory account = stock records, every account sums to zero, income statement lines add up to net income, profit-vs-cash bridge = actual cash change, net worth = owner money + profit
  - determinism, and live stepping matching auto
  - save round trip, migration from a v1 fixture, offline/reconnect/debounce, the two-device conflict with keep-both fork, and keep-mine / keep-theirs
  - Continue picks the newest save, and Load lists saves without duplicates
  - a town store with two shops, stale or missing rivals, malformed data and timeouts
  - pace (133 min per year), and no use of the built-in random source in the sim
- **License check:** 36 packages, all permissive (MIT 32, Apache-2.0 2, ISC 1, BSD-3-Clause 1).
- **`npm run build`:** passes. Size 1,412 KB (limit 3,072 KB).
- **`npm run balance`** (200 games × 5 strategies × 3 realism levels): all 21 assertions pass. Normal, reasonable bot:

  | Measure | Result | Target |
  |---|---|---|
  | Revenue per month | $13,802 | $10,000–16,000 |
  | Gross margin | 37.6% | 33–38% |
  | Net margin | 5.9% | 3–10% |
  | Games that were profitable | 99.0% | at least 70% |
  | Games with a month of profit up but cash down | 92.5% | at least one |

  On Real, the reasonable bot was profitable in 45.5% of games (target 40–60%). Do-nothing, always-max-order, always-cheapest-price and always-highest-price all lose money or go bankrupt on Normal and Real. Full tables are in `reports/balance.md`.
- **`npm run browser-test`** (Playwright with Chromium, against the `file://` build): 20/20 checks pass. With every external request blocked, the game made **zero network requests after load**, with no console errors on laptop (1280×800), phone (390×844) or landscape. It also ran a new Solo game, walked to the till, ran a live day and an auto day, opened the ledger and income statement, used "Explain this", showed a term pop-up, reached the Quarter 1 report, and resumed with Continue after a reload. Results are in `reports/browser-test.md`; 22 screenshots are in `reports/screens/`.

## What I cut, and what is untested

- **Grow past one shop:** only the online store is built. There is no second physical location.
- **Tax time:** there is no separate year-end screen. The Q4 bills step includes a year-end true-up box instead.
- **Real shared-town play between two devices** is covered only by unit tests with fakes. The real `window.__remoteKV` wiring has not been tested (by design, it's your wiring step), and the "Towns you can join" list appears only when that hook exists.
- **No browser test covers** the buylist counter, the online store, the conflict dialog UI, export/import of save files, or the service worker. The logic underneath the conflict dialog is unit-tested. I checked layout edit mode by hand with a script, not with an automated assertion.
- **Performance** was measured only in headless software rendering, at about 23 fps. That says nothing about a real laptop or phone. I haven't tested on a real phone.

## Known bugs and rough edges

- Pressing Space while a drawer button has keyboard focus clicks that button, which is normal browser behavior, instead of pausing.
- Live mornings on weekdays are quiet (a few customers an hour); afternoons, Saturdays and events are busy.
- In "this device only" mode, the "Saves are only on this device" toast shows at every month close.
- Computer rivals are cheap scripted models, not full simulations, and they don't react to you (as the handoff allowed).

## 5 things to try first

1. New game → Solo → Normal. Skip or read the intro, press "Fill in a starter order", then "Open the doors" and watch your first customers.
2. Walk to the snack counter and the sealed shelf (E) and change a price while the shop is open.
3. Use "Auto until the next live day", then play the release day (Sep 19) and the Saturday tournament live.
4. At the first quarter report, tap every line of the income statement (that's a mission) and read the Profit vs cash step.
5. Shop tab → "Rearrange the shop": put the accessories wall next to the till and watch the appeal score change.

## Decisions for you

- **GitHub:** pushing failed with a 403 (Claude has no GitHub access to `Kyrob321/dingerverse`). The work is committed locally in this container only. Reconnect GitHub at claude.ai and install the Claude GitHub App on the repo so it can be pushed to the branch `claude/overnight-session-handoff-0iladc`.
- **Card fees and shrinkage:** I added these on Normal and Real to hit the balance targets. Keep them, or tune them in `src/data/config.ts`.
- **Weekly top-up order:** it is off by default and the starter-order button turns it on. You might prefer it always on.
- **Wiring the shared storage:** set `window.__remoteKV` before the game script runs; the paths are listed in the README.
- **Folder:** the game sits in a subfolder of the Dingerverse repo. You may want it in its own repo.
- **Titles:** `GAME_TITLE` and `TCG_NAME` are still the working names.
