# DECISIONS

One line per decision the handoff did not make.

- The repo already held another game (Dingerverse) at its root, so Cornerstone Cards lives in `cornerstone-cards/` to leave that game untouched.
- This session runs in an ephemeral cloud container, so commits are pushed to the session's feature branch (`claude/overnight-session-handoff-0iladc`) to avoid losing the work. Nothing is deployed or published, and main is not touched.
- Phaser 3.90.0 (latest 3.x), Vite 8.4.0 (8.0.0 had audit advisories), Vitest 5.1.2, TypeScript 5.9.3, vite-plugin-singlefile 2.3.4. All pinned exact.
- `dist/index.html` is committed so the double-clickable build exists without running npm.
- Playwright is used from the container's preinstalled global copy (not a package dependency), so the dependency list stays tiny.
- Vite pinned to 7.3.8 instead of 8.x: Vite 8 installs lightningcss (MPL-2.0), which fails the permissive-license check. Vite 7 uses esbuild/rollup/postcss (MIT/ISC).
- Day 0 is a Monday. 28-day months are exactly 4 weeks, so every month starts on Monday and the release day (every 42 days from day 18) is always a Friday, with the release tournament on the Saturday after.
- The very first wholesale order (placed in day 0's Plan) arrives the same morning ("opening delivery"). Later orders arrive on the next Wednesday. New-set pre-orders open 21 days before a release and arrive on release day, subject to the supply lottery.
- Orders are paid on delivery. You cannot place orders larger than cash not already promised to other pending orders.
- Wages and payroll tax are paid at each day's close for the hours scheduled (simple, and every number is traceable). Rent is paid on the 1st of each month; utilities, insurance, software, loan payment and sales tax are paid at the silent month close.
- Income tax: at each quarter end the shop pays an estimate so that year-to-date tax = rate x year-to-date pre-tax profit (a refund if it was overpaid). The year-end quarter is the true-up.
- Dead stock: sealed product of a set 3 or more releases behind the newest is out of print and written off at the next month close. Singles never expire.
- Shop choice: each device simulates the whole town's shoppers for its own shop; each shopper picks (softmax) between this shop, the rivals' last known snapshots, and an "outside option" (buy online / skip). Town size grows with the number of shops (TOWN_SIZE_FACTOR).
- Reputation (0-100) moves a little each day with customer satisfaction and drifts slowly back toward 50. Stars = 1 + reputation / 25.
- The avatar is the owner. The owner's job for the day (till, floor, events, demo, boxes) is set in the Plan; walking around in Live mode does not take the owner off that job. Event runners pull the owner off the till during the event, so the till slows down unless a part-timer covers it.
- Computer rivals use a cheap scripted model (difficulty baseline + seeded monthly wobble for metrics and profit), not a full simulation. They do not react to the humans.
