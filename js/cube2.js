/* CubeSolve 2x2 solving by embedding into a 3x3.
   A 2x2 is the corners of a 3x3. Build a 3x3 facelet string whose
   corners match the 2x2 and whose edges are solved - except that if
   the corner permutation is odd, two edges are swapped so overall
   parity is legal for the 3x3 solver. The solver's face turns then
   solve the 2x2 corners regardless of what happens to the imaginary
   edges. (Not move-optimal like a dedicated 2x2 table, but correct;
   verified by automated tests on random scrambles.) */
(function (global) {
  'use strict';

  // For each corner position (URF UFL ULB UBR DFR DLF DBL DRB), the
  // [face, index-in-2x2-face] of its three stickers, in the same order
  // as the 3x3 corner facelets below.
  var CORNER_SOURCES = [
    [['U', 3], ['R', 0], ['F', 1]],
    [['U', 2], ['F', 0], ['L', 1]],
    [['U', 0], ['L', 0], ['B', 1]],
    [['U', 1], ['B', 0], ['R', 1]],
    [['D', 1], ['F', 3], ['R', 2]],
    [['D', 0], ['L', 3], ['F', 2]],
    [['D', 2], ['B', 3], ['L', 2]],
    [['D', 3], ['R', 3], ['B', 2]]
  ];
  var CORNER_FACELETS = [
    [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
    [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]
  ];

  /* faces: {U:[4 letters], R:[...], F, D, L, B} row-major as viewed
     looking at each face (same convention as NCube.getFace).
     cornerParityFn: Validate3.cornerParity. Returns 54-char string. */
  function facelets3From2(faces, cornerParityFn) {
    var solved = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'.split('');
    for (var c = 0; c < 8; c++) {
      for (var k = 0; k < 3; k++) {
        var src = CORNER_SOURCES[c][k];
        solved[CORNER_FACELETS[c][k]] = faces[src[0]][src[1]];
      }
    }
    var facelets = solved.join('');
    if (cornerParityFn && cornerParityFn(facelets) === 1) {
      // Swap the UF and UR edges wholesale to fix parity.
      var f = facelets.split('');
      var a = f[7], b = f[19];
      f[7] = f[5]; f[19] = f[10]; f[5] = a; f[10] = b;
      facelets = f.join('');
    }
    return facelets;
  }

  var api = { facelets3From2: facelets3From2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.Cube2 = api;
})(typeof window !== 'undefined' ? window : this);
