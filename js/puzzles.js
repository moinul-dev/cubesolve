/* CubeSolve puzzle engine - original code.
   Geometric sticker model for non-cube puzzles (Pyraminx, Skewb, Ivy,
   Dino, Kilominx, Tower). Each sticker is a 3D polygon slot; a move
   rotates a selected set of slots around an axis and the permutation
   is derived by matching rotated slot centres/normals to slots.
   Solvers for Pyraminx / Skewb / Ivy use bidirectional BFS over the
   sticker state, so every solution is verified by construction.
   Works in browser (window.Puzzles) and Node (module.exports). */
(function (global) {
  'use strict';

  /* ---------- small vector helpers ---------- */
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function scale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function norm(a) { var l = len(a) || 1; return scale(a, 1 / l); }
  function centroid(pts) {
    var c = [0, 0, 0];
    pts.forEach(function (p) { c = add(c, p); });
    return scale(c, 1 / pts.length);
  }
  function rotAxis(p, axisUnit, angle) {
    var c = Math.cos(angle), s = Math.sin(angle);
    var term1 = scale(p, c);
    var term2 = scale(cross(axisUnit, p), s);
    var term3 = scale(axisUnit, dot(axisUnit, p) * (1 - c));
    return add(add(term1, term2), term3);
  }
  function lerp(a, b, t) { return add(a, scale(sub(b, a), t)); }

  var PALETTE = {
    white: '#f8fafc', yellow: '#ffd60a', red: '#ef233c', orange: '#fb8500',
    green: '#00b04f', blue: '#2f6bff', purple: '#8338ec', pink: '#ff5d8f',
    teal: '#06d6a0', lime: '#a7c957', sky: '#4cc9f0', brown: '#9c6644',
    grey: '#8d99ae', cream: '#ffe8d6'
  };

  /* ---------- generic puzzle ---------- */
  function finishPuzzle(def) {
    def.stickers.forEach(function (s, i) {
      s.id = i;
      s.center = centroid(s.poly);
      s.normal = norm(s.normal);
    });
    def.solved = def.stickers.map(function (s) { return s.face; });
    def.moves.forEach(function (mv) {
      mv.axisUnit = norm(mv.axis);
      mv.perm = computePerm(def, mv);
      mv.group = mv.group || mv.name.replace(/['2]$/, '');
    });
    return def;
  }
  function computePerm(def, mv) {
    var perm = def.stickers.map(function (_, i) { return i; });
    var used = {};
    def.stickers.forEach(function (s, i) {
      if (!mv.select(s)) return;
      var c = rotAxis(s.center, mv.axisUnit, mv.angle);
      var n = rotAxis(s.normal, mv.axisUnit, mv.angle);
      var rpoly = s.poly.map(function (p) { return rotAxis(p, mv.axisUnit, mv.angle); });
      var best = -1, bestD = 1e9;
      def.stickers.forEach(function (t, j) {
        if (dot(n, t.normal) < 0.98) return; // rotated normal must match a face
        var d = len(sub(c, t.center)) * 3 + len(sub(n, t.normal)) * 0.7;
        // Polygon-shape distance breaks ties between similar slots.
        if (t.poly.length === rpoly.length) {
          var pd = 0;
          rpoly.forEach(function (p) {
            pd += Math.min.apply(null, t.poly.map(function (q) { return len(sub(p, q)); }));
          });
          d += pd / rpoly.length;
        } else d += 0.5;
        if (d < bestD) { bestD = d; best = j; }
      });
      if (bestD > 0.08) throw new Error(def.id + ' move ' + mv.name + ' slot match failed d=' + bestD);
      if (used[best]) throw new Error(def.id + ' move ' + mv.name + ' not a permutation');
      used[best] = true;
      perm[i] = best;
    });
    return perm;
  }
  function applyMove(def, state, move) {
    var out = state.slice();
    for (var i = 0; i < state.length; i++) out[move.perm[i]] = state[i];
    return out;
  }
  function applyMoves(def, state, moves) {
    moves.forEach(function (m) { state = applyMove(def, state, m); });
    return state;
  }
  function moveByName(def, name) {
    for (var i = 0; i < def.moves.length; i++)
      if (def.moves[i].name === name) return def.moves[i];
    return null;
  }
  function isSolved(def, state) {
    var seen = {};
    for (var i = 0; i < state.length; i++) {
      var f = def.stickers[i].face;
      if (seen[f] === undefined) seen[f] = state[i];
      else if (seen[f] !== state[i]) return false;
    }
    return true;
  }
  function scramble(def, count) {
    var moves = [], lastGroup = null;
    var pool = def.scrambleMoves || def.moves;
    for (var i = 0; i < (count || 20); i++) {
      var options = pool.filter(function (m) { return m.group !== lastGroup; });
      var mv = options[Math.floor(Math.random() * options.length)];
      moves.push(mv);
      lastGroup = mv.group;
    }
    return moves;
  }
  function invertMoveName(name) {
    if (name.slice(-1) === "'") return name.slice(0, -1);
    if (name.slice(-1) === '2') return name;
    return name + "'";
  }

  /* Bidirectional BFS. stateKey masks out stickers (e.g. pyraminx tips).
     Returns array of move objects, or null if not found within depth. */
  function solveBFS(def, state, opts) {
    opts = opts || {};
    var moves = opts.moves || def.moves;
    var mask = opts.mask || null;
    function key(st) {
      if (!mask) return st.join(',');
      var parts = [];
      for (var i = 0; i < st.length; i++) if (!mask[i]) parts.push(st[i]);
      return parts.join(',');
    }
    var startKey = key(state), goalKey = key(def.solved);
    if (startKey === goalKey) return [];
    var depthA = opts.depthA || 6, depthB = opts.depthB || 6;
    // Forward from scrambled state.
    var frontA = new Map(); frontA.set(startKey, { state: state, path: [] });
    var seenA = new Map(); seenA.set(startKey, []);
    for (var d = 0; d < depthA; d++) {
      var next = new Map();
      frontA.forEach(function (node) {
        moves.forEach(function (mv) {
          if (node.path.length && node.path[node.path.length - 1].group === mv.group) return;
          var ns = applyMove(def, node.state, mv);
          var k = key(ns);
          if (seenA.has(k) || next.has(k)) return;
          var path = node.path.concat([mv]);
          next.set(k, { state: ns, path: path });
          seenA.set(k, path);
        });
      });
      frontA = next;
      if (seenA.has(goalKey)) return seenA.get(goalKey);
    }
    // Backward from solved state (apply inverse moves).
    var invMoves = moves.map(function (mv) {
      return { move: moveByName(def, invertMoveName(mv.name)) || mv, undoes: mv };
    });
    var frontB = new Map(); frontB.set(goalKey, { state: def.solved, path: [] });
    var seenB = new Map(); seenB.set(goalKey, []);
    function tryMeet(k) {
      if (seenA.has(k) && seenB.has(k)) return seenA.get(k).concat(seenB.get(k));
      return null;
    }
    var meet = tryMeet(goalKey) || tryMeet(startKey);
    if (meet) return meet;
    for (var d2 = 0; d2 < depthB; d2++) {
      var nextB = new Map();
      frontB.forEach(function (node) {
        invMoves.forEach(function (im) {
          if (node.path.length && node.path[0].group === im.undoes.group) return;
          var ns = applyMove(def, node.state, im.move);
          var k = key(ns);
          if (seenB.has(k) || nextB.has(k)) return;
          var path = [im.undoes].concat(node.path);
          nextB.set(k, { state: ns, path: path });
          seenB.set(k, path);
        });
      });
      frontB = nextB;
      var found = null;
      frontB.forEach(function (_, k) { if (!found) found = tryMeet(k); });
      if (found) return found;
    }
    return null;
  }

  /* ---------- shared cube-face geometry ---------- */
  var CUBE_FACES = [
    { id: 'U', name: 'Up', normal: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], colour: 'white' },
    { id: 'R', name: 'Right', normal: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], colour: 'red' },
    { id: 'F', name: 'Front', normal: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], colour: 'green' },
    { id: 'D', name: 'Down', normal: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], colour: 'yellow' },
    { id: 'L', name: 'Left', normal: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], colour: 'orange' },
    { id: 'B', name: 'Back', normal: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0], colour: 'blue' }
  ];
  function facePoint(face, x, y) { // x right, y up, in [-1,1]
    return add(face.normal, add(scale(face.u, x), scale(face.v, y)));
  }
  function cornerName(c) {
    return (c[1] > 0 ? 'top' : 'bottom') + '-' + (c[2] > 0 ? 'front' : 'back') +
      '-' + (c[0] > 0 ? 'right' : 'left');
  }
  var TURNING_CORNERS = [
    { letter: 'R', pos: [1, 1, 1] }, { letter: 'B', pos: [-1, 1, -1] },
    { letter: 'L', pos: [-1, -1, 1] }, { letter: 'D', pos: [1, -1, -1] }
  ];

  /* ---------- Pyraminx ---------- */
  function buildPyraminx() {
    var V = [[0, 1.41, 0], [1.15, -0.47, 0.66], [-1.15, -0.47, 0.66], [0, -0.47, -1.33]];
    // Regular-ish tetrahedron: top, front-right, front-left, back.
    var faceDefs = [
      { name: 'Front', verts: [0, 2, 1], colour: 'green' },
      { name: 'Left', verts: [0, 3, 2], colour: 'red' },
      { name: 'Right', verts: [0, 1, 3], colour: 'blue' },
      { name: 'Bottom', verts: [1, 2, 3], colour: 'yellow' }
    ];
    var stickers = [], faces = [];
    faceDefs.forEach(function (fd, fi) {
      var A = V[fd.verts[0]], B = V[fd.verts[1]], C = V[fd.verts[2]];
      var normal = norm(cross(sub(B, A), sub(C, A)));
      if (dot(normal, centroid([A, B, C])) < 0) normal = scale(normal, -1);
      faces.push({ id: fd.name, name: fd.name, colour: fd.colour, normal: normal, verts: fd.verts });
      function P(i, j) { // barycentric lattice, i+j<=3
        return add(A, add(scale(sub(B, A), i / 3), scale(sub(C, A), j / 3)));
      }
      var tris = [];
      for (var i = 0; i <= 3; i++) for (var j = 0; j <= 3 - i; j++) {
        if (i + j < 3) tris.push([P(i, j), P(i + 1, j), P(i, j + 1)]);
        if (i + j < 2) tris.push([P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]);
      }
      tris.forEach(function (poly) {
        var c = centroid(poly);
        var dVerts = V.map(function (v) { return len(sub(c, v)); });
        var nearest = dVerts.indexOf(Math.min.apply(null, dVerts));
        var isTip = fd.verts.indexOf(nearest) >= 0 && dVerts[nearest] < 0.75;
        stickers.push({
          face: fi, poly: poly, normal: normal,
          piece: isTip ? 'tip-' + nearest : 'core',
          tipVertex: isTip ? nearest : -1
        });
      });
    });
    var vertexNames = [
      { letter: 'U', label: 'top corner' }, { letter: 'R', label: 'front-right corner' },
      { letter: 'L', label: 'front-left corner' }, { letter: 'B', label: 'back corner' }
    ];
    var moves = [];
    V.forEach(function (v, vi) {
      var axis = norm(v);
      // Layer threshold: stickers of the three faces meeting at v with
      // centre projection above the middle band.
      var dots = stickers.map(function (s) { return dot(centroid(s.poly), axis); })
        .sort(function (a, b) { return b - a; });
      var layerT = (dots[11] + dots[12]) / 2; // top 12 stickers turn with vertex
      var tipT = (dots[2] + dots[3]) / 2;     // top 3 are the tip
      [1, -1].forEach(function (dir) {
        moves.push({
          name: vertexNames[vi].letter + (dir < 0 ? "'" : ''),
          axis: axis, angle: dir * -2 * Math.PI / 3,
          select: (function (t) {
            return function (s) { return dot(s.center, axis) > t; };
          })(layerT),
          desc: 'Turn the ' + vertexNames[vi].label + ' ' +
            (dir > 0 ? 'clockwise' : 'counter-clockwise') + ' (looking at that corner)'
        });
        moves.push({
          name: vertexNames[vi].letter.toLowerCase() + (dir < 0 ? "'" : ''),
          axis: axis, angle: dir * -2 * Math.PI / 3,
          select: (function (t) {
            return function (s) { return dot(s.center, axis) > t; };
          })(tipT),
          desc: 'Twist only the small tip at the ' + vertexNames[vi].label + ' ' +
            (dir > 0 ? 'clockwise' : 'counter-clockwise')
        });
      });
    });
    var def = finishPuzzle({
      id: 'pyraminx', name: 'Pyraminx', faces: faces, stickers: stickers, moves: moves,
      solvable: true, viewYaw: 0.55, viewPitch: 0.28, scale: 0.44
    });
    def.scrambleMoves = moves.filter(function (m) { return m.name === m.name.toUpperCase().replace("'", '') || m.name[0] === m.name[0].toUpperCase(); });
    def.tipMask = def.stickers.map(function (s) { return s.piece.indexOf('tip') === 0; });
    return def;
  }

  function solvePyraminx(def, state) {
    var coreMoves = def.moves.filter(function (m) { return m.name[0] === m.name[0].toUpperCase(); });
    var sol = solveBFS(def, state, { moves: coreMoves, mask: def.tipMask, depthA: 6, depthB: 6 });
    if (!sol) return null;
    var st = applyMoves(def, state, sol);
    // Fix tips: rotate each tip so its stickers match their faces.
    for (var v = 0; v < 4; v++) {
      for (var k = 0; k < 3; k++) {
        var ok = def.stickers.every(function (s, i) {
          return s.tipVertex !== v || st[i] === s.face;
        });
        if (ok) break;
        var letter = 'URLB'[v].toLowerCase();
        var mv = moveByName(def, letter);
        st = applyMove(def, st, mv);
        sol.push(mv);
      }
    }
    return isSolved(def, st) ? sol : null;
  }

  /* ---------- Skewb ---------- */
  function buildSkewb() {
    var stickers = [], faces = [];
    CUBE_FACES.forEach(function (f, fi) {
      faces.push({ id: f.id, name: f.name, colour: f.colour, normal: f.normal });
      // centre diamond
      var mid = [[0, 1], [1, 0], [0, -1], [-1, 0]];
      stickers.push({
        face: fi, normal: f.normal, piece: 'centre-' + f.id,
        poly: mid.map(function (p) { return facePoint(f, p[0], p[1]); })
      });
      [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach(function (cn) {
        var corner3 = facePoint(f, cn[0], cn[1]);
        stickers.push({
          face: fi, normal: f.normal, piece: 'corner',
          corner: corner3,
          poly: [corner3, facePoint(f, cn[0], 0), facePoint(f, 0, cn[1])]
        });
      });
    });
    var moves = [];
    TURNING_CORNERS.forEach(function (tc) {
      var axis = norm(tc.pos);
      [1, -1].forEach(function (dir) {
        moves.push({
          name: tc.letter + (dir < 0 ? "'" : ''),
          axis: axis, angle: dir * -2 * Math.PI / 3,
          select: function (s) {
            var p = s.piece.indexOf('centre') === 0 ? s.normal : s.corner;
            return dot(p, tc.pos) > 0;
          },
          desc: 'Turn the ' + cornerName(tc.pos) + ' corner ' +
            (dir > 0 ? 'clockwise' : 'counter-clockwise') + ' (looking at that corner)'
        });
      });
    });
    return finishPuzzle({
      id: 'skewb', name: 'Skewb', faces: faces, stickers: stickers, moves: moves,
      solvable: true, viewYaw: -0.65, viewPitch: 0.55, scale: 0.36
    });
  }

  /* ---------- Ivy ---------- */
  function buildIvy() {
    var stickers = [], faces = [];
    var turning = {};
    TURNING_CORNERS.forEach(function (tc) { turning[tc.pos.join(',')] = tc; });
    CUBE_FACES.forEach(function (f, fi) {
      faces.push({ id: f.id, name: f.name, colour: f.colour, normal: f.normal });
      var corners2 = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
      var leafPoly = [];
      corners2.forEach(function (cn, ci) {
        var corner3 = facePoint(f, cn[0], cn[1]);
        var isTurning = !!turning[corner3.map(Math.round).join(',')];
        var next = corners2[(ci + 1) % 4];
        if (isTurning) {
          var a = facePoint(f, cn[0] * 0.25, cn[1]);
          var b = facePoint(f, cn[0], cn[1] * 0.25);
          stickers.push({
            face: fi, normal: f.normal, piece: 'corner', corner: corner3,
            poly: [corner3, b, a]
          });
          leafPoly.push(a, b);
        } else {
          leafPoly.push(corner3);
        }
        void next;
      });
      stickers.push({ face: fi, normal: f.normal, piece: 'leaf-' + f.id, poly: leafPoly });
    });
    var moves = [];
    TURNING_CORNERS.forEach(function (tc) {
      var axis = norm(tc.pos);
      [1, -1].forEach(function (dir) {
        moves.push({
          name: tc.letter + (dir < 0 ? "'" : ''),
          axis: axis, angle: dir * -2 * Math.PI / 3,
          select: function (s) {
            if (s.piece === 'corner')
              return s.corner.map(Math.round).join(',') === tc.pos.join(',');
            return dot(s.normal, tc.pos) > 0; // leaves around this corner
          },
          desc: 'Twist the ' + cornerName(tc.pos) + ' corner ' +
            (dir > 0 ? 'clockwise' : 'counter-clockwise') + ' (looking at that corner)'
        });
      });
    });
    return finishPuzzle({
      id: 'ivy', name: 'Ivy Cube', faces: faces, stickers: stickers, moves: moves,
      solvable: true, viewYaw: -0.65, viewPitch: 0.55, scale: 0.36
    });
  }

  /* ---------- Dino (play) ---------- */
  function buildDino() {
    var stickers = [], faces = [];
    CUBE_FACES.forEach(function (f, fi) {
      faces.push({ id: f.id, name: f.name, colour: f.colour, normal: f.normal });
      var tris = [
        [[-1, 1], [1, 1]], [[1, 1], [1, -1]], [[1, -1], [-1, -1]], [[-1, -1], [-1, 1]]
      ];
      tris.forEach(function (edge) {
        stickers.push({
          face: fi, normal: f.normal, piece: 'edge',
          poly: [facePoint(f, 0, 0), facePoint(f, edge[0][0], edge[0][1]),
                 facePoint(f, edge[1][0], edge[1][1])]
        });
      });
    });
    var moves = [];
    [[1,1,1],[1,1,-1],[1,-1,1],[1,-1,-1],[-1,1,1],[-1,1,-1],[-1,-1,1],[-1,-1,-1]]
      .forEach(function (c, ci) {
        var axis = norm(c);
        [1, -1].forEach(function (dir) {
          moves.push({
            name: ['UFR','UBR','DFR','DBR','UFL','UBL','DFL','DBL'][ci] + (dir < 0 ? "'" : ''),
            axis: axis, angle: dir * -2 * Math.PI / 3,
            select: function (s) { return dot(s.center, c) > 1.05; },
            desc: 'Turn around the ' + cornerName(c) + ' corner ' +
              (dir > 0 ? 'clockwise' : 'counter-clockwise')
          });
        });
      });
    return finishPuzzle({
      id: 'dino', name: 'Dino Cube', faces: faces, stickers: stickers, moves: moves,
      solvable: false, viewYaw: -0.65, viewPitch: 0.55, scale: 0.36
    });
  }

  /* ---------- Kilominx (play) ---------- */
  function buildKilominx() {
    var phi = (1 + Math.sqrt(5)) / 2;
    var verts = [];
    [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) { [-1, 1].forEach(function (c) {
      verts.push([a, b, c]);
    }); }); });
    [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) {
      verts.push([0, a * phi, b / phi]);
      verts.push([a * phi, b / phi, 0]);
      verts.push([a / phi, 0, b * phi]);
    }); });
    var normals = [];
    [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) {
      normals.push(norm([0, a, b * phi]));
      normals.push(norm([a, b * phi, 0]));
      normals.push(norm([a * phi, 0, b]));
    }); });
    var colourNames = ['white', 'yellow', 'red', 'orange', 'green', 'blue',
      'purple', 'pink', 'teal', 'lime', 'sky', 'cream'];
    var stickers = [], faces = [];
    normals.forEach(function (n, fi) {
      var maxD = Math.max.apply(null, verts.map(function (v) { return dot(v, n); }));
      var fv = verts.filter(function (v) { return dot(v, n) > maxD - 0.01; });
      var fc = centroid(fv);
      var u = norm(sub(fv[0], fc));
      var w = cross(n, u);
      fv.sort(function (p, q) {
        return Math.atan2(dot(sub(p, fc), w), dot(sub(p, fc), u)) -
               Math.atan2(dot(sub(q, fc), w), dot(sub(q, fc), u));
      });
      faces.push({ id: 'ABCDEFGHIJKL'[fi], name: 'Face ' + 'ABCDEFGHIJKL'[fi], colour: colourNames[fi], normal: n });
      var centrePoly = fv.map(function (v) { return lerp(fc, v, 0.42); });
      stickers.push({ face: fi, normal: n, piece: 'centre', poly: centrePoly });
      fv.forEach(function (v, vi) {
        var prev = fv[(vi + fv.length - 1) % fv.length];
        var next = fv[(vi + 1) % fv.length];
        stickers.push({
          face: fi, normal: n, piece: 'corner',
          poly: [v, lerp(v, next, 0.45), lerp(fc, v, 0.42), lerp(v, prev, 0.45)]
        });
      });
    });
    var moves = [];
    faces.forEach(function (f, fi) {
      [1, -1].forEach(function (dir) {
        moves.push({
          name: f.id + (dir < 0 ? "'" : ''),
          axis: f.normal, angle: dir * -2 * Math.PI / 5,
          select: function (s) { return dot(s.center, f.normal) > 0.9; },
          desc: 'Turn ' + f.name.toLowerCase() + ' ' +
            (dir > 0 ? 'clockwise' : 'counter-clockwise')
        });
        void fi;
      });
    });
    return finishPuzzle({
      id: 'kilominx', name: 'Kilominx', faces: faces, stickers: stickers, moves: moves,
      solvable: false, viewYaw: -0.5, viewPitch: 0.5, scale: 0.3
    });
  }

  /* ---------- Tower 2x2x3 (play) ---------- */
  function buildTower() {
    var stickers = [], faces = [];
    // dims: x 2, y 3, z 2 ; half extents
    var HX = 0.72, HY = 1.08, HZ = 0.72;
    var faceDefs = [
      { id: 'U', name: 'Up', normal: [0, 1, 0], colour: 'white' },
      { id: 'D', name: 'Down', normal: [0, -1, 0], colour: 'yellow' },
      { id: 'F', name: 'Front', normal: [0, 0, 1], colour: 'green' },
      { id: 'B', name: 'Back', normal: [0, 0, -1], colour: 'blue' },
      { id: 'R', name: 'Right', normal: [1, 0, 0], colour: 'red' },
      { id: 'L', name: 'Left', normal: [-1, 0, 0], colour: 'orange' }
    ];
    faceDefs.forEach(function (fd, fi) {
      faces.push({ id: fd.id, name: fd.name, colour: fd.colour, normal: fd.normal });
      var axis = fd.normal.findIndex(function (v) { return v !== 0; });
      var others = [0, 1, 2].filter(function (a) { return a !== axis; });
      var counts = [2, 3, 2], halves = [HX, HY, HZ];
      for (var i = 0; i < counts[others[0]]; i++)
        for (var j = 0; j < counts[others[1]]; j++) {
          var poly = [[0, 0], [1, 0], [1, 1], [0, 1]].map(function (sg) {
            var p = [0, 0, 0];
            p[axis] = fd.normal[axis] * halves[axis];
            p[others[0]] = -halves[others[0]] + (i + sg[0]) * 2 * halves[others[0]] / counts[others[0]];
            p[others[1]] = -halves[others[1]] + (j + sg[1]) * 2 * halves[others[1]] / counts[others[1]];
            return p;
          });
          stickers.push({ face: fi, normal: fd.normal, piece: 'cubie', poly: poly });
        }
    });
    var moves = [];
    function addMove(name, axis, angle, select, desc) {
      moves.push({ name: name, axis: axis, angle: angle, select: select, desc: desc });
    }
    [1, -1].forEach(function (dir) {
      addMove('U' + (dir < 0 ? "'" : ''), [0, 1, 0], dir * -Math.PI / 2,
        function (s) { return s.center[1] > 0.36; }, 'Turn the top layer ' + (dir > 0 ? 'clockwise' : 'counter-clockwise'));
      addMove('D' + (dir < 0 ? "'" : ''), [0, 1, 0], dir * Math.PI / 2,
        function (s) { return s.center[1] < -0.36; }, 'Turn the bottom layer ' + (dir > 0 ? 'clockwise' : 'counter-clockwise'));
    });
    [['R', [1, 0, 0], function (s) { return s.center[0] > 0.1; }],
     ['L', [1, 0, 0], function (s) { return s.center[0] < -0.1; }],
     ['F', [0, 0, 1], function (s) { return s.center[2] > 0.1; }],
     ['B', [0, 0, 1], function (s) { return s.center[2] < -0.1; }]].forEach(function (cfg) {
      addMove(cfg[0] + '2', cfg[1], Math.PI, cfg[2],
        'Flip the ' + cfg[0] + ' side over (half turn — a tower only flips sideways)');
    });
    return finishPuzzle({
      id: 'tower', name: 'Tower 2×2×3', faces: faces, stickers: stickers, moves: moves,
      solvable: false, viewYaw: -0.65, viewPitch: 0.45, scale: 0.34
    });
  }

  var DEFS = {};
  function get(id) {
    if (!DEFS[id]) {
      if (id === 'pyraminx') DEFS[id] = buildPyraminx();
      else if (id === 'skewb') DEFS[id] = buildSkewb();
      else if (id === 'ivy') DEFS[id] = buildIvy();
      else if (id === 'dino') DEFS[id] = buildDino();
      else if (id === 'kilominx') DEFS[id] = buildKilominx();
      else if (id === 'tower') DEFS[id] = buildTower();
    }
    return DEFS[id];
  }

  /* Solve entry: state colours are face indices (normalised by caller). */
  function solve(def, state) {
    if (def.id === 'pyraminx') return solvePyraminx(def, state);
    if (def.id === 'skewb') return solveBFS(def, state, { depthA: 6, depthB: 6 });
    if (def.id === 'ivy') return solveBFS(def, state, { depthA: 5, depthB: 5 });
    return null;
  }

  var api = {
    PALETTE: PALETTE, get: get, applyMove: applyMove, applyMoves: applyMoves,
    moveByName: moveByName, isSolved: isSolved, scramble: scramble, solve: solve,
    rotAxis: rotAxis, norm: norm, dot: dot, cross: cross, sub: sub, add: add,
    scale: scale, centroid: centroid, invertMoveName: invertMoveName
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Puzzles = api;
})(typeof window !== 'undefined' ? window : this);
