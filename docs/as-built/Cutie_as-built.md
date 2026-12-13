# Cutie — Interactive 3D Rubik's Cube (as-built)

Cutie is a complete, single-file HTML application (`index.html`) that renders a
3D, interactive 3×3×3 Rubik's Cube simulation in the browser. It runs 100%
client-side with no external backend; every library is loaded from a CDN.

The app is a straightforward **flex-column layout** (banner / middle row /
footer) with an official `OrbitControls`, a `cubejs` `Cube` instance as the
single source of truth, and a pure-logic core exposed as `CutieCore`. This
document describes it section by section, as built.

---

## 1. Library Loading

- **Tailwind CSS** v4 via the browser **Play CDN** build
  (`@tailwindcss/browser@4`).
- **cubejs** v1.1.0 via two classic `<script>` tags (`lib/cube.js` +
  `lib/solve.js`) that attach `window.Cube`.
- **Three.js r187** as an **ES module** via an **import map**:

  ```html
  <script type="importmap">
  { "imports": {
      "three": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js",
      "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/" } }
  </script>
  ```

  The app script is `type="module"` and imports `three`,
  `three/addons/controls/OrbitControls.js` and
  `three/addons/geometries/RoundedBoxGeometry.js`. There is **no
  `window.THREE` re-export**.
- **CutieCore** — the pure-logic cube core — is a separate classic `<script>`
  between the `// === CUBE:START ===` / `// === CUBE:END ===` sentinels and
  attaches `globalThis.CutieCore`. The module script reads it as
  `const CORE = globalThis.CutieCore`. All DOM/three.js code lives outside the
  sentinels so the core stays extractable (§3).

---

## 2. Stage & Layout (flex, not bands)

### Page & stage
- `html, body`: `height: 100%; margin: 0; overflow: hidden`, and a
  **radial-gradient page background**:
  `radial-gradient(ellipse at 50% 38%, #171b26 0%, #0d1018 55%, #0a0c12 100%)`.
  Body text color `#e7eaf2`, Inter font stack. `<html class="dark">`.
- **`#stage`** is the bounding box the entire app lives in: `width: 100%`,
  `max-width: 1366px`, `height: 100dvh`, `max-height: 1276px`,
  `margin: 0 auto` (horizontally centered, **top-anchored**),
  `position: relative; display: flex; flex-direction: column; overflow:
  hidden`. On viewports wider than 1366px or taller than 1276px the stage is
  capped and the body gradient shows as letterbox margins.
- The layout is a **flex column**, not absolutely-positioned chrome bands:
  1. **`#bannerWrap`** — top banner, fixed **50px** tall, `shrink-0`,
     `overflow-hidden`, with `transition: height .35s ease`; the
     `.banner-hidden` class collapses it to `height: 0` (§5).
  2. **`#middleRow`** — `flex-1 flex min-h-0`, holding **left panel**
     (`#leftPanel`, the control drawer + its tab), the **center 3D viewport**
     (`#viewport3d`, `flex-1 min-w-0 relative`) and the **right panel**
     (`#rightPanel`, the vertical Move Log card).
  3. **`#footer`** — the horizontal Move Log, `shrink-0`, `max-h-[32vh]`.
- The WebGL canvas is **full-bleed under the drawer tab**: `resizeRenderer()`
  extends `#viewport3d` left by exactly the drawer tab's width
  (`viewportEl.style.marginLeft = '-ext'`, where `ext = #drawerTab.offsetWidth`)
  so the scene also shows in the tab column above/below the tab button — the
  cube is no longer cut at a straight line at the viewport edge. A **camera
  view offset** (`camera.setViewOffset(w, h, -ext/2, 0, w, h)`) shifts the
  frustum right by half the extension, so the cube stays centered over the
  principal window (the region it was centered in before) at the exact old
  pixel scale — no distortion. The hint pill and toast are re-centered over
  the principal window (`left = (ext + w) / 2`). The renderer is sized from
  the element's client box with pixel ratio capped at `min(devicePixelRatio,
  2)`, driven by a `ResizeObserver` on **both** `#viewport3d` and
  `#drawerTab` (the tab width can change with fonts/zoom). There is **no
  empty-rectangle band math** — the flex layout *is* the band math: shrinking/
  hiding a panel simply gives the viewport more room.
- **Minimum-viewport guard**: below **390×316** (`MIN_W`/`MIN_H`) the stage is
  `hidden` and a fixed full-screen `#tooSmall` overlay (z-50, `#0a0f1a`
  background, neutral-800 card with a red left border, `whitespace-pre-line`)
  shows: *"Viewport too small. / Minimum Supported: w=390px, h=316px. / Your
  viewport: w=…px, h=…px."* Toggled by `applyLayout()` at boot and on every
  resize (`#tooSmall` lives outside `#stage`, so it survives the stage being
  hidden).

### Height-driven layout switches (all in `applyLayout()`)
`applyLayout()` runs at boot, on every `resize`, and after the first
interaction (§5). It keys four independent switches on the viewport:

| Switch | Rule |
|---|---|
| **Banner auto-hide** | `vh < 720` **and** first interaction already happened → `#bannerWrap.banner-hidden` (collapses 50px → 0 with a .35s height transition). At `vh ≥ 720` the banner is always in view. The `K` key overrides this manually (`bannerManual`) until the next `K` press. |
| **Move Log dock** | `vh ≥ 650` → horizontal **footer** log shown, `#rightPanel` hidden; `vh < 650` → footer hidden and the **right panel** (vertical log card) shown. Exactly one of the two at a time. |
| **Low-height drawer** | `vh < 520` (`LOW_H`) → the drawer shows **one panel at a time**, switched by the "One"/"Two" segmented tab strip (`#drawerTabStrip`); at `vh ≥ 520` both panels show stacked and the strip is hidden. |
| **Drawer start / auto-close** | On load the drawer starts **closed** when `innerWidth < 650` (`DRAWER_NARROW_W`) **or** `innerHeight < 342` (`DRAWER_SHORT_H`); a resize crossing either threshold downward auto-closes an open drawer, and a resize crossing 650px **upward** (narrow → wide) auto-opens it. |

### Drawer width & height rules
The drawer's open/closed state is width- **and** height-driven (§4): on load
it starts **closed** when `window.innerWidth < 650` (`DRAWER_NARROW_W`) or
`window.innerHeight < 342` (`DRAWER_SHORT_H` — below that the single
low-height panel can't fit alongside the banner); a resize that crosses
either threshold **downward** auto-closes an open drawer, and a resize that
crosses 650px **upward** (narrow → wide) auto-opens it; a manual open is
respected by later resizes that stay on one side; Scramble/Solve close it on
start **only on narrow viewports** (`innerWidth < 650`) — wide viewports keep
the drawer in whatever state it is in. Below 342px the banner and the drawer
can't fit together: opening the drawer hides the banner, and showing the
banner (`K`) closes the drawer.

---

## 3. Cube Core (`CutieCore` — pure logic)

The core is pure math over a **facelet string** matching cubejs exactly
(54 chars, 9 per face in cubejs order `U R F D L B`, row-major) plus a
**visual cubie model** (`{ p: {x,y,z}, stickers: { FACE: colorLetter } }`).
It has **no DOM and no three.js dependencies** and is exposed as
`globalThis.CutieCore` between the extractable sentinels.

### Tables & helpers
- `FACE_ORDER`, `SOLVED_FACELETS`, `FACE_COLORS` (WCA stickers: U `#f2f2f2`
  white, D `#fbbf24` yellow, F `#22c55e` green, B `#3b82f6` blue, R `#ef4444`
  red, L `#f97316` orange), `FACE_AXIS` (rotation axis + outward sign per
  face), `FACE_LAYER` (±1 layer coordinate), `FACE_CELLS` / `CELL_OF`
  (facelet-cell ↔ cubie-position mapping, verified against cubejs tables),
  `DIR` / `DIR_VEC` (outward face normals).
- `parseMove(tok)` / `makeToken(face, turns)` / `inverseToken(tok)` —
  Singmaster notation (`U`, `U'`, `U2`).
- `rotOnce(v, face)` — **exact integer** rotation of a grid point/direction by
  one CW step (as seen looking at the face); `rotateGrid(g, face, turns)` and
  `moveAngleRad(face, turns)` build on it (a CW turn is
  `-sign · 90° · turns` about the positive axis).
- `faceletsToCubies(str)` / `cubiesToFacelets(cubies)` — convert between the
  facelet string and the visual model.
- `applyMoveToCubies(cubies, tok)` — applies a move to the visual model in
  pure logic (mirrors the 3D animation — available for parity checks).
- `genScramble(rand)` — **18–24 moves**, no two consecutive same face,
  modifiers `''` / `'` / `2`.
- `solveFacelets(str)` — delegates to cubejs: lazily calls
  `Cube.initSolver()` once, then `Cube.fromString(str).solve()`, returned as
  a token array. **No home-grown solver.**

### Source of truth
The app keeps a **cubejs `Cube` instance** (`cube = new Cube()`) as the single
source of truth: `cube.move(token)` is applied **only after** the matching
animation completes (§6), `cube.asString()` feeds `stateStr` (used by Solve),
and `cube.isSolved()` drives the idle status. `buildCubeFromFacelets(str)`
rebuilds the 3D meshes from a facelet string (Reset / boot).

### Move notation
Standard **Singmaster notation**: `U D L R F B`, `'` (counter-clockwise),
`2` (180° half-turn).

---

## 4. User Interactions & Controls

### Control drawer (left edge)
`#leftPanel` holds the **`#drawer`** card — `w-[192px]`, glassy
(`bg-[rgba(15,18,26,0.82)]`, backdrop blur 14px, ring border, `border-l-0`,
`rounded-r-[14px]`, `overflow-y-auto`, `max-h-[calc(100%-16px)]`) — plus the
**`#drawerTab`** toggle button: a vertical strip with **three arrow glyphs**
that slide with state — **▶▶▶ when closed** (drawer slides open to the right),
**◀◀◀ when open** (slides closed to the left), kept in sync by
`syncDrawerTab()`. The tab is a real `<button>` (title "Show/Hide control
buttons"), so it works on touch devices with no keyboard.

There is **no slide animation**: the drawer is simply `hidden`/shown
(`display` toggle via Tailwind's `hidden` class); the arrows communicate
which way it *would* move.

The drawer stacks two sections:

1. **`#faceKeys`** — a 3-column grid (`grid-cols-3 gap-1`) with header row
   **CW / CCW / HALF**, then **18 face buttons injected by JS** (6 faces ×
   3 turn types): `U…B` (CW, `#232d47`), `U'…B'` (CCW, `#232d47`),
   `U2…B2` (HALF, blue `#1d64a8`). Each is `h-7`, `rounded-[12px]`, with a
   **pressed visual state** (`.fkey.pressed`: blue border `#6ea8ff`,
   `scale(0.96)`).
2. **`#controlsPanel`** — the **Animation Speed** slider (range 0.3–3, step
   0.1, default 1.0; custom CSS: blue→violet gradient track, 20px white round
   thumb; "Slow"/"Fast" labels; live `1.0×` readout in `#speedVal`) above the
   six action buttons in a bordered inner stack: **Scramble** (blue) +
   **Solve** (green) on one row, **← Step** + **Step →** on the next,
   **Reset** (red) + **Help** (violet, 🛟) on the last row. All `.ctl` buttons
   get hover-lift / press-scale states, `touch-action: none` (matches `.fkey`
   — stops iOS from reading rapid taps as a double-tap zoom) and an
   `opacity: .55; cursor: not-allowed` disabled style (the Step buttons disable
   at the ends of the cursor; **Solve** additionally dims while the cube is
   solved). The pointer-triggered Step
   buttons also get a `.ctl.pressed` held state — blue border `#6ea8ff`,
   `scale(0.96)`, same look as `.fkey.pressed`.

**Low-height mode (`vh < 520`)**: the drawer can only fit one section at a
time, so `#drawerTabStrip` — a connected **segmented control** ("One" /
"Two", `.seg-ctl`/`.ptab`: single rounded container, amber `#fbbf24` filled
active half, subtle amber outer glow) — appears at the drawer's bottom.
`activePanel` 1 = face keys, 2 = controls; the inactive section is `hidden`.
The **first open of a session shows panel 2 (controls)**
(`LOW_H_DEFAULT_PANEL`), and the choice is **sticky**: closing the drawer
remembers the showing panel (`lowHPanelChoice`) and the next open restores
it. The **`1` / `2` keys** (Digit/Numpad) toggle the drawer like `C`, and
while the strip is visible (low height) also select the shown panel — a
closed drawer opens on the pressed panel, a different key switches, and the
same key twice in a row closes it (the chain resets on `C` and tab clicks).

**Open/close rules** (`DRAWER_NARROW_W = 650`, `DRAWER_SHORT_H = 342`):
- **Load**: starts closed when `innerWidth < 650` **or** `innerHeight < 342`
  (first layout pass).
- **Resize crossings** (wide → narrow, or tall → short): auto-close an open
  drawer; a **narrow → wide** crossing (650px upward) auto-opens it. Resizes
  that stay on one side do **not** toggle a manually opened drawer.
- `setDrawerHidden()` re-renders **both move logs** after toggling, so the
  empty-log hint (§5) flips with the drawer state: tab-pointing while hidden,
  "No moves yet." while open.
- **Tab click** or the **`C` key** toggle it (`C` works even while a turn is
  animating — it is UI-only).
- **Scramble / Solve** call `closeDrawer()` on start **only when
  `innerWidth < 650`** (narrow viewports); on wide viewports the drawer
  keeps whatever state it is in, before and after the animation.
- **Below 342px** the banner and the drawer can't fit together: opening the
  drawer hides the banner immediately; showing the banner (`K`) closes the
  drawer instead.

### Face buttons & keys
- Each on-screen button is **one fixed move** — no modifiers, no
  double-click detection; a tap is exactly one move (important on touch
  devices).
- Turns fire on **`pointerup`**, not `click` (Safari can suppress/defer
  `click` after a tap). A press only counts while the pointer stays on the
  key: `pointerleave`/`pointercancel` un-depress, and a `pressedByPointer`
  flag means dragging off and releasing elsewhere (or back on) does **not**
  fire a move. Turns are ignored while `busy`.
- The **Step ← / Step → buttons use the same pointer model** via
  `bindPressTrigger()`: the move fires on `pointerup`, dragging off
  un-presses and cancels, `pointerleave`/`pointercancel` release the press,
  and a `.pressed` class shows the held state. Keyboard activation
  (Enter/Space) still works through a `click` fallback that only accepts
  `e.detail === 0` (browser-generated keyboard clicks). Scramble, Solve,
  Reset and Help remain plain `click` listeners.
- **Keyboard face keys** match on `e.code` (physical key) so macOS
  `Option+letter` composed glyphs (`Option+U` → `µ`) still map correctly:
  `U D L R F B` = CW, `Shift`+ = CCW, `Alt`/`Option`+ = 180° (Alt wins when
  both held). A keyboard turn **flashes** the matching on-screen button
  (`.pressed` for 150ms) via `flashFaceButton()`.

### Primary actions
| Button | Action |
|--------|--------|
| **Scramble** | Closes the drawer **on narrow viewports** (`innerWidth < 650`; wide keeps the drawer in whatever state it is in), generates an 18–24 move scramble (`genScramble`), **replaces the whole log up front** (cursor 0), then animates each move advancing the cursor — so the log shows the full sequence at once and ends with cursor == log length. |
| **Solve** | Closes the drawer **on narrow viewports** (`innerWidth < 650`, same rule as Scramble), computes `solveFacelets(stateStr)` via cubejs from the cube's **current** state. **Disabled (dimmed) while the cube is solved** — fresh page, after Reset, after Scramble+Solve or stepping back to the start — and `doSolve()` early-returns, so even the `Alt+S` shortcut is a no-op on a solved cube. Over-cap answers (> `MAX_MOVES`) are refused with the toast *"unable to solve within 44 steps"* and status **"Unable to solve"**. Otherwise the log is replaced up front and animated like a scramble. |
| **← Step** | Animate the inverse of `moveLog[cursor-1]`, cursor−1. The undone move **stays in the log** to replay. Disabled at cursor 0; a tap during an animation is silently ignored by the busy guard (§7). Fires on `pointerup` like a face key. |
| **Step →** | Animate `moveLog[cursor]`, cursor+1. Disabled at the end of the log; a tap during an animation is silently ignored by the busy guard. Refuses (toast) at the cap. Fires on `pointerup` like a face key. |
| **Reset** | Instant: new `Cube()`, rebuild meshes from the solved facelet string, clear the log, status "Solved". Ignored while `busy`. |
| **Help** | Toggles the keyboard-shortcuts help overlay (§5); the `?` / `H` keys do the same. |

`updateControls()` mirrors the **cursor** and the **solved state** into the
buttons: the Step buttons disable at their ends (nothing to step back/forward)
and **Solve disables whenever `cube.isSolved()`**. Nothing is
visually disabled while `busy` — the `runBusy` guard silently ignores
clicks/keys during an animation, so dimming the panel on every quick face
turn would only make it flicker.

### Speed slider
Range 0.3–3, step 0.1, default 1.0, with "Slow"/"Fast" labels and a live
`N.N×` readout. It scales every animation duration (§6).

---

## 5. UI & Polish

### Top banner (50px)
One continuous edge-to-edge strip (`h-[50px]`,
`bg-[rgba(13,16,24,0.55)]`, backdrop blur, hairline bottom border):
- **Left**: a decorative 3×3 grid of 9px colored squares (glyph logo,
  `aria-hidden`), the **"Cutie"** wordmark, a hairline divider, and the credit
  **"by Qwen4-35B-A3B"** (12px slate-400).
- **Right**: a glassy **status pill** — colored dot + status text + divider +
  "Moves" label + live move count (`#moveCount`, tabular numerals).
- **Auto-hide**: on stages shorter than **720px** tall, the banner collapses
  (`#bannerWrap.banner-hidden`, height 50→0 over .35s) on the **first key
  press or pointer interaction** — a one-shot `window` `pointerdown`/`keydown`
  listener that dismisses the hint toaster, sets `bannerDismissed`, re-runs
  `applyLayout()`, then detaches itself. The banner stays in the DOM (status /
  counter updates keep running). At `vh ≥ 720` it never hides. A resize back
  above 720 shows it again (`applyLayout` re-evaluates the flag).
- **Manual toggle**: the **`K` key** flips a `bannerManual` override that wins
  over the auto rule until the next `K` press. Below 342px the banner and the
  drawer are mutually exclusive: showing the banner closes the drawer, and
  opening the drawer hides the banner.

### Move Log — two docks, one render path
`renderLog()` renders **both** docks plus the shared counters on every change;
`applyLayout()` shows exactly one dock per the 650px rule.

- **Footer (horizontal, `vh ≥ 650`)**: a glassy card (`max-h-[32vh]`, 4px
  inset) with a header row — the invisible **MOVE LOG** button (left), the
  debug `vps` readout (middle), and the `cursor/total moves` index (right) —
  a hairline divider, then `#footerLog`: a **wrapping centered row** of move
  buttons (`flex-wrap`, 3px row gaps) that grows downward and only scrolls
  once the footer hits its 32vh cap (`overflow-y-auto` + `min-h-0`). Empty
  state placeholder is **drawer-aware** (`emptyLogHint()`): *"Click tab on the
  left to show controls."* while the drawer is hidden, *"No moves yet."*
  when it is open — `setDrawerHidden()` re-renders the dock so the hint flips
  with the tab.
- **Right panel (vertical, `vh < 650`)**: an `aside` inset 4px from the
  stage's right edge holding a glassy card: a **vertical meta column**
  (`writing-mode: vertical-rl` + `rotate(180deg)`, so the DOM's last child
  renders on top): **MOVE LOG** button on top, debug `vps` in the middle, move
  index at the bottom; a vertical divider; then either the centered vertical
  placeholder (`#rlogEmpty`, also vertical writing-mode, carrying the same
  drawer-aware hint text as the footer) or `#rlogArea` — a **column-major**
  flow led by the violet start button: explicit flex columns
  (24px wide, 2px gaps) filled top→bottom then rightward, with
  `makeStartButton()` as the first node. The per-column
  capacity is **measured live** with a probe `.logbtn` (real rendered height,
  `LOG_BTN_H = 24` only as fallback):
  `perCol = max(1, floor((areaH + 2) / (btnH + 2)))`.
- **Move buttons** (`.logbtn`, both docks): monospace 24×24px, rounded, with
  three cursor-driven states — **applied** (`i < cursor`, lighter fill),
  **current** (the lit button: `hl` — the move **in flight**, set by
  `setHl(i)` *before* each animation starts — or `cursor - 1` when idle;
  amber `#fbbf24` fill + glow), and plain pending. `setHl` also steps the
  `cursor/total` index onto the same move, so the lit button and the counter
  never disagree while a turn is in flight. **Every button is clickable**:
  it calls `seekTo(i + 1)`, animating forward or backward to that step
  (title "Step cursor to this move").
- **Start-of-log button** (`.logbtn-start`, both docks): a violet ▶ (`#34304d`
  fill, `rgba(167,139,250,.4)` border, `#c4b5fd` glyph) rendered as the
  **first node** of every log, ahead of the move buttons. Move buttons can't
  express "back past move #1" (clicking button *i* lands the cursor on
  *i+1*), so without it the last step could never be undone from the log;
  clicking it calls `seekTo(0)` (title / aria-label "Step back to the solved
  state").

### Debug vp-size display
Hidden by default. Toggled by the **`V` key** or by clicking either
**"MOVE LOG"** title (styled as plain text — an "invisible" `.mlog-btn` with
`aria-pressed` and a hover tooltip "Toggle vp size display (debug)"; press
gives a face-key-style scale-down + amber flash). It reveals a `.vps` span in
**both** docks (kept in sync via `querySelectorAll`) reading
`vps: (w=…, h=…)` (stage client size) in amber monospace. Like `C`, `V` works
while a turn is animating.

### Status pill
`STATUS_COLORS`: `Solved` `#4ade80`, `Scrambled` `#38bdf8`,
`Scrambling...` / `Solving...` `#fb923c`, `Error!` `#f87171`, fallback
`#64748b`. Status texts: **"Solved"**, **"Scrambled"**, **"Turning..."**,
**"Scrambling..."**, **"Solving..."**, **"Unable to solve"**, **"Error!"**.
The banner's **Moves counter shows the total log length**; the docks' index
shows `cursor/total moves` (or `0 moves` when empty).

### Toast
`#toast` — a pill centered over the 3D viewport (`role="status"`,
`aria-live="polite"`), fade/slide in over .3s, auto-hidden after **1.0s**.
Used for the two refusals: *"Maximum step limit (44) reached."* and
*"unable to solve within 44 steps"*.

### Drag hint
`#hintPanel` — a glassy pill **centered over the 3D viewport**: *"Drag to
orbit · Scroll to zoom"* (clamped font size, `white-space: nowrap`, smaller
padding under 480px). Dismissed on the **first pointer/key event** (same
one-shot window listener as the banner): fade out (.25s), then removed from
layout 300ms later.

### Help overlay (`?` / `H`)
`#helpOverlay` — a modal (`role="dialog"`, `aria-modal`, translucent backdrop)
centered over the stage, holding `#helpPanel`: a scrollable card titled
**Keyboard shortcuts** with every shortcut grouped into **Cube moves**,
**Controls**, **Panels** and **Display**, a dark-red × close button
(`bg-[#5c2430]`, text `#f3b6bd`, hover `#71303d`) and the footer note
*"Press ? or H again, or Esc, to close."* Opened by the violet **Help**
button in the drawer (`#btnHelp`) or the **`?` / `H` keys**; closed by `Esc`,
`?` / `H` again, the × button or a backdrop click. While open it is **modal
and first in line**: the other shortcuts are paused (only Esc / `?` / `H` are
handled) and Ctrl/Cmd combos stay with the browser.

---

## 6. Cube Rendering & Animation

### Scene
- `WebGLRenderer({ antialias: true, alpha: true })`, `scene.background = null`
  — **transparent**, so the body's CSS radial gradient shows through (this is
  what makes the letterbox margins seamless). `SRGBColorSpace` output,
  **ACESFilmic tone mapping** at exposure 1.12, `PCFShadowMap` shadows.
- `PerspectiveCamera` 42° FOV at `(5.5, 4.4, 6.9)`, target `(0, -0.05, 0)`.
- **Official `OrbitControls`** (three addon): damping 0.08, **pan disabled**,
  distance clamp 2.6–18, polar angle full 0–π. Touch orbit/pinch come from the
  addon.
- Lighting: `HemisphereLight(0xffffff, 0x3a4152, 0.95)`; key
  `DirectionalLight` (2.4) at `(4.5, 6.5, 3.5)` casting a 2048×2048 shadow
  (ortho box ±3.2, near 1 / far 18, bias −0.0006, normalBias 0.02); a cool
  rim light (`0xa8c0ff`, 0.5) from behind-left; a warm fill
  (`0xffd76a`, 1.256) from below.
- A `CircleGeometry(5.2)` **`ShadowMaterial`** ground (opacity 0.32) at
  `y = -1.32` catches the drop shadow.

### Cubies
- `cubeGroup` at `y = 0.12`. Each cubie is a **`RoundedBoxGeometry`**
  (0.92³, 3 segments, radius 0.055) with a dark body material
  (`0x15171d`, roughness .52, metalness .18).
- Each outward face gets a **sticker** child — a thin rounded box
  (0.828 × 0.828 × 0.0425, radius 0.02) oriented with
  `quaternion.setFromUnitVectors(+Z, faceNormal)` and placed 0.4725 along the
  normal; sticker materials come from `CORE.FACE_COLORS` (roughness .30,
  metalness .06). Meshes `castShadow` + `receiveShadow`.
- `buildCubeFromFacelets(str)` rebuilds all meshes from a facelet string;
  each mesh carries `userData = { g: grid position, q: accumulated quaternion }`.

### Layer-turn animation (zero-drift snap-back)
`animateMove(token)` returns a Promise:
1. The layer's meshes (those whose `userData.g[axis] === layer`) are
   `pivot.attach`-ed to a temporary `THREE.Group`.
2. The pivot rotates by `moveAngleRad(face, turns)` with an **easeInOutQuad**
   easing over `dur = max(60, BASE_TURN_MS / speed)` ms
   (`BASE_TURN_MS = 320`; the speed slider scales all durations). **Quarter,
   prime and half turns all take the same duration** — there is no
   half-turn penalty and no per-mode pacing constant.
3. On completion `snapMeshes(true)` re-attaches every mesh to `cubeGroup` and
   writes **exact** grid-snapped positions and quaternions (axis-angle
   premultiplied + normalized) — **zero floating-point drift**.
4. **Only then** does the logical state advance: `cube.move(token)` and
   `stateStr = cube.asString()` run *after* the animation resolves, so a
   rejected animation can never leave cube state ahead of the move log.
5. On any error, `snapMeshes(false)` restores the meshes' original transforms
   and the promise rejects.

The render loop is `renderer.setAnimationLoop(() => { controls.update();
renderer.render(scene, camera); })`.

---

## 7. State, Cursor Model & the 44-Move Cap

### State
`cube` (cubejs, source of truth), `stateStr`, `moveLog[]` (tokens), `cursor`
(number of logged moves applied), `busy`, `speed`, `bannerDismissed`,
`bannerManual` (K-key override, null = follow the auto rule), `activePanel`,
`lowHPanelChoice` (sticky low-height panel), `lastPanelKey` (1/2 chain),
`lowH`, `vpsVisible`, `drawerNarrowSeen`, `drawerShortSeen`, `hl` (index of
the in-flight highlighted move; null when idle).

### Cursor model
- The cube's physical state is always `moveLog[0..cursor-1]`; moves at/after
  the cursor are future moves shown in the log but not applied.
- **Step ←** animates the inverse and retreats the cursor (the move stays in
  the log to replay — **no separate redo stack**). **Step →** replays
  `moveLog[cursor]`.
- **Log-button clicks seek**: `seekTo(target)` clamps to `[0, log length]`
  (and to `MAX_MOVES`) and animates forward or backward one move at a time,
  re-rendering after each — so clicking any log button jumps the cursor there.
  The violet start-of-log button is simply `seekTo(0)` — the only way back to
  the solved state from inside the log.
- **In-flight highlight**: `setHl(i)` lights move `i` amber and steps the
  docks' index onto it *before* the animation starts (and `hl` resets to null
  after), so the lit button and the move count always match the turning layer.
- **Scramble / Solve replace the log wholesale** (cursor 0) and advance the
  cursor move-by-move as the sequence animates.

### `MAX_MOVES = 44`
The cap is on **applied steps** (the cursor), not log length:
- `faceMove()` refuses at `cursor >= MAX_MOVES` with the toast *"Maximum step
  limit (44) reached."* — no animation, no log entry.
- `stepForward()` refuses at the cap the same way; `seekTo()` clamps the
  target to 44.
- `doSolve()` refuses solutions **longer than 44 tokens** with the toast
  *"unable to solve within 44 steps"* and a persistent **"Unable to solve"**
  status (the log and cube are untouched).
- Stepping back frees a slot, so the next turn is accepted. Scrambles
  (18–24) never reach the cap.

### `runBusy(fn, busyStatus)`
Every mutating action goes through it: it silently ignores re-entry while
`busy` (the buttons are **not** visually disabled — see `updateControls()`
above), sets the busy status ("Turning..." / "Scrambling..." / "Solving..."),
syncs the Step buttons via `updateControls()`, runs `fn` (which may return a
final status like "Unable to solve"),
falls back to the idle status (Solved/Scrambled from `cube.isSolved()`), and
on throw logs + sets **"Error!"**.

---

## 8. Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `U` `D` `L` `R` `F` `B` | Turn that face clockwise |
| `Shift` + face key | Counter-clockwise |
| `Alt`/`Option` + face key | 180° half turn (wins over Shift) |
| `S` | Scramble |
| `Alt`/`Option` + `S` | Solve |
| `0` | Reset |
| `→` | Step forward |
| `←` | Step backward |
| `C` | Toggle the control drawer (works while animating) |
| `1` / `2` | Toggle the drawer like `C`; in low-height mode also select the shown panel (same key twice in a row closes it) |
| `?` / `H` | Toggle the help overlay (Esc closes it; other shortcuts pause while open) |
| `K` | Toggle the top banner (manual override of the auto-hide rule) |
| `V` | Toggle the debug vp-size display (works while animating) |

Notes: face/control keys match on **`e.code`** (physical key — macOS Option
composes glyphs like `µ`/`ş` that `e.key` would miss); `Ctrl`/`Cmd`
combinations are left to the browser; key events from `input`/`textarea`/
`select`/contentEditable targets are ignored (e.g. while the speed slider has
focus); turn/step/scramble/solve keys are ignored while `busy`, but `C`, `K`,
`1`/`2` and `V` are UI-only and always live; while the help overlay is open
everything else is paused until it closes.

---

## 9. Screenshots

- **Screenshots** are captured with the **agent-browser** tool: it opens the
  app directly (`file:///…/index.html` works — CDN scripts and the import map
  load fine from `file://`), drives the real UI (click Scramble, turn faces,
  resize) and takes native screenshots at any size.
- Scratch artifacts follow the project convention (`AGENTS.md`): temporary
  scripts go in git-ignored `tmp/`, test screenshots in `tmp/screenshots/`
  (neither is checked in). The only tracked images are the gallery shots in
  `docs/screenshots/` (§10).
- The app carries a **`?screenshot_debug=<step>`** debug hook: it freezes that
  1-based move of a scramble/solve at its first frame past halfway (~45°), so
  the pose holds still until the screenshot is taken — no timing races (bare
  flag = step 5). Without the flag nothing changes.

---

## 10. Screenshot Gallery (`docs/screenshots/`)

`docs/screenshots/index.html` is a standalone branded gallery page showing
**nine screenshots** (desktop 1024×768 ×2, landscape 832×330 ×4, portrait
440×795 ×3) with step badges, status dots, captions and hover effects.

The shots depict the **current build** and are captured with `agent-browser`
(§9), in gallery order **desktop → landscape → portrait**: desktop — initial
load (hint pill up, drawer open, banner in view, footer-log placeholder "No
moves yet.", dimmed Solve) and the help overlay after the first interaction
(hint dismissed, the `?` / `H` modal open over the unchanged chrome);
landscape — after the first interaction (banner auto-hidden, drawer closed
under 342px, right-docked vertical log showing the tab-pointing placeholder),
the low-height control panel via the arrow tab (the “Two” segment is the
default, Solve dimmed on the solved cube), mid-scramble frozen at the fifth
step with `?screenshot_debug` (two-column right log at 5/23 led by the violet
▶ start button, amber in-flight move — the frozen face and modifier are random
per scramble), and solved (the 22-move cubejs
solution at 22/22 led by ▶, last move amber); portrait — initial load (closed
drawer with its three-arrow tab, hint pill, footer-log placeholder "Click
tab on the left to show controls."), drawer open (both panels stacked,
footer placeholder flips to "No moves yet.", Solve dimmed), mid-scramble
frozen at the fifth step (footer log led by ▶ at 5/20, amber in-flight move).
Captions and alt text describe this UI; regenerate them anytime with
`agent-browser` — no repo tooling needed.

---

## 11. README.md

The project-root `README.md` documents the **current** build: title and intro
(intro credit "made with Qwen4-35B-A3B"), the screenshot table + gallery link (nine
captioned shots, §10), how to run (double-click `index.html`), how to play
(scramble, hand turns, solve, cursor walk / log-button seeking, reset, speed
slider, help overlay), an interface tour (banner auto-hide below 720px and the
`K` toggle; drawer with its 650px/342px rules and the low-height control-card
default; the help overlay; footer vs right-docked Move Log at 650px; the
44-move cap; debug vp display; the 390×316 minimum viewport), a keyboard
shortcuts table (including `?`/`H`, `K` and the `1`/`2` panel rules), move
notation and the cap's refusal toasts, a how-it-works section and a tech list
(Three.js r187 via import map, cubejs v1.1.0, Tailwind v4, vanilla JS).

---

## 12. Key Implementation Notes

- **Single file**: the entire app is `index.html` — HTML + embedded CSS + two
  embedded scripts (classic core + ES-module app).
- **Import map, not `window.THREE`**: three.js and its addons load as ES
  modules through the import map; the core is a classic script exposing
  `CutieCore`.
- **Flex layout, not band math**: banner (50px) / middle row (drawer |
  viewport | right log) / footer log; the canvas is full-bleed under the
  drawer tab with a compensating `camera.setViewOffset`, and `ResizeObserver`s
  on the viewport and the tab keep the renderer in sync. Height thresholds: 720
  (banner auto-hide), 650 (footer vs right log), 520 (drawer One/Two tabs),
  342 (drawer starts closed; banner–drawer exclusivity); width threshold: 650
  (drawer starts closed below it).
- **cubejs is the source of truth**: `cube.move()` only after the animation
  resolves; Solve reads `cube.asString()`; Reset builds a fresh `Cube()`.
- **Zero-drift animation**: pivot-group rotation during the tween, exact
  grid-snapped quaternion/position write-back at the end; error path restores
  original transforms.
- **Pointer Events, not click** for the face buttons and the Step buttons
  (`bindPressTrigger`); Scramble/Solve/Reset/Help stay plain `click`;
  `pressedByPointer` guard against drag-off releases; `touch-action: none`
  on `.fkey`/`.ctl` blocks iOS double-tap zoom; no double-click detection
  anywhere.
- **One-shot first-interaction listener** (window `pointerdown` + `keydown`)
  dismisses the hint and arms the banner auto-hide (below 720px), then
  detaches itself.
- **Busy gate**: `runBusy()` serializes all mutating actions and silently
  ignores re-entry — the control buttons are never visually disabled while
  busy (only the Step buttons reflect the cursor and Solve reflects the
  solved state); `C`/`K`/`V`/`1`/`2` bypass it (UI-only).
- **Help overlay is modal**: `?` / `H` or the Help button open it; while open
  every other shortcut is paused; Esc / × / backdrop close it.
- **In-flight highlight**: `setHl(i)` lights move `i` amber and steps the
  move-count index *before* its animation starts, so the lit button and the
  counter always match the turning layer (`hl` resets to null after).
- **Screenshot hook**: `?screenshot_debug=<step>` freezes that move mid-turn
  for capture (§9).
- **Two log docks, one renderer**: `renderLog()` writes both the footer and
  right-panel logs plus the shared `cursor/total` index and Moves counter;
  layout picks which dock is visible. Every log render puts
  `makeStartButton()` (violet ▶, `seekTo(0)`) first and the empty-state
  placeholder is drawer-aware (`emptyLogHint()`), re-rendered by
  `setDrawerHidden()` when the tab toggles.
- **All code well-commented**, free of placeholder or missing functions.