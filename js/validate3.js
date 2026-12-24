/* CubeSolve - original 3x3 state validation with friendly explanations.
   Input: 54-character facelet string in U,R,F,D,L,B order (each face
   row-major, looking straight at the face; U top row touches B,
   D top row touches F). Letters name the face whose centre has that
   colour, so any colour scheme works once centres are mapped.
   Returns { ok, code, message } - message is user-facing English. */
(function (global) {
  'use strict';

  // Facelet indices of each corner position / edge position (standard layout).
  var CORNER_FACELETS = [
    [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
    [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]
  ];
  var CORNER_PIECES = [
    ['U', 'R', 'F'], ['U', 'F', 'L'], ['U', 'L', 'B'], ['U', 'B', 'R'],
    ['D', 'F', 'R'], ['D', 'L', 'F'], ['D', 'B', 'L'], ['D', 'R', 'B']
  ];
  var CORNER_NAMES = [
    'up-front-right', 'up-front-left', 'up-back-left', 'up-back-right',
    'down-front-right', 'down-front-left', 'down-back-left', 'down-back-right'
  ];
  var EDGE_FACELETS = [
    [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
    [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]
  ];
  var EDGE_PIECES = [
    ['U', 'R'], ['U', 'F'], ['U', 'L'], ['U', 'B'], ['D', 'R'], ['D', 'F'],
    ['D', 'L'], ['D', 'B'], ['F', 'R'], ['F', 'L'], ['B', 'L'], ['B', 'R']
  ];
  var EDGE_NAMES = [
    'up-right', 'up-front', 'up-left', 'up-back', 'down-right', 'down-front',
    'down-left', 'down-back', 'front-right', 'front-left', 'back-left', 'back-right'
  ];
  var FACE_NAMES = { U: 'Up', R: 'Right', F: 'Front', D: 'Down', L: 'Left', B: 'Back' };

  function sortedKey(arr) { return arr.slice().sort().join(''); }
  function parity(perm) {
    var inv = 0;
    for (var i = 0; i < perm.length; i++)
      for (var j = i + 1; j < perm.length; j++)
        if (perm[i] > perm[j]) inv++;
    return inv % 2;
  }
  function pieceList(letters) {
    return letters.map(function (l) { return FACE_NAMES[l]; }).join(' + ');
  }

  function validate(facelets, colorNames) {
    // colorNames: optional map face-letter -> colour word for messages,
    // e.g. {U:'white', R:'red', ...}. Falls back to face names.
    function name(l) { return (colorNames && colorNames[l]) || FACE_NAMES[l]; }
    function names(letters) { return letters.map(name).join(' + '); }

    if (!facelets || facelets.length !== 54)
      return { ok: false, code: 'incomplete', message: 'Paint every sticker first, then tap Solve.' };

    var counts = {};
    for (var i = 0; i < 54; i++) counts[facelets[i]] = (counts[facelets[i]] || 0) + 1;
    var bad = ['U', 'R', 'F', 'D', 'L', 'B'].filter(function (f) { return counts[f] !== 9; });
    if (bad.length) {
      var detail = bad.map(function (f) {
        return name(f) + ' has ' + (counts[f] || 0) + ' (needs 9)';
      }).join(', ');
      var overPos = [];
      for (var k2 = 0; k2 < 54; k2++) if (counts[facelets[k2]] > 9) overPos.push(k2);
      return { ok: false, code: 'counts', positions: overPos,
        message: 'Colour counts are off: ' + detail + '. Every colour appears exactly 9 times on a real cube — check the painted stickers.' };
    }

    // Corners: real pieces, no duplicates, orientation sum.
    var cornerPieceByKey = {};
    CORNER_PIECES.forEach(function (p, idx) { cornerPieceByKey[sortedKey(p)] = idx; });
    var cp = [], coSum = 0, seenCorner = {}, twistedAt = [];
    for (var c = 0; c < 8; c++) {
      var stickers = CORNER_FACELETS[c].map(function (idx) { return facelets[idx]; });
      var piece = cornerPieceByKey[sortedKey(stickers)];
      if (piece === undefined)
        return { ok: false, code: 'bad-corner',
          positions: CORNER_FACELETS[c].slice(), message: 'The ' + CORNER_NAMES[c] + ' corner shows ' + names(stickers) +
            ', but no real corner piece has those three colours. One of those stickers is painted wrong.' };
      if (seenCorner[piece])
        return { ok: false, code: 'dup-corner',
          positions: CORNER_FACELETS[c].slice(), message: 'The ' + names(CORNER_PIECES[piece]) + ' corner appears twice. A real cube has each corner only once — check for a painting mistake.' };
      seenCorner[piece] = true;
      cp.push(piece);
      var ori = stickers.findIndex(function (s) { return s === 'U' || s === 'D'; });
      coSum += ori;
      if (ori !== 0) twistedAt.push(c);
    }
    if (coSum % 3 !== 0)
      return { ok: false, code: 'twisted-corner', positions: twistedAt.length === 1 ? CORNER_FACELETS[twistedAt[0]].slice() : [],
        message: 'This cube has a twisted corner. No sequence of turns can fix a single twisted corner — it happens when a corner is forced or pops out. Gently twist that corner back with your fingers until the colours line up, then paint it again. (If you painted from a photo, double-check the corner colours first.)' };

    // Edges: real pieces, no duplicates, orientation sum.
    var edgePieceByKey = {};
    EDGE_PIECES.forEach(function (p, idx) { edgePieceByKey[sortedKey(p)] = idx; });
    var ep = [], eoSum = 0, seenEdge = {}, flippedAt = [];
    for (var e = 0; e < 12; e++) {
      var es = EDGE_FACELETS[e].map(function (idx) { return facelets[idx]; });
      var epiece = edgePieceByKey[sortedKey(es)];
      if (epiece === undefined)
        return { ok: false, code: 'bad-edge',
          positions: EDGE_FACELETS[e].slice(), message: 'The ' + EDGE_NAMES[e] + ' edge shows ' + names(es) +
            ', but no real edge piece has those two colours (opposite colours never share a piece). Check those two stickers.' };
      if (seenEdge[epiece])
        return { ok: false, code: 'dup-edge',
          positions: EDGE_FACELETS[e].slice(), message: 'The ' + names(EDGE_PIECES[epiece]) + ' edge appears twice. A real cube has each edge only once — check for a painting mistake.' };
      seenEdge[epiece] = true;
      ep.push(epiece);
      // Standard orientation: 0 when the piece's first-listed colour
      // (its U/D colour, or F/B colour for middle-layer edges) sits on
      // the position's first-listed face (U/D face, or F/B for middle
      // positions). The sum over all edges is always even on a real cube.
      var eo = (es[0] === EDGE_PIECES[epiece][0]) ? 0 : 1;
      eoSum += eo;
      if (eo) flippedAt.push(e);
    }
    if (eoSum % 2 !== 0)
      return { ok: false, code: 'flipped-edge', positions: flippedAt.length === 1 ? EDGE_FACELETS[flippedAt[0]].slice() : [],
        message: 'This cube has a flipped edge. No sequence of turns can flip a single edge — it happens when an edge piece is taken out and put back the wrong way. Pop that edge out and reinsert it flipped, then paint again. (Double-check the edge colours first if you painted from a photo.)' };

    if (parity(cp) !== parity(ep))
      return { ok: false, code: 'parity',
        message: 'Two pieces are swapped. This state cannot be reached by turning — it happens when pieces are taken apart and reassembled. Swap any two edge pieces (or two corners) physically, then paint again. (First double-check every sticker colour.)' };

    return { ok: true, code: 'ok', message: 'Valid cube state.' };
  }

  function cornerParity(facelets) {
    var byKey = {};
    CORNER_PIECES.forEach(function (p, idx) { byKey[sortedKey(p)] = idx; });
    var cp = [];
    for (var c = 0; c < 8; c++) {
      var stickers = CORNER_FACELETS[c].map(function (idx) { return facelets[idx]; });
      cp.push(byKey[sortedKey(stickers)]);
    }
    return parity(cp);
  }

  var api = { validate: validate, FACE_NAMES: FACE_NAMES, cornerParity: cornerParity };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Validate3 = api;
})(typeof window !== 'undefined' ? window : this);
