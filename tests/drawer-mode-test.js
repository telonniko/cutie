/**
 * tests/drawer-mode-test.js — the UNIFIED drawer (one container, one state).
 *
 *   Layout rule (pure function computeDrawerLayout in index.html,
 *   re-evaluated in every layout pass — boot, resize, banner hide/show
 *   settle, log height change):
 *     effTop    = live bannerBottom (clamped >= 0) + 16
 *     logTop    = bottom-docked log card top (Infinity when right-docked,
 *                 i.e. stage height <= 660)
 *     effBottom = logTop − 16, or stageH − 16 when right-docked
 *     unitH     = live face card H + row gap + control card H (≈ 554)
 *     layout    = (effBottom − effTop) >= unitH ? 'tall' : 'short'
 *
 *   One invisible container slides as ONE; two fixed panels inside
 *   (face 286px, control 264px, 4px gap; 554px total). TALL: both panels
 *   + both tabs, state 'closed'|'open'. SHORT: ONE panel, vertically
 *   centered in the container, state 'closed'|'face'|'control' — 't'/'c'
 *   alternate (the other panel's key swaps with a ~200ms crossfade; the
 *   open panel's key closes). Both tabs are ALWAYS present (both layouts),
 *   sharing ONE column at the cards' right edge + the 6px gap, heights
 *   (containerH − 4)/2 (tall: 275 each; short: (span − 4)/2), riding the
 *   single slide.
 *
 *   Scenarios:
 *   A) Layout classification at the key device sizes (the owner's expected
 *      classifications — banner states per boot, 0/36 moves where the log
 *      bottom-docks):
 *        316 (SE landscape, banner hidden)        → short
 *        330 (Pro Max landscape, banner hidden)   → short
 *        654 (iPad Mini landscape)                → tall
 *        699 (SE portrait, banner visible, empty) → short
 *        699 + 36 moves                           → short
 *        795 (Pro Max portrait)                   → tall
 *        795 + 36 moves                           → tall (verified live)
 *        934 / 1043 / 1276                        → tall
 *   B) Short-mode open/close/swap (728x316): starts closed; 't' opens the
 *      face panel, 'c' swaps to control (the other panel closes, crossfade),
 *      'c' again closes; the same via tab clicks; per-panel aria-expanded;
 *      the active-tab highlight; the hidden panel .panel-hidden + inert;
 *      the canvas left band follows the open card's right edge (+16).
 *   B2) Tall-mode open (440x795): the CONTROL tab click AND the 'c' key both
 *      open BOTH panels as one unit (tall was previously only exercised via
 *      the face tab / 't'); both tabs aria-expanded=true; open x = cards'
 *      right edge + 6 (194).
 *   F) Rapid key mashing / mid-slide re-toggle (728x316): t-c-t-c back to
 *      back (~25ms apart — each press lands mid-slide or mid-crossfade),
 *      then settle: the final state is exactly what the alternating rule
 *      says, with aria, hidden/inert, active tab, card rest positions and
 *      the canvas band all consistent and stable at rest.
 *   G) Bottom-dock short centering just above the 660 boundary (440x661):
 *      the log bottom-docks, the layout is short, the container is
 *      top-pinned at the top band (banner + 16 = 68) and the single panel
 *      is centered inside it, clear of the log card.
 *   C) Short-mode panel centering: the single panel is vertically centered
 *      in the container (316 right-docked span; 699 bottom-docked span).
 *   D) Tabs: both always present, shared x (peek 6 closed / 194 open),
 *      vertical writing-mode, heights (containerH − 4)/2, 4px gap (no
 *      overlap), within the stage.
 *   E) Layout transitions PRESERVE the open state: tall→short (resize
 *      795→316, unit open) collapses to the single 'face' panel;
 *      short→tall (resize 316→900, a panel open) expands to 'open' (both);
 *      closed stays closed; stale-state round trip (W1); move-add layout
 *      flip (W3) — 440x750 boots tall (empty log), 36 moves flip it to
 *      short with the panel clear of the bottom-docked log card;
 *      reduced-motion endpoint parity — under reducedMotion:'reduce' the
 *      app still slides, but the settled position is exact (rest edge,
 *      band = edge + 16).
 *
 * Needs: Node, Playwright + Chromium.  Run: `npm run test:drawermode`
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

const TOL = 2;
const near = (a, b, t = TOL) => Math.abs(a - b) <= t;

// Stage-relative geometry + the drawer layout/state (via __RUBIKS__.drawerState).
function measure(page) {
  return page.evaluate(() => {
    const stage = document.getElementById('stage');
    const sr = stage.getBoundingClientRect();
    const q = id => document.getElementById(id);
    const rel = r => ({ left: r.left - sr.left, top: r.top - sr.top, right: r.right - sr.left, bottom: r.bottom - sr.top, w: r.width, h: r.height });
    const logWrap = Array.from(stage.children).find(el => el.contains(q('move-log')));
    const banner = stage.querySelector('header');
    const ds = window.__RUBIKS__.drawerState();
    return {
      stageH: sr.height,
      stageW: sr.width,
      bannerBottom: Math.max(0, banner.getBoundingClientRect().bottom - sr.top),
      bannerHidden: banner.classList.contains('banner-hidden'),
      docked: logWrap.classList.contains('log-right'),
      logTop: logWrap.getBoundingClientRect().top - sr.top,
      drawerLayout: ds.layout,
      drawerState: ds.state,
      drawerOpen: ds.open,
      panel: ds.panel,
      panelHidden: [q('face-drawer-card').classList.contains('panel-hidden'), q('control-drawer-card').classList.contains('panel-hidden')],
      panelInert: [q('face-drawer-card').inert, q('control-drawer-card').inert],
      tabActive: [q('face-drawer-tab').classList.contains('tab-active'), q('control-drawer-tab').classList.contains('tab-active')],
      faceTab: rel(q('face-drawer-tab').getBoundingClientRect()),
      controlTab: rel(q('control-drawer-tab').getBoundingClientRect()),
      faceCard: rel(q('face-drawer-card').getBoundingClientRect()),
      controlCard: rel(q('control-drawer-card').getBoundingClientRect()),
      unitTop: rel(q('control-drawer').getBoundingClientRect()).top,
      counter: q('move-counter').textContent,
    };
  });
}

// Apply n face turns through the real keyboard path at fast speed (same
// pattern as log-dock-test.js).
async function pressMoves(page, n) {
  await page.evaluate(() => {
    const s = document.getElementById('speed');
    s.value = '3';
    s.dispatchEvent(new Event('input', { bubbles: true }));
  });
  for (let i = 1; i <= n; i++) {
    await page.evaluate(() => window.__RUBIKS__.waitUntilIdle(10000));
    await page.keyboard.press('u');
    await page.waitForFunction(t => document.getElementById('move-counter').textContent === t, String(i), { timeout: 10000 });
  }
  await page.evaluate(() => window.__RUBIKS__.waitUntilIdle(10000));
}

async function newPage(browser, w, h) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', e => { console.error('PAGEERROR:', e.message); process.exit(1); });
  await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
  await page.waitForFunction(() => window.__RUBIKS__ && window.__RUBIKS__.ready === true, { timeout: 120000 });
  await page.waitForTimeout(300); // let the double-rAF startup decision settle
  return page;
}

// Part A: layout classification scenarios (owner's expected classifications).
const CLASSIFY = [
  { w: 728,  h: 316,  hide: true,  moves: 0,  expect: 'short', desc: 'SE landscape, banner hidden' },
  { w: 832,  h: 330,  hide: true,  moves: 0,  expect: 'short', desc: 'Pro Max landscape, banner hidden' },
  { w: 1133, h: 654,  hide: false, moves: 0,  expect: 'tall',  desc: 'iPad Mini landscape' },
  { w: 390,  h: 699,  hide: false, moves: 0,  expect: 'short', desc: 'SE portrait, banner visible, empty log' },
  { w: 440,  h: 795,  hide: false, moves: 0,  expect: 'tall',  desc: 'Pro Max portrait' },
  { w: 1366, h: 934,  hide: false, moves: 0,  expect: 'tall',  desc: 'iPad Pro landscape' },
  { w: 744,  h: 1043, hide: false, moves: 0,  expect: 'tall',  desc: 'iPad Mini portrait' },
  { w: 1024, h: 1276, hide: false, moves: 0,  expect: 'tall',  desc: 'iPad Pro portrait (height cap)' },
  { w: 440,  h: 795,  hide: false, moves: 36, expect: 'tall',  desc: 'Pro Max portrait + 36 moves' },
  { w: 390,  h: 699,  hide: false, moves: 36, expect: 'short', desc: 'SE portrait + 36 moves' },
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

  const aria = page => page.evaluate(() => [
    document.getElementById('face-drawer-tab').getAttribute('aria-expanded'),
    document.getElementById('control-drawer-tab').getAttribute('aria-expanded'),
  ]);

  // ---------------- A) Layout classification ----------------
  for (const s of CLASSIFY) {
    const page = await newPage(browser, s.w, s.h);
    const tag = `[A ${s.desc} (${s.w}x${s.h})] `;
    if (s.hide) {
      // H < 636: the banner is armed at boot; one key press hides it
      // (one-shot capture listener, ~.3s slide + settle pass).
      await page.keyboard.press('x');
      await page.waitForTimeout(700);
    }
    if (s.moves > 0) await pressMoves(page, s.moves);
    await page.waitForTimeout(300); // let the trailing layout pass settle
    const m = await measure(page);
    const spec = s.expect === 'short' ? 'space < unitH' : 'space >= unitH';
    check(tag + `layout is ${s.expect} (${spec})`, m.drawerLayout === s.expect,
      `live layout=${m.drawerLayout} (expect ${s.expect}) stageH=${m.stageH.toFixed(0)} bannerBottom=${m.bannerBottom.toFixed(0)} docked=${m.docked} logTop=${m.logTop.toFixed(1)} counter=${m.counter}`);
    if (s.expect === 'short') {
      check(tag + 'only ONE panel visible (the other .panel-hidden + inert)',
        m.panelHidden[0] !== m.panelHidden[1] &&
        m.panelInert[0] === m.panelHidden[0] && m.panelInert[1] === m.panelHidden[1],
        `panelHidden=[${m.panelHidden}] panelInert=[${m.panelInert}]`);
    } else {
      check(tag + 'both panels visible (no .panel-hidden)',
        !m.panelHidden[0] && !m.panelHidden[1],
        `panelHidden=[${m.panelHidden}]`);
    }
    if (s.hide) {
      check(tag + 'banner hidden (effTop = 16)', m.bannerHidden && near(m.bannerBottom, 0, 1),
        `hidden=${m.bannerHidden} bannerBottom=${m.bannerBottom.toFixed(1)}`);
    }
    await page.close();
  }

  // ---------------- B) Short-mode open/close/swap (728x316) ---------------
  {
    const page = await newPage(browser, 728, 316);
    const tag = '[B 728x316 short] ';
    await page.keyboard.press('x'); // hide the banner (one-shot, first event)
    await page.waitForTimeout(700);

    let m = await measure(page);
    check(tag + 'layout short at boot', m.drawerLayout === 'short', `layout=${m.drawerLayout}`);
    check(tag + 'unit starts closed (both tabs aria-expanded=false)',
      m.drawerState === 'closed' && m.drawerOpen === false,
      `state=${m.drawerState} open=${m.drawerOpen}`);
    check(tag + 'both tabs still present while closed (tall AND short, all states)',
      m.faceTab.h > 0 && m.controlTab.h > 0,
      `faceTab.h=${m.faceTab.h.toFixed(0)} controlTab.h=${m.controlTab.h.toFixed(0)}`);
    check(tag + 'face card fully off the stage left edge',
      m.faceCard.right <= 1, `faceCard.right=${m.faceCard.right.toFixed(1)}`);
    check(tag + 'control card fully off the stage left edge',
      m.controlCard.right <= 1, `controlCard.right=${m.controlCard.right.toFixed(1)}`);

    // 't' opens the face panel.
    await page.keyboard.press('t');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + "'t' opens the face panel (state 'face', aria-expanded=true)",
      m.drawerState === 'face' && m.faceTab.h > 0, `state=${m.drawerState}`);
    check(tag + 'face panel on stage after \'t\'', m.faceCard.right > 100, `right=${m.faceCard.right.toFixed(1)}`);
    check(tag + 'control panel hidden after \'t\' (.panel-hidden + inert)',
      m.panelHidden[1] === true && m.panelInert[1] === true && m.panelHidden[0] === false,
      `panelHidden=[${m.panelHidden}] panelInert=[${m.panelInert}]`);
    check(tag + 'per-panel aria: face=true control=false',
      (await aria(page)).join(',') === 'true,false', `aria=${(await aria(page)).join(',')}`);
    check(tag + 'active-tab highlight on the face tab (short mode only)',
      m.tabActive[0] === true && m.tabActive[1] === false,
      `tabActive=[${m.tabActive}]`);
    // Left canvas band follows the open panel's right edge.
    const bands = await page.evaluate(() => window.__RUBIKS__.canvasBands());
    const bandsInfo = bands.left.toFixed(1);
    check(tag + 'canvas left band follows the open face panel (edge + 16)',
      near(bands.left, m.faceCard.right + 16, 1), `bands.left=${bandsInfo} faceCard.right+16=${(m.faceCard.right + 16).toFixed(1)}`);

    // 'c' swaps: the face panel closes, the control panel opens (crossfade).
    await page.keyboard.press('c');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + "'c' swaps to the control panel (state 'control', face hides)",
      m.drawerState === 'control' && m.panelHidden[0] === true && m.panelInert[0] === true,
      `state=${m.drawerState} panelHidden=[${m.panelHidden}]`);
    check(tag + 'control panel on stage after the swap', m.controlCard.right > 100,
      `right=${m.controlCard.right.toFixed(1)}`);
    check(tag + 'per-panel aria: face=false control=true',
      (await aria(page)).join(',') === 'false,true', `aria=${(await aria(page)).join(',')}`);
    check(tag + 'active-tab highlight moved to the control tab',
      m.tabActive[0] === false && m.tabActive[1] === true,
      `tabActive=[${m.tabActive}]`);
    const bandsC = await page.evaluate(() => window.__RUBIKS__.canvasBands());
    check(tag + 'canvas left band still at the panel edge + 16 after the swap',
      near(bandsC.left, m.controlCard.right + 16, 1),
      `bands.left=${bandsC.left.toFixed(1)} controlCard.right+16=${(m.controlCard.right + 16).toFixed(1)}`);

    // 'c' again closes the unit.
    await page.keyboard.press('c');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + "second 'c' closes the unit (the open panel's own key)",
      m.drawerState === 'closed' && m.controlCard.right <= 1,
      `state=${m.drawerState} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    check(tag + 'both tabs aria-expanded=false after close',
      (await aria(page)).join(',') === 'false,false', `aria=${(await aria(page)).join(',')}`);
    check(tag + 'no active-tab highlight after close',
      m.tabActive[0] === false && m.tabActive[1] === false,
      `tabActive=[${m.tabActive}]`);

    // Same via tab clicks (iPad: tap, no keyboard).
    await page.click('#control-drawer-tab');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'control tab click opens the control panel',
      m.drawerState === 'control' && m.controlCard.right > 100,
      `state=${m.drawerState} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    await page.click('#face-drawer-tab');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'face tab click swaps to the face panel (control hides)',
      m.drawerState === 'face' && m.panelHidden[1] === true,
      `state=${m.drawerState} panelHidden=[${m.panelHidden}]`);
    await page.click('#face-drawer-tab');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'face tab click again closes the unit',
      m.drawerState === 'closed' && m.faceCard.right <= 1,
      `state=${m.drawerState} faceCard.right=${m.faceCard.right.toFixed(1)}`);

    // aria-controls stays per card.
    const ctrl = await page.evaluate(() => [
      document.getElementById('face-drawer-tab').getAttribute('aria-controls'),
      document.getElementById('control-drawer-tab').getAttribute('aria-controls'),
    ]);
    check(tag + 'aria-controls unchanged (each tab → its own panel)',
      ctrl.join(',') === 'face-drawer-card,control-drawer-card', `aria-controls=${ctrl.join(',')}`);
    await page.close();
  }

  // ---------------- B2) Tall-mode open via the control tab / 'c' -----------
  // Tall was previously only exercised via the face tab / 't': verify the
  // CONTROL tab click AND the 'c' key each open BOTH panels as one unit,
  // with both tabs aria-expanded=true and riding the unit to the open x
  // (cards' right edge + 6 = 194).
  {
    const page = await newPage(browser, 440, 795);
    const tag = '[B2 440x795 tall control-open] ';
    let m = await measure(page);
    check(tag + 'layout tall, unit closed at boot (440 <= 750)',
      m.drawerLayout === 'tall' && m.drawerState === 'closed',
      `layout=${m.drawerLayout} state=${m.drawerState}`);
    // 'c' opens the WHOLE unit in tall (either key toggles both panels).
    await page.keyboard.press('c');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + "'c' opens the unit in tall (state 'open', BOTH panels on stage)",
      m.drawerState === 'open' && m.faceCard.right > 100 && m.controlCard.right > 100,
      `state=${m.drawerState} faceCard.right=${m.faceCard.right.toFixed(1)} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    check(tag + 'tall open: BOTH tabs aria-expanded=true',
      (await aria(page)).join(',') === 'true,true', `aria=${(await aria(page)).join(',')}`);
    check(tag + "tall open: both tabs at the cards' right edge + 6 (x 194)",
      near(m.faceTab.left, m.faceCard.right + 6, 1) && near(m.faceTab.left, 194, 1)
        && near(m.controlTab.left, 194, 1) && near(m.faceTab.left, m.controlTab.left, 0.5),
      `faceTab.left=${m.faceTab.left.toFixed(1)} controlTab.left=${m.controlTab.left.toFixed(1)} faceCard.right+6=${(m.faceCard.right + 6).toFixed(1)}`);
    await page.keyboard.press('c');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + "second 'c' closes the unit (both cards off-stage)",
      m.drawerState === 'closed' && m.faceCard.right <= 1 && m.controlCard.right <= 1,
      `state=${m.drawerState} faceCard.right=${m.faceCard.right.toFixed(1)} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    // Same via the control tab (tap, no keyboard).
    await page.click('#control-drawer-tab');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'control tab click opens the unit in tall (BOTH panels on stage)',
      m.drawerState === 'open' && m.faceCard.right > 100 && m.controlCard.right > 100,
      `state=${m.drawerState} faceCard.right=${m.faceCard.right.toFixed(1)} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    check(tag + 'control tab click: both tabs aria-expanded=true',
      (await aria(page)).join(',') === 'true,true', `aria=${(await aria(page)).join(',')}`);
    await page.close();
  }

  // ---------------- C) Short-mode panel centering --------------------------
  {
    const page = await newPage(browser, 728, 316);
    const tag = '[C 728x316 centered panel] ';
    await page.keyboard.press('x');
    await page.waitForTimeout(700);
    let m = await measure(page);
    const spanClosed = m.controlTab.bottom - m.faceTab.top; // the short container span
    await page.keyboard.press('t');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'log right-docked (stageH <= 660)', m.docked, `docked=${m.docked} stageH=${m.stageH.toFixed(0)}`);
    check(tag + 'face panel vertically centered in the container span',
      near(m.faceCard.top - m.unitTop, (spanClosed - m.faceCard.h) / 2, 1),
      `faceTop−unitTop=${(m.faceCard.top - m.unitTop).toFixed(1)} (span−faceH)/2=${((spanClosed - m.faceCard.h) / 2).toFixed(1)}`);
    check(tag + 'face panel top within 1px of the spec\'s 15 (span 284)',
      near(m.faceCard.top, 15, 1), `top=${m.faceCard.top.toFixed(1)}`);
    await page.keyboard.press('c');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'control panel vertically centered in the same span after the swap',
      near(m.controlCard.top - m.unitTop, (spanClosed - m.controlCard.h) / 2, 1),
      `controlTop−unitTop=${(m.controlCard.top - m.unitTop).toFixed(1)} (span−controlH)/2=${((spanClosed - m.controlCard.h) / 2).toFixed(1)}`);
    await page.close();

    const page2 = await newPage(browser, 390, 699);
    const tag2 = '[C 390x699 centered panel] ';
    await page2.keyboard.press('c'); // opens the control panel (banner stays, H >= 636)
    await page2.waitForTimeout(450);
    const m2 = await measure(page2);
    check(tag2 + 'log bottom-docked (stageH > 660, empty log)',
      !m2.docked && m2.logTop > 100, `docked=${m2.docked} logTop=${m2.logTop.toFixed(1)}`);
    check(tag2 + 'layout short with the bottom-docked log (space < unitH)',
      m2.drawerLayout === 'short' && m2.drawerState === 'control',
      `layout=${m2.drawerLayout} state=${m2.drawerState}`);
    check(tag2 + 'control panel vertically centered between banner+16 and log top−16',
      near(m2.controlCard.top - m2.unitTop, (m2.controlTab.bottom - m2.faceTab.top - m2.controlCard.h) / 2, 1),
      `controlTop−unitTop=${(m2.controlCard.top - m2.unitTop).toFixed(1)} span=${(m2.controlTab.bottom - m2.faceTab.top).toFixed(1)}`);
    check(tag2 + 'panel clear of the bottom-docked log card',
      m2.controlCard.bottom <= m2.logTop - 8,
      `panelBottom=${m2.controlCard.bottom.toFixed(1)} logTop=${m2.logTop.toFixed(1)}`);
    await page2.close();
  }

  // ---------------- D) Tabs: always present, shared x, (containerH−4)/2 ----
  {
    const tabStyles = page => page.evaluate(() => [
      getComputedStyle(document.getElementById('face-drawer-tab')).writingMode,
      getComputedStyle(document.getElementById('control-drawer-tab')).writingMode,
    ]);

    // 728x316 banner hidden: span = 316 − 16 − 16 = 284 → each tab 140.
    const page = await newPage(browser, 728, 316);
    const tag = '[D 728x316 tabs] ';
    await page.keyboard.press('x');
    await page.waitForTimeout(700);
    let m = await measure(page);
    check(tag + 'closed: both tabs peek at the stage left edge, aligned at x = 6',
      near(m.faceTab.left, 6, 1) && near(m.controlTab.left, 6, 1),
      `faceTab.left=${m.faceTab.left.toFixed(1)} controlTab.left=${m.controlTab.left.toFixed(1)}`);
    check(tag + 'vertical writing-mode on both tabs',
      (await tabStyles(page)).every(wm => wm === 'vertical-rl'),
      `writingMode=${(await tabStyles(page)).join(',')}`);
    check(tag + 'each tab height = (containerH − 4)/2 = 140',
      near(m.faceTab.h, 140) && near(m.controlTab.h, 140),
      `faceTab.h=${m.faceTab.h.toFixed(1)} controlTab.h=${m.controlTab.h.toFixed(1)}`);
    check(tag + '4px gap between the tabs (no overlap)',
      near(m.controlTab.top, m.faceTab.bottom + 4) && m.controlTab.top > m.faceTab.bottom,
      `controlTab.top=${m.controlTab.top} faceTab.bottom+4=${(m.faceTab.bottom + 4).toFixed(1)}`);
    check(tag + 'both tabs fully within the stage',
      m.faceTab.top >= -1 && m.controlTab.bottom <= m.stageH + 1,
      `faceTab.top=${m.faceTab.top} controlTab.bottom=${m.controlTab.bottom} stageH=${m.stageH.toFixed(0)}`);

    // Open the face panel: BOTH tabs ride the unit's single slide — they
    // move together to the cards' right edge + 6 (x 194).
    await page.keyboard.press('t');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'open face: both tabs share one column at the cards\' right edge + 6 (x 194)',
      m.drawerState === 'face' && near(m.faceTab.left, m.faceCard.right + 6, 1) && near(m.controlTab.left, 194, 1)
        && near(m.faceTab.left, m.controlTab.left, 0.5),
      `faceTab.left=${m.faceTab.left.toFixed(1)} controlTab.left=${m.controlTab.left.toFixed(1)} faceCard.right+6=${(m.faceCard.right + 6).toFixed(1)}`);
    check(tag + 'open face: 4px gap between the tabs (no overlap)',
      near(m.controlTab.top, m.faceTab.bottom + 4) && m.controlTab.top > m.faceTab.bottom,
      `controlTab.top=${m.controlTab.top} faceTab.bottom+4=${(m.faceTab.bottom + 4).toFixed(1)}`);
    await page.close();

    // 832x330 banner hidden: span = 330 − 16 − 16 = 298 → each tab 147.
    const page2 = await newPage(browser, 832, 330);
    const tag2 = '[D 832x330 tabs] ';
    await page2.keyboard.press('x');
    await page2.waitForTimeout(700);
    let m2 = await measure(page2);
    check(tag2 + 'closed: both tabs peek at the stage left edge, aligned at x = 6',
      near(m2.faceTab.left, 6, 1) && near(m2.controlTab.left, 6, 1),
      `faceTab.left=${m2.faceTab.left.toFixed(1)} controlTab.left=${m2.controlTab.left.toFixed(1)}`);
    check(tag2 + 'each tab height = (span − 4)/2 = 147',
      near(m2.faceTab.h, 147) && near(m2.controlTab.h, 147),
      `faceTab.h=${m2.faceTab.h.toFixed(1)} controlTab.h=${m2.controlTab.h.toFixed(1)}`);
    check(tag2 + '4px gap between the tabs (no overlap)',
      near(m2.controlTab.top, m2.faceTab.bottom + 4) && m2.controlTab.top > m2.faceTab.bottom,
      `controlTab.top=${m2.controlTab.top} faceTab.bottom+4=${(m2.faceTab.bottom + 4).toFixed(1)}`);
    await page2.keyboard.press('t');
    await page2.waitForTimeout(450);
    m2 = await measure(page2);
    check(tag2 + 'open face: both tabs share one column at x 194 (riding the slide)',
      m2.drawerState === 'face' && near(m2.faceTab.left, 194, 1) && near(m2.controlTab.left, 194, 1),
      `faceTab.left=${m2.faceTab.left.toFixed(1)} controlTab.left=${m2.controlTab.left.toFixed(1)}`);
    await page2.close();

    // Tall: 1133x654 — tab height (554 − 4)/2 = 275, unit slides as one.
    const page3 = await newPage(browser, 1133, 654);
    const tag3 = '[D 1133x654 tall tabs] ';
    // Wide stage (W > 750): the unit boots OPEN. The banner is not armed
    // (H >= 636), so 't' is the tall toggle: it closes the unit.
    await page3.keyboard.press('t');
    await page3.waitForTimeout(700);
    const m3 = await measure(page3);
    check(tag3 + 'tall layout, unit closed after the press',
      m3.drawerLayout === 'tall' && m3.drawerState === 'closed',
      `layout=${m3.drawerLayout} state=${m3.drawerState}`);
    check(tag3 + 'tall: each tab height = (unitH − 4)/2 = 275',
      near(m3.faceTab.h, 275) && near(m3.controlTab.h, 275),
      `faceTab.h=${m3.faceTab.h.toFixed(1)} controlTab.h=${m3.controlTab.h.toFixed(1)}`);
    check(tag3 + 'tall: closed — both tabs peek at x 6; open — both at x 194 (one slide)',
      near(m3.faceTab.left, 6, 1) && near(m3.controlTab.left, 6, 1),
      `faceTab.left=${m3.faceTab.left.toFixed(1)} controlTab.left=${m3.controlTab.left.toFixed(1)}`);
    // Re-open: assert the OPEN x (not just the closed peek) — both tabs ride
    // the unit to the cards' right edge + 6 (194), the same open x as short.
    await page3.keyboard.press('t');
    await page3.waitForTimeout(700);
    const m3o = await measure(page3);
    check(tag3 + "tall open: both tabs at the cards' right edge + 6 (x 194)",
      m3o.drawerState === 'open' && near(m3o.faceTab.left, m3o.faceCard.right + 6, 1)
        && near(m3o.faceTab.left, 194, 1) && near(m3o.controlTab.left, 194, 1)
        && near(m3o.faceTab.left, m3o.controlTab.left, 0.5),
      `faceTab.left=${m3o.faceTab.left.toFixed(1)} controlTab.left=${m3o.controlTab.left.toFixed(1)} faceCard.right+6=${(m3o.faceCard.right + 6).toFixed(1)}`);
    await page3.close();
  }

  // ---------------- E) Layout transitions (open state preserved) -----------
  {
    // tall → short while the unit is open: resize 795 → 316 collapses to
    // the single 'face' panel.
    const page = await newPage(browser, 440, 795);
    const tag = '[E tall→short] ';
    let m = await measure(page);
    check(tag + 'starts tall at 795', m.drawerLayout === 'tall', `layout=${m.drawerLayout}`);
    check(tag + 'unit starts closed at 795 (stage width 440 <= 750)',
      m.drawerState === 'closed', `state=${m.drawerState}`);
    await page.click('#face-drawer-tab');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'unit opened (tall: both tabs agree)', m.drawerState === 'open', `state=${m.drawerState}`);
    check(tag + 'tall open: both panels on stage',
      m.faceCard.right > 100 && m.controlCard.right > 100,
      `faceCard.right=${m.faceCard.right.toFixed(1)} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    await page.setViewportSize({ width: 728, height: 316 });
    await page.waitForTimeout(600); // the layout flip lands in the same pass
    m = await measure(page);
    check(tag + 'layout flipped to short at 316', m.drawerLayout === 'short', `layout=${m.drawerLayout}`);
    check(tag + 'the open state PRESERVED: collapsed to the single \'face\' panel',
      m.drawerState === 'face' && m.faceCard.right > 100,
      `state=${m.drawerState} faceCard.right=${m.faceCard.right.toFixed(1)}`);
    check(tag + 'control panel hidden after the collapse',
      m.panelHidden[1] === true && m.panelInert[1] === true,
      `panelHidden=[${m.panelHidden}]`);
    check(tag + 'face aria-expanded=true, control=false after the collapse',
      (await aria(page)).join(',') === 'true,false', `aria=${(await aria(page)).join(',')}`);
    await page.close();

    // short → tall while a panel is open: resize 316 → 900 opens the unit
    // (both panels).
    const page2 = await newPage(browser, 728, 316);
    const tag2 = '[E short→tall] ';
    await page2.keyboard.press('c'); // opens the control panel (also hides the banner)
    await page2.waitForTimeout(450);
    let m2 = await measure(page2);
    check(tag2 + 'short at 316 with the control panel open',
      m2.drawerLayout === 'short' && m2.drawerState === 'control',
      `layout=${m2.drawerLayout} state=${m2.drawerState}`);
    await page2.setViewportSize({ width: 1440, height: 900 });
    await page2.waitForTimeout(600); // the unit slides in (.3s) and settles
    m2 = await measure(page2);
    check(tag2 + 'layout flipped to tall at 900', m2.drawerLayout === 'tall', `layout=${m2.drawerLayout}`);
    check(tag2 + 'the open state PRESERVED: expanded to \'open\' (both panels)',
      m2.drawerState === 'open',
      `state=${m2.drawerState}`);
    check(tag2 + 'both panels on stage after the expansion',
      m2.faceCard.right > 100 && m2.controlCard.right > 100,
      `faceCard.right=${m2.faceCard.right.toFixed(1)} controlCard.right=${m2.controlCard.right.toFixed(1)}`);
    check(tag2 + 'both tabs aria-expanded=true after the expansion',
      (await aria(page2)).join(',') === 'true,true', `aria=${(await aria(page2)).join(',')}`);
    check(tag2 + 'no .panel-hidden after the expansion',
      !m2.panelHidden[0] && !m2.panelHidden[1], `panelHidden=[${m2.panelHidden}]`);
    await page2.close();
  }

  // E-2) Closed-stays-closed round trip (reviewer BLOCK W1, unified state):
  // short 728x316 closed, resize to tall 1440x900 (stays closed), open the
  // unit, close it via the tab, resize back to short — still closed, no
  // stale open state, both cards off-stage, tabs clean.
  {
    const page = await newPage(browser, 728, 316);
    const tag = '[E2 round trip] ';
    await page.keyboard.press('t'); // opens the face panel (also hides the banner, first key)
    await page.waitForTimeout(450);
    let m = await measure(page);
    check(tag + 'starts short with the face panel open',
      m.drawerLayout === 'short' && m.drawerState === 'face',
      `layout=${m.drawerLayout} state=${m.drawerState}`);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(600); // short→tall: the unit opens (both panels)
    m = await measure(page);
    check(tag + 'unit open (tall) at 900',
      m.drawerLayout === 'tall' && m.drawerState === 'open',
      `layout=${m.drawerLayout} state=${m.drawerState}`);
    await page.click('#face-drawer-tab'); // tall: either tab closes the unit
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'unit closed via the tab (tall)', m.drawerState === 'closed', `state=${m.drawerState}`);
    await page.setViewportSize({ width: 728, height: 316 });
    await page.waitForTimeout(600); // tall→short: closed stays closed
    m = await measure(page);
    check(tag + 'layout back to short at 316', m.drawerLayout === 'short', `layout=${m.drawerLayout}`);
    check(tag + 'still closed after the round trip (no stale open panel)',
      m.drawerState === 'closed', `state=${m.drawerState}`);
    check(tag + 'BOTH cards off-stage after the round trip',
      m.faceCard.right <= 1 && m.controlCard.right <= 1,
      `faceCard.right=${m.faceCard.right.toFixed(1)} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    check(tag + 'both tabs aria-expanded=false after the round trip',
      (await aria(page)).join(',') === 'false,false', `aria=${(await aria(page)).join(',')}`);
    await page.close();
  }

  // E-3) Move-add layout flip with the bottom-docked log (reviewer BLOCK W3):
  // 440x750 boots tall (empty log — the card is short, the space fits the
  // 554px unit); 36 moves grow the log and shrink the drawer space —
  // renderMoves must run the layout pass UNCONDITIONALLY (not only when the
  // log is right-docked) so computeDrawerLayout re-evaluates and flips to
  // short in the same pass, with the visible panel re-placed clear of the
  // log card (no card rect overlaps the log card rect).
  {
    const page = await newPage(browser, 440, 750);
    const tag = '[E3 move-add flip 440x750] ';
    let m = await measure(page);
    check(tag + 'boots tall with the banner visible (empty log)',
      m.drawerLayout === 'tall' && !m.bannerHidden,
      `layout=${m.drawerLayout} bannerHidden=${m.bannerHidden} logTop=${m.logTop.toFixed(1)}`);
    await pressMoves(page, 36);
    await page.waitForTimeout(300);
    m = await measure(page);
    check(tag + 'log bottom-docked (stageH > 660)', !m.docked && m.logTop > 100,
      `docked=${m.docked} logTop=${m.logTop.toFixed(1)}`);
    check(tag + 'layout flipped to short after the moves (closed stays closed)',
      m.drawerLayout === 'short' && m.drawerState === 'closed',
      `layout=${m.drawerLayout} state=${m.drawerState} logTop=${m.logTop.toFixed(1)}`);
    const overlap = await page.evaluate(() => {
      const ir = document.querySelector('#move-log').closest('section').getBoundingClientRect();
      return ['face-drawer-card', 'control-drawer-card'].map(id => {
        const r = document.getElementById(id).getBoundingClientRect();
        return !(r.right <= ir.left + 0.5 || r.left >= ir.right - 0.5
          || r.bottom <= ir.top + 0.5 || r.top >= ir.bottom - 0.5);
      });
    });
    check(tag + 'no card rect overlaps the log card rect', overlap.every(o => !o),
      `overlap=[face=${overlap[0]}, control=${overlap[1]}]`);
    await page.close();
  }

  // E-4) Reduced-motion parity (reviewer note N5): open a panel with
  // reducedMotion:'reduce' — note the app SLIDES even under reduced motion
  // (the reduced-motion media query only disables the banner's CSS
  // transition; the drawer's .3s slide is pre-existing behavior in BOTH
  // layouts), but the FINAL settled position must be exact regardless of
  // slide vs snap: the open panel lands at its unshifted layout rest edge
  // (the wrapper's left-2 = 8px, transform none) and the canvas band at
  // the edge + 16.
  {
    const page = await newPage(browser, 728, 316);
    const tag = '[E4 reduced-motion endpoint] ';
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('t'); // opens the face panel (also hides the banner)
    await page.waitForTimeout(450);
    const m = await measure(page);
    check(tag + 'face panel open under reduced motion', m.drawerState === 'face',
      `state=${m.drawerState}`);
    check(tag + 'settled position exact (unshifted rest edge, left ≈ 8)',
      near(m.faceCard.left, 8, 0.5) && m.faceCard.right > 100,
      `left=${m.faceCard.left.toFixed(2)} right=${m.faceCard.right.toFixed(1)}`);
    const bands = await page.evaluate(() => window.__RUBIKS__.canvasBands());
    check(tag + 'canvas left band exact at the endpoint (edge + 16)',
      near(bands.left, m.faceCard.right + 16, 1),
      `bands.left=${bands.left.toFixed(1)} faceCard.right+16=${(m.faceCard.right + 16).toFixed(1)}`);
    await page.close();
  }

  // ---------------- F) Rapid key mashing / mid-slide re-toggle -------------
  // t-c-t-c back to back (~25ms apart — each press lands mid-slide or
  // mid-crossfade: the slide is .3s, the swap crossfade .2s). From closed
  // the alternating rule says: t -> 'face', c -> 'control' (swap),
  // t -> 'face' (swap), c -> 'control' (swap). After settling, everything
  // (state, aria, hidden/inert, active tab, card rest positions, canvas
  // band) must be exactly consistent with that final state.
  {
    const page = await newPage(browser, 728, 316);
    const tag = '[F rapid t-c-t-c 728x316] ';
    await page.keyboard.press('x'); // hide the banner (one-shot, first event)
    await page.waitForTimeout(700);
    for (const k of ['t', 'c', 't', 'c']) {
      await page.keyboard.press(k);
      await page.waitForTimeout(25);
    }
    await page.waitForTimeout(1000); // slide + crossfade long settled
    const m = await measure(page);
    check(tag + "settled state matches the alternating rule ('control')",
      m.drawerLayout === 'short' && m.drawerState === 'control',
      `layout=${m.drawerLayout} state=${m.drawerState}`);
    check(tag + 'aria consistent (face=false, control=true)',
      (await aria(page)).join(',') === 'false,true', `aria=${(await aria(page)).join(',')}`);
    check(tag + 'control panel visible, face panel hidden + inert',
      m.panelHidden[0] === true && m.panelInert[0] === true
        && m.panelHidden[1] === false && m.panelInert[1] === false,
      `panelHidden=[${m.panelHidden}] panelInert=[${m.panelInert}]`);
    check(tag + 'active-tab highlight on the control tab only',
      m.tabActive[0] === false && m.tabActive[1] === true,
      `tabActive=[${m.tabActive}]`);
    check(tag + 'control card at its rest position (left 8, right 188)',
      near(m.controlCard.left, 8, 0.5) && near(m.controlCard.right, 188, 0.5),
      `left=${m.controlCard.left.toFixed(2)} right=${m.controlCard.right.toFixed(1)}`);
    check(tag + 'face card at its rest position too (both ride one unit)',
      near(m.faceCard.left, 8, 0.5) && near(m.faceCard.right, 188, 0.5),
      `left=${m.faceCard.left.toFixed(2)} right=${m.faceCard.right.toFixed(1)}`);
    const bands = await page.evaluate(() => window.__RUBIKS__.canvasBands());
    check(tag + 'band settled at the open card edge + 16 (204)',
      near(bands.left, 204, 1), `bands.left=${bands.left.toFixed(1)}`);
    // Band stable over the following frames (no lingering drift after the
    // mid-slide re-toggles).
    const drift = await page.evaluate(() => new Promise(res => {
      const w = document.getElementById('canvas-wrap');
      const vals = [];
      let n = 0;
      const t = () => { vals.push(w.getBoundingClientRect().left); if (++n < 10) requestAnimationFrame(t); else res(vals); };
      requestAnimationFrame(t);
    }));
    check(tag + 'band stable over the next frames (no drift)',
      Math.max(...drift) - Math.min(...drift) < 0.5,
      `range=${(Math.max(...drift) - Math.min(...drift)).toFixed(2)}`);
    await page.close();
  }

  // ---------------- G) Bottom-dock short centering just above 660 ---------
  // 440x661: stageH 661 > 660 so the log BOTTOM-docks (the 390x699 case in
  // C covers short centering with the bottom dock at a different height;
  // this pins the behavior JUST above the boundary): short layout, the
  // container top-pinned at the top band (banner + 16), the single panel
  // centered inside the container, clear of the log card.
  {
    const page = await newPage(browser, 440, 661);
    const tag = '[G 440x661 bottom-dock short] ';
    await page.keyboard.press('c'); // opens the control panel (banner stays: 661 >= 636)
    await page.waitForTimeout(450);
    const m = await measure(page);
    check(tag + 'log bottom-docked (661 > 660)', !m.docked && m.logTop > 100,
      `docked=${m.docked} logTop=${m.logTop.toFixed(1)}`);
    check(tag + 'layout short with the bottom-docked log (space < unitH)',
      m.drawerLayout === 'short' && m.drawerState === 'control',
      `layout=${m.drawerLayout} state=${m.drawerState} bannerBottom=${m.bannerBottom.toFixed(0)}`);
    check(tag + 'container top-pinned at the top band (banner + 16)',
      near(m.unitTop, m.bannerBottom + 16, 1),
      `unitTop=${m.unitTop.toFixed(1)} bannerBottom+16=${(m.bannerBottom + 16).toFixed(1)}`);
    const span = m.controlTab.bottom - m.faceTab.top; // the container span
    check(tag + 'control panel centered in the top-pinned container',
      near(m.controlCard.top - m.unitTop, (span - m.controlCard.h) / 2, 1),
      `controlTop−unitTop=${(m.controlCard.top - m.unitTop).toFixed(1)} (span−controlH)/2=${((span - m.controlCard.h) / 2).toFixed(1)}`);
    check(tag + 'panel clear of the bottom-docked log card',
      m.controlCard.bottom <= m.logTop - 8,
      `panelBottom=${m.controlCard.bottom.toFixed(1)} logTop=${m.logTop.toFixed(1)}`);
    await page.close();
  }

  await browser.close();
  console.log(results.join('\n'));
  const ok = results.every(r => r.startsWith('PASS'));
  console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
  if (!ok) process.exitCode = 1;
})().catch(e => { console.error('FATAL:', e); process.exit(1); });
