/**
 * tests/banner-hide-test.js — top-banner auto-hide below stage height 636:
 *
 *   When the stage height H < 636 (the existing PANEL_FIT_MIN measured fit:
 *   52 + 16 + 554 + 16 — banner 52px + top/bottom clearances + the 554px
 *   open drawer unit (286 face + 4px gap + 264 control), re-measured after
 *   the drawer split into the stacked
 *   Face Turn + Control cards), the top banner AUTO-HIDES on the FIRST key
 *   press or pointer interaction — the same one-shot, document-level CAPTURE pattern as the
 *   drag-hint dismiss (first event wins, propagation untouched, listeners
 *   removed after the hide).
 *
 *   "Hide" slides the banner OUT OF VIEW (transform: translateY(-100%),
 *   ~.3s ease; prefers-reduced-motion -> snap) — the element stays in the
 *   DOM, so the status/move-counter updates keep running untouched.
 *   applyCanvasRect reads the banner's LIVE rect (clamped to >= 0), so the
 *   canvas top band, the right-docked log top and the (pinned-branch) panel
 *   top all follow the slide to the 16px gap from the stage top:
 *     in view  -> banner bottom ≈ 52 -> band / log top / panel top ≈ 68
 *     offscreen -> clamped 0        -> band / log top / panel top ≈ 16
 *
 *   Re-show: a resize crossing H >= 636 slides the banner back in (same
 *   transition); re-entering H < 636 re-arms, so the NEXT first interaction
 *   hides it again (one-shot per episode; the hide decision is pure height).
 *   At H >= 636 the banner never auto-hides, whatever the interactions.
 *
 *   Viewports (stage = min(100vw,1366) x min(100dvh,1276), so below the
 *   caps the stage equals the viewport; 440 wide = right-docked band,
 *   drawer starts closed):
 *     - 440x600 (H < 636): boot visible -> keydown hides (offscreen, all
 *       three tops ≈ 16) -> moves still count with the banner offscreen ->
 *       resize 600 -> 700 (banner back, canvas top ≈ 68; the log is now
 *       OUT of the right-dock band — band max is 660 — so it bottom-docks
 *       and the drawer goes SHORT: the container top-pins at banner + 16
 *       and the single (face) panel centers inside it) -> 700 -> 600 (next interaction, a
 *       pointerdown, hides it again)
 *     - 440x635 (H < 636, one px below fit): the first interaction hides
 *       the banner (exact-boundary pair with 636)
 *     - 440x636 (H == PANEL_FIT_MIN, exactly at fit): interactions do NOT
 *       hide the banner
 *     - 440x637 (H >= 636): interactions (keydown + pointerdown) leave the
 *       banner in view
 *     - 300x300 -> 400x600: a keydown while the min-viewport guard is up
 *       (opaque message, H < 636) must NOT hide the banner behind it; after
 *       growing back the banner is still in view and the NEXT interaction
 *       hides it (disarm/re-arm around the guard)
 *
 * Needs: Node, Playwright + Chromium.  Run: `node tests/banner-hide-test.js`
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

const TOL = 2; // px tolerance for placement assertions
const near = (a, b, tol = TOL) => Math.abs(a - b) <= tol;
// > the .3s banner transition + headroom for the compositor-animated rect
// to catch up on headless (the settle pass re-measures on transitionend).
const SLIDE_MS = 600; // (reduced motion: instant)

// Stage-relative measurements: the banner's live rect (the value
// applyCanvasRect consumes), the canvas top band (inset + the bands.top
// value it was derived from), the right-docked log card top, the pinned
// panel top, and the move counter text.
function measure(page) {
  return page.evaluate(() => {
    const stage = document.getElementById('stage');
    const sr = stage.getBoundingClientRect();
    const bannerEl = stage.querySelector('header');
    const logWrapEl = Array.from(stage.children).find(el => el.contains(document.getElementById('move-log')));
    const card = logWrapEl.firstElementChild;
    const unit = document.getElementById('control-drawer');
    const bannerR = bannerEl.getBoundingClientRect();
    const bands = window.__RUBIKS__.canvasBands();
    return {
      stageH: sr.height,
      bannerTop: bannerR.top - sr.top,
      bannerBottom: bannerR.bottom - sr.top,
      bannerHidden: bannerEl.classList.contains('banner-hidden'),
      bannerInDom: !!bannerEl,
      canvasTop: bands.top,
      canvasTopBand: bands.bands.top,
      logTop: card.getBoundingClientRect().top - sr.top,
      docked: logWrapEl.classList.contains('log-right'),
      unitTop: unit.getBoundingClientRect().top - sr.top,
      unitH_live: unit.getBoundingClientRect().height,
      faceTop: document.getElementById('face-drawer-card').getBoundingClientRect().top - sr.top,
      faceH: document.getElementById('face-drawer-card').getBoundingClientRect().height,
      // Unit height = face card H + row gap + control card H, live-measured
      // from the cards (the quantity computeDrawerLayout compares against;
      // in the short layout the CONTAINER rect is the span, not this sum —
      // that is unitH_live).
      unitH: document.getElementById('face-drawer-card').getBoundingClientRect().height
        + (parseFloat(getComputedStyle(unit).rowGap) || 4)
        + document.getElementById('control-drawer-card').getBoundingClientRect().height,
      logWrapTop: logWrapEl.getBoundingClientRect().top - sr.top,
      counter: document.getElementById('move-counter').textContent,
    minvpShown: document.getElementById('minvp-message').classList.contains('show'),
    };
  });
}

(async () => {
  const launchOpts = {
    headless: true,
    args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  };
  const exe = findExecutable();
  if (exe) launchOpts.executablePath = exe;
  const browser = await chromium.launch(launchOpts);
  const page = await browser.newPage({ viewport: { width: 440, height: 600 } });
  await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
  await page.waitForFunction(() => window.__RUBIKS__ && window.__RUBIKS__.ready === true, { timeout: 120000 });
  await page.waitForTimeout(300); // let the double-rAF startup decision settle

  const results = [];
  const check = (name, cond, info) => { results.push((cond ? 'PASS' : 'FAIL') + '  ' + name + '  ' + info); };

  // --- 440x600 (H < 636): the banner is visible at boot, in view.
  let m = await measure(page);
  const tag = '[440x600, H < 636] ';
  check(tag + 'banner visible at boot (top 0, right docked)',
    !m.bannerHidden && near(m.bannerTop, 0) && m.docked,
    `top=${m.bannerTop.toFixed(1)}px hidden=${m.bannerHidden} docked=${m.docked}`);
  check(tag + 'all tops at banner + 16 while in view (~68)',
    near(m.canvasTop, m.bannerBottom + 16) && near(m.logTop, m.bannerBottom + 16)
      && near(m.unitTop, m.bannerBottom + 16),
    `canvasTop=${m.canvasTop.toFixed(1)}px logTop=${m.logTop.toFixed(1)}px unitTop=${m.unitTop.toFixed(1)}px bannerBottom=${m.bannerBottom.toFixed(1)}px`);

  // --- First KEY press hides it (one-shot capture listener, .3s slide).
  // 'x' is an inert key (no app handler) so the hide alone moves the layout.
  await page.keyboard.press('x');
  await page.waitForTimeout(SLIDE_MS);
  m = await measure(page);
  check(tag + 'banner slid OFFSCREEN after keydown (rect top <= 0, element in DOM)',
    m.bannerTop <= 0 && m.bannerInDom && m.bannerHidden,
    `top=${m.bannerTop.toFixed(1)}px hidden=${m.bannerHidden}`);
  check(tag + 'canvas top band clamped to the 16px gap from the stage top',
    near(m.canvasTop, 16) && near(m.canvasTopBand, 16),
    `canvasTop=${m.canvasTop.toFixed(1)}px band=${m.canvasTopBand.toFixed(1)}px expected=16px`);
  check(tag + 'right-docked log top ≈ 16 (banner treated as gone)',
    near(m.logTop, 16), `logTop=${m.logTop.toFixed(1)}px expected=16px`);
  check(tag + 'pinned panel top ≈ 16 (H < 636 pinning branch follows the live banner)',
    near(m.unitTop, 16), `unitTop=${m.unitTop.toFixed(1)}px expected=16px`);

  // --- The banner stays offscreen and the counter KEEPS UPDATING while it
  //   is hidden (the point of sliding, not removing). 'u' also fires a
  //   keydown: the one-shot listener is already removed, so nothing re-fires.
  await page.keyboard.press('u');
  await page.waitForFunction(
    () => document.getElementById('move-counter').textContent === '1',
    { timeout: 10000 });
  await page.evaluate(() => window.__RUBIKS__.waitUntilIdle(10000));
  m = await measure(page);
  check(tag + 'move counter updates with the banner offscreen',
    m.counter === '1' && m.bannerTop <= 0,
    `counter="${m.counter}" bannerTop=${m.bannerTop.toFixed(1)}px`);

  // --- Resize 600 -> 700 (crosses H >= 636): the banner slides back in.
  //   At 700 the stage is OUT of the right-dock band (band max is now 660),
  //   so the log bottom-docks; only the canvas top band keeps the
  //   banner + 16 anchor.
  await page.setViewportSize({ width: 440, height: 700 });
  await page.waitForTimeout(SLIDE_MS);
  m = await measure(page);
  check(tag + 'banner back in view at 700 (top ~ 0, class removed)',
    !m.bannerHidden && near(m.bannerTop, 0),
    `top=${m.bannerTop.toFixed(1)}px hidden=${m.bannerHidden}`);
  check(tag + 'canvas top back at banner + 16 (~68) at 700',
    near(m.canvasTop, m.bannerBottom + 16),
    `canvasTop=${m.canvasTop.toFixed(1)}px bannerBottom=${m.bannerBottom.toFixed(1)}px`);
  check(tag + 'log bottom-docked at 700 (out-of-band: band max is now 660)',
    !m.docked && m.logWrapTop > 300,
    `docked=${m.docked} logTop=${m.logTop.toFixed(1)}px logWrapTop=${m.logWrapTop.toFixed(1)}px`);
  check(tag + 'short layout at 700: container top-pinned at banner + 16, single panel centered inside (span < unitH)',
    m.unitTop > 30 && near(m.unitTop, m.bannerBottom + 16) && m.unitH_live > 0 && m.unitH_live < m.unitH
      && near(m.unitTop - m.bannerBottom, m.logWrapTop - (m.unitTop + m.unitH_live)),
    `unitTop=${m.unitTop.toFixed(1)}px bannerBottom=${m.bannerBottom.toFixed(1)}px logWrapTop=${m.logWrapTop.toFixed(1)}px containerH=${m.unitH_live.toFixed(1)}px cardSum=${m.unitH.toFixed(1)}px gapAbove=${(m.unitTop - m.bannerBottom).toFixed(1)}px gapBelow=${(m.logWrapTop - m.unitTop - m.unitH_live).toFixed(1)}px`);
  check(tag + 'the single (face) panel is vertically centered in the container',
    near(m.faceTop - m.unitTop, (m.unitH_live - m.faceH) / 2),
    `faceTop−unitTop=${(m.faceTop - m.unitTop).toFixed(1)}px (span−faceH)/2=${((m.unitH_live - m.faceH) / 2).toFixed(1)}px faceH=${m.faceH.toFixed(1)}px`);

  // --- Resize 700 -> 600 (re-enters H < 636): re-armed, so the NEXT first
  //   interaction (here a pointerdown) hides it again (one-shot per episode).
  await page.setViewportSize({ width: 440, height: 600 });
  await page.waitForTimeout(SLIDE_MS);
  m = await measure(page);
  check(tag + 'banner still in view after re-entering H < 636 (re-armed, not yet triggered)',
    !m.bannerHidden && near(m.bannerTop, 0),
    `top=${m.bannerTop.toFixed(1)}px hidden=${m.bannerHidden}`);
  await page.mouse.click(300, 300); // pointerdown in the canvas area
  await page.waitForTimeout(SLIDE_MS);
  m = await measure(page);
  check(tag + 'next interaction (pointerdown) hides it again (offscreen, tops ~16)',
    m.bannerTop <= 0 && m.bannerHidden && near(m.canvasTop, 16) && near(m.unitTop, 16),
    `top=${m.bannerTop.toFixed(1)}px canvasTop=${m.canvasTop.toFixed(1)}px unitTop=${m.unitTop.toFixed(1)}px`);
  await page.close();

  // --- 440x635 (H = 635, one px BELOW the PANEL_FIT_MIN fit bound 636):
  //   exact-boundary pair with the 636 scenario below — the FIRST interaction
  //   MUST hide the banner (the hide is armed only while H < 636).
  {
    const pageB = await browser.newPage({ viewport: { width: 440, height: 635 } });
    await pageB.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
    await pageB.waitForFunction(() => window.__RUBIKS__ && window.__RUBIKS__.ready === true, { timeout: 120000 });
    await pageB.waitForTimeout(300);
    const tagB = '[440x635, H < 636 (below fit)] ';

    let mB = await measure(pageB);
    check(tagB + 'banner visible at boot (in view, top ~ 0)',
      !mB.bannerHidden && near(mB.bannerTop, 0),
      `top=${mB.bannerTop.toFixed(1)}px hidden=${mB.bannerHidden}`);
    await pageB.keyboard.press('x');
    await pageB.waitForTimeout(SLIDE_MS);
    mB = await measure(pageB);
    check(tagB + 'first interaction HIDES the banner (635 is below fit)',
      mB.bannerHidden && mB.bannerTop <= 0 && near(mB.canvasTop, 16),
      `top=${mB.bannerTop.toFixed(1)}px hidden=${mB.bannerHidden} canvasTop=${mB.canvasTop.toFixed(1)}px`);
    await pageB.close();
  }

  // --- 440x636 (H == PANEL_FIT_MIN 636, exactly AT the fit bound):
  //   interactions do NOT hide the banner (the fit bound is inclusive on
  //   the no-hide side; the listener is only armed for H < 636).
  {
    const pageC = await browser.newPage({ viewport: { width: 440, height: 636 } });
    await pageC.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
    await pageC.waitForFunction(() => window.__RUBIKS__ && window.__RUBIKS__.ready === true, { timeout: 120000 });
    await pageC.waitForTimeout(300);
    const tagC = '[440x636, H == 636 (at fit)] ';

    await pageC.keyboard.press('x');
    await pageC.mouse.click(300, 300);
    await pageC.waitForTimeout(SLIDE_MS);
    const mC = await measure(pageC);
    check(tagC + 'banner stays in view after keydown + pointerdown (636 is at fit)',
      !mC.bannerHidden && near(mC.bannerTop, 0) && near(mC.bannerBottom, 52),
      `top=${mC.bannerTop.toFixed(1)}px bottom=${mC.bannerBottom.toFixed(1)}px hidden=${mC.bannerHidden}`);
    check(tagC + 'canvas top band unaffected (banner + 16, ~68)',
      near(mC.canvasTop, mC.bannerBottom + 16),
      `canvasTop=${mC.canvasTop.toFixed(1)}px bannerBottom=${mC.bannerBottom.toFixed(1)}px`);
    await pageC.close();
  }

  // --- 440x637 (H >= 636): the banner NEVER auto-hides, whatever the
  //   interactions (the listener is only armed in the H < 636 state).
  {
    const page2 = await browser.newPage({ viewport: { width: 440, height: 637 } });
    await page2.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
    await page2.waitForFunction(() => window.__RUBIKS__ && window.__RUBIKS__.ready === true, { timeout: 120000 });
    await page2.waitForTimeout(300);
    const tag2 = '[440x637, H >= 636] ';

    await page2.keyboard.press('x');
    await page2.mouse.click(300, 300);
    await page2.waitForTimeout(SLIDE_MS);
    const m2 = await measure(page2);
    check(tag2 + 'banner stays in view after keydown + pointerdown',
      !m2.bannerHidden && near(m2.bannerTop, 0) && near(m2.bannerBottom, 52),
      `top=${m2.bannerTop.toFixed(1)}px bottom=${m2.bannerBottom.toFixed(1)}px hidden=${m2.bannerHidden}`);
    check(tag2 + 'canvas top band unaffected (banner + 16, ~68)',
      near(m2.canvasTop, m2.bannerBottom + 16),
      `canvasTop=${m2.canvasTop.toFixed(1)}px bannerBottom=${m2.bannerBottom.toFixed(1)}px`);
    await page2.close();
  }

  // --- 300x300 -> 400x600 (min-viewport guard up, then grow-back): a key
  //   press while the opaque guard message is shown must NOT arm/hide the
  //   banner behind it — the guard disarms the listener, so after growing
  //   back the banner is still in view AND the NEXT interaction hides it
  //   (normal re-arm). Regression probe: pre-fix, the stray keydown behind
  //   the message hid the banner invisibly and consumed the first
  //   interaction.
  {
    const page3 = await browser.newPage({ viewport: { width: 300, height: 300 } });
    await page3.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
    await page3.waitForFunction(() => window.__RUBIKS__ && window.__RUBIKS__.ready === true, { timeout: 120000 });
    await page3.waitForTimeout(300);
    const tag3 = '[300x300 guard, then 400x600 grow-back] ';

    let m3 = await measure(page3);
    check(tag3 + 'guard up at 300x300 (message shown, H < 636 armed state)',
      m3.minvpShown && m3.stageH < 636,
      `minvpShown=${m3.minvpShown} stageH=${m3.stageH.toFixed(1)}px`);

    // Stray key while the guard message is shown: 'x' is inert (no app
    // handler), so only the banner-hide arming could react to it.
    await page3.keyboard.press('x');
    await page3.waitForTimeout(SLIDE_MS);
    m3 = await measure(page3);
    check(tag3 + 'keydown behind the guard does NOT hide the banner (still in view, top ~ 0)',
      m3.minvpShown && !m3.bannerHidden && near(m3.bannerTop, 0),
      `hidden=${m3.bannerHidden} top=${m3.bannerTop.toFixed(1)}px minvpShown=${m3.minvpShown}`);

    // Grow back past the minimum (600 H is still < 636): the guard hides,
    // the banner is still in view, and the auto-hide re-arms.
    await page3.setViewportSize({ width: 400, height: 600 });
    await page3.waitForTimeout(SLIDE_MS);
    m3 = await measure(page3);
    check(tag3 + 'banner still in view after grow-back (re-armed, not yet triggered)',
      !m3.minvpShown && !m3.bannerHidden && near(m3.bannerTop, 0),
      `hidden=${m3.bannerHidden} top=${m3.bannerTop.toFixed(1)}px minvpShown=${m3.minvpShown}`);

    // The NEXT interaction now hides it: the arming survived the guard
    // episode instead of being consumed by the stray key.
    await page3.keyboard.press('x');
    await page3.waitForTimeout(SLIDE_MS);
    m3 = await measure(page3);
    check(tag3 + 'next interaction after grow-back hides the banner (re-arm worked)',
      m3.bannerHidden && m3.bannerTop <= 0 && near(m3.canvasTop, 16),
      `hidden=${m3.bannerHidden} top=${m3.bannerTop.toFixed(1)}px canvasTop=${m3.canvasTop.toFixed(1)}px`);
    await page3.close();
  }

  await browser.close();
  console.log(results.join('\n'));
  const ok = results.every(r => r.startsWith('PASS'));
  console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
  if (!ok) process.exitCode = 1;
})().catch(e => { console.error('FATAL:', e); process.exit(1); });
