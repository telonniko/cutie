# Tests

Headless test scripts for **Cutie** — the single-file Rubik's Cube solver. None
of these are needed to *use* the app (double-click `index.html` in a browser);
they verify the cube math and exercise the UI. Run everything from the
**project root**.

The screenshot capture harness lives in `../tools/` (see `../tools/README.md`)
— it is not a test. The tracked gallery images (`docs/screenshots/`) are the
seven iPhone Pro Max shots rendered with the same headless pattern.

## Naming convention

Every script is named `<subject>-test.js` (e.g. `press-test.js`,
`cube-core-test.js`). There is no build or test runner: each script is run
directly with Node and prints a `PASS`/`FAIL` report (a non-zero exit code on
any failure), so they double as smoke tests and as CI gates.

| Script | What it does | Needs | Run it with |
| --- | --- | --- | --- |
| `cube-core-test.js` | Unit-tests the cube-core math | Node, `cubejs` | `npm run verify` or `node tests/cube-core-test.js` |
| `cursor-test.js` | Tests the Move-Log "cursor" model | Node, `cubejs` | `npm run verify:cursor` or `node tests/cursor-test.js` |
| `press-test.js` | Keyboard-shortcut tests — the `T`/`C` drawer toggles (tall layout: the whole unit) and `Alt`/`Option` half turns | Node, Playwright + Chromium | `node tests/press-test.js` |
| `click-test.js` | Mouse-event / click tests — face-button pressed states + actions, the drawer tabs (tall layout: either tab toggles the whole unit) | Node, Playwright + Chromium | `node tests/click-test.js` |
| `drawers-test.js` | Unified-drawer width-threshold tests — 41 checks: startup state on both tabs' `aria-expanded` (open > 750px wide, closed ≤ 750px, incl. the 1366px width cap), the exact 750/751 boundary, tab toggling (alternating which tab closes/opens), Scramble/Solve auto-hide | Node, Playwright + Chromium | `node tests/drawers-test.js` |
| `drawer-mode-test.js` | Unified-drawer TALL/SHORT layout — 116 checks: `computeDrawerLayout()` classification at device heights, tall-mode open via the control tab AND `c`, short-mode open/close/swap state machine (crossfade, exclusive panels, active tab), tabs ride the slide (shared x, peek 6 / open 194), rapid-key settle, 440×661 short centering, layout transitions preserve the state, move-add flip, reduced-motion parity | Node, Playwright + Chromium | `npm run test:drawermode` or `node tests/drawer-mode-test.js` |
| `panel-center-test.js` | Drawer-unit vertical placement — 26 checks across 6 viewports: centered between the banner and the Move Log top when the stage is taller than 660px (incl. the height cap), centered between the banner and the stage bottom at 660 (right dock), the 661 short-centering branch (container at the top band, single panel centered inside), top-pinned below 636; the canvas top never moves with the panel | Node, Playwright + Chromium | `node tests/panel-center-test.js` |
| `log-dock-test.js` | Right-docked Move Log band — 188 checks: in-band (stage height ≤ 660, no lower bound — 660/659/654/636/400, wide 1440×654) the log docks right (card top banner + 16, 16px insets, headerless, canvas right inset 16 + card width, bottom reservation 0); out-of-band (661/699) the bottom dock stands; columns grow with widths 58→160 (four populated scenarios, banner-gone perCol below 636), no scroll while it fits; 12px symmetric edge padding; 660→640 column re-split; 654→661→654 re-dock/undock; undock re-flattens the split; in-band empty placeholder (vertical, centered, aria-hidden; hidden at 1+ moves; restored by Reset); panel placement at 660/600 | Node, Playwright + Chromium | `npm run test:logdock` or `node tests/log-dock-test.js` |
| `min-viewport-test.js` | 390×316 minimum-viewport guard — stage hidden + `#minvp-message` overlay below the minimum in either dimension, instant reappear when the viewport grows back (bidirectional, boot + resize) | Node, Playwright + Chromium | `node tests/min-viewport-test.js` |
| `banner-hide-test.js` | Top-banner auto-hide below 636px — first interaction slides it out (canvas top band, right-docked log top and pinned panel top track 68 → 16), exact 635/636 boundary pair, resize re-show + re-arm, disarm around the min-viewport guard | Node, Playwright + Chromium | `node tests/banner-hide-test.js` |
| `step-buttons-test.js` | "← Step" / "Step →" enable/disable tracking with the cursor | Node, Playwright + Chromium | `npm run test:step` or `node tests/step-buttons-test.js` |
| `move-limits-test.js` | Move Log 36-move cap: 37th turn refused with a toast, undo frees a slot, an over-36-move solve is refused (log + cube untouched), scramble still 18–24 | Node, Playwright + Chromium | `node tests/move-limits-test.js` |

## Prerequisites

Install the dev dependencies from the project root:

```bash
npm install                          # installs the devDependencies (cubejs, playwright)
npx playwright install chromium      # downloads the headless Chromium binary
```

`cubejs` and `playwright` are declared in `package.json` under
`devDependencies`, so a plain `npm install` is enough — there is no need for
`npm install --save-dev …` (that would just re-pin the versions and drift the
lockfile). Note that a *production* install (`npm install --omit=dev`) skips
these, since they are dev-only.

- `cube-core-test.js` and `cursor-test.js` need **`cubejs`** (a devDependency,
  used only by the tooling — the app itself loads cubejs from a CDN). They run
  the cube-core math in a fresh Node VM context, so they need no browser.
- `press-test.js`, `click-test.js`, `drawers-test.js`, `drawer-mode-test.js`,
  `log-dock-test.js`, `min-viewport-test.js`, `banner-hide-test.js`, and
  `panel-center-test.js` need **Playwright** and a headless Chromium. They drive the real `index.html` via
  the `window.__RUBIKS__` test hook.

Each script resolves the project root relative to its own location
(`path.join(__dirname, '..')`), so it works from `tests/` without any path
tweaking.

## cube-core-test.js

Proves that the cube-core geometry inlined in `index.html` exactly matches
cubejs's model. It:

1. extracts the code between the `// === CUBE:START ===` /
   `// === CUBE:END ===` sentinels in `index.html`,
2. evaluates it in a fresh Node VM context (the core has **no DOM/Three.js
   dependencies** — it is pure math),
3. compares `readFaceletString()` output to `Cube.fromString/asString` and runs
   full solve round-trips through cubejs.

The core must stay between those two sentinels for this to work.

## cursor-test.js

Headless simulation of the Move-Log "cursor" model. It proves that:

1. stepping back/forward moves the cursor (the cube always reflects
   `moves[0..cursor-1]`);
2. a face-turn branches from the cursor (discards future moves, appends the new
   one);
3. `solve()` always solves the cube regardless of where the cursor is,
   discarding any future moves and appending the solution.

Runs the cube-core math in a fresh Node VM context (no browser).

## press-test.js

Keyboard-shortcut tests for the cube UI:

- `C` toggles the drawer open/closed, and `T` toggles it too — on the test's
  wide 1440×900 viewport (tall layout) both keys drive the whole unit, so each
  press flips both tabs' `aria-expanded` together.
- `Alt`/`Option` + a face key performs a 180° half turn (two `Alt+U` return
  to solved; `Shift` remains the prime modifier).

Drives the real `index.html` in headless Chromium via the `window.__RUBIKS__`
test hook.

## click-test.js

Playwright-driven tests for the face-button mouse/click behavior (the
left-edge controls):

- Three columns of buttons: clockwise quarter turns (`U…B`),
  counter-clockwise quarter turns (`U'…B'`), and half-turns (`U2…B2`).
- Each button is one fixed move; labels are fixed (no `Shift`-driven prime
  preview, no ambient repaint).
- Pressed (depressed) visual state on pointer down, restored on up.
- A single click on a quarter or prime button turns 90° immediately (no
  deferral, no double-click detection); a half-turn button turns 180°.
- The drawer hides behind its two tabs (the unified drawer — one container,
  two panels); in the tall layout at the test's wide viewport either tab
  toggles the whole unit, so both tabs are exercised (control tab, then face
  tab) — works on iPad with no keyboard.
- The `#btn-reset` button lives in the left-edge control drawer, so the
  test opens that drawer before clicking it (a no-op at the test viewport,
  where it starts open).
- The pressed-state screenshot is written to the git-ignored `tmp/` directory.

Drives the real `index.html` in headless Chromium via the `window.__RUBIKS__`
test hook.

## drawers-test.js

Playwright-driven tests for **the unified drawer's width threshold** (left
edge; 41 checks). The rule is a width test on the `#stage` element's width
(min(100vw, 1366px) — identical to the window width below the cap): at
**750px or narrower** the drawer starts **closed** and clicking **Scramble**
or **Solve** slides it away first (auto-hide) so the cube animation stays
visible; **above 750px** it starts **open** and the clicks leave it open.
Each of the five scenarios asserts the startup state on **both** tabs' (the
face tab and the control tab — in the tall layout the tabs always agree)
`aria-expanded`, toggles the unit via the tabs (alternating which tab closes
and which opens, so each tab is exercised as a closer AND opener across
scenarios), clicks the action button, and reads both tabs' `aria-expanded` to
confirm the result:

- narrow viewport (440×840): Scramble and Solve **auto-hide** it.
- wide viewport (1440×900): Scramble and Solve **leave it open**.
- exact boundary: 750 wide → **closed**, 751 wide → **open**.
- width cap (1366×900 — the stage at its 1366px cap): starts **open**.

Resizing the stage does not re-evaluate the drawer's open/closed state (only
the canvas band is re-measured from the drawer's live position — the
TALL/SHORT layout decision does re-evaluate on every pass; see
drawer-mode-test.js), so the tests pin the startup/click-time boundary rather
than any resize behavior.

The bottom Move Log panel is always visible — it has no drawer state and is not
part of these tests.

Drives the real `index.html` in headless Chromium via the `window.__RUBIKS__`
test hook.

## drawer-mode-test.js

Playwright-driven tests for **the unified drawer's TALL/SHORT layout** (116
checks). The layout rule (`computeDrawerLayout()` in `index.html`, a pure
function re-evaluated in every layout pass — boot, resize, banner hide/show
settle, log height change): effTop = live banner bottom (0-clamped) + 16;
effBottom = the bottom-docked log card's top − 16, or stage bottom − 16 while
right-docked (stage height ≤ 660); the ~554px unit (face 286 + 4 gap + control
264, live-measured) fits — and the layout is **tall** — when
effBottom − effTop ≥ the unit height, **short** otherwise. TALL: both panels
+ both tabs, state `closed`/`open`, either tab or `T`/`C` toggles the unit.
SHORT: one panel at a time, vertically centered in the container, state
`closed`/`face`/`control` — `T`/face-tab and `C`/control-tab are exclusive
(the other panel's key swaps with a ~200ms crossfade, clamped entrance
offset; the open panel's key closes). Both tabs are ALWAYS present (both
layouts), sharing one column at the cards' right edge + the 6px gap, heights
(containerH − 4)/2, riding the single slide. Scenarios:

- Layout classification at the key device heights (316/330 short with the
  banner hidden; 654 tall; 699 short with and without 36 moves; 795 tall with
  and without 36 moves; 934/1043/1276 tall — the stage is capped at
  1366×1276).
- Tall-mode open: the CONTROL tab click AND the `c` key both open both panels
  as one unit (both tabs `aria-expanded=true`; open x = cards' right edge + 6
  = 194), and close the same way.
- Short-mode open/close/swap (728×316): starts closed; `t` opens the face
  panel, `c` swaps to control (crossfade), `c` again closes — the same via tab
  clicks; per-panel `aria-expanded`, the active-tab highlight, the hidden
  panel `.panel-hidden` + `inert`, and the canvas left band follows the open
  card's right edge (+16).
- Rapid key mashing / mid-slide re-toggle (t-c-t-c ~25ms apart) settles to
  exactly the alternating rule's state, with aria, hidden/inert, active tab,
  rest positions and the canvas band all consistent.
- The tabs: both always present, shared x (peek 6 closed / 194 open),
  vertical writing-mode, (containerH − 4)/2 heights, 4px gap, within the
  stage — riding the slide in both modes.
- Bottom-dock short centering just above the 660 boundary (440×661): the log
  bottom-docks, the layout is short, the container pins at the top band
  (banner + 16 = 68) and the single panel centers inside it, clear of the log
  card.
- Layout transitions preserve the open state: tall→short (resize 795→316, unit
  open) collapses to the `face` panel; short→tall (resize 316→900, a panel
  open) expands to `open`; closed stays closed.
- Move-add layout flip: 440×750 boots tall (empty log), 36 moves grow the
  bottom-docked log and flip it to short, with the panel clear of the log
  card.
- Reduced-motion endpoint parity: under `reducedMotion: 'reduce'` the app
  still slides, but the settled position is exact (rest edge, band = edge +
  16).

Drives the real `index.html` in headless Chromium via the `window.__RUBIKS__`
test hook (`drawerState()` reports layout/state).

## panel-center-test.js

Playwright-driven tests for **the drawer unit's vertical placement** (26
checks). `applyCanvasRect` pins the drawer container's top per stage height
and the drawer's live layout, in branches keyed on the log's dock (the old
single 790px threshold is deleted): stage height **> 660px** (bottom-docked
log) → the unit is **vertically centered** between the top banner's bottom
edge and the Move Log card's top edge (equal gaps, clamped so it never
overlaps the banner); stage height **660 or below** (right-docked log) and
**≥ 636px** (`PANEL_FIT_MIN`) → the unit is **centered** between the banner
bottom and the **stage bottom** (the right-docked log no longer spans the
bottom edge, so the whole stage height is available); **below 636** → the
container is **top-pinned** at banner + 16px; and the **short layout** pins
the container at the top band with the single panel centered inside it. The
canvas rect must **not** follow the panel: in every branch its top stays at
banner + 16px. Six viewports are tested — 1440×900 and 1440×1366 (stage
capped at 1276 — the bottom-dock centering branch, incl. the height cap),
440×800 (bottom dock, unclamped), 440×660 (the boundary in the right-dock
branch), 440×661 (bottom dock just above the band: space < 554 → the
short-centering branch) and 440×635 (right dock below 636: top-pinned); the
1440-wide scenarios start the drawer open, the 440-wide ones closed (only the
top placement is asserted, which is transform-invariant).

Drives the real `index.html` in headless Chromium via the `window.__RUBIKS__`
test hook.

## log-dock-test.js

Playwright-driven tests for **the right-docked Move Log band** (188 checks).
`applyCanvasRect` re-docks the Move Log (the same card — no duplicate element)
from the stage's bottom edge to its **right edge** in a height-only,
width-independent band — stage height **≤ 660px** (inclusive, no lower bound):
the card sits 16px below the banner bottom, 16px from the stage's right edge
and bottom, **headerless** (the header row is hidden in-band, still in the
DOM), and its width is JS-driven — 34·cols + 24 = 58/92/126/160/194px for
1–5 columns. The buttons fill **columns top→bottom** (explicit `.log-col`
wrappers, 32px buttons, 2px gaps, 31px pitch, 12px symmetric edge padding),
`perCol = floor(#move-log clientHeight / 31)` (clientHeight = stageH − 84
with the banner in view; once the banner auto-hides below 636 it is
stageH − 40), `cols = min(max(ceil(moves / perCol), 1), 5)` — 1 column at 0
moves, capped at 5. While the moves fit there is **no scrollbar**
(`overflow: hidden`); the internal vertical scroll fallback (`.log-scroll`)
engages only when `moves > 5 × perCol` — below a ≈332px stage with the banner
in view (≈288px with it hidden) — a defensive fallback below the 316px
minimum-viewport guard. The canvas wrap's right inset becomes 16px + the
card's live width (re-measured on column-count change) and its bottom
reservation drops to 0. Out-of-band (above 660) the bottom dock stands. All
placement is asserted through real rects, stage-relative (the canvas wrap via
`__RUBIKS__.canvasBands()`, the card, columns and buttons via
`getBoundingClientRect()`). Scenarios:

- band boundary: 440×660 → **right dock** (660 ≤ 660, inclusive); 440×659 →
  **right dock** (just inside); 440×661 → **bottom dock** (just out, header
  visible again); 440×699 → **bottom dock** (iPhone SE portrait — now out of
  the band); 440×900 → **bottom dock** (well above).
- no lower bound: 440×400 → **right dock** (below 636, the drawer's short
  layout is in play).
- height-only rule: 1440×654 (a wide stage) → **right dock**.
- column growth (populated log): 440×660 with 22 moves → perCol 18 → 2
  columns, 92px card; 440×636 with 36 → perCol 17 → 3 columns, 126px; below
  636 the first move press also auto-hides the banner, so perCol is the
  banner-gone value — 440×450 with 36 → perCol 13 → 3 columns, 126px; 440×400
  with 36 → perCol 11 → 4 columns, 160px, no scroll (36 ≤ 4×11 = 44) — each
  asserting top→bottom fill, 32px buttons, 12px symmetric edge padding, no
  scroll while it fits, and canvas right = 16 + live card width with bottom
  reservation 0.
- width transition: 440×660 → 440×640 with 36 moves → re-measures from 2
  columns (92px) to 3 columns (126px) — the explicit `.log-col` re-split, the
  canvas right band re-measured and the cube re-centered.
- resize crossing the band: 440×654 → 440×661 → 440×654 → re-dock/undock at
  the 660 threshold.
- undock with moves: 440×654 + 36 moves (2 `.log-col` columns) → 440×800
  (flat `.move-btn` bottom-dock rows — no stale columns) → 440×654 (the
  column split returns) — the regression test for stale splits.
- empty placeholder (in-band): at 0 moves the SAME `#log-empty` element shows
  ONLY its short "No moves yet." span, vertically
  (`writing-mode: vertical-rl`), centered in the card, `aria-hidden`
  (decorative), with the counter still reading "0 moves" (hidden — single
  source); at 1+ moves it is hidden; the bottom dock keeps the full
  sentence, readable (no `aria-hidden`).
- reset restores the placeholder: 440×654 — 0 moves (shown) → 36 moves
  (hidden) → Reset via key `0` (`resetCube` → `resetMoves` → `renderMoves`,
  the single render path) → shown + vertical + centered again. The 36-move
  cap path never touches the log, so clear is the only path that must restore
  it.
- panel placement: 440×660 → centered between the banner bottom and the stage
  bottom (unit top ≈ 79, tight ±0.5); 440×600 → top-pinned at banner + 16
  (clipping the stage bottom — by decision, no guard).

Drives the real `index.html` in headless Chromium via the
`window.__RUBIKS__` test hook.

## min-viewport-test.js

Playwright-driven tests for **the 390×316 minimum-viewport guard**
(`checkMinViewport()` in `index.html`, bidirectional). Below `MIN_STAGE_W` ×
`MIN_STAGE_H` (390 × 316 — derived from the supported device list below) in
**either** dimension the stage is hidden (`visibility: hidden` — its rect
keeps measuring, so the layout code stays harmless) and the `#minvp-message`
sibling (a `role="status"` full-screen overlay) covers the screen with its
two-line "screen too small" message — the second line overwritten at boot
from the two constants. Growing the viewport back above the minimum in both
dimensions reappears the stage instantly — asserted at boot and across resize
crossings both ways.

Drives the real `index.html` in headless Chromium via the
`window.__RUBIKS__` test hook.

## banner-hide-test.js

Playwright-driven tests for **the top banner's auto-hide below stage height
636** (`PANEL_FIT_MIN`). When the stage height H < 636 the banner AUTO-HIDES
on the first key press or pointer interaction (one-shot, document-level
capture — the same pattern as the drag-hint dismiss); "hide" slides it out of
view (`translateY(-100%)`, ~.3s ease, reduced motion → snap) while it stays in
the DOM, so the status/move-counter updates keep running. `applyCanvasRect`
reads the banner's LIVE rect (0-clamped), so the canvas top band, the
right-docked log top and the (pinned-branch) panel top all follow the slide:
≈68px with the banner in view, ≈16px with it offscreen. Scenarios:

- 440×600 (H < 636): boot visible → keydown hides (all three tops ≈ 16) →
  moves still count with the banner offscreen → resize 600 → 700 (banner
  back, canvas top ≈ 68; the log leaves the right-dock band — its max is 660
  — so it bottom-docks and the drawer goes SHORT: the container top-pins at
  banner + 16 and the single panel centers inside it) → 700 → 600 (the NEXT
  interaction — a pointerdown — hides it again).
- 440×635 (one px below fit): the first interaction hides the banner.
- 440×636 (exactly at `PANEL_FIT_MIN`): interactions do NOT hide it.
- 440×637: interactions (keydown + pointerdown) leave it in view.
- 300×300 → 400×600: a keydown while the min-viewport guard is up (H < 636)
  must NOT hide the banner behind the opaque overlay; after growing back the
  banner is still in view and the next interaction hides it (disarm/re-arm
  around the guard).

Drives the real `index.html` in headless Chromium via the
`window.__RUBIKS__` test hook.

## step-buttons-test.js

Playwright-driven tests for the **"← Step" / "Step →" enable/disable** state. The
buttons disable when the Move Log has no move left to apply in that direction —
"← Step" while the cursor is at 0 (nothing applied to undo), "Step →" while the
cursor is at the end of the log (nothing future to replay) — and re-enable as the
cursor moves. It also proves a **Scramble/Solve does not flicker the buttons
mid-sequence**: the flags are left untouched while the batch animates and refreshed
once when it drains. Checks, in order:

- Fresh log / after Reset: **both** buttons disabled.
- After one applied move: "← Step" enabled, "Step →" disabled.
- Stepped back to the start: "← Step" disabled, "Step →" enabled.
- Stepped to the end: "← Step" enabled, "Step →" disabled.
- Mid-sequence Scramble: buttons left untouched (no flicker); after it settles,
  "← Step" enabled and "Step →" disabled.
- In the middle of a long log: **both** enabled; walked all the way back, "← Step"
  disables again; Reset re-disables both.

The disabled flags are read straight from the buttons' `disabled` DOM property
(works whether or not the control drawer is open), and the test runs at 3× speed
so the random 18–24 move scramble drains within its wait timeout.

Drives the real `index.html` in headless Chromium via the `window.__RUBIKS__`
test hook.

## The `window.__RUBIKS__` test hook

The app exposes a `window.__RUBIKS__` hook for headless testing and screenshot
capture: it is a **capture/sync bridge, not a state driver** — it no longer
applies moves, so the captures reflect what the app actually does. It provides
`ready` / `status` getters, `setCamera`, `renderFrame` (raw RGBA pixels from the
GL back buffer, bypassing the unreliable 2D-canvas sync in headless Chromium),
`setPixelRatio`, `syncLog` to render the Move Log instantly, `canvasBands`
(the empty-space canvas rect plus the measured bands — `right` and `bottom` are
band-aware: the right inset is 16 + the docked card's width and the bottom
reservation is 0 while the log is right-docked), `isSolved`, `drawerState`
(the live drawer layout/state — tall `open`/`closed`, short
`face`/`control`/`closed`) and
`waitUntilIdle`. State changes go through the real UI (clicking the
Scramble/Solve buttons), so tests reflect the app's current behavior. The
Playwright tests above rely on it.


## Device Dimensions

This app is expected to work on the following devices, in both orientations.

**iPhone SE**
- landscape: w=728px, h=316px
- portrait:  w=390px, h=699px

**iPhone Pro Max**
- landscape: w=832px, h=330px
- portrait:  w=440px, h=795px

**iPad Mini**
- landscape: w=1133px, h=654px
- portrait:  w=744px,  h=1043px

**iPad Pro**
- landscape: w=1366px, h=934px
- portrait:  w=1024px, h=1276px
