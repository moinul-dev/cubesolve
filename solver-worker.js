/* CubeSolve solver worker: Kociemba two-phase via vendored cubejs (MIT).
   Runs off the main thread so painting/painting stays smooth while the
   solver tables are generated on first use. */
importScripts('vendor/cube.js', 'vendor/solve.js');

var ready = false;
self.onmessage = function (ev) {
  var d = ev.data || {};
  if (d.cmd === 'init') {
    if (!ready) { Cube.initSolver(); ready = true; }
    self.postMessage({ cmd: 'ready' });
  } else if (d.cmd === 'solve') {
    try {
      if (!ready) { Cube.initSolver(); ready = true; }
      var algorithm = Cube.fromString(d.facelets).solve();
      self.postMessage({ cmd: 'solution', algorithm: algorithm });
    } catch (err) {
      self.postMessage({ cmd: 'solution', error: String(err && err.message || err) });
    }
  }
};
