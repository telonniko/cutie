# Cutie — 3D Interactive Rubik's Cube Solver

Cutie is a complete, single-file HTML application (`index.html`) that renders a
3D, interactive 3×3×3 Rubik's Cube simulation in the browser. It runs 100%
client-side with no external backend, and every library is loaded from a CDN.

---

## 1. Library Loading

- **Tailwind CSS** v4 (via the browser Play CDN build).
- **Three.js** (latest) as an **ES module** from a CDN — the app script is
  `type="module"` and re-exports it as `window.THREE` (three.js is ESM-only
  after r150).
- **cubejs** (v1.3.2) via two classic `<script>` tags (cube.js + solve.js) that
  attach `window.Cube`. No npm install needed for the app itself.

---

## 2. Visuals & Rendering

### Scene & camera
- Dark scene background (`0x0f172a` — slate-900, the same color the body uses as
  its page background, which is what makes the stage's letterbox seamless).
  Renderer uses `alpha: true` and `preserveDrawingBuffer: true` so the cube can be
  composited over the DOM in screenshots.
- `PerspectiveCamera` with 38° FOV at a 3/4 view (home position `(6.5, 5.5, 8.5)`).
- Physically-based lighting (post-r155): ambient (`2.8`) + a key directional light
  (`3.3`) with PCFSoft shadow map (1024×1024) + a cool fill light
  (`0x88aaff`, `1.1`). A soft ground plane (`ShadowMaterial`, opacity `0.28`) at
  `y = -3.4` catches a drop shadow.
- Since three.js r155, light intensities are ~π× the old "legacy" values.

### Stage & empty-rectangle canvas
- **The stage (`#stage`)** is the bounding box the ENTIRE app lives in:
  `position: fixed; inset: 0; margin: 0 auto` with
  `width: min(100vw, 1366px)`, `height: min(100dvh, 1276px)`,
  `overflow: hidden`. The height uses **100dvh (dynamic viewport height)**
  rather than `100vh`, so on mobile the stage tracks the *visible* area as
  the browser's toolbars collapse/expand instead of being pushed off the
  bottom of the screen by them. It is **horizontally centered and
  TOP-anchored** — flush with the viewport top, so when the viewport is
  taller than 1276px the letterbox margin appears
  at the **bottom only** (and on the sides whenever the viewport is wider than
  1366px). Below the caps the stage IS the viewport and behaviour is
  unchanged. Below the minimum — viewport under **390px wide or 316px tall**
  (`MIN_STAGE_W` / `MIN_STAGE_H`, derived from the supported device list, see
  `tests/README.md`) — the stage is hidden (`visibility: hidden`, so its rect
  keeps measuring and the layout code stays harmless) and an opaque sibling
  `#minvp-message` (`role="status"`) covers the screen with a two-line
  "screen too small" message (its second line is overwritten at boot from the
  two constants). `checkMinViewport()` toggles the guard **bidirectionally**
  at boot and on every resize, so the app reappears instantly when the
  viewport grows back. The body is `bg-slate-900` — the SAME color as the scene clear
  color (`0x0f172a`) — so the letterbox margins are seamless (no visible
  edge). All chrome is anchored **inside** the stage (`absolute`, never
  `fixed`), and the renderer, camera, and all projection math use the
  stage/canvas rects, never the viewport's.
- **The canvas (`#canvas-wrap`) fills the stage's EMPTY space**, not the whole
  stage: the stage minus three chrome bands, each carrying a **16px clearance**
  (the cube must never sit under a band), every piece computed from the real
  DOM/CSS at runtime:
  - **TOP** — the banner's actual height (its rect, measured **live** — read
    every layout pass and top 0-clamped, so the banner's auto-hide slide below
    636px reserves negative space never; §5 *Banner auto-hide*) + 16px —
    ≈68px with the banner in view, ≈16px with it slid out.
  - **LEFT** — closed drawer: the face tab's right edge + 16px (61px at rest —
    the closed peek is tab 6..45); open drawer: the face panel card's right
    edge + 16px (204px at rest).
    - **RIGHT** — 0 by default; while the Move Log is right-docked (see the
    *right-docked Move Log band* below) it is 16px + the docked card's live
    measured width (58–194px, JS-set from the column count — the band is
    re-measured whenever the column count changes, on move add/clear as well
    as on resize, so the cube re-centers as the card grows).
  - **BOTTOM** — 0 while the Move Log is right-docked; otherwise the Move
    Log's **reserved** height, computed as if it had
    EXACTLY 3 button rows (never the dynamic height): the wrapper's `pb-1`
    (4px) bottom margin + the card's header row + 3 rows of move buttons with
    2px gaps + the log area's `py-2` padding + 16px.
  The cube lives at the world origin and the camera targets it, so the cube is
  always centered in its canvas — sizing the canvas to the empty rectangle
  therefore **centers the cube in the empty space at all viewport sizes**. The
  bands are re-measured after every resize and drawer toggle.
- **Close-slide tracking**: while the drawer slides closed (~0.3s CSS
  transition) the left band changes, so a per-frame `requestAnimationFrame`
  loop re-sizes the canvas every frame — the left band is a linear blend of the
  two rest-state bands (closed: tab edge + 16; open: card edge + 16)
  parameterised by the panel card's measured progress through the slide — so
  the **cube slides left WITH the drawer** instead of jumping when the slide
  ends. The blend is clamped to [0,1] for the whole slide in both directions
  (including mid-slide re-toggles, each of which restarts the loop), a re-render
  runs immediately after every resize (resizing resets the WebGL drawing
  buffer; without this the compositor would paint an empty canvas and the cube
  would vanish for the whole slide), and tracking stops when the card settles
  (≤0.5px from the target for 2 frames, ~3s safety net), snapping to the
  exactly-measured band. **Opening is an instant reflow** (no tracking).
  The per-frame layout pass is also **stale-gated for the Move Log rebuild**: a
  bottom-dock `renderMoves` re-run fires only when the split is actually stale
  (no `.log-col` elements yet, or the `dockedSplitSig` signature changed) — an
  unconditional rebuild on a slide frame would measure the live card edge
  mid-slide (right + 16 = 16px) instead of the 61px closed blend band and dip
  the cube's left edge for the whole slide.
- **Panel vertical placement**: `applyCanvasRect` sets the drawer
  container's top at startup, on every resize, and on every band re-measure —
  branches keyed on the log's dock and the drawer's live TALL/SHORT layout
  (`computeDrawerLayout()`, §5): TALL layout, stage height **> 660px**
  (bottom-docked log): the unit (both cards + both tabs) is **vertically
  centered** between the banner bottom and the Move Log top (equal gaps,
  clamped so the top never enters the banner); TALL, stage height **660 or
  below** (right-docked log — the unit fits alongside it) and **≥
  `PANEL_FIT_MIN` (636, held at the device-fit value** — the exact 554px-unit
  fit would be 638px, the 2px absorbed): the unit is centered between the
  banner bottom and the **stage bottom** (the right-docked log no longer spans
  the stage bottom, so the whole stage height is available; clamped ≥ banner +
  16 — a no-op when the space is tall enough); stage height **below 636**
  (TALL does not fit — the layout is SHORT): the container is **top-pinned** at
  banner + 16px (it may overflow and clip the stage bottom — by explicit
  decision, no guard); **SHORT layout**: the container spans the full
  available area (its top IS the canvas top band — live `bannerBottom + 16`,
  16px while the banner is auto-hidden) and the single visible panel is
  **centered inside it** (`--face-top` / `--control-top` = (span − panel
  height) / 2, set live by `computeDrawerLayout`; at the 316px minimum the
  286px face panel's slack is −1px — it overflows 1px each side and is clipped
  symmetrically, intentional; the hidden panel is parked at `top: 0`). In
  every branch the **canvas rect never moves with the panel** — its top stays
  at banner + 16px (the first-paint fallback `top-[68px]` is exactly banner
  52px + 16px).
- **Right-docked Move Log band**: in a height-only, width-independent band —
  stage height **≤ `NARROW_LOG_FIT_MAX` (660, inclusive); there is NO lower
  bound** — `applyCanvasRect` re-docks the Move Log (the **SAME card**, via
  a `.log-right` class toggle — no duplicate element, so the move counter,
  empty hint and auto-scroll JS all keep working) from the stage's bottom
  edge to its **RIGHT edge**. 660 is a **device-fit threshold** chosen
  against the supported device list (`tests/README.md`), not a measured fit
  point: above 660 the bottom dock stands — including between 660 and the old
  measured fit point (784.5), where the bottom dock is used even though the
  centered panel + 3-row log get tighter than 16px, accepted and being
  verified on real devices; at 660 and below the log re-docks — including
  below `PANEL_FIT_MIN` (636), where the drawer falls to the SHORT layout and
  top-pins the container at banner + 16 (it may clip the stage bottom — by
  explicit decision).
  - **In-band geometry**: the card is **headerless** — the header row
    (title + count) is hidden in-band (`display: none`) but stays in the DOM
    as the single source of truth for the bottom dock, and `#move-log`
    fills the whole card. At **0 moves** the empty-state hint shows ONLY its
    short "No moves yet." span — **vertically** (`writing-mode: vertical-rl`),
    **centered in the card**, `aria-hidden` as decorative and
    `pointer-events: none` (all set live by `applyCanvasRect`, keyed on the
    dock class); with **1+ moves** it is hidden (`.log-empty-gone`, toggled by
    `renderMoves` — the single render path for record, cap refusal and clear)
    and restored by any clear (Reset / Scramble / Solve). The bottom dock
    keeps the full horizontal sentence, readable (no `aria-hidden`). Card top = banner
    bottom + 16px (set live by `applyCanvasRect`; **68px** at the default
    52px banner), card bottom = stage bottom − 16px, **16px from the
    stage's right edge**. The card is **no longer fixed-width**: its width
    is JS-driven (inline style in `applyCanvasRect`) — **`34·cols + 24`**
    (the columns' 32px buttons, the 2px column gaps, 24px of `#move-log`
    horizontal padding, and 2px of the ring), i.e. **58/92/126/160/194px**
    for 1–5 columns; CSS `width: 58px` is only the pre-JS fallback for the
    1-column minimum.
  - **Column-major flow**: `#log-list` is a **row** of explicit `.log-col`
    wrappers — each a flex column of 32px buttons with 2px gaps (31px row
    pitch) — and `renderMoves` splits the buttons **column-major**: each
    column fills top→bottom, then the next column to the right; the first
    `cols − 1` columns hold exactly `perCol` buttons, the last the
    remainder. The split is into explicit wrappers, **not CSS flex-wrap**
    (documented in the CSS comment): flex-wrap was measured to spawn a 6th
    column *past* the card's right edge — clipped by the section's
    `overflow: hidden`, unreachable — and never grew `scrollHeight`, so a
    scroll fallback could not reach the extra moves. `#log-list` is
    centered, so each outer column sits 12px + 1px from its card edge —
    symmetric, no dead space.
  - **Column capacity & count**: `perCol = floor(#move-log clientHeight / 31)`
    measured live — the docked card is headerless, so `clientHeight =
    stageH − 84` while the banner is in view (banner 52 + top 16 + bottom 16;
    the log's 4px vertical padding sits INSIDE the client area, and the 1px
    ring is a layout-neutral box-shadow, so neither subtracts) — 660 → 576 →
    18; 636 → 552 → 17. **Below 636 the banner auto-hides** (§5 *Banner
    auto-hide*), so `clientHeight = stageH − 40` (top 16 + bottom 16 + the
    log's 8px padding): 450 → 410 → 13; 400 → 360 → 11.
    `cols = min(max(ceil(moves / perCol), 1), 5)`: **1 column at 0 moves**
    (58px), growing one column at a time as moves accumulate up to the
    **5-column cap** (194px).
  - **No scrollbar while it fits**: while the moves fit, `#move-log` is
    `overflow: hidden` — no scrollbar. The internal vertical scroll
    fallback (`.log-scroll`) engages only when `moves > 5 × perCol`, which
    only happens below a stage height ≈ 332px with the banner in view
    (5 × floor((332 − 84)/31) = 5 × 8 = 40 ≥ 36; at 331 it drops to
    5 × 7 = 35 < 36) or ≈ 288px with the banner auto-hidden (the same
    boundary at clientH = stageH − 40) — below the 316px minimum-viewport
    guard in practice, so today it is a defensive fallback. Then the extra
    moves grow the LAST column downward and `#move-log` scrolls vertically;
    the width stays at the 5-column cap. The 45%-of-stage `.log-cap` does
    **not** apply in-band (the card height is the top/bottom anchors).
    Stale splits are re-run through `renderMoves`: a vertical resize changes
    `perCol` and the `dockedSplitSig` signature (`perCol × moves`) detects
    it; `renderMoves` re-runs a layout pass while docked so the cube
    re-centers without waiting for a resize; undocking re-flattens the
    split (`dockedSplitSig = 'bottom'` + re-render) back to wrapping rows.
  - **Canvas right band**: in-band the canvas wrap's `right` inset becomes
    **16 + the docked card's live measured width** and its `bottom`
    reservation drops to **0** (the log no longer occupies the stage's
    bottom edge) — the cube re-centers in the remaining rectangle, and
    `applyCanvasRect` re-measures the band whenever the column count (hence
    the card width) changes — on move add/clear as well as on resize, as a
    snap with no animation. Out-of-band the wrap keeps `right: 0` and the
    reserved 3-row bottom band, unchanged. The class toggle + live top +
    live width land BEFORE the panel math (the bottom-dock centering branch
    measures the log's top, which the dock changes). This runs on startup,
    on every resize, and on every drawer-slide frame (`startBandTracking`),
    so crossing the 660 edge re-docks/undocks with the existing snap — no
    animation for the log dock.
  - **Scrollbar-platform trade-off**: the 1-column 58px card width is
    tight — on platforms that render a classic (non-overlay, non-`.scroll-
    thin`) 15px scrollbar in `#move-log`, the fixed 32px buttons keep their
    width with only ~1px of side clearance. Accepted trade-off: the buttons
    never stretch or wrap; the card's own internal scroll handles overflow,
    and the column-major flow simply adds columns.
- **Stage-relative size caps**: `--stage-h: min(100dvh, 1276px)` replaces the
  old viewport units — `.log-cap` (Move Log) = **45% of the stage height** and
  `.panel-cap` (control panel) = **95% of the stage height** (replaces the old
  `max-h-[45vh]` / `max-h-[95vh]`; identical below the 1276px cap, scaled to
  the stage above it).

### Cubies
- The cube is **26 visible cubies** (27 grid positions; the center core has no
  colored faces). Each is a rounded box with a dark body material.
- Each outward face gets a **sticker** child — a smaller rounded box oriented so
  its local +z axis aligns with the face normal.
- **Standard face colors**: White (U), Yellow (D), Blue (F), Green (B), Orange
  (L), Red (R).
- Cubie orientation: mesh quaternion derived from its 3 face-axis vectors via
  `Matrix4.makeBasis` → `setFromRotationMatrix`, keeping every cubie exactly
  90°-aligned with no floating-point drift.

### Orbit controls
- **Custom minimal `Orbit` class** (no external `OrbitControls`): drag to orbit
  (damped), mouse-wheel zoom, and **two-finger touch pinch zoom**. Cursor: `grab`/`grabbing`.
  Clamp range: polar angle `0.15–π-0.15`, radius `6–22`.

### Animation
- Smooth 3D slice rotation with a piecewise `easeInOut` easing
  (`2t²` for `t<0.5`, `1 - (-2t+2)²/2` otherwise). Per-move duration is computed from
  constants: `TURN_SECONDS = 0.42` at 1× speed, `DOUBLE_PENALTY = 1.15` multiplier
  for half-turns, and a `PACE` object (`scramble: 1`, `turn: 1`, `solve: 1.15`) that
  plays solves ~15% slower than scrambles. A speed slider (0.3×–3×, step 0.1, default
  1.0) scales all durations.

---

## 3. Cube Core (Mathematical Model)

The cube state is tracked in **facelet string** form matching cubejs exactly
(54 chars, 9 per face in cubejs order U, R, F, D, L, B).

### Core API
- `buildCubies()`, `applyMove(cubies, face, power)`, `parseAlg(str)`,
  `readFaceletString(cubies)`, `isSolved(cubies)`.
- `MOVES` table defines each face's rotation axis, layer coordinate, and sign.
- `parseAlg` ignores lines starting with `#` and blank lines.

### Extractable core
- The cube-core code lives between `// === CUBE:START ===` and
  `// === CUBE:END ===` sentinels so it can be extracted and unit-tested in Node
  by `tests/cube-core-test.js` (`npm run verify`). The core has **no DOM or
  Three.js dependencies** — it is pure math. Exposed via `self.CubeCore`.

### Move notation
Standard **Singmaster notation**: `U D L R F B`, `'` (counter-clockwise),
`2` (180° half-turn).

---

## 4. User Interactions & Controls

### Control panel (left edge) — the unified drawer
The face buttons, the animation-speed slider, and the five action buttons live in
a **single drawer** on the left edge, so the cube's empty space stays clear. The
drawer is **one invisible container** (`#control-drawer`) holding **two fixed
panels** — the **Face Turn panel** (286px: the three face-button columns, each
labelled **CW** / **CCW** / **Half** above its buttons) on top and the
**Control panel** (264px: the Animation-speed slider above the five
**primary-action buttons** in an inner bordered sub-panel) below, with a 4px row
gap (the unit is ~554px live) — and **two vertical binder tabs**, one on the
right edge of each panel (**Face (T)urn** / **(C)ontrol**), always present in
both layouts. Each tab is a real `<button>`, so a tap works on iPad with no
keyboard. The whole unit slides in from the left on **one shared transform**, and
**both tabs ride the slide** — they move with the unit (there is no per-card
slide); they share one x (card column + a 6px column gap — a 6px peek at the
closed rest, 194px at the open rest) and each fills half the container minus the
4px gap (275px per tab in the tall layout). The container's shared grid column
keeps both cards' widths equal — driven by the face columns.

- **Tall layout** — the space between the top band and the bottom band fits the
  ~554px unit (`computeDrawerLayout()`, §5): **both panels and both tabs are
  shown**, and either tab (or `T` / `C`) toggles the whole unit — open/closed
  like a single drawer; the two tabs' `aria-expanded` always agree.
- **Short layout** — the space is too small for the unit: **one panel at a time,
  vertically centered** in the container, whose height spans the whole available
  area. `T` / the Face tab opens the face panel, `C` / the Control tab the
  control panel; the same key or tab twice closes; the other key (or tab) swaps
  the visible panel with a short crossfade (200ms, plus a ≤8px entrance slide
  clamped to the container's headroom; `prefers-reduced-motion` → snap). Each
  tab reports its own panel's state, and the hidden panel carries
  `.panel-hidden` + `inert` (no hit area).
- The layout mode is **decided live** — at startup, on every resize, and on every
  band re-measure (including the banner's auto-hide slide and move add/clear
  while the log is docked) — so a stage can flip tall ⇄ short mid-session (e.g.
  moves grow the bottom-docked log and shrink the space). A flip is a snap (no
  animation) and the state carries across: `open` → the face panel when falling
  to short; `face` / `control` → `open` when rising to tall; `closed` stays
  closed.

Each face button is **one fixed move**, so a
tap always does exactly one thing with no modifier — important on touch devices
(e.g. iPad) that have no Shift key:

- **Left — clockwise quarter turns (`U D L R F B`)**: each is a single 90° turn.
- **Middle — counter-clockwise quarter turns (`U' D' L' R' F' B'`)**: each is a
  single 90° prime.
- **Right — half turns (`U2 D2 L2 R2 F2 B2`)**: each is a single 180° turn.
- Labels are fixed (a 180° has no direction, and the prime is its own button), so
  there is no modifier to watch and nothing to repaint.
- Each button has a **pressed visual state** (darker fill, inset shadow, slight
  push-down) on pointer down, snapping back on release.
- **No double-click detection**: there are no `dblclick` listeners or deferred
  timers. A click is exactly one move.
- Turns fire on **`pointerup`** (Pointer Events), not `click`, because Safari
  can suppress/defer `click` after a tap. `pointercancel`/`pointerleave`
  un-depress without turning.

The face **keys** (`U D L R F B`, `Shift` + a face key for the prime, `Alt` /
`Option` + a face key for the 180° half turn) still work as keyboard shortcuts
on desktop.

### Primary actions (left panel, in the control drawer)
The five primary-action buttons live at the bottom of the left control
drawer, in an inner bordered sub-panel (2-column grid; Reset spans both
columns):

| Button | Action |
|--------|--------|
| **Scramble** | Random 18–24 move scramble, no two consecutive same-face, animated. Clears the log first. |
| **Solve** | Clear the log, then compute the solution via cubejs from the cube's current state and animate it step-by-step. |
| **← Step** | Step the current position back one move (animate the inverse); the move stays in the log to replay. **Disabled at the start of the log** (cursor 0, nothing applied to undo). |
| **Step →** | Advance the current step one move (replay the next move in the log) and stop. **Disabled at the end of the log** (cursor == log length, nothing future to replay). |
| **Reset** | Instantly return to solved, clear the log. |

The two step buttons **grey out (and stop accepting clicks) when there is no move
in that direction to apply**: `← Step` disables while the cursor is at 0, and
`Step →` disables while the cursor is at the end of the log; in the middle of the
log both are live. This is a pure visual reflection of the guards already inside
`stepForward`/`stepBackward` — it never changes the step logic. The flags refresh
only at "rest" points (initial load, after a Reset, and when a batch/single-step
drains in `settle()`), **not on every move of a running Scramble/Solve**, so the
buttons don't flicker while a sequence animates (see the *Cursor model* note in
§10).

### Solve behavior
- **Clears the Move Log first** (like Scramble), then reads the cube's current
  facelet string → `Cube.fromString(...).solve()` → animates the returned
  sequence from where the cube actually is. The log therefore shows just the
  solution, and the cube ends solved regardless of where the cursor was. If
  already solved, shows "Already solved". After solving: "Solved" or
  "Solved (best effort)".
- **Over-cap refusal**: if the solver returns a sequence of **more than 36
  moves** (`tokens.length > MAX_MOVES`), the answer is refused *before*
  `resetMoves()` — the queue is never filled, the existing log is never
  cleared, and the cube is untouched. `toastMsg('Failed to find a solve
  solution', 1000, false)` shows a plain (no-spinner) toast that fades out.

### Move limit (36-move cap)
- A `MAX_MOVES = 36` constant (next to the `state` definition) caps the Move
  Log at **36 moves total** — solves, scrambles, and hand face turns alike.
- **Face turn**: `userTurn()` truncates the log to the cursor (dropping future
  moves) and *then* checks `state.moves.length >= MAX_MOVES`; at the cap it
  refuses the turn — no animation, no log entry — and shows
  `toastMsg('Maximum moves allowed: 36', 1000, false)`. Undoing a move (Step
  ←) frees a slot, so the next turn is accepted. Scrambles (18–24 moves)
  never reach the cap and are unaffected.
- **Solve**: `solve()` checks `tokens.length > MAX_MOVES` right after
  `parseAlg` + the empty check, and *before* `resetMoves()` — an over-cap
  answer is dropped with a "Failed to find a solve solution" toast, leaving
  the log and the cube untouched.
- The checks run in the two existing choke points (`userTurn` for all face
  turns — buttons and keyboard alike — and `solve()`), so no other code path
  can grow the log past the cap.

### Step forward / backward — a cursor model
- The Move Log tracks a **`cursor`** (the "current step"). The cube's physical
  state is always exactly `moves[0..cursor-1]`; moves at/after the cursor are
  *future* moves shown in the log but not yet applied.
- **Step forward**: if the cursor is before the end of the log, replay
  `moves[cursor]` (animate it) and advance the cursor. Stops after one move.
- **Step backward**: if the cursor is past 0, animate the inverse of
  `moves[cursor-1]` and retreat the cursor. The undone move **stays in the log**
  as a future move, so Step → replays it. No separate redo stack — the cursor
  *is* the redo/undo position.
- A **hand turn** (face button / face key) **branches from the cursor**: it
  discards every move past the cursor, appends the new move, and advances the
  cursor — so the log forks at the current step instead of blindly appending.
- **Button enable/disable tracks the cursor.** `updateStepButtons()` sets
  `← Step`'s `disabled` to `cursor <= 0` (no applied move to undo) and `Step →`'s
  to `cursor >= moves.length` (no future move to replay) — the exact negation of
  the guards inside `stepForward`/`stepBackward`. It is called **only at rest**: on
  the initial load, after a `Reset` (`resetCube`), and once per sequence when its
  queue drains in `settle()`. It is *not* called on every `finishMove`, so while a
  Scramble/Solve animates through many moves the buttons keep their pre-sequence
  state and refresh just once at the end — no flicker.

### Animation speed slider
- Lives in the **left control drawer**, between the face columns and the
  action-button sub-panel.
- Range slider (0.3–3, step 0.1, default 1.0) with "Slow"/"Fast" labels.
  Displayed as e.g. `1.0×`.

---

## 5. UI & Polish

### Overall style
- Dark-mode, glassy panels (`backdrop-blur`, semi-transparent dark backgrounds,
  subtle ring borders). Page background: **slate-900** (`bg-slate-900`) — the
  same color as the scene clear color, which is what makes the stage's letterbox
  margins seamless. `color-scheme: dark`.

### Top bar
- **Full-width top banner**: one continuous edge-to-edge strip anchored to the
  **stage's** top edge, dark and only a hair lighter than the visible slate-900
  scene background (~3% white wash); the outer strip is pointer-events-none.
  The banner occupies the stage's top band — the canvas starts 16px below the
  banner's bottom edge, so the banner never covers the cube (no top padding
  added to the canvas).
- **Left**: Cutie logo — a small 3×3 grid of colored squares next to the title
  and subtitle. The title itself carries the credit: a small 10px slate-400
  "by Qwen3.8" sits immediately to the right of the "Cutie" word.
- **Right**: Status pill with a colored dot (emerald/sky/amber/slate for
  solved/scrambled/busy/idle), status text, and a live **Moves counter**.
- Status values: "Solved", "Scrambled", "Turning…", "Scrambling…",
  "Solving…", "Solved (best effort)", "Already solved".

### Banner auto-hide (stage < 636px)
- On stages **shorter than 636px** (`PANEL_FIT_MIN` — the same bound the
  panel's pinning branch uses) the top banner **auto-hides on the first key
  press or pointer interaction**, to free vertical space for the control
  drawer — a one-shot, document-level **capture** listener (the same pattern
  as the drag-hint dismiss: first event wins, propagation untouched,
  listeners removed). "Hide" slides the banner OUT OF VIEW
  (`translateY(-100%)`, ~0.3s ease; `prefers-reduced-motion` → snap) — it
  **stays in the DOM**, so the status dot / status text / move-counter updates
  keep running untouched. `applyCanvasRect` reads the banner's **live** rect
  (top 0-clamped), so the canvas top band, the right-docked log top and the
  (pinned-branch) panel top all follow the slide to the 16px gap from the
  stage top (≈68px in view → ≈16px out), with a `requestAnimationFrame` track
  loop settling on the slide's `transitionend`. On a resize back to 636px or
  taller the banner slides back in and the hide is disarmed; re-entering the
  band re-arms it, so the NEXT first interaction hides it again (one-shot per
  episode; the hide decision is pure height). While the minimum-viewport
  message is up the hide is disarmed — a keypress behind the opaque overlay
  must not hide the banner underneath it.

### Move Log panel — always visible (bottom dock, or right dock)
- **Not a drawer**: a panel **always visible** — no tab, no toggle, no keyboard
  shortcut, no startup decision. By default it is **fixed at the bottom of the
  stage**: the bottom wrapper spans the stage's width minus a **4px gap at each
  edge** (`left-1` / `right-1`) and lets pointer events pass through everywhere
  except the card itself, which **fills that full width**; it sits in the
  stage's bottom band (the canvas ends 16px above the log's reserved height, so
  the panel never covers the cube). When the stage is **660px tall or
  shorter** (no lower bound — see *Right-docked Move Log band* in §2 for the
  constant, the column-major geometry, and the boundary notes) the SAME card
  re-docks to the stage's **right edge**: top = banner bottom + 16px (68px at
  the default banner; 16px while the banner is auto-hidden), 16px from the
  right edge and from the stage bottom,
  a **headerless** card (title + count hidden in-band, still in the DOM),
  58px wide at 0 moves and growing to 194px as its columns fill (34·cols + 24
  = 58/92/126/160/194px for 1–5 columns), a **column-major** flow of 32px
  move-buttons (2px gaps, 31px row pitch) with no scrollbar while the moves
  fit (internal scroll only past the 5-column capacity, below a ≈332px
  stage with the banner in view), the 45% cap not applying in-band, and — at
  0 moves — the empty-state placeholder: only the short "No moves yet." span,
  vertically, centered in the card (hidden at 1+ moves, restored by any clear;
  §2 *Right-docked Move Log band*).
- Glassy card (rounded, semi-transparent slate-900, backdrop blur, ring border)
  that **fills the wrapper's width** (title row and moves alike).
- **Header**: "Move Log" title + a live **move-count** (e.g. `12 moves`).
- **Move Log**: a row of move-buttons that **wraps**, one per move token, each a
  **fixed 32px wide** (`2rem`, flex `0 0 auto` — never a fluid grid
  fraction), centered, and the row **auto-wraps at the panel's width** (no
  fixed per-row cap), adding rows as moves are added — no horizontal
  overflow. (Right-docked, the same buttons are explicit `.log-col`
  columns — filled top→bottom, then the next column rightward — instead of
  wrapping rows.) Three visual states driven by the **cursor** — **past**
  (index `< cursor`, faint done look), **pending** (index `>= cursor`, dim),
  **current** (the move animating right now / last applied, bright amber
  highlight) — with the current button auto-scrolling into view. The card grows
  with rows but **caps at 45% of the stage height** (`.log-cap` = 45% of
  `--stage-h` — identical to the old `45vh` cap while the stage fills the
  window, scaled to the stage above it; the cap does **not** apply in the
  right-docked band, where `#move-log` fills the card — no scrollbar while
  the moves fit, internal scroll only past the 5-column capacity)
  and then scrolls internally
  (`.scroll-thin`
  scrollbar). Empty state shows a placeholder message. The top bar's "Moves"
  counter shows the number of moves actually applied (the cursor); the panel's
  header count shows the total moves in the log.

### Control panel (left edge)
- **A single unified drawer** (one container, two panels — Face Turn and
  Control — and two always-visible vertical binder tabs, one per panel; full
  detail in §4 *Control panel (left edge) — the unified drawer*) whose
  **startup state is width-based** (the old overlap detection was deleted):
  `decideStartupControlDrawer()` opens the drawer when the **stage is wider
  than 750px AND the live layout is TALL** (a short layout starts closed even
  on a wide stage), and `closeControlDrawerOnNarrow()` — wired into the
  Scramble/
  Solve click handlers — slides an open drawer away only when the stage is
  750px or narrower *at click time* (above 750px the clicks leave it open).
  The width boundary is exact: 750px → closed, 751px → open. Resizing the stage
  does **not** re-evaluate the drawer's open/closed state — it only re-measures
  the canvas band from the drawer's live position (the TALL/SHORT *layout* does
  re-evaluate on every pass — `computeDrawerLayout()`). While closed, both
  panel cards sit fully off the stage's left edge (clipped by the stage's
  `overflow: hidden`) and the two binder tabs stay visible, peeking in from
  that edge (a 6px reveal). Tapping a tab (or pressing `T` / `C`) opens the
  drawer — in the tall layout either toggles the whole unit; in the short
  layout each opens its own panel (a second press of the same key/tab closes,
  the other swaps with a short crossfade).
- **Vertical placement** is set by `applyCanvasRect` (at startup, on every
  resize, and on every band re-measure), in branches keyed on the log's dock
  and the drawer's live layout (the old single 790px threshold is deleted):
  stage height **> 660px** (bottom-docked log, tall unit) → the unit is
  **vertically centered** between the banner bottom and the Move Log top
  (equal gaps, clamped so the top never enters the banner); **660 or below**
  (right-docked log) and **≥ 636px** (`PANEL_FIT_MIN`, held at the device-fit
  value) → the unit is centered between the banner bottom and the **stage
  bottom** (the right-docked log leaves the stage bottom clear, so the full
  height is available); **below 636** → the container is **top-pinned** at
  banner + 16px (may overflow/clip the stage bottom — by decision, no guard);
  and in the **short layout** the container spans the whole available area and
  the single visible panel is **centered inside it** (the face panel's slack at
  the 316px minimum is −1px — clipped symmetrically, intentional). The
  first-paint fallback `top-[68px]` is exactly banner 52px + 16px. The
  **canvas rect never moves with the panel** — its top stays at banner + 16px
  in every branch.
- Glassy panel: ONE tall bordered card stacking the three button columns
  (each labelled CW / CCW / Half above its buttons), the Animation-speed
  slider, and the five action buttons in an inner bordered sub-panel. No top
  label — the tab *is* the "Control Panel" label.

### Misc
- **Drag-to-rotate hint**: a small pill, centered horizontally near the top
  **of the stage**
  (`top-17`), "Drag to orbit · Scroll/Pinch to zoom" — single line, `whitespace-nowrap` so it never wraps (even at narrow phone widths); it fades out on the **first keypress
  or pointerdown** (via a capture-phase `document` listener that fires before the app's
  handlers), then removes itself from the DOM. Respects
  `prefers-reduced-motion: reduce` — skips the fade animation and removes immediately.
- **Credit line**: the old bottom-left attribution line **of the stage**
  ("created with qwen3.8:27b-mlx-4bit") has been **removed** — it overlapped
  the Move Log on narrow screens. The credit now lives in the banner next to
  the "Cutie" title as a 10px slate-400 "by Qwen3.8" (see *Top bar* above),
  and the first-interaction dismiss script now tracks only the drag hint.
- **Solver toast**: a **stage-centered** dark card (flex-centered in a
  full-stage overlay) with a **27px spinner** (`w-[27px] h-[27px]`, 2px
  border, `#solver-spinner`) and a **22.5px label** (`text-[1.40625rem]`),
  reading "Waking up the solver..." — shrunk 25% from the old 36px spinner
  (3px border) / 30px (`1.875rem`) label; card padding unchanged (`gap-3 px-6 py-4`).
  `toastMsg(msg, ms = 4000, withSpinner = true)` reuses the card for messages:
  with `withSpinner = false` the spinner is hidden (plain message toasts, e.g.
  the Move-limit refusals). The card carries `transition-opacity duration-250`
  and **fades in/out over 250ms** (show: drop `hidden`, clear `opacity-0` on
  the next frame; hide: add `opacity-0`, then flip the wrapper to `hidden`
  ~250ms later), auto-hiding after `ms` (the Move-limit toasts use 1000ms;
  solver-init messages keep the 4000ms default). A single `toastTimer`/
  `toastFadeTimer` pair is cleared on every new show.

---

## 6. Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Space` | Solve |
| `S` | Scramble |
| `0` | Reset |
| `→` | Step forward |
| `←` | Step backward |
| `U` `D` `L` `R` `F` `B` | Turn that face clockwise |
| `Shift` + `U` `D` `L` `R` `F` `B` | Turn that face counter-clockwise |
| `Alt` + `U` `D` `L` `R` `F` `B` | Turn that face 180° (half turn) |
| `C` | Toggle the control panel (tall layout: the whole drawer) |
| `T` | Toggle the face turn panel (tall layout: the whole drawer) |

(`T` was briefly retired with the removed independent face drawer; it is back
as the face panel's key. Both ignore key repeat — a held key must not flap
the drawer.)

Face-turn keys are matched via `e.code` (physical key, e.g. `KeyU`), not
`e.key` (composed character).  On macOS `Option+U` sets `e.key` to the
composed glyph (`µ` in Latin-1), so the check would miss; `e.code` is
unaffected by modifiers or locale.  Any of `U D L R F B` turns that face
(`Shift` for the counter-clockwise prime, `Alt`/`Option` for the 180° half
turn — directionless, so it wins over `Shift` when both are held).  Input
fields are ignored, and repeat events are ignored for face turns and the
`T`/`C` drawer keys.

---

## 7. Testing

Test scripts write any scratch artifacts (e.g. `click-test.js`'s pressed-state
screenshot) to the git-ignored project-root `tmp/` directory, creating it on
demand. Nothing is written at the repo root — one-off verification screenshots
live under `tmp/screenshots/`. The only tracked screenshots are the gallery
images in `docs/screenshots/` (see §8).

### `window.__RUBIKS__` hook
The app exposes a `window.__RUBIKS__` hook for headless testing and screenshot
capture. It is a **capture/sync bridge, not a state driver** — it no longer
applies moves, so the captures reflect what the app actually does. It provides:

- `ready` / `status` (getters — tracks solver readiness and current status text)
- `setCamera()` — resets camera to the home position (`HOME_POS`)
- `renderFrame()` — renders one frame with a transparent background and returns raw
  RGBA pixels via `gl.readPixels()` (bypasses the unreliable 2D-canvas sync in
  headless Chromium)
- `setPixelRatio(pr)` — forces the renderer's pixel ratio and rescales the canvas
- `syncLog()` — renders the Move Log with every move shown as "done" (for
  screenshot clarity)
- `canvasBands()` — returns the current empty-space canvas rect (stage-relative
  `left`/`top`/`right`/`bottom` insets) plus the measured `bands` that produced
  it (top: banner + 16; left: tab/card edge + 16; **right**: 0, or 16 + the
  docked card's live measured width while the log is right-docked — the card
  width is JS-set per column count (58–194px) and the band is re-measured
  whenever the column count changes, on move add/clear as well as on resize;
  **bottom**: the reserved 3-row Move Log height, 0 while right-docked — both
  are band-aware)
- `isSolved()` — checks if the cube is in solved state
- `drawerState()` — returns the drawer's live layout and state
  (`layout: 'tall'|'short'`, `state: 'open'|'closed'` in tall, `state:
  'face'|'control'|'closed'` in short, plus `open`/`panel` conveniences)
- `waitUntilIdle(maxMs?)` — resolves when animations have finished

State changes in tests and the screenshot harness go through the real UI (clicking
the Scramble/Solve buttons) — so the captures always reflect the app's current
behavior.

### `tests/cube-core-test.js`
Node unit tests that extract the cube core (between the sentinels), evaluate it
in a VM context alongside cubejs, and verify: all 18 single moves match cubejs,
a 300-move random sequence matches, and solve round-trips through cubejs.
Run: `node tests/cube-core-test.js` (`npm run verify`).

### `tests/cursor-test.js`
Node regression test for the **cursor model** (the move-log step/branch logic).
It mirrors the app's cursor behavior against the cube core + cubejs and proves:
the cursor moves correctly (cube reflects `moves[0..cursor-1]`); a face-turn
branches from the cursor (discards future moves, appends the new one); and **Solve
always solves the cube** regardless of cursor position, discarding any future
moves and appending the solution. Run: `node tests/cursor-test.js`
(`npm run verify:cursor`).

### `tests/drawers-test.js`
Playwright tests for the unified **drawer's width threshold** (41 checks):
the rule is a stage-width threshold — the 440×840 narrow viewport (the design
target device) starts the drawer **closed**, the 1440×900 wide one starts it
**open**, the exact boundary is pinned (750px wide → closed, 751px →
open), and the stage's width cap itself (1366×900) starts **open** — all
asserted on **both** tabs' `aria-expanded` (in the tall layout the
tabs always agree). The test toggles the unit via the tabs (alternating which
tab closes and which opens, so each tab is exercised as a closer AND opener
across scenarios), then clicks **Scramble**/**Solve** and reads both tabs'
`aria-expanded` to confirm the drawer auto-hides when the stage is 750px or
narrower and stays open above it. Run: `node tests/drawers-test.js`
(`npm run test:drawer`).

### `tests/drawer-mode-test.js`
Playwright tests for the **unified drawer's TALL/SHORT layout** (116 checks,
`npm run test:drawermode`): `computeDrawerLayout()` classifies the drawer live
— effTop = live banner bottom (0-clamped) + 16; effBottom = the bottom-docked
log card's top − 16, or stage bottom − 16 while right-docked (≤ 660); the
~554px unit (286 + 4 + 264) fits when effBottom − effTop ≥ the live unit
height. Scenarios: the **classification pinned at key device heights**
(316 / 330 short — banner auto-hidden; 654 tall; 699 short with and without
36 moves; 795 tall with and without 36 moves; 934 / 1043 / 1276 tall — the
stage is capped at 1366×1276); **tall mode** — the CONTROL tab click AND the
`c` key both open both panels as one unit, and close the same way (both tabs
`aria-expanded=true`; open x = the cards' right edge + 6 = 194); **short mode**
(728×316) — the state machine `closed` → `face`/`control` via keys AND tab
clicks, exclusive panels, the same key/tab twice closes, the other key swaps
with a ~200ms crossfade, per-panel `aria-expanded` + active-tab highlight,
the hidden panel `.panel-hidden` + `inert`, and the canvas left band follows
the open card's right edge (+16); **rapid key mashing / mid-slide re-toggle**
(t-c-t-c ~25ms apart) settles to exactly the alternating rule's state with
aria, hidden/inert, active tab, rest positions and band all consistent; **the
tabs ride the slide** — both always present, shared x (peek 6 closed / 194
open), vertical writing-mode, heights (containerH − 4)/2, 4px gap, within the
stage; **short-mode centering** at 440×661 — bottom dock just above the band,
layout short, container top-pinned at the top band (68) and the single panel
centered inside it, clear of the log card; **layout transitions preserve the
open state** — tall→short (795→316, unit open) collapses to `face`, short→tall
(316→900, a panel open) expands to `open`, closed stays closed; **move-add
layout flip** — 440×750 boots tall (empty log), 36 moves grow the bottom-
docked log and flip it to short (panel clear of the log card); and
**reduced-motion endpoint parity** (the slide still happens, the settled
position is exact). Run: `node tests/drawer-mode-test.js`.

### `tests/panel-center-test.js`
Playwright tests for the **drawer unit's vertical placement** (26 checks
across 6 viewports): stage height **> 660px** (bottom-docked log) → the unit
is **vertically centered** between the banner bottom and the Move Log top
(equal gaps, no banner overlap) — at 1440×900 (stage 900) and at 1440×1366
(stage capped at 1276 — the height-cap branch); **the 660 boundary in both
branches** — at 440×660 (right docked) the unit is centered between the banner
bottom and the **stage bottom**, and at 440×661 (bottom docked, just out of
the band) the space is < 554px so the layout is **SHORT**: the container
pins at the canvas top band and the single (face) panel centers inside it —
the short-centering branch; **below 636** — at 440×635 the container is
**top-pinned** at banner + 16px. In every branch the canvas rect's top stays
at banner + 16px (the canvas never moves with the panel). The 1440-wide
scenarios start the drawer open (width > 750px); the 440-wide ones start it
closed (only the top placement is asserted, which is transform-invariant).
Run: `node tests/panel-center-test.js`.

### `tests/min-viewport-test.js`
Playwright tests for the **390×316 minimum-viewport guard**
(`checkMinViewport()`, bidirectional): at viewports at or below the minimum
in either dimension the stage is hidden (`visibility: hidden`) and
`#minvp-message` covers the screen with its two-line "screen too small"
message (second line derived from the `MIN_STAGE_W` / `MIN_STAGE_H`
constants); growing back above the minimum in both dimensions reappears the
stage instantly — asserted at boot and across resize crossings both ways.
Run: `node tests/min-viewport-test.js`.

### `tests/banner-hide-test.js`
Playwright tests for the **banner auto-hide below 636px** (`PANEL_FIT_MIN`):
at 440×635 (one px below fit) the first interaction hides the banner (all
three tops — canvas top band, right-docked log top, pinned panel top — track
68 → 16), while at 440×636 (exactly at fit) and 440×637 interactions leave
the banner in view (exact-boundary pair); a resize crossing 600 → 700 → 600
slides the banner back in and re-arms the hide (the NEXT interaction hides it
again); moves keep counting with the banner offscreen; and a keypress while
the minimum-viewport guard is up (300×300) must NOT hide the banner behind the
opaque overlay — after growing back the next interaction hides it (disarm /
re-arm around the guard). Run: `node tests/banner-hide-test.js`.

### `tests/log-dock-test.js`
Playwright tests for the **right-docked Move Log band** (188 checks): the
`applyCanvasRect` rule (stage height **≤ 660px** — inclusive, no lower bound,
height-only, width-independent) re-docks the Move Log to the stage's right
edge in-band, and the existing bottom dock stands above 660. All placement is
asserted through real rects, stage-relative — the canvas wrap via
`__RUBIKS__.canvasBands()`, the card, columns and buttons via
`getBoundingClientRect()`. Scenarios: the **660/659/661 boundary** (660 →
right dock at the inclusive edge; 659 → right dock just inside; 661 → bottom
dock just out, header visible again; 699 → bottom dock — iPhone SE portrait
is now out of the band) and the **low heights** (400 → right dock — no lower
bound); a **wide 1440×654 stage** (the height-only rule — it re-docks on a
wide stage too); the **column-growth scenarios** with a populated log (22
moves @ 440×660 → perCol 18 → 2 columns, 92px; 36 @ 440×636 → perCol 17 →
3 columns, 126px; below 636 the first move press also auto-hides the banner,
so perCol is the banner-gone value — 36 @ 440×450 → perCol 13 → 3 columns,
126px; 36 @ 440×400 → perCol 11 → 4 columns, 160px, no scroll since
36 ≤ 4×11 = 44), each asserting top→bottom fill, 32px buttons, **12px
symmetric edge padding** around the column row, no scroll while it fits, and
canvas right = 16 + live card width with bottom reservation 0; a **660 → 640
width transition** with 36 moves (re-measures to 3 columns / 126px, the
explicit 3-column re-split, canvas re-centered); the **654 → 661 → 654 resize**
(re-dock/undock crossing the 660 threshold); the **undock WITH moves**
(440×654 + 36 moves (2 `.log-col` columns) → 800 (flat `.move-btn` bottom-
dock rows, no stale columns) → 654 (the column split returns) — the
regression test for stale splits); the **empty placeholder** (in-band at 0
moves: the SAME `#log-empty` element shows ONLY its short "No moves yet." span,
vertically, centered in the card, `aria-hidden` decorative; at 1+ moves it is
hidden; the bottom dock keeps the full sentence, readable — no aria-hidden);
and the **reset restores the placeholder** (440×654: 0 moves shown → 36 moves
hidden → Reset via key `0` — `resetCube` → `resetMoves` → `renderMoves`, the
single render path → shown + vertical + centered again; the 36-move cap path
never touches the log, so clear is the only path that must restore it).
Run: `node tests/log-dock-test.js` (`npm run test:logdock`).

### `tests/press-test.js`
Keyboard-shortcut tests:
- `C` toggles the drawer open/closed, and `T` toggles it too — on the test's
  wide 1440×900 viewport (tall layout) both keys drive the whole unit, so each
  press flips both tabs' `aria-expanded` together.
- `Alt`/`Option` + a face key performs a 180° half turn (two `Alt+U`
  return to solved; `Shift` remains the prime modifier).
- Run: `node tests/press-test.js`.

### `tests/click-test.js`
Playwright tests for face-button mouse/click behavior:
- Pressed visual state on quarter, prime, and half-turn buttons.
- Labels are fixed (no Shift-driven prime preview, no ambient repaint).
- Action: four single clockwise quarter clicks return to solved (4 × 90° = 360°).
- Action: two half-turn clicks return to solved (2 × 180° = 360°).
- Action: four single prime (counter-clockwise) clicks return to solved
  (4 × 90° counter = 360°).
- At its 1440×900 viewport the drawer **starts open** (tall layout — its open
  position clears the re-centered cube); in the tall layout each card's tab
toggles the whole unit, so both tabs are exercised (control tab, then face
tab) — a tab click toggles the drawer (works on iPad with no keyboard).
- Run: `node tests/click-test.js`.

### `tests/step-buttons-test.js`
Playwright tests for the **"← Step" / "Step →" enable/disable** state. The
buttons disable when the Move Log has no move in that direction to apply —
`← Step` while the cursor is at 0 (nothing applied to undo), `Step →` while the
cursor is at the end of the log (nothing future to replay) — and re-enable as
the cursor moves. It also proves a **Scramble/Solve does not flicker the buttons
mid-sequence**: the flags are read during the batch (unchanged) and after it
drains (`settle` refreshes them once). Checks, in order:
- Fresh log / after Reset: **both** buttons disabled.
- After one applied move: `← Step` enabled, `Step →` disabled.
- Stepped back to the start: `← Step` disabled, `Step →` enabled; stepped to the
  end, `← Step` enabled and `Step →` disabled.
- Mid-sequence Scramble: buttons left untouched (no flicker); after it settles,
  `← Step` enabled and `Step →` disabled; in the middle of a long log both are
  live; walked all the way back, `← Step` disables again.
- Disabled flags are read from the buttons' `disabled` DOM property (regardless
  of the control drawer's state), and the test runs at 3× speed so the
  random 18–24 move scramble drains within its wait timeout.
- Run: `node tests/step-buttons-test.js` (`npm run test:step`).

### `tests/move-limits-test.js`
Playwright tests for the **36-move Move Log cap** (`MAX_MOVES`): 36 keyboard
`U` turns fill the log to exactly 36 (and leave the cube solved — 36 × 90° =
9 full turns); a 37th turn is refused (log stays 36, the cube stays solved —
nothing turned — and a no-spinner toast "Maximum moves allowed: 36" shows
for ~1s and fades out); stepping back frees a slot so the next turn is
accepted; a mocked `Cube.prototype.solve` returning 80 moves is refused with a
"Failed to find a solve solution" toast while the log and the cube stay
untouched; and a Scramble after a Reset still yields 18–24 moves (the cap did
not break scrambles). Driven through the real UI at a 1600×900 viewport (the
control drawer starts open there). Run: `node tests/move-limits-test.js`.

### `tools/render-screenshot.js`
Headless screenshot harness (Playwright + ImageMagick) that captures three
1440×900 shots — `solved.png`, `scrambled.png`, `solved-after.png` — each with
the **drawer open** (left edge) plus the always-visible **Move Log panel** at
the bottom. Its outputs are the harness's **historical captures** — the
tracked gallery is now the seven iPhone Pro Max shots (§8, rebuilt in commit
769adf2), rendered with this same headless pattern at the gallery's
viewports. The tool itself is unchanged and still works: it drives the
**real Scramble
and Solve buttons** (so the shots reflect the current randomized scramble and
solver), waiting for each animation to finish via `waitUntilIdle`. The harness:

1. Calls `window.__RUBIKS__.renderFrame()` → raw RGBA pixels from the GL back buffer.
2. Calls `page.screenshot()` → the full DOM UI.
3. Composites the cube PNG over the UI screenshot at the **live canvas origin**
   (the canvas rect's x/y read from the page — the letterbox + band offsets;
   (0, 0) when the stage fills the viewport) via ImageMagick.

Requires: Node, Playwright + Chromium, and **ImageMagick** (`magick` / `convert`).
Outputs to `docs/screenshots/`.
Run: `node tools/render-screenshot.js` (`npm run screenshot`).

---

## 8. Screenshot Gallery

A standalone gallery page (`docs/screenshots/index.html`) shows the **seven
iPhone Pro Max screenshots** in a grid with a branded header, step badges,
status dots, captions, hover effects, and a dark theme matching the app
(rebuilt on the iPhone Pro Max dimensions, commit 769adf2):

- **Portrait — 440×795** (`pro-portrait-1..3.png`): *Initial load* (drawer
  closed — the two binder tabs peek in from the left edge, the Move Log
  bottom-docked with its full horizontal "No moves yet…" text, banner
  in view), *Drawer open — tall layout* (both panels as one unit, the cube
  re-centered in the space to the right), and *Mid-scramble — move 10 in
  flight* (the bottom-docked log showing the full 24-move sequence, the tenth
  button highlighted amber).
- **Landscape — 832×330** (`pro-landscape-1..4.png`): *Initial load —
  right-docked log* (banner in view, drawer closed — short layout, the
  right-docked card showing its vertical "No moves yet." placeholder),
  *Drawer open — face panel (short)* (the face panel only, banner auto-hidden
  after the first interaction, right-docked log still empty), *Drawer open —
  control panel (short)* (the control panel only, cube re-centered to the
  right), and *Mid-scramble — move 10 in flight* (the right-docked log filled
  with four columns of move buttons, the tenth, D2, highlighted).

Every shot is rendered with the same headless pattern as
`tools/render-screenshot.js` (GL frame composited over the DOM at the live
canvas origin), driving the real UI (drawer tabs, Scramble) so the captures
reflect the app's current behavior.

---

## 9. README.md

The project-root `README.md` has: a title and description, a screenshot table
+ gallery link, how to run (double-click `index.html`), how to play (4 steps), a
UI description (the capped, centered, top-anchored stage; the empty-rectangle
canvas with the cube centered in the empty space; top banner — auto-hidden
below 636px on the first interaction; always-visible Move Log — bottom-docked
by default, re-docked to the right edge at stage
heights ≤ 660px (no lower bound), with its in-band empty-state placeholder;
the unified control drawer — one container, two panels, two always-visible
tabs — with its width-threshold startup state (open when the stage is wider
than 750px and the layout is tall), its live tall/short layout decision and
height-dependent vertical placement (660/636 branches + short-layout
centering), and the 390×316 minimum-viewport guard), a
keyboard shortcuts table, a move-notation explanation, a **Move limit**
section (the 36-move cap and its two refusal toasts), a
how-it-works section, and a tech list (Three.js, cubejs, Tailwind, vanilla JS).

---

## 10. Key Implementation Notes

- **Single file**: the entire app is `index.html` — HTML + embedded CSS +
  embedded JS. No build step, no bundler.
- **ES module**: the main script is `type="module"` (required for Three.js ESM
  import). cubejs loads as classic `<script>` tags before the module script.
- **Pointer Events, not click**: face buttons use `pointerdown`/`pointerup`
  because Safari can suppress `click` after a tap.
- **No double-click detection**: a click is exactly one move. Quarter, prime,
  and half-turns are each their own column of buttons.
- **No Shift-driven UI**: counter-clockwise quarter turns are their own column
  of buttons (`U'…B'`), so no modifier is needed for the on-screen controls. The
  face *keys* keep `Shift` as the prime modifier and `Alt`/`Option` as the
  half-turn modifier for desktop keyboards.
- **Stage & empty-rectangle canvas**: the whole app lives in the centered,
  top-anchored `#stage` box capped at 1366×1276 (seamless slate-900 letterbox
  on larger windows), and the WebGL canvas fills only the stage's empty
  rectangle (stage minus the banner / drawer / Move Log bands, each + 16px
  clearance; the bottom band is the Move Log's reserved 3-row height; while the
  log is right-docked (stage height ≤ 660px), the right band is 16 + the card's
  live width (58–194px, growing with its columns) and the bottom band is 0) — so the
  cube, always centered in its canvas, is centered in the empty space at every
  viewport size. Closing the drawer re-sizes the canvas per frame (linear blend
  of the two rest-state left bands driven by the panel card's slide progress,
  re-rendering after each resize to keep the buffer from flickering clear; the
  bottom-dock Move Log rebuild is stale-gated so a slide frame never dips the
  band) so
  the cube slides left with the drawer; opening is an instant reflow. Full
  detail in §2 *Stage & empty-rectangle canvas*.
- **Unified drawer + always-visible panel**: the face buttons, the speed
  slider and the action buttons live in ONE drawer (left edge) — one
  container, two panels (Face Turn 286px / Control 264px, 4px gap, ~554px
  unit) and two always-visible binder tabs that ride the single slide. The
  horizontal slide lives on the container's transform so it never fights the
  outer element's top placement (set live by the canvas-rect code: the unit
  centered between the banner bottom and the Move Log top when the stage is
  taller than 660px, centered between the banner bottom and the stage bottom
  at 636–660px, top-pinned at banner + 16px below 636; in the SHORT layout the
  container spans the available area and the single panel centers inside it).
  `computeDrawerLayout()` decides TALL (both panels + both tabs; either tab or
  `T`/`C` toggles the unit — both tabs' `aria-expanded` agree) vs SHORT (one
  panel at a time; `T`/face-tab and `C`/control-tab exclusive, 200ms
  crossfade swap, hidden panel `.panel-hidden` + `inert`) **LIVE** — startup,
  resize, banner slide frames, move add/clear — so a stage can flip
  mid-session (e.g. moves grow the bottom-docked log and shrink the space);
  flips are snaps that carry the state across (`open` ⇄ `face`/`control`,
  `closed` stays). Startup: open only when the stage is > 750px wide AND the
  layout is tall; the Scramble/Solve click handlers close it at ≤ 750px at
  click time. When closed, both cards sit fully off the stage's left edge
  (clipped by the stage's `overflow: hidden`), leaving the two binder tabs
  peeking in (6px). The Move Log is the opposite: an **always visible** panel
  (no drawer state at all) — bottom-docked by default, re-docked to the stage's right
  edge when the stage is 660px tall or shorter (see *Right-docked Move Log band*
  in §2).
- **Right-docked Move Log band**: the Move Log re-docks from the stage's bottom
  edge to its right edge when the stage height is **≤ 660px** (inclusive; no
  lower bound; 660 is a device-fit threshold from the supported device list,
  not a measured fit point — between 660 and the old measured fit point (784.5)
  the bottom dock is used, accepted). In-band the SAME card (a `.log-right`
  class toggle, no
  duplicate element) sits banner + 16 from the top, 16px from the right and
  bottom edges, **headerless** (header row hidden in-band, still in the DOM),
  with a **column-major** flow of 32px buttons: explicit `.log-col` wrappers
  filled top→bottom, then the next column rightward (not CSS flex-wrap, which
  was measured to spawn unreachable columns past the card edge and never grow
  scrollHeight). The card width is JS-driven — 34·cols + 24 = 58/92/126/160/
  194px for 1–5 columns (1 column at 0 moves; perCol = floor(clientHeight / 31),
  clientHeight = stageH − 84 with the banner in view, stageH − 40 once it
  auto-hides below 636) — no scrollbar while the moves fit, internal
  vertical scroll (`.log-scroll`) only past the 5-column capacity (below a
  ≈332px stage with the banner in view — a defensive fallback below the
  316px minimum). At 0 moves the in-band card shows the short "No moves yet."
  placeholder (vertical, centered, aria-hidden); 1+ moves hides it, and clear
  (Reset / Scramble / Solve) restores it — `renderMoves` is the single render
  path. The canvas wrap's right inset is 16 + the card's live width
  (re-measured whenever the column count changes — move add/clear as well as
  resize) and its bottom reservation is 0 — the cube re-centers in the
  remaining space. Out-of-band the bottom dock stands unchanged. Full detail
  in §2 *Right-docked Move Log band*; covered by
  `tests/log-dock-test.js` (188 checks, `npm run test:logdock`).
- **Banner auto-hide (stage < 636px)**: on the first key press or pointer
  interaction the top banner slides out of view (stays in the DOM; status /
  move-counter keep running); the canvas top band, the right-docked log top
  and the pinned panel top all track the live banner rect (0-clamped) from
  ≈68px to ≈16px; a resize back to ≥ 636 slides it in and disarms, re-entering
  the band re-arms; the minimum-viewport guard disarms it (no hide behind the
  opaque overlay). `tests/banner-hide-test.js`.
- **Minimum-viewport guard (390×316)**: below `MIN_STAGE_W` × `MIN_STAGE_H`
  (derived from the supported device list, `tests/README.md`) the stage is
  `visibility: hidden` and the `#minvp-message` sibling covers the screen —
  toggled bidirectionally at boot and on every resize by
  `checkMinViewport()`. `tests/min-viewport-test.js`.
- **Drawer first-load race**: Tailwind v4's browser build loads via the runtime
  **Play CDN `<script>`**, so its `w-12`/`gap`/`p-3` columns may not be laid out when the
  module first runs. Measuring the closed shift that early is too small and leaves
  the panel peeking. The shift is therefore kept at a fully-hidden CSS default
  until `load`/`ResizeObserver` (plus a couple of rAFs) report a stable width; auto
  re-measurements snap (no slide), so the panel never visibly slides or peeks on
  first load.
- **Drawer width threshold** (the overlap rule and its `drawerOverlapsCube()`
  test were deleted): the drawer's **startup state is a width test AND a
  layout test** — `decideStartupControlDrawer()` sets it open when the stage
  is wider than 750px **and** the live layout is TALL (a short layout starts
  closed even on a wide stage; boundary: 750 → closed, 751 → open) — and
  `closeControlDrawerOnNarrow()`, run by the Scramble/Solve click handlers,
  re-measures the stage width at click time and slides the open drawer away
  only when it is 750px or narrower (on a wide stage the clicks leave it
  open). Resizing never re-evaluates the drawer's open/closed state; the
  ResizeObserver only re-measures the canvas band from the drawer's live
  position (the TALL/SHORT layout does re-evaluate on every pass).
- **Batch animation**: scramble and solve clear the log, then enqueue the entire
  sequence up front (so the Move Log shows all buttons at once), then auto-advance
  via `startCurrent()` → `finishMove()` → `startCurrent()` … until the queue drains.
  Step mode plays one move and stops (auto=false).
- **Per-move duration constants**: `TURN_SECONDS = 0.42`, `DOUBLE_PENALTY = 1.15`
  (half-turns take ~15% longer), `PACE = { scramble: 1, turn: 1, solve: 1.15 }`
  (solves play slightly slower than scrambles). Speed slider scales all durations.
- **Touch pinch-zoom**: the `Orbit` class handles two-finger pinch zoom in addition
  to mouse-wheel zoom. Single-finger touch orbit is also supported.
- **Panel vertical placement**: `applyCanvasRect` also places the drawer
  container — stage height > 660px (bottom-docked log, tall unit) → the unit
  vertically centered between the banner bottom and the Move Log top, clamped
  so it never overlaps the banner; stage height 660 or below (right-docked
  log) and ≥ 636px (`PANEL_FIT_MIN`, held at the device-fit value) → centered
  between the banner bottom and the **stage bottom** (the right-docked log
  leaves the stage bottom clear); below 636px → top-pinned at banner + 16px;
  and in the SHORT layout the container spans the available area and the
  single visible panel centers inside it (the face panel's slack at 316px is
  −1px — clipped symmetrically, intentional). The `top-[68px]` first-paint
  fallback is banner 52px + 16px exactly; may clip the stage bottom — by
  decision, no guard. The canvas rect never
  moves with the panel — its top stays at banner + 16px in every branch.
- **Render loop**: `requestAnimationFrame` loop with `paused` flag (set during
  screenshot capture). dt capped at 50ms to prevent spiral-of-death.
- **`window.__RUBIKS__` hook**: `setCamera()` resets to home position; `setPixelRatio(pr)`
  forces the renderer's pixel ratio; `renderFrame()` renders with a transparent
  background; `syncLog()` forces all log moves to "done" state; `drawerState()`
  reports the live drawer layout/state; `waitUntilIdle()`
  waits for animations to finish.
- **Hint dismissal**: a capture-phase `document` listener dismisses the drag-to-orbit
  hint on the first `keydown` or `pointerdown` event (any element). If
  `prefers-reduced-motion: reduce` is active, it removes immediately without the
  fade animation.
- **Step-button enable/disable**: `updateStepButtons()` mirrors the cursor into the
  two step buttons — `← Step` disabled at cursor 0, `Step →` disabled at the end of
  the log. It runs **only at rest** (initial load, after Reset, and when a batch or
  single-step drains in `settle()`), never per-`finishMove`, so a running
  Scramble/Solve leaves the buttons untouched and refreshes them once at the end —
  the buttons don't flicker.
- **Cursor model (step/branch/solve)**: `state.cursor` is the "current step"; the
  cube's physical state is always `moves[0..cursor-1]`. Step →/← move the cursor
  (Step-back animates the inverse and retreats, keeping the move in the log to
  replay — there is **no separate redo stack**). A hand turn branches the log at
  the cursor (discard moves past it, then append). **Solve clears the log first**
  then computes the solution from the cube's *current physical state*
  (`readFaceletString(cubies)`), so it always solves the cube as it actually is —
  the earlier bug was a stale redo stack being replayed ahead of the solution.
- **Move limit (`MAX_MOVES = 36`)**: the Move Log holds at most 36 moves. The
  two choke points enforce it: `userTurn()` checks `state.moves.length >=
  MAX_MOVES` *after* truncating to the cursor (so an undo frees a slot) and
  refuses the turn with a "Maximum moves allowed: 36" toast (1s, fades, no
  spinner); `solve()` checks `tokens.length > MAX_MOVES` after `parseAlg` and
  *before* `resetMoves()`, refusing over-cap answers with a "Failed to find a
  solve solution" toast while leaving the log and cube untouched. Scrambles
  (18–24) never hit the cap.
- **Solver lifecycle**: `Cube.initSolver()` is deferred in a `setTimeout(50ms)`;
  the Solve button awaits readiness.
- **All code well-commented**, free of placeholder or missing functions.
