/* CubeSolve puzzle engine tests: node tests/test-puzzles.js */
const Puzzles = require('../js/puzzles.js');
let failures = 0;
function check(name, ok) {
  console.log((ok ? 'PASS' : 'FAIL') + ' ' + name);
  if (!ok) failures++;
}
for (const id of ['pyraminx', 'skewb', 'ivy', 'dino', 'kilominx', 'tower']) {
  const def = Puzzles.get(id);
  let permOk = true;
  for (const m of def.moves) {
    if (new Set(m.perm).size !== def.stickers.length) permOk = false;
  }
  check(id + ' move permutations valid (' + def.stickers.length + ' stickers, ' +
    def.moves.length + ' moves)', permOk);
  let invOk = 0;
  for (let i = 0; i < 20; i++) {
    const scr = Puzzles.scramble(def, 25);
    const st = Puzzles.applyMoves(def, def.solved, scr);
    const back = Puzzles.applyMoves(def, st,
      scr.slice().reverse().map(m => Puzzles.moveByName(def, Puzzles.invertMoveName(m.name))));
    if (Puzzles.isSolved(def, back)) invOk++;
  }
  check(id + ' scramble+inverse solved 20/20', invOk === 20);
}
for (const id of ['pyraminx', 'skewb', 'ivy']) {
  const def = Puzzles.get(id);
  let ok = 0, maxLen = 0;
  const t0 = Date.now();
  for (let i = 0; i < 100; i++) {
    const st = Puzzles.applyMoves(def, def.solved, Puzzles.scramble(def, 25));
    const sol = Puzzles.solve(def, st);
    if (sol && Puzzles.isSolved(def, Puzzles.applyMoves(def, st, sol))) {
      ok++; maxLen = Math.max(maxLen, sol.length);
    }
  }
  check(id + ' solver 100 random scrambles: ' + ok + '/100, max ' + maxLen +
    ' moves, avg ' + Math.round((Date.now() - t0) / 100) + 'ms', ok === 100);
}
// Impossible painting must return null, not a fake solution
{
  const def = Puzzles.get('ivy');
  const bad = def.solved.slice();
  const other = bad.find(c => c !== bad[0]);
  bad[0] = other; // colour counts now impossible
  check('ivy impossible state returns null', Puzzles.solve(def, bad) === null);
}
console.log(failures ? failures + ' FAILURES' : 'ALL PUZZLE TESTS PASSED');
process.exit(failures ? 1 : 0);
