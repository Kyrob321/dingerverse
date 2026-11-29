# Browser test

Run: `npm run build && npm run browser-test` (uses the preinstalled Playwright and Chromium).

| Check | Result | Detail |
|---|---|---|
| player walks to the till (A* path) | PASS |  |
| live day runs and shows customers | PASS | {"phase":"run","minute":634.5523199999998,"customers":2,"sprites":0} |
| Space pauses the live day | PASS |  |
| Space resumes the live day | PASS |  |
| live day closes with a day summary | PASS |  |
| a term pop-up opens after the first day | PASS |  |
| auto day runs and closes | PASS |  |
| Books tab shows the ledger | PASS |  |
| income statement opens | PASS |  |
| Explain this works on an income statement line | PASS |  |
| reaches the quarter-end report | PASS | Quarter 1 close: count the till and the stock |
| no console errors (laptop) | PASS |  |
| zero network requests after load (laptop) | PASS |  |
| Continue is available after reload | PASS |  |
| Continue resumes the saved game | PASS | day 84 |
| tap a tile to walk (phone) | PASS | {"x":7,"y":9} -> {"x":5,"y":2.725} |
| tap targets are at least 44 px tall (phone) | PASS |  |
| no console errors (phone) | PASS |  |
| zero network requests after load (phone) | PASS |  |
| no console errors (landscape) | PASS |  |

Screenshots are in `reports/screens/`.
