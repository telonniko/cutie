// Unit tests for the extractable Cutie core (between // === CUBE:START === / // === CUBE:END ===)
// in index.html. Run with: node tests/cube-core.test.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------- harness ----------
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  ok -', name); }
  else { failed++; console.error('  FAIL -', name, extra ?? ''); }
}
function section(name) { console.log('\n[' + name + ']'); }

// ---------- load cubejs (cube.js + solve.js, same as the two CDN script tags) ----------
const Cube = require('cubejs');
globalThis.Cube = Cube;
const solvePath = path.join(path.dirname(require.resolve('cubejs')), 'solve.js');
(0, eval)(readFileSync(solvePath, 'utf8')); // classic script: attaches to globalThis.Cube

// ---------- extract the core from index.html ----------
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
const START = '// === CUBE:START ===';
const END = '// === CUBE:END ===';
const si = html.indexOf(START), ei = html.indexOf(END);
if (si < 0 || ei < 0 || ei < si) {
  console.error('FATAL: CUBE:START/CUBE:END markers not found in index.html');
  process.exit(1);
}
const coreSrc = html.slice(si + START.length, ei);
if (!coreSrc.trim()) { console.error('FATAL: core slice is empty'); process.exit(1); }
(0, eval)(coreSrc); // defines globalThis.CutieCore
const CORE = globalThis.CutieCore;
if (!CORE) { console.error('FATAL: CutieCore not defined after eval'); process.exit(1); }

const FACES = ['U', 'D', 'L', 'R', 'F', 'B'];
const MODS = ['', "'", '2'];
function randToken(prevFace) {
  let f;
  do { f = FACES[Math.floor(Math.random() * 6)]; } while (f === prevFace);
  return f + MODS[Math.floor(Math.random() * 3)];
}

// ---------- 1. constants & facelet-string handling ----------
section('facelet constants');
check('SOLVED_FACELETS is 54 chars', CORE.SOLVED_FACELETS.length === 54);
check('SOLVED centers are U R F D L B',
  [4, 13, 22, 31, 40, 49].every((i, f) => CORE.SOLVED_FACELETS[i] === ['U', 'R', 'F', 'D', 'L', 'B'][f]));
check('matches cubejs identity asString', CORE.SOLVED_FACELETS === new Cube().asString());

section('facelets <-> cubies');
const cubies = CORE.faceletsToCubies(CORE.SOLVED_FACELETS);
check('solved state has 26 cubies', cubies.length === 26);
check('round-trip solved facelets', CORE.cubiesToFacelets(cubies) === CORE.SOLVED_FACELETS);
check('parseMove R -> {R,1}', JSON.stringify(CORE.parseMove('R')) === '{"face":"R","turns":1}');
check("parseMove R' -> {R,-1}", CORE.parseMove("R'").turns === -1);
check('parseMove R2 -> {R,2}', CORE.parseMove('R2').turns === 2);
let threw = false;
try { CORE.parseMove('X'); } catch { threw = true; }
check('parseMove rejects garbage', threw);
check("inverseToken R' is R", CORE.inverseToken("R'") === 'R');
check('inverseToken R2 is R2', CORE.inverseToken('R2') === 'R2');
check('inverseToken U is U\'', CORE.inverseToken('U') === "U'");

section('rotation math');
check('rotateGrid URF corner by R CW -> UBR slot',
  JSON.stringify(CORE.rotateGrid({ x: 1, y: 1, z: 1 }, 'R', 1)) === '{"x":1,"y":1,"z":-1}');
check('rotateGrid by half turn is an involution',
  JSON.stringify(CORE.rotateGrid(CORE.rotateGrid({ x: -1, y: 0, z: 1 }, 'F', 2), 'F', 2)) ===
  JSON.stringify({ x: -1, y: 0, z: 1 }));
check('moveAngleRad U CW = -90deg about +y', Math.abs(CORE.moveAngleRad('U', 1) + Math.PI / 2) < 1e-12);
check('moveAngleRad D CW = +90deg about +y', Math.abs(CORE.moveAngleRad('D', 1) - Math.PI / 2) < 1e-12);

// ---------- 2. random walk: visual model stays in lockstep with cubejs ----------
section('random walk vs cubejs (300 moves)');
{
  const walk = CORE.faceletsToCubies(CORE.SOLVED_FACELETS);
  const ref = new Cube();
  let mismatch = null, geomBad = null, prev = null;
  for (let i = 0; i < 300 && !mismatch && !geomBad; i++) {
    const tok = randToken(prev); prev = tok[0];
    CORE.applyMoveToCubies(walk, tok);
    ref.move(tok);
    if (CORE.cubiesToFacelets(walk) !== ref.asString()) { mismatch = { tok, i }; break; }
    // geometry invariant: every sticker faces the side the cubie actually occupies
    for (const cu of walk) {
      for (const key of Object.keys(cu.stickers)) {
        const okSide = {
          U: cu.p.y === 1, D: cu.p.y === -1, R: cu.p.x === 1,
          L: cu.p.x === -1, F: cu.p.z === 1, B: cu.p.z === -1
        }[key];
        if (!okSide) { geomBad = { tok, key, p: cu.p }; break; }
      }
      if (geomBad) break;
    }
  }
  check('facelet string matches cubejs after every move', !mismatch, mismatch);
  check('sticker geometry stays consistent', !geomBad, geomBad);
  check('still 26 cubies after walk', walk.length === 26);
}

// ---------- 3. inverse moves cancel ----------
section('inverse cancellation');
{
  let allOk = true;
  for (const f of FACES) for (const m of MODS) {
    const tok = f + m;
    const c = new Cube();
    c.move(tok); c.move(CORE.inverseToken(tok));
    if (!c.isSolved()) { allOk = false; console.error('  inverse failed for', tok); }
  }
  check('token + inverse == identity for all 18 tokens', allOk);
}

// ---------- 4. scramble generation constraints ----------
section('scramble generation');
{
  let lenOk = true, faceOk = true, parseOk = true;
  for (let i = 0; i < 200; i++) {
    const sc = CORE.genScramble();
    if (sc.length < 18 || sc.length > 24) { lenOk = false; break; }
    for (let j = 0; j < sc.length; j++) {
      try { CORE.parseMove(sc[j]); } catch { parseOk = false; }
      if (j > 0 && sc[j][0] === sc[j - 1][0]) faceOk = false;
    }
  }
  check('length always within 18..24', lenOk);
  check('no two consecutive same-face moves', faceOk);
  check('all generated moves are valid tokens', parseOk);
}

// ---------- 5. solver round-trip (cubejs solve.js) ----------
section('solver round-trip (initSolver may take a few seconds)');
{
  const t0 = Date.now();
  let roundOk = true, visualOk = true;
  for (let i = 0; i < 3; i++) {
    const tokens = CORE.genScramble();
    const scrambled = new Cube();
    for (const t of tokens) scrambled.move(t);
    const solution = CORE.solveFacelets(scrambled.asString());
    check(`solution #${i + 1} is non-empty tokens`, Array.isArray(solution) && solution.length > 0);
    const c2 = scrambled.clone();
    for (const t of solution) c2.move(t);
    if (!c2.isSolved()) { roundOk = false; console.error('  solver round-trip FAILED for scramble', i); }
    // also verify against the pure visual model
    const vis = CORE.faceletsToCubies(scrambled.asString());
    for (const t of solution) CORE.applyMoveToCubies(vis, t);
    if (CORE.cubiesToFacelets(vis) !== CORE.SOLVED_FACELETS) {
      visualOk = false; console.error('  visual-model round-trip FAILED for scramble', i);
    }
  }
  check('cube.solve() solution restores solved state (cubejs)', roundOk);
  check('solution restores solved facelets in visual model', visualOk);
  console.log('  (solver round-trips took', ((Date.now() - t0) / 1000).toFixed(1) + 's)');
}

// ---------- summary ----------
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
