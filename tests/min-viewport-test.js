/**
 * tests/min-viewport-test.js — the minimum-viewport guard:
 *
 *   When the VIEWPORT (window.innerWidth/innerHeight) is below MIN_STAGE_W /
 *   MIN_STAGE_H (390 / 316 — device-derived values, see the constants in
 *   index.html) in EITHER dimension, a full-screen message (a SIBLING of
 *   #stage, so it shows while the stage is hidden) covers the app:
 *     line 1: "Screen is too small for this app"
 *     line 2: "Minimum requirement: w=390px, h=316px"
 *   and #stage is hidden with `visibility: hidden` (NOT display:none —
 *   getBoundingClientRect must keep working so the per-frame layout code
 *   stays harmless, and the app reappears instantly on grow-back).
 *
 *   The guard is BIDIRECTIONAL (like the 784 band): boot check + the existing
 *   window resize path; crossing either way toggles immediately (a mode
 *   switch — no animation). While hidden the rAF/render loop keeps running
 *   and the stage rect is unchanged (visibility doesn't affect layout), so
 *   growing back restores the app with the layout intact and the cube
 *   still rendering.
 *
 *   Viewports (stage = min(100vw,1366) x min(100dvh,1276), so below the
 *   caps the stage equals the viewport):
 *     - 389x400 (width below)   -> message visible, stage hidden
 *     - 400x315 (height below)  -> message visible, stage hidden
 *     - 300x300 (both below)    -> message visible, stage hidden
 *     - 390x316 (boundary)      -> app visible, message hidden
 *     - 400x400 (above)         -> app visible, message hidden
 *     - bidirectional resize: 390x316 -> 300x300 (message) -> 400x400
 *       (app back, layout intact, cube still rendered)
 *
 * Needs: Node, Playwright + Chromium.  Run: `node tests/min-viewport-test.js`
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

const LINE1 = 'Screen is too small for this app';
const LINE2 = 'Minimum requirement: w=390px, h=316px';

const scenarios = [
  { w: 389, h: 400, guard: true,  desc: 'width below (389x400)' },
  { w: 400, h: 315, guard: true,  desc: 'height below (400x315)' },
  { w: 300, h: 300, guard: true,  desc: 'both below (300x300)' },
  { w: 390, h: 316, guard: false, desc: 'boundary (390x316)' },
  { w: 400, h: 400, guard: false, desc: 'above (400x400)' },
];

// Guard state + (when the app is visible) the live layout, mirroring how
// applyCanvasRect computes the bands.
function measure(page) {
  return page.evaluate(() => {
    const stage = document.getElementById('stage');
    const sr = stage.getBoundingClientRect();
    const msg = document.getElementById('minvp-message');
    const lines = Array.from(msg.children).map(p => p.textContent);
    const bands = window.__RUBIKS__.canvasBands();
    const box = window.__RUBIKS__.cubeBox();
    return {
      msgShown: getComputedStyle(msg).display !== 'none' && msg.classList.contains('show'),
      msgLines: lines,
      stageVisibility: getComputedStyle(stage).visibility,
      stageDisplay: getComputedStyle(stage).display,
      stageH: sr.height,
      // The stage box must survive the hide (getBoundingClientRect works
      // with visibility:hidden) — the rect is unchanged by the hide.
      stageRect: { w: sr.width, h: sr.height },
      canvasTop: bands.top,
      canvasBottom: bands.bottom,
      cubeSize: [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]],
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

  // --- Static scenarios: one page at a time, from the boot check.
  for (const s of scenarios) {
    const page = await browser.newPage({ viewport: { width: s.w, height: s.h } });
    await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
    await page.waitForFunction(() => window.__RUBIKS__ && window.__RUBIKS__.ready === true, { timeout: 120000 });
    await page.waitForTimeout(300); // let the double-rAF startup decision settle
    const m = await measure(page);
    const tag = `[${s.desc}] `;

    if (s.guard) {
      check(tag + 'message visible', m.msgShown, `shown=${m.msgShown}`);
      check(tag + 'line 1 exact', m.msgLines[0] === LINE1, `line1="${m.msgLines[0]}"`);
      check(tag + 'line 2 exact', m.msgLines[1] === LINE2, `line2="${m.msgLines[1]}"`);
      check(tag + 'stage hidden via visibility (NOT display:none)',
        m.stageVisibility === 'hidden' && m.stageDisplay === 'block',
        `visibility=${m.stageVisibility} display=${m.stageDisplay}`);
      check(tag + 'stage rect survives the hide (layout untouched)',
        near(m.stageRect.w, s.w, 1) && near(m.stageRect.h, s.h, 1),
        `rect=${m.stageRect.w.toFixed(0)}x${m.stageRect.h.toFixed(0)}px expected=${s.w}x${s.h}px`);
    } else {
      check(tag + 'message hidden', !m.msgShown, `shown=${m.msgShown}`);
      check(tag + 'stage visible', m.stageVisibility === 'visible', `visibility=${m.stageVisibility}`);
      check(tag + 'layout ran (canvas top band = banner + 16, right dock)',
        m.canvasTop > 60 && m.canvasBottom >= 0,
        `canvasTop=${m.canvasTop.toFixed(1)}px canvasBottom=${m.canvasBottom.toFixed(1)}px`);
      check(tag + 'cube rendered (non-degenerate bounding box)',
        m.cubeSize.every(d => d > 1), `size=[${m.cubeSize.map(d => d.toFixed(1)).join(',')}]`);
    }
    await page.close();
  }

  // --- Bidirectional resize: 390x316 (app) -> 300x300 (message) -> 400x400
  //   (app back). Crossing either way toggles immediately; on grow-back the
  //   layout is intact and the cube is still rendered (the rAF loop never
  //   stopped and the stage rect never changed).
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 316 } });
    await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
    await page.waitForFunction(() => window.__RUBIKS__ && window.__RUBIKS__.ready === true, { timeout: 120000 });
    await page.waitForTimeout(300);
    const tag = '[bidirectional resize 390x316 -> 300x300 -> 400x400] ';

    let m = await measure(page);
    check(tag + 'starts visible at 390x316', !m.msgShown && m.stageVisibility === 'visible',
      `shown=${m.msgShown} visibility=${m.stageVisibility}`);
    const before = m; // capture the whole measurement (bands + cube box)

    await page.setViewportSize({ width: 300, height: 300 });
    await page.waitForTimeout(100);
    m = await measure(page);
    check(tag + 'message up at 300x300 (toggle immediately, both lines)',
      m.msgShown && m.msgLines[0] === LINE1 && m.msgLines[1] === LINE2,
      `shown=${m.msgShown}`);
    check(tag + 'stage visibility-hidden at 300x300',
      m.stageVisibility === 'hidden' && m.stageDisplay === 'block',
      `visibility=${m.stageVisibility} display=${m.stageDisplay}`);
    check(tag + 'stage rect shrunk to the viewport (visibility kept layout live)',
      near(m.stageRect.w, 300, 1) && near(m.stageRect.h, 300, 1),
      `rect=${m.stageRect.w.toFixed(0)}x${m.stageRect.h.toFixed(0)}px`);

    await page.setViewportSize({ width: 400, height: 400 });
    await page.waitForTimeout(300);
    m = await measure(page);
    check(tag + 'app back at 400x400 (message down, stage visible)',
      !m.msgShown && m.stageVisibility === 'visible',
      `shown=${m.msgShown} visibility=${m.stageVisibility}`);
    check(tag + 'layout intact (canvas band re-measured at the new size)',
      m.canvasTop > 60 && m.canvasBottom >= 0 && near(m.stageRect.w, 400, 1),
      `canvasTop=${m.canvasTop.toFixed(1)}px rectW=${m.stageRect.w.toFixed(0)}px`);
    // The cube's Box3 is in WORLD space, so its size is viewport-independent:
    // unchanged (within tolerance) from before the shrink proves the scene
    // kept rendering through the whole hide/reshow cycle.
    check(tag + 'cube still rendered (world bounding box unchanged from before)',
      m.cubeSize.every((d, i) => d > 1 && near(d, before.cubeSize[i], 0.5)),
      `now=[${m.cubeSize.map(d => d.toFixed(1)).join(',')}] before=[${before.cubeSize.map(d => d.toFixed(1)).join(',')}]`);
    await page.close();
  }

  await browser.close();
  console.log(results.join('\n'));
  const ok = results.every(r => r.startsWith('PASS'));
  console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
  if (!ok) process.exitCode = 1;
})().catch(e => { console.error('FATAL:', e); process.exit(1); });
