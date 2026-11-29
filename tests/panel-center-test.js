/**
 * tests/panel-center-test.js — vertical placement of the control panel:
 *
 *   applyCanvasRect pins the drawer unit's wrapper top per stage height:
 *   stage height > 660 (bottom-docked Move Log)  ->  the unit is vertically
 *                           CENTERED in the empty space between the top
 *                           banner's bottom edge and the Move Log wrapper's
 *                           top edge (equal gaps), clamped so it never
 *                           overlaps the banner (the clamp KICKS in for
 *                           661 <~ H <= ~700, where the 554px unit is
 *                           taller than the banner-to-log space);
 *   stage height 660 >= H >= 636 (right-docked
 *                           Move Log; the panel fits alongside it)  ->  the
 *                           unit is CENTERED between the banner bottom and
 *                           the STAGE bottom (the right-docked log no longer
 *                           spans the bottom edge, so the whole stage height
 *                           is available);
 *   stage height < 636 (right-docked Move Log; the panel does not fit)  ->
 *                           TOP-PINNED at banner bottom + 16px (the canvas
 *                           top band's live value); it may overflow the
 *                           stage bottom and clip — by decision, no guard.
 *
 *   The canvas rect must NOT follow the panel: in all branches its top
 *   stays at banner bottom + 16px (verified via __RUBIKS__.canvasBands()).
 *
 *   Viewports (stage height = min(100dvh, 1276px), so it equals the
 *   viewport height below the cap):
 *     - 1440x900  (stage 900 > 660)   -> bottom-dock centering branch
 *     - 440x660   (stage 660 <= 660)  -> right dock (band boundary);
 *                                       panel centered between banner bottom
 *                                       and stage bottom
 *     - 440x800   (stage 800 > 660)   -> bottom dock; panel centered between
 *                                       banner bottom and log top (equal gaps)
 *     - 440x661   (stage 661 > 660)   -> bottom dock just above the band;
 *                                       space < the 554px unit -> SHORT
 *                                       layout: the container top-pins at
 *                                       banner bottom + 16 (the top band)
 *                                       and the single (face) panel centers
 *                                       inside it
 *     - 440x635   (stage 635 < 636)   -> right dock; panel top-pinned at
 *                                       banner bottom + 16
 *     - 1440x1366 (stage capped at 1276 > 660) -> centering branch at the
 *       height cap
 *   The 1440-wide scenarios start the drawer OPEN (stage width > 750); the
 *   440-wide scenarios start it closed (only the top placement is asserted,
 *   which is transform-invariant).
 *
 * Needs: Node, Playwright + Chromium.  Run: `node tests/panel-center-test.js`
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

const TOL = 2; // px tolerance for "equal gaps" / "banner + 16" assertions

const scenarios = [
  { w: 1440, h: 900,  branch: 'center-log',   docked: false, wide: true,
    desc: 'bottom-dock centering (stage 900 > 660)' },
  { w: 440,  h: 660,  branch: 'center-stage', docked: true,  wide: false,
    desc: 'right dock at the 660 boundary: centered banner bottom <-> stage bottom (660 <= 660)' },
  { w: 440,  h: 800,  branch: 'center-log',   docked: false, wide: false,
    desc: 'bottom dock: centered banner bottom <-> log top (800 > 660, unclamped)' },
  { w: 440,  h: 661,  branch: 'short-center', docked: false, wide: false,
    desc: 'bottom dock just above the band: space < 554 -> short layout, container at the top band, panel centered (661 > 660)' },
  { w: 440,  h: 635,  branch: 'pin',          docked: true,  wide: false,
    desc: 'right dock below 636: top-pinned at banner bottom + 16 (635 < 636)' },
  { w: 1440, h: 1366, branch: 'center-log',   docked: false, wide: true,
    desc: 'bottom-dock centering at height cap (stage 1276 > 660)' },
];

// Stage-relative measurements, mirroring how applyCanvasRect computes them:
// banner bottom, Move Log wrapper top (the element containing #move-log),
// drawer unit top + height, and the canvas top band.
function measure(page) {
  return page.evaluate(() => {
    const stage = document.getElementById('stage');
    const sr = stage.getBoundingClientRect();
    const bannerEl = stage.querySelector('header');
    const logWrapEl = Array.from(stage.children).find(el => el.contains(document.getElementById('move-log')));
    const unit = document.getElementById('control-drawer');
    const rel = r => ({ top: r.top - sr.top, bottom: r.bottom - sr.top, height: r.height });
    const bands = window.__RUBIKS__.canvasBands();
    // Unit height = face card H + row gap + control card H, live-measured
    // from the cards (the coupled #control-drawer rect equals this; in
    // independent mode the control card is out of the grid flow and the
    // element rect is shrunken, so measure the quantity the layout actually
    // centers on — same definition as computeDrawerMode in index.html).
    const cs = getComputedStyle(unit);
    const unitH = document.getElementById('face-drawer-card').getBoundingClientRect().height
      + (parseFloat(cs.rowGap) || 4)
      + document.getElementById('control-drawer-card').getBoundingClientRect().height;
    return {
      stageH: sr.height,
      bannerBottom: bannerEl.getBoundingClientRect().bottom - sr.top,
      logTop: rel(logWrapEl.getBoundingClientRect()).top,
      docked: logWrapEl.classList.contains('log-right'),
      unitTop: rel(unit.getBoundingClientRect()).top,
      unitH_live: rel(unit.getBoundingClientRect()).height,
      faceTop: rel(document.getElementById('face-drawer-card').getBoundingClientRect()).top,
      faceH: rel(document.getElementById('face-drawer-card').getBoundingClientRect()).height,
      unitH,
      canvasTop: bands.top,
      canvasTopBand: bands.bands.top,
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

  const results = [];
  const check = (name, cond, info) => { results.push((cond ? 'PASS' : 'FAIL') + '  ' + name + '  ' + info); };
  const near = (a, b) => Math.abs(a - b) <= TOL;

  for (const s of scenarios) {
    const page = await browser.newPage({ viewport: { width: s.w, height: s.h } });
    await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
    await page.waitForFunction(() => window.__RUBIKS__ && window.__RUBIKS__.ready === true, { timeout: 120000 });
    await page.waitForTimeout(300); // let the double-rAF startup decision settle

    const tag = s => `[${s.desc}] `;

    // 1) The wide stage starts the drawer OPEN — confirm, so the measured
    //    unit height is the full open panel (card + tab), not just the tab.
    const open = await page.evaluate(() =>
      document.getElementById('control-drawer-tab').getAttribute('aria-expanded'));
    if (s.wide) check(tag(s) + 'drawer starts open', open === 'true', `aria-expanded=${open}`);
    if (s.wide && open !== 'true') { await page.close(); continue; }

    const m = await measure(page);
    check(tag(s) + `log ${s.docked ? 'right-docked' : 'bottom-docked'} as expected`,
      m.docked === s.docked, `docked=${m.docked}`);

    // 2) Branch-specific panel placement.
    if (s.branch === 'center-stage') {
      // Right dock: equidistant between the banner bottom and the STAGE
      // bottom (the right-docked log no longer spans the bottom edge).
      const gapAbove = m.unitTop - m.bannerBottom;
      const gapBelow = m.stageH - (m.unitTop + m.unitH);
      check(tag(s) + 'equal gaps banner-bottom / stage-bottom',
        near(gapAbove, gapBelow),
        `above=${gapAbove.toFixed(1)}px below=${gapBelow.toFixed(1)}px unitH=${m.unitH.toFixed(1)}px`);
      check(tag(s) + 'unit does not overlap banner',
        m.unitTop >= m.bannerBottom - TOL,
        `unitTop=${m.unitTop.toFixed(1)}px bannerBottom=${m.bannerBottom.toFixed(1)}px`);
    } else if (s.branch === 'pin') {
      // Below 636: top-pinned at banner bottom + 16 (the canvas top band's
      // live value); it may clip at the stage bottom — by decision, no guard.
      check(tag(s) + 'panel top-pinned at banner + 16 (H < 636)',
        near(m.unitTop - m.bannerBottom, 16),
        `unitTop=${m.unitTop.toFixed(1)}px bannerBottom=${m.bannerBottom.toFixed(1)}px gap=${(m.unitTop - m.bannerBottom).toFixed(1)}px`);
    } else if (s.branch === 'short-center') {
      // Bottom-dock with the space SHORTER than the 554px unit: the
      // SHORT layout. The container top-pins at banner + 16 (the live top
      // band) and spans down to the log top − 16; the single panel is
      // vertically centered inside that span (containerH_live < unitH).
      check(tag(s) + 'short layout: container top-pinned at banner + 16',
        near(m.unitTop, m.bannerBottom + 16) && m.unitH_live < m.unitH,
        `unitTop=${m.unitTop.toFixed(1)}px bannerBottom=${m.bannerBottom.toFixed(1)}px containerH=${m.unitH_live.toFixed(1)}px cardSum=${m.unitH.toFixed(1)}px`);
      check(tag(s) + 'container spans down to the log top − 16',
        near(m.unitTop + m.unitH_live, m.logTop - 16),
        `unitBottom=${(m.unitTop + m.unitH_live).toFixed(1)}px logTop−16=${(m.logTop - 16).toFixed(1)}px`);
      check(tag(s) + 'the single (face) panel is centered in the container',
        near(m.faceTop - m.unitTop, (m.unitH_live - m.faceH) / 2),
        `faceTop−unitTop=${(m.faceTop - m.unitTop).toFixed(1)}px (span−faceH)/2=${((m.unitH_live - m.faceH) / 2).toFixed(1)}px`);
    } else {
      // Bottom dock: equidistant between the banner bottom and the log
      // wrapper's top edge (equal gaps), clamped off the banner.
      const gapAbove = m.unitTop - m.bannerBottom;
      const gapBelow = m.logTop - (m.unitTop + m.unitH);
      check(tag(s) + 'equal gaps above/below unit',
        near(gapAbove, gapBelow),
        `above=${gapAbove.toFixed(1)}px below=${gapBelow.toFixed(1)}px unitH=${m.unitH.toFixed(1)}px`);
      check(tag(s) + 'unit does not overlap banner',
        m.unitTop >= m.bannerBottom - TOL,
        `unitTop=${m.unitTop.toFixed(1)}px bannerBottom=${m.bannerBottom.toFixed(1)}px`);
    }

    // 3) The canvas rect is unaffected: its top stays at banner + 16 in ALL
    //    branches, whether the panel moves or not.
    check(tag(s) + 'canvas top stays at banner + 16',
      near(m.canvasTop, m.bannerBottom + 16) && near(m.canvasTopBand, m.bannerBottom + 16),
      `canvasTop=${m.canvasTop.toFixed(1)}px expected=${(m.bannerBottom + 16).toFixed(1)}px`);

    await page.close();
  }

  await browser.close();
  console.log(results.join('\n'));
  const ok = results.every(r => r.startsWith('PASS'));
  console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
  if (!ok) process.exitCode = 1;
})().catch(e => { console.error('FATAL:', e); process.exit(1); });
