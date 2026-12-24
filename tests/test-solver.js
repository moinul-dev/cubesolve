/* Automated verification: random scrambles -> vendored cubejs solution ->
   applied to our own cube model -> must be solved. Also validator and
   NxN model checks. Run: node tests/test-solver.js [count] */
'use strict';
const NCube = require('../js/ncube.js');
const Validate3 = require('../js/validate3.js');
global.Cube = require('../vendor/cube.js');
require('../vendor/solve.js');
const Cube = global.Cube;

const COUNT = parseInt(process.argv[2] || '200', 10);
let failures = 0;
function check(name, cond, extra) {
  if (!cond) { failures++; console.log('FAIL', name, extra || ''); }
}

// Solver table generation timing (one-time cost in the app worker).
let t0 = Date.now();
Cube.initSolver();
console.log('initSolver ms:', Date.now() - t0);

let maxMoves = 0, totalMs = 0, worstMs = 0;
for (let i = 0; i < COUNT; i++) {
  const scramble = NCube.scrambleAlg(3);
  const cube = new NCube(3).move(scramble);
  const facelets = cube.faceletString();
  const v = Validate3.validate(facelets);
  check('validator accepts scramble #' + i, v.ok, scramble + ' ' + v.message);
  const s0 = Date.now();
  const solution = Cube.fromString(facelets).solve();
  const ms = Date.now() - s0;
  totalMs += ms; worstMs = Math.max(worstMs, ms);
  const moves = solution.trim() ? solution.trim().split(/\s+/) : [];
  maxMoves = Math.max(maxMoves, moves.length);
  if (solution.trim()) cube.move(solution);
  check('solution solves #' + i, cube.isSolved(), scramble + ' -> ' + solution);
}
console.log(`solver: ${COUNT} random scrambles, max solution ${maxMoves} moves, ` +
  `avg solve ${(totalMs / COUNT).toFixed(1)}ms, worst ${worstMs}ms`);

// Solved cube: app special-cases this (cubejs returns an identity
// algorithm instead of an empty string), so just verify it stays solved.
{
  const c = new NCube(3);
  const sol = Cube.fromString(c.faceletString()).solve();
  if (sol.trim()) c.move(sol);
  check('solved cube stays solved', c.isSolved());
}

// Validator: impossible states must be caught with the right code.
function mutated(fn) {
  const f = new NCube(3).faceletString().split('');
  fn(f); return Validate3.validate(f.join(''));
}
check('twisted corner', mutated(f => { const t = f[8]; f[8] = f[9]; f[9] = f[20]; f[20] = t; }).code === 'twisted-corner');
check('flipped edge', mutated(f => { const t = f[7]; f[7] = f[19]; f[19] = t; }).code === 'flipped-edge');
check('parity swap', mutated(f => {
  const a = f[7], b = f[19]; f[7] = f[5]; f[19] = f[10]; f[5] = a; f[10] = b;
}).code === 'parity');
check('colour counts', mutated(f => { f[0] = 'R'; }).code === 'counts');
check('impossible corner', mutated(f => {
  // swap a U sticker with a D sticker keeping counts: U corner gets D colour
  const t = f[8]; f[8] = f[29]; f[29] = t;
}).ok === false);
console.log('validator: twisted/flipped/parity/counts/impossible-piece checks done');

// NxN model: scramble + inverse = solved for every size; notation variants.
for (let n = 2; n <= 9; n++) {
  for (let trial = 0; trial < 20; trial++) {
    const alg = NCube.scrambleAlg(n);
    const c = new NCube(n).move(alg);
    check(`n=${n} scramble unsolved`, !c.isSolved());
    c.move(NCube.invertAlg(alg));
    check(`n=${n} inverse solves`, c.isSolved(), alg);
  }
}
const wide = new NCube(5).move("Rw U 3F' x y2 M E' S 3Rw2");
wide.move(NCube.invertAlg("Rw U 3F' x y2 M E' S 3Rw2"));
check('notation variants round-trip', wide.isSolved());
console.log('NxN: sizes 2..9 scramble/inverse + wide/slice/rotation notation done');


// 2x2 solver via 3x3 embedding: 100 random scrambles.
{
  const Cube2 = require('../js/cube2.js');
  let max2 = 0;
  for (let i = 0; i < 100; i++) {
    const alg = NCube.scrambleAlg(2);
    const cube = new NCube(2).move(alg);
    const faces = {};
    NCube.FACES.forEach(f => { faces[f] = cube.getFace(f).flat(); });
    const facelets = Cube2.facelets3From2(faces, Validate3.cornerParity);
    const v = Validate3.validate(facelets);
    check('2x2 embedding valid #' + i, v.ok, alg + ' ' + v.message);
    const sol = Cube.fromString(facelets).solve();
    if (sol.trim()) cube.move(sol);
    max2 = Math.max(max2, sol.trim() ? sol.trim().split(/\s+/).length : 0);
    check('2x2 solution solves #' + i, cube.isSolved(), alg + ' -> ' + sol);
  }
  console.log('2x2: 100 random scrambles solved via embedding, max ' + max2 + ' moves');
}

// Camera-scan colour classification on synthetic samples: reference
// colours under brightness scaling and warm/cool tints, plus a synthetic
// face image sampled through the grid sampler.
{
  const Scan = require('../js/scan.js');
  let okCount = 0, total = 0;
  const tints = [[1,1,1],[0.65,0.65,0.65],[1.25,1.25,1.25],[1.1,0.95,0.8],[0.9,0.95,1.1],[0.8,0.75,0.7]];
  for (const [id, rgb] of Object.entries(Scan.REFERENCE)) {
    for (const t of tints) {
      const sample = rgb.map((v, i) => Math.max(0, Math.min(255, v * t[i])));
      total++;
      if (Scan.classify(sample) === id) okCount++;
      else console.log('  scan miss:', id, 'tint', t.join(','), '->', Scan.classify(sample));
    }
  }
  console.log(`scan classify: ${okCount}/${total} synthetic samples correct`);
  check('scan classify >= 90%', okCount / total >= 0.9);

  // Synthetic 300x300 face image, 3x3 stickers with dark gaps, dim light.
  const W = 300, data = new Uint8ClampedArray(W * W * 4);
  const layout = ['white','red','green','orange','white','blue','yellow','green','red'];
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const c = Math.min(2, Math.floor(x / 100)), r = Math.min(2, Math.floor(y / 100));
    const inGap = (x % 100) < 6 || (y % 100) < 6;
    const rgb = inGap ? [20,20,20] : Scan.REFERENCE[layout[r * 3 + c]].map(v => v * 0.75);
    const i = (y * W + x) * 4;
    data[i] = rgb[0]; data[i+1] = rgb[1]; data[i+2] = rgb[2]; data[i+3] = 255;
  }
  const sampled = Scan.sampleFace({ data, width: W, height: W }, { x: 0, y: 0, size: W });
  check('scan sampleFace synthetic face', JSON.stringify(sampled) === JSON.stringify(layout),
    sampled.join(','));
  console.log('scan sampleFace: synthetic dim face read as ' + sampled.join(','));
}

console.log(failures === 0 ? 'ALL TESTS PASSED' : failures + ' FAILURES');
process.exit(failures ? 1 : 0);
