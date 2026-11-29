/**
 * tests/press-test.js — keyboard-shortcut tests:
 *   - 'c' toggles the control drawer and 't' toggles the face drawer — the
 *     TEMPORARY tie means both cards slide as one unit, so each key toggles
 *     both (both tabs' aria-expanded move together)
 *   - Alt/Option + face key performs a 180° half turn
 *     (Shift is the prime modifier; Alt is the half-turn modifier)
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');

function findExecutable() {
  const base = path.join(ROOT, 'node_modules', 'playwright-core', '.local-browsers', 'chromium-1255', 'chrome-mac-arm64');
  const candidates = [
    path.join(base, 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
    path.join(base, 'chrome'),
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return undefined;
}

(async () => {
  const launchOpts = {
    headless: true,
    args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  };
  const exe = findExecutable();
  if (exe) launchOpts.executablePath = exe;
  const browser = await chromium.launch(launchOpts);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
  await page.waitForFunction(() => window.__RUBIKS__ && window.__RUBIKS__.ready === true, { timeout: 120000 });

  const results = [];
  const check = (name, cond, info) => { results.push((cond ? 'PASS' : 'FAIL') + '  ' + name + '  ' + info); };
  // The drawer unit's open/closed state, read from each tab's aria-expanded
  // attribute (the TEMPORARY tie: both tabs always agree).
  const drawerOpen = () => page.evaluate(
    () => document.getElementById('control-drawer-tab').getAttribute('aria-expanded'));
  const faceOpen = () => page.evaluate(
    () => document.getElementById('face-drawer-tab').getAttribute('aria-expanded'));
  const isSolved = () => page.evaluate(() => window.__RUBIKS__.isSolved());
  async function resetIdle() {
    // #btn-reset lives in the control drawer: open it first (already open on
    // this wide viewport — idempotent, toggles only if currently closed).
    if ((await drawerOpen()) !== 'true') {
      await page.click('#control-drawer-tab');
      await page.waitForTimeout(400); // let the .3s slide settle
    }
    await page.click('#btn-reset');
    await page.waitForTimeout(400);
    await page.evaluate(() => window.__RUBIKS__.waitUntilIdle(3000));
  }

  // ---- 1) 'c' key toggles the drawer open/closed. --------------------------
  //    On this wide (1440px) viewport the drawer unit STARTS OPEN, so the
  //    first 'c' slides it back and the second slides it out. With the
  //    TEMPORARY tie the face tab's aria moves with it.
  check('drawer starts open (wide viewport)', await drawerOpen() === 'true', await drawerOpen());
  await page.keyboard.press('c');
  await page.waitForTimeout(400);
  check('c key closes drawer (tied: face tab agrees)',
    await drawerOpen() === 'false' && await faceOpen() === 'false',
    `control=${await drawerOpen()} face=${await faceOpen()}`);
  await page.keyboard.press('c');
  await page.waitForTimeout(400);
  check('c key re-opens drawer (tied: both tabs agree)',
    await drawerOpen() === 'true' && await faceOpen() === 'true',
    `control=${await drawerOpen()} face=${await faceOpen()}`);

  // ---- 1b) 't' toggles the face drawer — the TEMPORARY tie means it
  //    toggles the whole coupled unit (both cards slide together). --------
  await page.keyboard.press('t');
  await page.waitForTimeout(400);
  check('t key closes drawer (tied: control tab agrees)',
    await drawerOpen() === 'false' && await faceOpen() === 'false',
    `control=${await drawerOpen()} face=${await faceOpen()}`);
  await page.keyboard.press('t');
  await page.waitForTimeout(400);
  check('t key re-opens drawer (tied: both tabs agree)',
    await drawerOpen() === 'true' && await faceOpen() === 'true',
    `control=${await drawerOpen()} face=${await faceOpen()}`);

  // ---- 2) Alt/Option + face key performs a 180° half turn. -----------------
  //    Half turns have no on-screen-only keyboard button, so Alt/Option is the
  //    modifier (Shift is the prime). Two Alt+U half-turns return to solved
  //    (2 × 180° = 360°); one does not.
  await resetIdle();
  await page.keyboard.press('Alt+u');
  await page.evaluate(() => window.__RUBIKS__.waitUntilIdle(3000));
  const k1 = await isSolved();
  await page.keyboard.press('Alt+u');
  await page.evaluate(() => window.__RUBIKS__.waitUntilIdle(3000));
  const k2 = await isSolved();
  check('Alt+U x2 returns to solved (180° half-turn each)', k1 === false && k2 === true, 'after1=' + k1 + ' after2=' + k2);

  await browser.close();
  console.log(results.join('\n'));
  console.log(results.every(r => r.startsWith('PASS')) ? '\nALL PASS' : '\nSOME FAILED');
})().catch(e => { console.error('FATAL:', e); process.exit(1); });
