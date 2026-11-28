/**
 * tests/drawer-mode-test.js — coupled vs INDEPENDENT drawer mode (the live
 * space check).
 *
 *   Mode rule (pure function computeDrawerMode in index.html, re-evaluated
 *   in every layout pass — boot, resize, banner hide/show settle, log
 *   height change):
 *     effTop    = live bannerBottom (clamped >= 0) + 16
 *     logTop    = bottom-docked log card top (Infinity when right-docked,
 *                 i.e. stage height <= 660)
 *     effBottom = logTop − 16, or stageH − 16 when right-docked
 *     unitH     = live face card H + row gap + control card H (≈ 554)
 *     mode      = (effBottom − effTop) >= unitH ? 'coupled' : 'independent'
 *
 *   Coupled mode is today's behavior (one shift, both cards as one unit).
 *   Independent mode: the cards slide OFF THE STAGE'S LEFT EDGE
 *   INDIVIDUALLY and EXCLUSIVELY (at most one open: 'none'|'face'|'control'),
 *   the control card is bottom-anchored (stage bottom − 16, or the
 *   bottom-docked log top − 16), and the tabs form an ATTACHED VERTICAL
 *   GROUP: one shared column at the face card's right edge + the 6px
 *   column gap (same x for both), spanning the face card's top to the
 *   control card's bottom (the coupled unit's span), 4px gap between
 *   them, vertical text, equal heights = (span − 4)/2.
 *
 *   Scenarios:
 *   A) Mode classification at the key device sizes (the owner's expected
 *      classifications — banner states per boot, 0/36 moves where the log
 *      bottom-docks):
 *        316 (SE landscape, banner hidden)        → independent
 *        330 (Pro Max landscape, banner hidden)   → independent
 *        654 (iPad Mini landscape)                → coupled
 *        699 (SE portrait, banner visible, empty) → independent
 *        699 + 36 moves                           → independent
 *        795 (Pro Max portrait)                   → coupled
 *        795 + 36 moves                           → coupled (verified live)
 *        934 / 1043 / 1276                        → coupled
 *   B) Exclusive open/close in independent mode (316): 't' opens the face
 *      card only (control stays off-stage), 'c' switches, 'c' closes; the
 *      same via tab clicks; per-drawer aria-expanded + aria-controls; a
 *      closed card is fully off the stage's left edge.
 *   C) Control card bottom-anchoring: 316 (right-docked log) → stage bottom
 *      − 16; 699 (bottom-docked log, empty) → log top − 16.
 *   D) Tabs ride their cards (316 & 330 landscape): CLOSED — both tabs
 *      peek at the stage left edge, sharing x = 6 (closed card right 0 +
 *      6); OPEN face — the face tab hugs its card's right edge + 6 (x 194)
 *      while the control tab stays at x 6 (its card closed). Vertical
 *      writing-mode, the pair spans the face card's top to the control
 *      card's bottom with the 4px gap between them and equal heights
 *      (span−4)/2 — overlap-proof, both within the stage.
 *   E) Mode transitions: coupled→independent with the unit open (resize
 *      795→316) closes BOTH (clean state); independent→coupled with one
 *      card open (resize 316→900) opens the unit (both); stale-state round
 *      trip (W1) — the coupled→independent flip resets a stale
 *      independentOpen left by the open-card→coupled flip; move-add mode
 *      flip (W3) — 440x750 boots coupled (empty log), 36 moves flip it to
 *      independent with the cards clear of the bottom-docked log card;
 *      reduced-motion endpoint parity — under reducedMotion:'reduce' the
 *      app still SLIDES (pre-existing, both modes) but the settled position
 *      is exact (unshifted rest edge, band = edge + 16).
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

// Stage-relative geometry + the drawer mode state (via __RUBIKS__.drawerState).
function measure(page) {
  return page.evaluate(() => {
    const stage = document.getElementById('stage');
    const sr = stage.getBoundingClientRect();
    const q = id => document.getElementById(id);
    const rel = r => ({ left: r.left - sr.left, top: r.top - sr.top, right: r.right - sr.left, bottom: r.bottom - sr.top, w: r.width, h: r.height });
    const logWrap = Array.from(stage.children).find(el => el.contains(q('move-log')));
    const banner = stage.querySelector('header');
    return {
      stageH: sr.height,
      stageW: sr.width,
      bannerBottom: Math.max(0, banner.getBoundingClientRect().bottom - sr.top),
      bannerHidden: banner.classList.contains('banner-hidden'),
      docked: logWrap.classList.contains('log-right'),
      logTop: logWrap.getBoundingClientRect().top - sr.top,
      drawerMode: window.__RUBIKS__.drawerState().mode,
      drawerOpen: window.__RUBIKS__.drawerState().drawerOpen,
      independentOpen: window.__RUBIKS__.drawerState().independentOpen,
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

// Part A: mode classification scenarios (owner's expected classifications).
const CLASSIFY = [
  { w: 728,  h: 316,  hide: true,  moves: 0,  expect: 'independent', desc: 'SE landscape, banner hidden' },
  { w: 832,  h: 330,  hide: true,  moves: 0,  expect: 'independent', desc: 'Pro Max landscape, banner hidden' },
  { w: 1133, h: 654,  hide: false, moves: 0,  expect: 'coupled',     desc: 'iPad Mini landscape' },
  { w: 390,  h: 699,  hide: false, moves: 0,  expect: 'independent', desc: 'SE portrait, banner visible, empty log' },
  { w: 440,  h: 795,  hide: false, moves: 0,  expect: 'coupled',     desc: 'Pro Max portrait' },
  { w: 1366, h: 934,  hide: false, moves: 0,  expect: 'coupled',     desc: 'iPad Pro landscape' },
  { w: 744,  h: 1043, hide: false, moves: 0,  expect: 'coupled',     desc: 'iPad Mini portrait' },
  { w: 1024, h: 1276, hide: false, moves: 0,  expect: 'coupled',     desc: 'iPad Pro portrait (height cap)' },
  { w: 440,  h: 795,  hide: false, moves: 36, expect: 'coupled',     desc: 'Pro Max portrait + 36 moves' },
  { w: 390,  h: 699,  hide: false, moves: 36, expect: 'independent', desc: 'SE portrait + 36 moves' },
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

  // ---------------- A) Mode classification ----------------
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
    const spec = s.expect === 'independent' ? 'space < unitH' : 'space >= unitH';
    check(tag + `mode is ${s.expect} (${spec})`, m.drawerMode === s.expect,
      `live mode=${m.drawerMode} (expect ${s.expect}) stageH=${m.stageH.toFixed(0)} bannerBottom=${m.bannerBottom.toFixed(0)} docked=${m.docked} logTop=${m.logTop.toFixed(1)} counter=${m.counter}`);
    if (s.hide) {
      check(tag + 'banner hidden (effTop = 16)', m.bannerHidden && near(m.bannerBottom, 0, 1),
        `hidden=${m.bannerHidden} bannerBottom=${m.bannerBottom.toFixed(1)}`);
    }
    await page.close();
  }

  // ---------------- B) Exclusive open/close (728x316, banner hidden) -----
  {
    const page = await newPage(browser, 728, 316);
    const tag = '[B 728x316 independent] ';
    await page.keyboard.press('x'); // hide the banner (one-shot, first event)
    await page.waitForTimeout(700);

    let m = await measure(page);
    check(tag + 'mode independent at boot', m.drawerMode === 'independent', `mode=${m.drawerMode}`);
    check(tag + 'unit starts closed (both tabs aria-expanded=false)',
      m.independentOpen === 'none' && m.drawerOpen === false,
      `independentOpen=${m.independentOpen} drawerOpen=${m.drawerOpen}`);
    check(tag + 'face card fully off the stage left edge',
      m.faceCard.right <= 1, `faceCard.right=${m.faceCard.right.toFixed(1)}`);
    check(tag + 'control card fully off the stage left edge',
      m.controlCard.right <= 1, `controlCard.right=${m.controlCard.right.toFixed(1)}`);

    // 't' opens the face card ONLY.
    await page.keyboard.press('t');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + "'t' opens the face drawer (aria-expanded=true)",
      m.independentOpen === 'face' && m.faceTab.h > 0, `independentOpen=${m.independentOpen}`);
    check(tag + "face card on stage after 't'", m.faceCard.right > 100, `right=${m.faceCard.right.toFixed(1)}`);
    check(tag + "control drawer stays closed after 't' (exclusive)",
      m.independentOpen !== 'control' && m.controlCard.right <= 1,
      `independentOpen=${m.independentOpen} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    check(tag + 'per-drawer aria: face=true control=false',
      (await aria(page)).join(',') === 'true,false', `aria=${(await aria(page)).join(',')}`);
    // Left canvas band follows the open face card's right edge.
    const bands = await page.evaluate(() => window.__RUBIKS__.canvasBands());
    const bandsInfo = bands.left.toFixed(1);
    check(tag + 'canvas left band follows the open face card (edge + 16)',
      near(bands.left, m.faceCard.right + 16, 1), `bands.left=${bandsInfo} faceCard.right+16=${(m.faceCard.right + 16).toFixed(1)}`);

    // 'c' switches: closes the face card, opens the control card.
    await page.keyboard.press('c');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + "'c' switches to the control drawer (face closes, exclusive)",
      m.independentOpen === 'control' && m.faceCard.right <= 1,
      `independentOpen=${m.independentOpen} faceCard.right=${m.faceCard.right.toFixed(1)}`);
    check(tag + 'control card on stage after switch', m.controlCard.right > 100,
      `right=${m.controlCard.right.toFixed(1)}`);
    check(tag + 'per-drawer aria: face=false control=true',
      (await aria(page)).join(',') === 'false,true', `aria=${(await aria(page)).join(',')}`);

    // 'c' again closes its own drawer.
    await page.keyboard.press('c');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + "second 'c' closes the control drawer (its own toggle)",
      m.independentOpen === 'none' && m.controlCard.right <= 1,
      `independentOpen=${m.independentOpen} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    check(tag + 'both tabs aria-expanded=false after close',
      (await aria(page)).join(',') === 'false,false', `aria=${(await aria(page)).join(',')}`);

    // Same via tab clicks (iPad: tap, no keyboard).
    await page.click('#control-drawer-tab');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'control tab click opens the control drawer (exclusive)',
      m.independentOpen === 'control' && m.controlCard.right > 100,
      `independentOpen=${m.independentOpen} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    await page.click('#face-drawer-tab');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'face tab click switches to the face drawer (control closes)',
      m.independentOpen === 'face' && m.controlCard.right <= 1,
      `independentOpen=${m.independentOpen} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    await page.click('#face-drawer-tab');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'face tab click again closes the face drawer',
      m.independentOpen === 'none' && m.faceCard.right <= 1,
      `independentOpen=${m.independentOpen} faceCard.right=${m.faceCard.right.toFixed(1)}`);

    // aria-controls stays per card.
    const ctrl = await page.evaluate(() => [
      document.getElementById('face-drawer-tab').getAttribute('aria-controls'),
      document.getElementById('control-drawer-tab').getAttribute('aria-controls'),
    ]);
    check(tag + 'aria-controls unchanged (each tab → its own card)',
      ctrl.join(',') === 'face-drawer-card,control-drawer-card', `aria-controls=${ctrl.join(',')}`);
    await page.close();
  }

  // ---------------- C) Control card bottom-anchored -----------------------
  {
    const page = await newPage(browser, 728, 316);
    const tag = '[C 728x316 control anchor] ';
    await page.keyboard.press('x');
    await page.waitForTimeout(700);
    await page.keyboard.press('c');
    await page.waitForTimeout(450);
    const m = await measure(page);
    check(tag + 'log right-docked (stageH <= 660)', m.docked, `docked=${m.docked} stageH=${m.stageH.toFixed(0)}`);
    check(tag + 'control card bottom-anchored: stage bottom − 16',
      near(m.controlCard.bottom, m.stageH - 16),
      `bottom=${m.controlCard.bottom.toFixed(1)} stageH−16=${(m.stageH - 16).toFixed(1)}`);
    await page.close();

    const page2 = await newPage(browser, 390, 699);
    const tag2 = '[C 390x699 control anchor] ';
    await page2.keyboard.press('c'); // banner stays (H >= 636)
    await page2.waitForTimeout(450);
    const m2 = await measure(page2);
    check(tag2 + 'log bottom-docked (stageH > 660, empty log)',
      !m2.docked && m2.logTop > 100, `docked=${m2.docked} logTop=${m2.logTop.toFixed(1)}`);
    check(tag2 + 'control card bottom-anchored: log top − 16',
      near(m2.controlCard.bottom, m2.logTop - 16),
      `bottom=${m2.controlCard.bottom.toFixed(1)} logTop−16=${(m2.logTop - 16).toFixed(1)}`);
    await page2.close();
  }

  // ---------------- D) Tabs ride their cards (peek at x 6 closed, hug the
  //                    card's right edge open; vertical, no overlap) ------
  {
    const tabStyles = page => page.evaluate(() => [
      getComputedStyle(document.getElementById('face-drawer-tab')).writingMode,
      getComputedStyle(document.getElementById('control-drawer-tab')).writingMode,
    ]);

    // 728x316 banner hidden: span = 316 − 16 − 16 = 284 → each tab 140.
    const page = await newPage(browser, 728, 316);
    const tag = '[D 728x316 riding tabs] ';
    await page.keyboard.press('x');
    await page.waitForTimeout(700);
    let m = await measure(page);
    const span = m.controlCard.bottom - m.faceCard.top;
    check(tag + 'closed: both tabs peek at the stage left edge, aligned at x = 6',
      near(m.faceTab.left, 6, 1) && near(m.controlTab.left, 6, 1),
      `faceTab.left=${m.faceTab.left.toFixed(1)} controlTab.left=${m.controlTab.left.toFixed(1)}`);
    check(tag + 'vertical writing-mode on both tabs (matches the coupled tabs)',
      (await tabStyles(page)).every(wm => wm === 'vertical-rl'),
      `writingMode=${(await tabStyles(page)).join(',')}`);
    check(tag + 'group spans face card top to control card bottom (span 284)',
      near(m.faceTab.top, m.faceCard.top) && near(m.controlTab.bottom, m.controlCard.bottom) && near(span, 284),
      `faceTab.top=${m.faceTab.top} faceCard.top=${m.faceCard.top} controlTab.bottom=${m.controlTab.bottom} controlCard.bottom=${m.controlCard.bottom} span=${span.toFixed(1)}`);
    check(tag + 'each tab height = (span − 4)/2 = 140',
      near(m.faceTab.h, 140) && near(m.controlTab.h, 140),
      `faceTab.h=${m.faceTab.h.toFixed(1)} controlTab.h=${m.controlTab.h.toFixed(1)}`);
    check(tag + '4px gap between the tabs (no overlap)',
      near(m.controlTab.top, m.faceTab.bottom + 4) && m.controlTab.top > m.faceTab.bottom,
      `controlTab.top=${m.controlTab.top} faceTab.bottom+4=${(m.faceTab.bottom + 4).toFixed(1)}`);
    check(tag + 'both tabs fully within the stage',
      m.faceTab.top >= -1 && m.controlTab.bottom <= m.stageH + 1,
      `faceTab.top=${m.faceTab.top} controlTab.bottom=${m.controlTab.bottom} stageH=${m.stageH.toFixed(0)}`);

    // Open the face card: its tab slides with the card to the card's right
    // edge + 6; the control tab stays put (its card is closed).
    await page.keyboard.press('t');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'open face: face tab hugs its card right edge + 6 (x 194)',
      m.independentOpen === 'face' && near(m.faceTab.left, m.faceCard.right + 6, 1) && near(m.faceTab.left, 194, 1),
      `faceTab.left=${m.faceTab.left.toFixed(1)} faceCard.right+6=${(m.faceCard.right + 6).toFixed(1)}`);
    check(tag + 'open face: control tab still peeking at x 6 (its card closed)',
      near(m.controlTab.left, 6, 1),
      `controlTab.left=${m.controlTab.left.toFixed(1)}`);
    check(tag + 'open face: 4px gap between the tabs (no overlap)',
      near(m.controlTab.top, m.faceTab.bottom + 4) && m.controlTab.top > m.faceTab.bottom,
      `controlTab.top=${m.controlTab.top} faceTab.bottom+4=${(m.faceTab.bottom + 4).toFixed(1)}`);
    await page.close();

    // 832x330 banner hidden: span = 330 − 16 − 16 = 298 → each tab 147.
    const page2 = await newPage(browser, 832, 330);
    const tag2 = '[D 832x330 riding tabs] ';
    await page2.keyboard.press('x');
    await page2.waitForTimeout(700);
    let m2 = await measure(page2);
    const span2 = m2.controlCard.bottom - m2.faceCard.top;
    check(tag2 + 'closed: both tabs peek at the stage left edge, aligned at x = 6',
      near(m2.faceTab.left, 6, 1) && near(m2.controlTab.left, 6, 1),
      `faceTab.left=${m2.faceTab.left.toFixed(1)} controlTab.left=${m2.controlTab.left.toFixed(1)}`);
    check(tag2 + 'group spans face card top to control card bottom (span 298)',
      near(m2.faceTab.top, m2.faceCard.top) && near(m2.controlTab.bottom, m2.controlCard.bottom) && near(span2, 298),
      `span=${span2.toFixed(1)}`);
    check(tag2 + 'each tab height = (span − 4)/2 = 147',
      near(m2.faceTab.h, 147) && near(m2.controlTab.h, 147),
      `faceTab.h=${m2.faceTab.h.toFixed(1)} controlTab.h=${m2.controlTab.h.toFixed(1)}`);
    check(tag2 + '4px gap between the tabs (no overlap)',
      near(m2.controlTab.top, m2.faceTab.bottom + 4) && m2.controlTab.top > m2.faceTab.bottom,
      `controlTab.top=${m2.controlTab.top} faceTab.bottom+4=${(m2.faceTab.bottom + 4).toFixed(1)}`);
    await page2.keyboard.press('t');
    await page2.waitForTimeout(450);
    m2 = await measure(page2);
    check(tag2 + 'open face: face tab hugs its card right edge + 6 (x 194)',
      m2.independentOpen === 'face' && near(m2.faceTab.left, m2.faceCard.right + 6, 1) && near(m2.faceTab.left, 194, 1),
      `faceTab.left=${m2.faceTab.left.toFixed(1)} faceCard.right+6=${(m2.faceCard.right + 6).toFixed(1)}`);
    check(tag2 + 'open face: control tab still peeking at x 6 (its card closed)',
      near(m2.controlTab.left, 6, 1),
      `controlTab.left=${m2.controlTab.left.toFixed(1)}`);
    await page2.close();
  }

  // ---------------- E) Mode transitions -----------------------------------
  {
    // coupled → independent while the unit is open: resize 795 → 316 closes
    // BOTH (clean state, independentOpen 'none').
    const page = await newPage(browser, 440, 795);
    const tag = '[E coupled→independent] ';
    let m = await measure(page);
    check(tag + 'starts coupled at 795', m.drawerMode === 'coupled', `mode=${m.drawerMode}`);
    check(tag + 'unit starts closed at 795 (stage width 440 <= 750)',
      m.drawerOpen === false, `drawerOpen=${m.drawerOpen}`);
    await page.click('#face-drawer-tab');
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'unit opened (coupled: both tabs agree)', m.drawerOpen === true, `drawerOpen=${m.drawerOpen}`);
    await page.setViewportSize({ width: 728, height: 316 });
    await page.waitForTimeout(600); // mode flip snaps in the same layout pass
    m = await measure(page);
    check(tag + 'mode flipped to independent at 316', m.drawerMode === 'independent', `mode=${m.drawerMode}`);
    check(tag + 'transition closed BOTH drawers (clean state)',
      m.independentOpen === 'none' && m.drawerOpen === false,
      `independentOpen=${m.independentOpen} drawerOpen=${m.drawerOpen}`);
    check(tag + 'both cards off-stage after the transition',
      m.faceCard.right <= 1 && m.controlCard.right <= 1,
      `faceCard.right=${m.faceCard.right.toFixed(1)} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    check(tag + 'both tabs aria-expanded=false after the transition',
      (await aria(page)).join(',') === 'false,false', `aria=${(await aria(page)).join(',')}`);
    await page.close();

    // independent → coupled while one card is open: resize 316 → 900 opens
    // the unit (both).
    const page2 = await newPage(browser, 728, 316);
    const tag2 = '[E independent→coupled] ';
    await page2.keyboard.press('c'); // opens the control card (also hides the banner)
    await page2.waitForTimeout(450);
    let m2 = await measure(page2);
    check(tag2 + 'independent at 316 with the control card open',
      m2.drawerMode === 'independent' && m2.independentOpen === 'control',
      `mode=${m2.drawerMode} independentOpen=${m2.independentOpen}`);
    await page2.setViewportSize({ width: 1440, height: 900 });
    await page2.waitForTimeout(600); // the unit slides in (.3s) and settles
    m2 = await measure(page2);
    check(tag2 + 'mode flipped to coupled at 900', m2.drawerMode === 'coupled', `mode=${m2.drawerMode}`);
    check(tag2 + 'transition opened the unit (both; coupled mode reads drawerOpen)',
      m2.drawerOpen === true,
      `drawerOpen=${m2.drawerOpen} independentOpen=${m2.independentOpen} (stale, ignored in coupled mode)`);
    check(tag2 + 'both cards on stage after the transition',
      m2.faceCard.right > 100 && m2.controlCard.right > 100,
      `faceCard.right=${m2.faceCard.right.toFixed(1)} controlCard.right=${m2.controlCard.right.toFixed(1)}`);
    check(tag2 + 'both tabs aria-expanded=true after the transition',
      (await aria(page2)).join(',') === 'true,true', `aria=${(await aria(page2)).join(',')}`);
    await page2.close();
  }

  // E-2) Stale-state round trip (reviewer BLOCK W1): independent 728x316, 't'
  // opens the face card, resize 1440x900 (independent→coupled: the unit
  // opens, BOTH — independentOpen stays 'face', stale but inert in coupled
  // mode), close the unit via the tab, resize back to 728x316 — the
  // coupled→independent flip must RESET the stale independentOpen, or the
  // face card / its tab would read as open with nothing actually open.
  {
    const page = await newPage(browser, 728, 316);
    const tag = '[E2 stale-state round trip] ';
    await page.keyboard.press('t'); // opens the face card (also hides the banner, first key)
    await page.waitForTimeout(450);
    let m = await measure(page);
    check(tag + 'starts independent with the face card open',
      m.drawerMode === 'independent' && m.independentOpen === 'face',
      `mode=${m.drawerMode} independentOpen=${m.independentOpen}`);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(600); // independent→coupled: the unit slides open (both)
    m = await measure(page);
    check(tag + 'unit open (coupled) at 900',
      m.drawerMode === 'coupled' && m.drawerOpen === true,
      `mode=${m.drawerMode} drawerOpen=${m.drawerOpen}`);
    await page.click('#face-drawer-tab'); // coupled: either tab closes the unit (both)
    await page.waitForTimeout(450);
    m = await measure(page);
    check(tag + 'unit closed via the tab (coupled)', m.drawerOpen === false, `drawerOpen=${m.drawerOpen}`);
    await page.setViewportSize({ width: 728, height: 316 });
    await page.waitForTimeout(600); // coupled→independent: the flip must reset independentOpen
    m = await measure(page);
    check(tag + 'mode back to independent at 316', m.drawerMode === 'independent', `mode=${m.drawerMode}`);
    check(tag + 'independentOpen reset to none (no stale open card)',
      m.independentOpen === 'none', `independentOpen=${m.independentOpen}`);
    check(tag + 'BOTH cards off-stage after the round trip',
      m.faceCard.right <= 1 && m.controlCard.right <= 1,
      `faceCard.right=${m.faceCard.right.toFixed(1)} controlCard.right=${m.controlCard.right.toFixed(1)}`);
    check(tag + 'both tabs aria-expanded=false after the round trip',
      (await aria(page)).join(',') === 'false,false', `aria=${(await aria(page)).join(',')}`);
    await page.close();
  }

  // E-3) Move-add mode flip with the bottom-docked log (reviewer BLOCK W3):
  // 440x750 boots coupled (empty log — the card is short, the space fits the
  // 554px unit); 36 moves grow the log and shrink the drawer space —
  // renderMoves must run the layout pass UNCONDITIONALLY (not only when the
  // log is right-docked) so computeDrawerMode re-evaluates and flips to
  // independent in the same pass, with the cards re-placed clear of the log
  // card (no card rect overlaps the log card rect).
  {
    const page = await newPage(browser, 440, 750);
    const tag = '[E3 move-add flip 440x750] ';
    let m = await measure(page);
    check(tag + 'boots coupled with the banner visible (empty log)',
      m.drawerMode === 'coupled' && !m.bannerHidden,
      `mode=${m.drawerMode} bannerHidden=${m.bannerHidden} logTop=${m.logTop.toFixed(1)}`);
    await pressMoves(page, 36);
    await page.waitForTimeout(300);
    m = await measure(page);
    check(tag + 'log bottom-docked (stageH > 660)', !m.docked && m.logTop > 100,
      `docked=${m.docked} logTop=${m.logTop.toFixed(1)}`);
    check(tag + 'mode flipped to independent after the moves', m.drawerMode === 'independent',
      `mode=${m.drawerMode} logTop=${m.logTop.toFixed(1)}`);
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
    check(tag + 'control card bottom-anchored: log top − 16',
      near(m.controlCard.bottom, m.logTop - 16, 2),
      `bottom=${m.controlCard.bottom.toFixed(1)} logTop−16=${(m.logTop - 16).toFixed(1)}`);
    await page.close();
  }

  // E-4) Reduced-motion parity (reviewer note N5): open a card with
  // reducedMotion:'reduce' — note the app SLIDES even under reduced motion
  // (the reduced-motion media query only disables the banner's CSS
  // transition; the drawer's .3s slide is pre-existing behavior in BOTH
  // modes), but the FINAL settled position must be exact regardless of
  // slide vs snap: the open card lands at its unshifted layout rest edge
  // (the wrapper's left-2 = 8px, transform none) and the canvas band at
  // the edge + 16.
  {
    const page = await newPage(browser, 728, 316);
    const tag = '[E4 reduced-motion endpoint] ';
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('t'); // opens the face card (also hides the banner)
    await page.waitForTimeout(450);
    const m = await measure(page);
    check(tag + 'face card open under reduced motion', m.independentOpen === 'face',
      `independentOpen=${m.independentOpen}`);
    check(tag + 'settled position exact (unshifted rest edge, left ≈ 8)',
      near(m.faceCard.left, 8, 0.5) && m.faceCard.right > 100,
      `left=${m.faceCard.left.toFixed(2)} right=${m.faceCard.right.toFixed(1)}`);
    const bands = await page.evaluate(() => window.__RUBIKS__.canvasBands());
    check(tag + 'canvas left band exact at the endpoint (edge + 16)',
      near(bands.left, m.faceCard.right + 16, 1),
      `bands.left=${bands.left.toFixed(1)} faceCard.right+16=${(m.faceCard.right + 16).toFixed(1)}`);
    await page.close();
  }

  await browser.close();
  console.log(results.join('\n'));
  const ok = results.every(r => r.startsWith('PASS'));
  console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
  if (!ok) process.exitCode = 1;
})().catch(e => { console.error('FATAL:', e); process.exit(1); });
