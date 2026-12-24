/* CubeSolve camera-scan colour logic - original code.
   Classifies sampled RGB values into the six cube colours using
   CIELAB distance (perceptual), which copes better with lighting
   changes than raw RGB distance. Sampling averages a small patch at
   each of the 9 grid centres to reduce noise/glare.
   Honest limit: this is classical colour matching, not AI vision.
   The UI always lets the user tap-to-correct every detected sticker. */
(function (global) {
  'use strict';

  var REFERENCE = {
    white:  [245, 245, 245],
    yellow: [255, 213, 0],
    red:    [200, 30, 45],
    orange: [245, 130, 20],
    green:  [0, 155, 70],
    blue:   [35, 80, 200]
  };

  function rgbToLab(r, g, b) {
    function pivot(v) {
      v /= 255;
      return v > 0.04045 ? Math.pow((v + 0.055) / 1.055, 2.4) : v / 12.92;
    }
    r = pivot(r); g = pivot(g); b = pivot(b);
    var x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
    var y = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 1.0;
    var z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
    function f(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
    x = f(x); y = f(y); z = f(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }

  var REF_LAB = {};
  Object.keys(REFERENCE).forEach(function (id) {
    var c = REFERENCE[id];
    REF_LAB[id] = rgbToLab(c[0], c[1], c[2]);
  });

  /* Classify one RGB sample. Lightness is down-weighted so a colour in
     shadow still matches itself; hue/chroma carry the decision. White
     is the exception: it is defined by low chroma + high lightness. */
  function classify(rgb) {
    var lab = rgbToLab(rgb[0], rgb[1], rgb[2]);
    var best = null, bestDist = Infinity;
    Object.keys(REF_LAB).forEach(function (id) {
      var ref = REF_LAB[id];
      var dl = (lab[0] - ref[0]) * 0.55;
      var da = lab[1] - ref[1];
      var db = lab[2] - ref[2];
      var dist = dl * dl + da * da + db * db;
      if (dist < bestDist) { bestDist = dist; best = id; }
    });
    return best;
  }

  /* Sample a 3x3 grid from image data. rect = {x,y,size} square region
     (in pixels) that frames the cube face. Returns 9 colour ids,
     row-major. Averages a patch around each cell centre. */
  function sampleFace(image, rect) {
    var out = [];
    var cell = rect.size / 3;
    var patch = Math.max(2, Math.floor(cell * 0.18));
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 3; c++) {
        var cx = Math.round(rect.x + cell * (c + 0.5));
        var cy = Math.round(rect.y + cell * (r + 0.5));
        var sr = 0, sg = 0, sb = 0, count = 0;
        for (var dy = -patch; dy <= patch; dy++) {
          for (var dx = -patch; dx <= patch; dx++) {
            var px = cx + dx, py = cy + dy;
            if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
            var i = (py * image.width + px) * 4;
            sr += image.data[i]; sg += image.data[i + 1]; sb += image.data[i + 2];
            count++;
          }
        }
        out.push(classify([sr / count, sg / count, sb / count]));
      }
    }
    return out;
  }

  var api = { classify: classify, sampleFace: sampleFace, REFERENCE: REFERENCE, rgbToLab: rgbToLab };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.CubeScan = api;
})(typeof window !== 'undefined' ? window : this);
