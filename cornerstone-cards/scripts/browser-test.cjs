// Browser smoke test with the container's preinstalled Playwright. Run after `npm run build`.
// Checks: file:// load, zero network requests, a Solo game with one live and one auto day, the ledger,
// the income statement, a term pop-up, phone and laptop screenshots, and no console errors.
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(__dirname, '..', 'reports', 'screens');
fs.mkdirSync(OUT, { recursive: true });
const URL = 'file://' + path.join(__dirname, '..', 'dist', 'index.html');
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' - ' + detail : ''}`); };

async function session(browser, opts, label) {
  const ctx = await browser.newContext({ ...opts, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  const requests = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  // block everything that is not the page itself
  await ctx.route('**/*', (route) => { const u = route.request().url(); if (u.startsWith('file://') || u.startsWith('data:') || u.startsWith('blob:')) route.continue(); else { requests.push('BLOCKED ' + u); route.abort(); } });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith('data:') && !u.startsWith('blob:')) requests.push(u); });
  await page.goto(URL);
  await page.waitForFunction(() => !!window.__app && !document.querySelector('#menu').classList.contains('hidden'));
  const afterLoad = requests.length;
  return { ctx, page, errors, requests, afterLoad, label };
}

const dismiss = async (page) => { for (let i = 0; i < 12; i++) { const b = await page.$('#overlay:not(.hidden) .modal:not(.hidden) footer button.primary'); if (!b) break; await b.click(); await page.waitForTimeout(80); } };

(async () => {
  const browser = await chromium.launch();
  // ---------- Laptop ----------
  const L = await session(browser, { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }, 'laptop');
  const p = L.page;
  await p.screenshot({ path: path.join(OUT, 'laptop-menu.png') });
  await p.click('#menu >> text=New game');
  await p.screenshot({ path: path.join(OUT, 'laptop-new-game.png') });
  await p.click('text=Start the game');
  await p.waitForSelector('.modal');
  await p.screenshot({ path: path.join(OUT, 'laptop-intro.png') });
  await p.click('.modal >> text=Skip');
  await p.click('text=Fill in a starter order');
  await p.waitForTimeout(300);
  // walk: arrow keys, then click a tile, then walk to the till by clicking it
  await p.click('#game canvas', { position: { x: 300, y: 500 } }).catch(() => {});
  for (const k of ['ArrowUp', 'ArrowUp', 'ArrowLeft']) { await p.keyboard.down(k); await p.waitForTimeout(150); await p.keyboard.up(k); }
  await p.evaluate(() => { const a = window.__app; const till = a.state.shop.layout.find((f) => f.kind === 'till'); a.scene.goToFixture(till, true); });
  await p.waitForFunction(() => window.__app.scene.player.path.length === 0 && !window.__app.scene.pendingInteract, null, { timeout: 15000 }).catch(() => {});
  const atTill = await p.evaluate(() => { const a = window.__app; const s = a.scene; const t = a.state.shop.layout.find((f) => f.kind === 'till'); const x = Math.round(s.player.x), y = Math.round(s.player.y); return x >= t.x - 1 && x <= t.x + t.w && y >= t.y - 1 && y <= t.y + t.h; });
  ok('player walks to the till (A* path)', atTill);
  await p.screenshot({ path: path.join(OUT, 'laptop-plan.png') });
  // live day, sped up
  await p.evaluate(() => { const a = window.__app; a.testSpeed = 12; a.startLive(); });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: path.join(OUT, 'laptop-live.png') });
  const midLive = await p.evaluate(() => ({ phase: window.__app.state.phase, minute: window.__app.state.run?.minute, customers: window.__app.state.run?.customers.length, sprites: window.__app.scene.customers.size }));
  ok('live day runs and shows customers', midLive.phase === 'run' && midLive.minute > 480 && midLive.customers > 0, JSON.stringify(midLive));
  await p.evaluate(() => document.activeElement?.blur());
  await p.keyboard.press('Space');
  const paused = await p.evaluate(() => window.__app.paused);
  ok('Space pauses the live day', paused === true);
  await p.evaluate(() => document.activeElement?.blur());
  await p.keyboard.press('Space');
  const resumed1 = await p.evaluate(() => !window.__app.paused);
  ok('Space resumes the live day', resumed1);
  await p.evaluate(() => { window.__app.paused = false; });
  await p.waitForFunction(() => window.__app.state.phase !== 'run', null, { timeout: 120000 }).catch(async () => console.log('stuck', await p.evaluate(() => JSON.stringify({ m: window.__app.state.run?.minute, paused: window.__app.paused, ov: window.__app.overlayOpen }))));
  await p.waitForFunction(() => [...document.querySelectorAll('#overlay .modal h2')].some((e) => e.textContent.startsWith('Closing time')), null, { timeout: 10000 });
  await p.screenshot({ path: path.join(OUT, 'laptop-day-summary.png') });
  ok('live day closes with a day summary', true);
  await p.click('#overlay .modal footer button.primary');
  // a term pop-up should appear in the plan phase after the first day
  await p.waitForTimeout(400);
  const termShown = await p.evaluate(() => !!document.querySelector('.termcard'));
  if (termShown) await p.screenshot({ path: path.join(OUT, 'laptop-term-card.png') });
  ok('a term pop-up opens after the first day', termShown);
  await dismiss(p);
  // auto day
  await p.evaluate(() => { const a = window.__app; a.testSpeed = 10; a.startAuto(1); });
  await p.waitForFunction(() => document.querySelector('.modal h2')?.textContent.startsWith('Closing time'), null, { timeout: 30000 });
  ok('auto day runs and closes', true);
  await dismiss(p);
  // ledger and income statement
  await p.keyboard.press('b');
  await p.waitForSelector('text=Ledger (latest 40 entries)');
  await p.screenshot({ path: path.join(OUT, 'laptop-books.png') });
  ok('Books tab shows the ledger', true);
  await p.click('#drawer button.explain >> text=Profit so far this game');
  await p.waitForSelector('.modal >> text=Net income');
  await p.screenshot({ path: path.join(OUT, 'laptop-income-statement.png') });
  ok('income statement opens', true);
  await p.click('.modal button.explain >> text=Revenue');
  await p.waitForSelector('.modal h2 >> text=Explain: Revenue');
  ok('Explain this works on an income statement line', true);
  await dismiss(p); await dismiss(p);
  // quarter report: run to the end of month 3 quickly through the app
  await p.evaluate(() => { const a = window.__app; a.testSpeed = 60; });
  for (let i = 0; i < 900; i++) {
    const st = await p.evaluate(() => { const m = document.querySelector('#overlay:not(.hidden) .modal:not(.hidden)'); return { phase: window.__app.state.phase, open: !!m, h2: m?.querySelector('h2')?.textContent ?? '' }; });
    if (st.h2.startsWith('Quarter 1 close')) break;
    if (st.open) { const b = await p.$('#overlay .modal:not(.hidden) footer button.primary'); if (b) await b.click(); await p.waitForTimeout(30); continue; }
    if (st.phase === 'plan') await p.evaluate(() => window.__app.startAuto(40));
    await p.waitForTimeout(60);
  }
  const q = await p.evaluate(() => document.querySelector('#overlay .modal:not(.hidden) h2')?.textContent ?? '');
  ok('reaches the quarter-end report', q.startsWith('Quarter 1 close'), q);
  for (let i = 0; i < 7; i++) { await p.screenshot({ path: path.join(OUT, `laptop-quarter-${i + 1}.png`) }); const b = await p.$('#overlay .modal:not(.hidden) footer button.primary'); if (b) await b.click(); await p.waitForTimeout(120); }
  ok('no console errors (laptop)', L.errors.length === 0, L.errors.slice(0, 3).join(' | '));
  const extra = L.requests.slice(1);
  ok('zero network requests after load (laptop)', extra.length === 0, extra.slice(0, 3).join(', '));
  // reload: Continue resumes the same game from local storage
  await p.reload();
  await p.waitForFunction(() => !!window.__app && !document.querySelector('#menu').classList.contains('hidden'));
  const cont = await p.$('#menu button.primary:not([disabled])');
  ok('Continue is available after reload', !!cont);
  if (cont) { await cont.click(); await p.waitForTimeout(800); }
  const resumed = await p.evaluate(() => window.__app.state?.day ?? -1);
  ok('Continue resumes the saved game', resumed > 60, `day ${resumed}`);
  await L.ctx.close();

  // ---------- Phone ----------
  const P = await session(browser, { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } }, 'phone');
  const pp = P.page;
  await pp.screenshot({ path: path.join(OUT, 'phone-menu.png') });
  await pp.click('#menu >> text=New game');
  await pp.click('text=Start the game');
  await pp.waitForSelector('.modal');
  await pp.click('.modal >> text=Skip');
  await pp.click('text=Fill in a starter order');
  await pp.waitForTimeout(400);
  await pp.screenshot({ path: path.join(OUT, 'phone-order-sheet.png') });
  await pp.click('.sheet-handle');
  await pp.waitForTimeout(300);
  await pp.screenshot({ path: path.join(OUT, 'phone-plan.png') });
  // tap a tile to walk
  const before = await pp.evaluate(() => ({ x: window.__app.scene.player.x, y: window.__app.scene.player.y }));
  const box = await pp.$eval('#game', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await pp.tap('#game canvas', { position: { x: box.w * 0.55, y: box.h * 0.45 } });
  await pp.waitForTimeout(1500);
  const after = await pp.evaluate(() => ({ x: window.__app.scene.player.x, y: window.__app.scene.player.y }));
  ok('tap a tile to walk (phone)', before.x !== after.x || before.y !== after.y, `${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  await pp.evaluate(() => { const a = window.__app; a.testSpeed = 12; a.startLive(); });
  await pp.waitForTimeout(2500);
  await pp.screenshot({ path: path.join(OUT, 'phone-live.png') });
  const small = await pp.$$eval('button', (bs) => bs.filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 43.5; }).map((b) => b.textContent.trim().slice(0, 20)));
  ok('tap targets are at least 44 px tall (phone)', small.length === 0, small.slice(0, 5).join(', '));
  await pp.waitForFunction(() => document.querySelector('.modal h2')?.textContent.startsWith('Closing time'), null, { timeout: 60000 });
  await pp.screenshot({ path: path.join(OUT, 'phone-day-summary.png') });
  ok('no console errors (phone)', P.errors.length === 0, P.errors.slice(0, 3).join(' | '));
  ok('zero network requests after load (phone)', P.requests.slice(1).length === 0, P.requests.slice(1, 4).join(', '));
  await P.ctx.close();
  // ---------- Phone landscape ----------
  const LS = await session(browser, { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }, 'landscape');
  await LS.page.click('#menu >> text=New game');
  await LS.page.click('text=Start the game');
  await LS.page.waitForSelector('.modal');
  await LS.page.click('.modal >> text=Skip');
  await LS.page.waitForTimeout(400);
  await LS.page.screenshot({ path: path.join(OUT, 'phone-landscape.png') });
  ok('no console errors (landscape)', LS.errors.length === 0, LS.errors.slice(0, 3).join(' | '));
  await LS.ctx.close();
  await browser.close();
  const failed = results.filter((r) => !r.pass);
  fs.writeFileSync(path.join(__dirname, '..', 'reports', 'browser-test.md'), `# Browser test\n\nRun: \`npm run build && npm run browser-test\` (uses the preinstalled Playwright and Chromium).\n\n| Check | Result | Detail |\n|---|---|---|\n${results.map((r) => `| ${r.name} | ${r.pass ? 'PASS' : 'FAIL'} | ${String(r.detail).replace(/\|/g, '/').slice(0, 200)} |`).join('\n')}\n\nScreenshots are in \`reports/screens/\`.\n`);
  if (failed.length) { console.error(`${failed.length} browser check(s) failed`); process.exit(1); }
  console.log('All browser checks passed.');
})().catch((e) => { console.error(e); process.exit(1); });
