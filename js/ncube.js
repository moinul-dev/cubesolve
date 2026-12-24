/* CubeSolve - original NxN cube model (2x2 .. 9x9+).
   Cubies live on an integer lattice; a move rotates one or more layers
   about an axis. Stickers carry the face-letter of their home face
   ('U','R','F','D','L','B'), which the UI maps to colours.
   Works in the browser (window.NCube) and in Node (module.exports). */
(function (global) {
  'use strict';

  var FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
  // axis index + outward sign for each face. x=right, y=up, z=front.
  var FACE_AXIS = { U: [1, 1], D: [1, -1], R: [0, 1], L: [0, -1], F: [2, 1], B: [2, -1] };
  var AXIS_FACE = [ ['L', 'R'], ['D', 'U'], ['B', 'F'] ]; // [negative, positive]

  function rotateVec(v, axis, k) {
    // k quarter turns, right-hand rule about +axis. Integer exact.
    var x = v[0], y = v[1], z = v[2], t;
    k = ((k % 4) + 4) % 4;
    for (var i = 0; i < k; i++) {
      if (axis === 0) { t = y; y = -z; z = t; }
      else if (axis === 1) { t = x; x = z; z = -t; }
      else { t = x; x = -y; y = t; }
    }
    return [x, y, z];
  }

  function NCube(n) {
    this.n = n;
    this.reset();
  }

  NCube.prototype.reset = function () {
    var n = this.n;
    this.stickers = [];
    for (var x = 0; x < n; x++) for (var y = 0; y < n; y++) for (var z = 0; z < n; z++) {
      if (x !== 0 && x !== n - 1 && y !== 0 && y !== n - 1 && z !== 0 && z !== n - 1) continue;
      var pos = [x, y, z];
      var dirs = [
        [0, -1, 'L'], [0, 1, 'R'], [1, -1, 'D'], [1, 1, 'U'], [2, -1, 'B'], [2, 1, 'F']
      ];
      for (var d = 0; d < dirs.length; d++) {
        var axis = dirs[d][0], sign = dirs[d][1];
        var onFace = sign < 0 ? pos[axis] === 0 : pos[axis] === n - 1;
        if (onFace) {
          var normal = [0, 0, 0]; normal[axis] = sign;
          this.stickers.push({ pos: pos.slice(), normal: normal, color: dirs[d][2] });
        }
      }
    }
    return this;
  };

  NCube.prototype.clone = function () {
    var c = new NCube(this.n);
    c.stickers = this.stickers.map(function (s) {
      return { pos: s.pos.slice(), normal: s.normal.slice(), color: s.color };
    });
    return c;
  };

  /* Rotate layers. axis 0/1/2, layers = array of indices along that axis
     (0 = negative side), k = quarter turns right-hand rule about +axis. */
  NCube.prototype.rotateLayers = function (axis, layers, k) {
    var n = this.n, layerSet = {};
    layers.forEach(function (l) { layerSet[l] = true; });
    this.stickers.forEach(function (s) {
      if (!layerSet[s.pos[axis]]) return;
      var doubled = s.pos.map(function (p) { return 2 * p - (n - 1); });
      var rotated = rotateVec(doubled, axis, k);
      s.pos = rotated.map(function (p) { return (p + (n - 1)) / 2; });
      s.normal = rotateVec(s.normal, axis, k);
    });
    return this;
  };

  /* Parse one move token into {axis, layers, k, label}.
     Supports: U R F D L B, wide Uw / u, slice 3R (3rd layer from R),
     wide-with-depth 3Rw (outer 3 layers), M E S, whole-cube x y z,
     suffixes ' and 2. Returns null if unrecognised. */
  NCube.prototype.parseMove = function (token) {
    var n = this.n;
    var m = /^(\d*)([URFDLBurfdlbMESxyz])(w)?(['2])?$/.exec(token);
    if (!m) return null;
    var depth = m[1] ? parseInt(m[1], 10) : 0;
    var letter = m[2], wide = !!m[3], suffix = m[4] || '';
    var turns = suffix === '2' ? 2 : suffix === "'" ? -1 : 1; // clockwise quarters
    var axis, sign, layers = [], i;

    if ('xyz'.indexOf(letter) >= 0) {
      axis = 'xyz'.indexOf(letter); sign = 1;
      for (i = 0; i < n; i++) layers.push(i);
    } else if ('MES'.indexOf(letter) >= 0) {
      // M turns like L, E like D, S like F. Middle layer(s).
      var like = { M: 'L', E: 'D', S: 'F' }[letter];
      axis = FACE_AXIS[like][0]; sign = FACE_AXIS[like][1];
      if (n % 2 === 1) layers = [(n - 1) / 2];
      else layers = [n / 2 - 1, n / 2];
      if (depth) return null;
    } else {
      var face = letter.toUpperCase();
      axis = FACE_AXIS[face][0]; sign = FACE_AXIS[face][1];
      var isWide = wide || letter === letter.toLowerCase();
      if (depth && isWide) {           // 3Rw = outer 3 layers
        if (depth > n) return null;
        for (i = 0; i < depth; i++) layers.push(sign > 0 ? n - 1 - i : i);
      } else if (depth) {              // 3R = only the 3rd layer
        if (depth > n) return null;
        layers = [sign > 0 ? n - depth : depth - 1];
      } else if (isWide) {             // Rw / r = outer 2 layers
        if (n < 2) return null;
        layers = sign > 0 ? [n - 1, n - 2] : [0, 1];
      } else {
        layers = [sign > 0 ? n - 1 : 0];
      }
    }
    // Clockwise seen from the +side is -90deg about +axis; from -side, +90.
    var k = -sign * turns;
    return { axis: axis, layers: layers, k: k, label: token, turns: turns, letter: letter };
  };

  NCube.prototype.move = function (alg) {
    var tokens = String(alg).trim().split(/\s+/).filter(Boolean);
    for (var i = 0; i < tokens.length; i++) {
      var mv = this.parseMove(tokens[i]);
      if (!mv) throw new Error('Unknown move: ' + tokens[i]);
      this.rotateLayers(mv.axis, mv.layers, mv.k);
    }
    return this;
  };

  /* Face stickers as rows (top->bottom) of colour letters, viewed
     looking straight at that face. This is the standard facelet order:
     U's top row touches B, D's top row touches F, etc. */
  NCube.prototype.getFace = function (face) {
    var n = this.n, axis = FACE_AXIS[face][0], sign = FACE_AXIS[face][1];
    var grid = [];
    for (var r = 0; r < n; r++) { grid.push(new Array(n).fill(null)); }
    this.stickers.forEach(function (s) {
      if (s.normal[axis] !== sign) return;
      if (s.normal.some(function (v, a) { return a !== axis && v !== 0; })) return;
      var row, col;
      if (face === 'U') { row = s.pos[2]; col = s.pos[0]; }
      else if (face === 'D') { row = n - 1 - s.pos[2]; col = s.pos[0]; }
      else if (face === 'F') { row = n - 1 - s.pos[1]; col = s.pos[0]; }
      else if (face === 'B') { row = n - 1 - s.pos[1]; col = n - 1 - s.pos[0]; }
      else if (face === 'L') { row = n - 1 - s.pos[1]; col = s.pos[2]; }
      else /* R */ { row = n - 1 - s.pos[1]; col = n - 1 - s.pos[2]; }
      grid[row][col] = s.color;
    });
    return grid;
  };

  NCube.prototype.faceletString = function () {
    var self = this;
    return FACES.map(function (f) {
      return self.getFace(f).map(function (row) { return row.join(''); }).join('');
    }).join('');
  };

  NCube.prototype.isSolved = function () {
    var self = this;
    return FACES.every(function (f) {
      var g = self.getFace(f), first = g[0][0];
      return g.every(function (row) { return row.every(function (c) { return c === first; }); });
    });
  };

  NCube.invertMove = function (token) {
    if (/2$/.test(token)) return token;
    if (/'$/.test(token)) return token.slice(0, -1);
    return token + "'";
  };
  NCube.invertAlg = function (alg) {
    return String(alg).trim().split(/\s+/).filter(Boolean).reverse()
      .map(NCube.invertMove).join(' ');
  };

  /* Random scramble notation for size n. Uses slice moves on big cubes. */
  NCube.scrambleAlg = function (n, rng) {
    rng = rng || Math.random;
    var counts = { 2: 11, 3: 20, 4: 40, 5: 60, 6: 80, 7: 100, 8: 100, 9: 110 };
    var count = counts[n] || 20;
    var suffixes = ['', "'", '2'];
    var moves = [], lastAxis = -1, lastLayerKey = '';
    var maxDepth = Math.max(1, Math.floor(n / 2));
    while (moves.length < count) {
      var axis = Math.floor(rng() * 3);
      var sign = rng() < 0.5 ? 0 : 1; // index into AXIS_FACE
      var depth = 1 + Math.floor(rng() * maxDepth);
      var face = AXIS_FACE[axis][sign];
      var layerKey = axis + ':' + (sign ? n - depth : depth - 1);
      if (axis === lastAxis && layerKey === lastLayerKey) continue;
      if (axis === lastAxis && moves.length && rng() < 0.7) continue; // avoid dull repeats
      var token = (depth > 1 ? String(depth) : '') + face + suffixes[Math.floor(rng() * 3)];
      moves.push(token);
      lastAxis = axis; lastLayerKey = layerKey;
    }
    return moves.join(' ');
  };

  NCube.FACES = FACES;
  NCube.FACE_AXIS = FACE_AXIS;

  if (typeof module !== 'undefined' && module.exports) module.exports = NCube;
  else global.NCube = NCube;
})(typeof window !== 'undefined' ? window : this);
