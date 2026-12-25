/* CubeSolve - original canvas renderer: orbitable 3D-ish cube view and
   flat net view. Draws from an NCube model; colourOf(letter) maps a
   sticker's home-face letter to a CSS colour. */
(function (global) {
  'use strict';

  function rotateAboutAxis(p, axis, angle) {
    var c = Math.cos(angle), s = Math.sin(angle);
    var x = p[0], y = p[1], z = p[2];
    if (axis === 0) return [x, y * c - z * s, y * s + z * c];
    if (axis === 1) return [x * c + z * s, y, -x * s + z * c];
    return [x * c - y * s, x * s + y * c, z];
  }

  function rotatePoint(p, yaw, pitch) {
    var cy = Math.cos(yaw), sy = Math.sin(yaw);
    var cp = Math.cos(pitch), sp = Math.sin(pitch);
    // yaw about Y, then pitch about X
    var x = p[0] * cy + p[2] * sy;
    var z = -p[0] * sy + p[2] * cy;
    var y = p[1] * cp - z * sp;
    z = p[1] * sp + z * cp;
    return [x, y, z];
  }

  /* Draw cube on canvas. opts: {yaw, pitch, colorOf, highlightFace,
     background}. Canvas is sized by caller (CSS pixels * dpr handled). */
  function drawCube(canvas, cube, opts) {
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    var yaw = opts.yaw, pitch = opts.pitch;
    ctx.clearRect(0, 0, W, H);
    if (opts.background) { ctx.fillStyle = opts.background; ctx.fillRect(0, 0, W, H); }

    var n = cube.n;
    var scale = Math.min(W, H) * 0.36;
    var cx = W / 2, cy = H / 2;
    var half = 1 / n; // half cell size in cube units (cube spans -1..1)

    var quads = [];
    cube.stickers.forEach(function (s) {
      var centre = s.pos.map(function (p) { return -1 + (p + 0.5) * 2 / n; });
      var axis = s.normal.findIndex(function (v) { return v !== 0; });
      centre[axis] = s.normal[axis]; // on the surface plane
      var t1 = [0, 0, 0], t2 = [0, 0, 0];
      var others = [0, 1, 2].filter(function (a) { return a !== axis; });
      t1[others[0]] = half; t2[others[1]] = half;
      var corners3 = [
        [-1, -1], [1, -1], [1, 1], [-1, 1]
      ].map(function (sg) {
        return [0, 1, 2].map(function (a) {
          return centre[a] + sg[0] * t1[a] + sg[1] * t2[a];
        });
      });
      var normal = s.normal;
      if (opts.anim && opts.anim.layers.indexOf(s.pos[opts.anim.axis]) >= 0) {
        centre = rotateAboutAxis(centre, opts.anim.axis, opts.anim.angle);
        corners3 = corners3.map(function (p) {
          return rotateAboutAxis(p, opts.anim.axis, opts.anim.angle);
        });
        normal = rotateAboutAxis(normal, opts.anim.axis, opts.anim.angle);
      }
      var normalR = rotatePoint(normal, yaw, pitch);
      if (normalR[2] <= 0.02) return; // back-facing
      var centreR = rotatePoint(centre, yaw, pitch);
      var pts = corners3.map(function (p) {
        var r = rotatePoint(p, yaw, pitch);
        return [cx + r[0] * scale, cy - r[1] * scale];
      });
      // Inset toward centroid for the sticker gap look.
      var gx = pts.reduce(function (a, p) { return a + p[0]; }, 0) / 4;
      var gy = pts.reduce(function (a, p) { return a + p[1]; }, 0) / 4;
      var inset = opts.shape === 'square' ? 0.02 : opts.shape === 'circle' ? 0.16 : (n >= 7 ? 0.10 : 0.07);
      pts = pts.map(function (p) {
        return [p[0] + (gx - p[0]) * inset, p[1] + (gy - p[1]) * inset];
      });
      quads.push({
        pts: pts, depth: centreR[2], color: opts.colorOf(s.color),
        pos: s.pos.slice(), normal: s.normal.slice(), stickerColor: s.color,
        highlight: opts.highlightFace && faceOfNormal(s.normal) === opts.highlightFace,
        shade: 0.82 + 0.18 * normalR[2]
      });
    });

    quads.sort(function (a, b) { return a.depth - b.depth; });
    canvas._quads = quads; // for tap-to-paint hit testing
    quads.forEach(function (q) {
      var gx2 = q.pts.reduce(function (a, p) { return a + p[0]; }, 0) / 4;
      var gy2 = q.pts.reduce(function (a, p) { return a + p[1]; }, 0) / 4;
      ctx.beginPath();
      if (opts.shape === 'circle' || opts.shape === 'hollow') {
        var rr = Math.min.apply(null, q.pts.map(function (p) {
          return Math.hypot(p[0] - gx2, p[1] - gy2);
        })) * 0.92;
        ctx.arc(gx2, gy2, Math.max(2, rr), 0, Math.PI * 2);
      } else {
        q.pts.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
        ctx.closePath();
      }
      ctx.fillStyle = shadeColor(q.color, q.shade);
      if (opts.shape === 'hollow') {
        ctx.strokeStyle = shadeColor(q.color, q.shade);
        ctx.lineWidth = Math.max(3, W / 90);
        ctx.stroke();
      } else ctx.fill();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = q.highlight ? '#ffffff' : 'rgba(10,12,20,0.85)';
      ctx.lineWidth = q.highlight ? Math.max(2, W / 160) : Math.max(1, W / 320);
      ctx.stroke();
      if (q.highlight) {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fill();
      }
    });
    if (opts.arrow) drawArrow(ctx, W, H, yaw, pitch, opts.arrow);
  }

  /* Curved arrow around the face that turns next, showing direction.
     opts.arrow = {face:'R', suffix:''|"'"|'2'} */
  function drawArrow(ctx, W, H, yaw, pitch, arrow) {
    var normals = { U: [0,1,0], D: [0,-1,0], R: [1,0,0], L: [-1,0,0], F: [0,0,1], B: [0,0,-1] };
    var normal = normals[arrow.face];
    var normalR = rotatePoint(normal, yaw, pitch);
    if (normalR[2] <= 0.05) return; // face not visible; highlight still shows in net
    var scale = Math.min(W, H) * 0.36;
    var cx = W / 2, cy = H / 2;
    var axis = normal.findIndex(function (v) { return v !== 0; });
    var others = [0, 1, 2].filter(function (a) { return a !== axis; });
    var t1 = [0, 0, 0], t2 = [0, 0, 0];
    t1[others[0]] = 1; t2[others[1]] = 1;
    // Make (t1, t2, normal) right-handed so 'clockwise from outside'
    // is consistently the negative sweep direction.
    var cross = [
      t1[1] * t2[2] - t1[2] * t2[1],
      t1[2] * t2[0] - t1[0] * t2[2],
      t1[0] * t2[1] - t1[1] * t2[0]
    ];
    if (cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2] < 0)
      t2 = t2.map(function (v) { return -v; });
    // Clockwise seen from outside = negative rotation about outward normal.
    var dir = arrow.suffix === "'" ? 1 : -1;
    var sweep = arrow.suffix === '2' ? Math.PI * 1.15 : Math.PI * 1.25;
    var radius = 1.18;
    var pts = [];
    var steps = 40;
    for (var i = 0; i <= steps; i++) {
      var a = dir * sweep * (i / steps) + 0.6;
      var p = [0, 1, 2].map(function (k) {
        return normal[k] * 1.02 + (t1[k] * Math.cos(a) + t2[k] * Math.sin(a)) * radius;
      });
      var r = rotatePoint(p, yaw, pitch);
      pts.push([cx + r[0] * scale, cy - r[1] * scale]);
    }
    ctx.beginPath();
    pts.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
    ctx.strokeStyle = '#ffd60a';
    ctx.lineWidth = Math.max(3, W / 110);
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 6;
    ctx.stroke();
    ctx.shadowBlur = 0;
    // Arrowhead at the end, along the direction of travel.
    var end = pts[pts.length - 1], prev = pts[pts.length - 4];
    var ang = Math.atan2(end[1] - prev[1], end[0] - prev[0]);
    var head = Math.max(12, W / 34);
    ctx.beginPath();
    ctx.moveTo(end[0] + Math.cos(ang) * head * 0.7, end[1] + Math.sin(ang) * head * 0.7);
    ctx.lineTo(end[0] + Math.cos(ang + 2.55) * head, end[1] + Math.sin(ang + 2.55) * head);
    ctx.lineTo(end[0] + Math.cos(ang - 2.55) * head, end[1] + Math.sin(ang - 2.55) * head);
    ctx.closePath();
    ctx.fillStyle = '#ffd60a';
    ctx.fill();
  }

  function faceOfNormal(normal) {
    if (normal[1] === 1) return 'U';
    if (normal[1] === -1) return 'D';
    if (normal[0] === 1) return 'R';
    if (normal[0] === -1) return 'L';
    if (normal[2] === 1) return 'F';
    return 'B';
  }

  function shadeColor(hex, f) {
    var m = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!m) return hex;
    var v = parseInt(m[1], 16);
    var r = Math.min(255, Math.round(((v >> 16) & 255) * f));
    var g = Math.min(255, Math.round(((v >> 8) & 255) * f));
    var b = Math.min(255, Math.round((v & 255) * f));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  /* Flat net:    U
               L  F  R  B
                  D        */
  var NET_POS = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };
  function drawNet(canvas, cube, opts) {
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (opts.background) { ctx.fillStyle = opts.background; ctx.fillRect(0, 0, W, H); }
    var n = cube.n;
    var cell = Math.min(W / (4 * n), H / (3 * n));
    var ox = (W - cell * 4 * n) / 2, oy = (H - cell * 3 * n) / 2;
    var gap = Math.max(1, cell * 0.08);
    ['U', 'L', 'F', 'R', 'B', 'D'].forEach(function (face) {
      var grid = cube.getFace(face);
      var base = NET_POS[face];
      for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) {
        var x = ox + (base[0] * n + c) * cell;
        var y = oy + (base[1] * n + r) * cell;
        ctx.fillStyle = opts.colorOf(grid[r][c]);
        if (opts.shape === 'circle' || opts.shape === 'hollow') {
          ctx.beginPath();
          ctx.arc(x + cell / 2, y + cell / 2, (cell - gap) / 2, 0, Math.PI * 2);
          if (opts.shape === 'hollow') {
            ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = Math.max(2, cell * 0.14); ctx.stroke();
          } else ctx.fill();
        } else {
          roundRect(ctx, x + gap / 2, y + gap / 2, cell - gap, cell - gap,
            opts.shape === 'square' ? cell * 0.03 : cell * 0.16);
          ctx.fill();
        }
        if (opts.highlightFace === face) {
          ctx.strokeStyle = 'rgba(255,255,255,0.9)';
          ctx.lineWidth = Math.max(1.5, cell * 0.07);
          ctx.stroke();
        }
      }
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  global.CubeRender = { drawCube: drawCube, drawNet: drawNet };
})(window);
