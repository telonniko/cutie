# Cutie — Interactive 3D Rubik's Cube

**Cutie** is a single-file, fully client-side 3D Rubik's Cube simulation and
solver, *homegrown* with Qwen4-35B-A3B. [Try it here](https://telonniko.github.io/cutie/).
It renders a real 3×3×3 cube in your browser with **Three.js**, lets you
scramble and turn it by hand, and then uses
**[cubejs](https://www.cs.usc.edu/~pwadler/cubelys/cubejs.html)** to compute
and animate the exact sequence of moves that solves it — step by step, on
screen.

Everything runs locally: no backend. Just open `index.html`.

---

## Screenshots

Nine shots of the app — desktop (1024×768) ×2 plus the iPhone 17 Pro Max
viewports, portrait (440×795) and landscape (832×330) — captured with the
`agent-browser` tool:

| Portrait (440×795) | Landscape (832×330) |
|:--:|:--:|
| ![Portrait — initial load](docs/screenshots/pro-portrait-1.png) | ![Landscape — after first interaction](docs/screenshots/pro-landscape-1.png) |

Open the [gallery](docs/screenshots/index.html) for all nine captioned shots.

---

## How to run

Double-click `index.html` in your file manager and open it in a modern browser
(Chrome, Edge, Firefox, or Safari). That's all you need — Three.js, cubejs and
Tailwind load from CDNs, and every feature (scramble, solve, step, reset) runs
locally with no server.

---

## How to play

1. **Start solved.** The cube loads in a clean, fully-solved state (each face
   one color). The status pill in the top banner reads **Solved**.
2. **Scramble it.** Click **Scramble** (or press `S`) to apply a random
   18–24 move sequence with a quick animation. The status flips to
   **Scrambled** and the move log fills with the sequence.
3. **Turn faces by hand.** The left drawer's face-button grid turns each face
   **CW**, **CCW** or **HALF** (180°) with one tap — or use the keyboard:
   `U` `D` `L` `R` `F` `B`, `Shift`+key for counter-clockwise, `Alt`/`Option`+key
   for a half turn. Drag the cube to orbit, scroll (or pinch) to zoom.
4. **Solve it.** Click **Solve** (or `Alt+S`): cubejs computes the solution
   from the cube's current state and animates it step by step, so the log shows
   the exact solve sequence. Solve stays dimmed while the cube is solved —
   there is nothing to solve. Solutions longer than the 44-step limit are
   refused with an "Unable to solve" status.
5. **Walk the history.** `← Step` / `Step →` (or the arrow keys) step one move
   back or forward — and **clicking any move-log button** jumps the cursor
   straight to that step, animating forward or backward to it. The violet **▶**
   at the head of the log steps all the way back to the solved state.
6. **Reset.** The **Reset** button (or `0`) snaps back to solved instantly.
7. **Set the pace.** The Animation Speed slider (0.3×–3×) scales every turn.
8. **Get help.** Press `?` or `H` (or click the violet **Help** button) to open
   the keyboard-shortcuts overlay; `Esc`, the × button, a backdrop click or
   `?` / `H` again closes it.

---

## Interface tour

- **Top banner** (50px): glyph logo, the "Cutie" wordmark with its credit, and
  a status pill (colored dot + status + live move count). On viewports shorter
  than 720px the banner auto-hides on the first interaction to free space; the
  `K` key toggles it manually at any size above the minimum viewport.
- **Control drawer** (left edge): the face-key grid (CW / CCW / HALF columns),
  the Animation Speed slider, and the six action buttons (Scramble, Solve,
  ← Step, Step →, Reset and the violet Help). The arrow tab toggles it; it
  starts closed on viewports narrower than 650px or shorter than 342px, a
  resize that crosses 650px upward re-opens it automatically, and
  Scramble/Solve close it only on narrow viewports (under 650px wide) —
  wider viewports keep the drawer in whatever state it is in.
  Below 520px viewport height the drawer shows one panel at a time — the
  control card first — switched by the "One"/"Two" segmented tabs; the keys
  `1`/`2` also toggle the drawer and select the shown panel.
- **Help overlay**: a modal listing every keyboard shortcut, grouped into
  **Cube moves**, **Controls**, **Panels** and **Display**. Opened with `?` /
  `H` or the Help button; closed with `Esc`, the × button, a backdrop click or
  `?` / `H` again. While it is open the other shortcuts are paused.
- **Move log**: a horizontal log docked along the bottom on viewports 650px
  tall or taller; below that height it re-docks as a vertical card on the
  right edge. A violet **▶** button at the head of the log steps back to the
  solved state; buttons are colored by cursor position (applied / current /
  pending) and are clickable to seek; while a turn is in flight the lit
  (current) button and the move count step onto the turning move *before* its
  animation starts. While empty, the placeholder points at the drawer tab
  ("Click tab on the left to show controls.") whenever the controls are tucked
  away, and reads "No moves yet." otherwise. Applied steps are capped at **44**.
- **3D viewport**: drag to orbit, scroll/pinch to zoom (damped OrbitControls).
  The "Drag to orbit · Scroll to zoom" hint fades away on the first
  interaction.
- **Debug readout**: press `V` (or click the "MOVE LOG" title) to show the
  live viewport-size display in both log docks.
- **Tiny viewports**: below 390×316 the app covers the screen with a
  "viewport too small" message instead of the stage.

---

## Keyboard shortcuts

| Key | Action |
|-----|--------|
| `U` `D` `L` `R` `F` `B` | Turn that face clockwise |
| `Shift` + face key | Turn that face counter-clockwise |
| `Alt`/`Option` + face key | Turn that face 180° (half turn) |
| `S` | Scramble |
| `Alt`/`Option` + `S` | Solve |
| `0` | Reset |
| `→` / `←` | Step forward / step backward |
| `C` | Toggle the control drawer |
| `1` / `2` | Toggle the drawer; in short viewports also select the shown panel (same key twice in a row closes it) |
| `?` / `H` | Toggle the keyboard-shortcuts help overlay |
| `K` | Toggle the top banner |
| `V` | Toggle the debug viewport-size display |

---

## Move notation

Standard **Singmaster notation**: face letters `U D L R F B`, `'` for a
counter-clockwise quarter turn, `2` for a 180° half turn. The move log caps
**applied steps at 44** — turning past the cap is refused with a toast, and a
solver answer longer than the cap is reported as "Unable to solve".

---

## How it works

- **Single file**: the entire app is `index.html` — HTML + embedded CSS +
  embedded JS. No framework.
- **Three.js r187** loads as ES modules through an import map (including the
  official `OrbitControls` and `RoundedBoxGeometry` addons); the WebGL
  renderer is transparent so the page's CSS gradient shows through.
- **cubejs v1.1.0** (`cube.js` + `solve.js`) is the source of truth for the
  cube state; solving is delegated entirely to its solver.
- A **pure-logic core** (`CutieCore`, extractable between the
  `CUBE:START`/`CUBE:END` sentinels) maps facelet strings to/from the cubie
  model, generates scrambles (18–24 moves, no two consecutive same face) and
  calls the solver. The 3D layer animates turns with a pivot group and snaps
  back to exact grid-snapped transforms at the end of each move — zero
  floating-point drift.
- **Tailwind CSS v4** (browser Play CDN) handles styling.

---

## Tech

Three.js · cubejs · Tailwind CSS · vanilla JavaScript — no framework.
