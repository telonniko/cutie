/**
 * tests/drawers-test.js — width-threshold tests for the coupled slide-out
 * drawers (left edge): TWO stacked cards (the Face Turn Drawer on top, the
 * Control Drawer below) that slide as ONE unit via a single drawerOpen
 * state (the TEMPORARY tie). Each card carries its own vertical tab
 * (FACE (T)URN / (C)ONTROL); clicking EITHER tab toggles BOTH.
 *
 *   The rule is a viewport-width threshold on the #stage element's width
 *   (min(100vw, 1366px) — identical to the window width below the cap):
 *   - stage width <= 750: the drawers start CLOSED and clicking Scramble or
 *     Solve slides them closed again (auto-hide) before the cube animation.
 *   - stage width >  750: the drawers start OPEN and stay open when
 *     Scramble or Solve is clicked.
 *
 *   Each scenario asserts the startup state on BOTH tabs (width-rule
 *   dependent), toggles the unit via the tabs (alternating which tab closes
 *   and which opens, so each tab is exercised as a coupled close AND open
 *   across scenarios), clicks the action button, and reads both tabs'
 *   aria-expanded to confirm whether it auto-closed:
 *
 *     - narrow stage   (<= 750) + Scramble -> start closed, auto-close
 *     - wide   stage   (>  750) + Scramble -> start open, stay open
 *     - narrow stage   (<= 750) + Solve    -> start closed, auto-close
 *     - wide   stage   (>  750) + Solve    -> start open, stay open
 *     - boundary 750   (=  750) + Scramble -> start closed, auto-close
 *     - boundary 751   (>  750) + Scramble -> start open, stay open
 *     - width cap      (viewport 1366 = stage width cap) + Scramble ->
 *       stage width is capped at 1366 (> 750), so start open, stay open
 *
 *   The bottom Move Log panel is always visible — it has no drawer state and
 *   is not part of these tests.
 *
 * Needs: Node, Playwright + Chromium.  Run: `node tests/drawers-test.js`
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

// The rule is a width threshold on the #stage element's width
// (min(100vw, 1366px) — identical to the window width below the cap):
//   - stage width <= 750: drawer starts closed and auto-hides before the
//     Scramble/Solve animation.
//   - stage width >  750: drawer starts open and stays open.
const scenarios = [
  { w: 440,  h: 840,  btn: '#btn-scramble', label: 'Scramble', expectClose: true,  desc: 'narrow' },
  { w: 1440, h: 900,  btn: '#btn-scramble', label: 'Scramble', expectClose: false, desc: 'wide'   },
  { w: 440,  h: 840,  btn: '#btn-solve',    label: 'Solve',    expectClose: true,  desc: 'narrow' },
  { w: 1440, h: 900,  btn: '#btn-solve',    label: 'Solve',    expectClose: false, desc: 'wide'   },
  { w: 750,  h: 840,  btn: '#btn-scramble', label: 'Scramble', expectClose: true,  desc: 'boundary 750' },
  { w: 751,  h: 840,  btn: '#btn-scramble', label: 'Scramble', expectClose: false, desc: 'boundary 751' },
  { w: 1366, h: 900,  btn: '#btn-scramble', label: 'Scramble', expectClose: false, desc: 'width cap (stage 1366)' },
];

// The two stacked drawer cards, coupled into ONE unit (TEMPORARY tie): both
// tabs report the same open/closed state and each toggles the whole unit.
const DRAWERS = [
  { tab: 'face-drawer-tab', card: 'face-drawer-card', name: 'face' },
  { tab: 'control-drawer-tab', card: 'control-drawer-card', name: 'control' },
];

(async () => {
  const launchOpts = {
    headless: true,
    args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  };
  const exe = findExecutable();
  if (exe) launchOpts.executablePath = exe;
  const browser = await chromium.launch(launchOpts);

  const results = [];
  const check = (name, cond, info) => { results.push((cond ? 'PASS' : 'FAIL') + '  ' + name + '  ' + info); };
  const tag = s => `[${s.desc} viewport ${s.w}x${s.h}] `;

  for (let idx = 0; idx < scenarios.length; idx++) {
    const s = scenarios[idx];
    const page = await browser.newPage({ viewport: { width: s.w, height: s.h } });
    await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
    await page.waitForFunction(() => window.__RUBIKS__ && window.__RUBIKS__.ready === true, { timeout: 120000 });
    await page.waitForTimeout(300); // let the double-rAF startup decision settle

    // A drawer's open/closed state, read from its tab's aria-expanded attribute.
    const openOf = (tab) => page.evaluate(
      (t) => document.getElementById(t).getAttribute('aria-expanded'), tab);
    const bothOpen = () => page.evaluate(() =>
      ['face-drawer-tab', 'control-drawer-tab'].map(
        t => document.getElementById(t).getAttribute('aria-expanded')));

    // 1) Both tabs report the width-rule startup state: closed when the
    //    stage is <= 750 px wide, open when it is > 750 px wide.
    //    expectClose tracks that (narrow->closed, wide->open), so it doubles
    //    as the expected startup state.
    const startState = s.expectClose ? 'false' : 'true';
    for (const d of DRAWERS) {
      check(tag(s) + s.label + ` ${d.name} drawer starts ${s.expectClose ? 'closed' : 'open'}`,
        (await openOf(d.tab)) === startState, `aria-expanded=${await openOf(d.tab)}`);
    }

    // 1b) Tab labels + aria-controls (once, on the first scenario).
    if (idx === 0) {
      const tabsInfo = await page.evaluate(() => ({
        faceText: document.getElementById('face-drawer-tab').textContent,
        faceCtrl: document.getElementById('face-drawer-tab').getAttribute('aria-controls'),
        controlText: document.getElementById('control-drawer-tab').textContent,
        controlCtrl: document.getElementById('control-drawer-tab').getAttribute('aria-controls'),
      }));
      check(tag(s) + s.label + ' tab labels FACE (T)URN / (C)ONTROL',
        tabsInfo.faceText === 'Face (T)urn' && tabsInfo.controlText === '(C)ontrol',
        `face="${tabsInfo.faceText}" control="${tabsInfo.controlText}"`);
      check(tag(s) + s.label + ' each tab aria-controls its own card',
        tabsInfo.faceCtrl === 'face-drawer-card' && tabsInfo.controlCtrl === 'control-drawer-card',
        `face->${tabsInfo.faceCtrl} control->${tabsInfo.controlCtrl}`);
    }

    // 2) Coupled toggling via the tabs: whichever tab acts, BOTH drawers
    //    move together (the TEMPORARY tie). The acting tabs alternate by
    //    scenario parity, so across the suite each tab is exercised both as
    //    the closer (wide scenarios) and the opener (narrow scenarios).
    const closeTab = idx % 2 === 0 ? DRAWERS[0].tab : DRAWERS[1].tab;
    const openTab = closeTab === DRAWERS[0].tab ? DRAWERS[1].tab : DRAWERS[0].tab;
    if ((await openOf(DRAWERS[0].tab)) === 'true') {
      await page.click('#' + closeTab);
      await page.waitForTimeout(400); // let the .3s slide settle
      const after = await bothOpen();
      check(tag(s) + s.label + ` close via ${closeTab} closes BOTH drawers (tied)`,
        after.every(o => o === 'false'), JSON.stringify(after));
    }
    if ((await openOf(DRAWERS[0].tab)) !== 'true') {
      await page.click('#' + openTab);
      await page.waitForTimeout(400); // let the .3s slide settle
      const after = await bothOpen();
      check(tag(s) + s.label + ` open via ${openTab} opens BOTH drawers (tied)`,
        after.every(o => o === 'true'), JSON.stringify(after));
    }
    const openNow = await bothOpen();
    if (!openNow.every(o => o === 'true')) { await page.close(); continue; }

    // 3) Click the action button. The auto-close helper is synchronous, so
    //    aria-expanded reflects the result right after the click; the wait is
    //    just a safety net for the CSS slide.
    await page.click(s.btn);
    await page.waitForTimeout(500);

    // 4) Assert both drawers' final state: auto-close on a narrow stage
    //    (<= 750 px), stay open on a wide one (> 750 px).
    for (const d of DRAWERS) {
      const after = await openOf(d.tab);
      check(tag(s) + s.label + ` ${d.name} drawer ${s.expectClose ? 'AUTO-CLOSES' : 'stays OPEN'}`,
        after === startState, `aria-expanded=${after} viewport=${s.w}x${s.h}`);
    }

    await page.close();
  }

  await browser.close();
  console.log(results.join('\n'));
  const ok = results.every(r => r.startsWith('PASS'));
  console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
  if (!ok) process.exitCode = 1;
})().catch(e => { console.error('FATAL:', e); process.exit(1); });
