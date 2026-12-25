/* CubeSolve upgrade - puzzle picker, extra puzzles, timer, patterns,
   customize, lessons stepper. Original code, own wording/design. */
(function () {
  'use strict';
  var App = window.CubeSolveApp;
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ================= settings ================= */
  var THEMES = {
    classic: { label: 'Classic', colours: { white: '#f8fafc', yellow: '#ffd60a', red: '#ef233c', orange: '#fb8500', green: '#00b04f', blue: '#2f6bff' } },
    pastel: { label: 'Pastel', colours: { white: '#fff7ed', yellow: '#fde68a', red: '#fda4af', orange: '#fdba74', green: '#86efac', blue: '#93c5fd' } },
    neon: { label: 'Neon', colours: { white: '#ffffff', yellow: '#f9f002', red: '#ff2e88', orange: '#ff7b00', green: '#39ff6a', blue: '#00c2ff' } },
    mirror: { label: 'Mirror gold', colours: { white: '#f5f5f4', yellow: '#d4af37', red: '#b08d57', orange: '#cd7f32', green: '#a8a29e', blue: '#78716c' } }
  };
  var settings = { shape: 'rounded', theme: 'classic', bg: 'midnight' };
  try {
    var saved = JSON.parse(localStorage.getItem('cubesolve-settings') || '{}');
    Object.keys(settings).forEach(function (k) { if (saved[k]) settings[k] = saved[k]; });
  } catch (e) { /* fresh start */ }
  window.CubeSolveSettings = settings;
  function saveSettings() {
    try { localStorage.setItem('cubesolve-settings', JSON.stringify(settings)); } catch (e) {}
  }
  function applySettings() {
    var theme = THEMES[settings.theme] || THEMES.classic;
    Object.keys(theme.colours).forEach(function (k) {
      if (App.COLOURS[k]) App.COLOURS[k].css = theme.colours[k];
    });
    document.body.dataset.bg = settings.bg;
    App.redrawAll();
    drawCustomizePreview();
    if (pz.def) drawPuzzle();
  }
  function colourCss(name) {
    if (App.COLOURS[name]) return App.COLOURS[name].css;
    return Puzzles.PALETTE[name] || '#888';
  }

  /* ================= generic puzzle renderer ================= */
  function rotateView(p, yaw, pitch) {
    var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    var x = p[0] * cy + p[2] * sy;
    var z = -p[0] * sy + p[2] * cy;
    var y = p[1] * cp - z * sp;
    z = p[1] * sp + z * cp;
    return [x, y, z];
  }
  function fitCanvas(canvas) {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = canvas.clientWidth;
    if (!w) return;
    var ratio = canvas.height / canvas.width;
    var targetW = Math.round(w * dpr);
    if (Math.abs(canvas.width - targetW) > 2) {
      canvas.width = targetW;
      canvas.height = Math.round(targetW * ratio);
    }
  }
  function shade(hex, f) {
    var m = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!m) return hex;
    var v = parseInt(m[1], 16);
    function ch(x) { return Math.min(255, Math.round(x * f)); }
    return 'rgb(' + ch((v >> 16) & 255) + ',' + ch((v >> 8) & 255) + ',' + ch(v & 255) + ')';
  }
  /* state: array of colour names per sticker slot.
     opts: {yaw,pitch,anim:{move,progress},shape} */
  function drawPuzzleCanvas(canvas, def, state, opts) {
    opts = opts || {};
    fitCanvas(canvas);
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    var yaw = opts.yaw != null ? opts.yaw : def.viewYaw;
    var pitch = opts.pitch != null ? opts.pitch : def.viewPitch;
    var scale = Math.min(W, H) * (def.scale || 0.5);
    var shape = opts.shape || settings.shape;
    var items = [];
    def.stickers.forEach(function (s, i) {
      var poly = s.poly, normal = s.normal, center = s.center;
      if (opts.anim && opts.anim.move.select(s)) {
        var ang = opts.anim.move.angle * opts.anim.progress;
        var ax = Puzzles.norm(opts.anim.move.axis);
        poly = poly.map(function (p) { return Puzzles.rotAxis(p, ax, ang); });
        normal = Puzzles.rotAxis(normal, ax, ang);
        center = Puzzles.rotAxis(center, ax, ang);
      }
      var nR = rotateView(normal, yaw, pitch);
      if (nR[2] <= 0.03) return;
      var pts = poly.map(function (p) {
        var r = rotateView(p, yaw, pitch);
        return [W / 2 + r[0] * scale, H / 2 - r[1] * scale];
      });
      var gx = pts.reduce(function (a, p) { return a + p[0]; }, 0) / pts.length;
      var gy = pts.reduce(function (a, p) { return a + p[1]; }, 0) / pts.length;
      var inset = shape === 'square' ? 0.03 : shape === 'circle' ? 0.14 : 0.07;
      pts = pts.map(function (p) {
        return [p[0] + (gx - p[0]) * inset, p[1] + (gy - p[1]) * inset];
      });
      items.push({
        pts: pts, gx: gx, gy: gy, depth: rotateView(center, yaw, pitch)[2],
        colour: colourCss(state[i]), shade: 0.8 + 0.2 * nR[2]
      });
    });
    items.sort(function (a, b) { return a.depth - b.depth; });
    items.forEach(function (q) {
      ctx.beginPath();
      if (shape === 'circle' || shape === 'hollow') {
        var rr = Math.min.apply(null, q.pts.map(function (p) {
          return Math.hypot(p[0] - q.gx, p[1] - q.gy);
        })) * 0.95;
        ctx.arc(q.gx, q.gy, Math.max(2, rr), 0, Math.PI * 2);
      } else {
        q.pts.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
        ctx.closePath();
      }
      ctx.lineJoin = 'round';
      if (shape === 'hollow') {
        ctx.strokeStyle = shade(q.colour, q.shade);
        ctx.lineWidth = Math.max(3, W / 80);
        ctx.stroke();
      } else {
        ctx.fillStyle = shade(q.colour, q.shade);
        ctx.fill();
        ctx.strokeStyle = 'rgba(8,10,18,0.9)';
        ctx.lineWidth = Math.max(1.2, W / 300);
        ctx.stroke();
      }
    });
  }
  function stateColours(def, stateIdx) {
    return stateIdx.map(function (fi) { return def.faces[fi].colour; });
  }
  function makeDraggable(canvas, view, redraw) {
    var dragging = null;
    canvas.addEventListener('pointerdown', function (ev) {
      dragging = { x: ev.clientX, y: ev.clientY };
      canvas.setPointerCapture(ev.pointerId);
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (!dragging) return;
      view.yaw += (ev.clientX - dragging.x) * 0.01;
      view.pitch = Math.max(-1.45, Math.min(1.45, view.pitch + (ev.clientY - dragging.y) * 0.01));
      dragging = { x: ev.clientX, y: ev.clientY };
      redraw();
    });
    ['pointerup', 'pointercancel'].forEach(function (t) {
      canvas.addEventListener(t, function () { dragging = null; });
    });
  }

  /* ================= puzzle picker ================= */
  var PICKER = [
    { id: 'cube3', name: '3×3 Cube', badge: 'Solve', desc: 'Paint + camera scan' },
    { id: 'cube2', name: '2×2 Pocket', badge: 'Solve', desc: 'Paint your pocket cube' },
    { id: 'pyraminx', name: 'Pyraminx', badge: 'Solve', desc: 'Triangle puzzle' },
    { id: 'skewb', name: 'Skewb', badge: 'Solve', desc: 'Corner-turning cube' },
    { id: 'ivy', name: 'Ivy Cube', badge: 'Solve', desc: 'Leaf centres, easy start' },
    { id: 'cube4', name: '4×4 Cube', badge: 'Play', desc: 'Scramble + timer' },
    { id: 'cube5', name: '5×5 Cube', badge: 'Play', desc: 'Professor cube play' },
    { id: 'cube6', name: '6×6 Cube', badge: 'Play', desc: 'Big cube practice' },
    { id: 'cube7', name: '7×7 Cube', badge: 'Play', desc: 'Big cube practice' },
    { id: 'cube9', name: '8×8–9×9', badge: 'Play', desc: 'Huge cube practice' },
    { id: 'dino', name: 'Dino Cube', badge: 'Play', desc: 'Turn around corners' },
    { id: 'kilominx', name: 'Kilominx', badge: 'Play', desc: '12 pentagon faces' },
    { id: 'tower', name: 'Tower 2×2×3', badge: 'Play', desc: 'Flip the tower' },
    { id: 'mirror', name: 'Mirror Cube', badge: 'Play', desc: 'Gold mirror look' },
    { id: 'gear', name: 'Gear Cube', badge: 'Play', desc: 'Gear turns' }
  ];
  function drawTileIcon(canvas, item) {
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (['pyraminx', 'skewb', 'ivy', 'dino', 'kilominx', 'tower'].indexOf(item.id) >= 0) {
      var def = Puzzles.get(item.id);
      drawPuzzleCanvas(canvas, def, stateColours(def, def.solved), {});
      return;
    }
    var n = { cube2: 2, cube3: 3, cube4: 4, cube5: 5, cube6: 6, cube7: 7, cube9: 9, mirror: 3, gear: 3 }[item.id] || 3;
    var cube = new NCube(n);
    if (item.id === 'gear') cube.move("R2 M' U2 E");
    CubeRender.drawCube(canvas, cube, {
      yaw: -0.65, pitch: 0.55, shape: settings.shape,
      colorOf: function (letter) {
        if (item.id === 'mirror')
          return { U: '#f5f5f4', D: '#d4af37', F: '#a8a29e', B: '#78716c', R: '#b08d57', L: '#cd7f32' }[letter];
        return App.letterToColourCss(letter);
      }
    });
  }
  function buildPicker() {
    var grid = $('puzzle-grid');
    grid.innerHTML = '';
    PICKER.forEach(function (item) {
      var b = el('button', 'puzzle-tile');
      var canvas = el('canvas'); canvas.width = 220; canvas.height = 190;
      canvas.setAttribute('aria-hidden', 'true');
      b.appendChild(canvas);
      var nameRow = el('div', 'puzzle-name');
      nameRow.appendChild(el('span', null, item.name));
      nameRow.appendChild(el('span', 'badge ' + (item.badge === 'Solve' ? 'badge-solve' : 'badge-play'), item.badge));
      b.appendChild(nameRow);
      b.appendChild(el('div', 'puzzle-desc', item.desc));
      b.addEventListener('click', function () { openPuzzle(item); });
      grid.appendChild(b);
      drawTileIcon(canvas, item);
    });
  }
  function openPuzzle(item) {
    if (item.id === 'cube3') { App.showTab('solve'); return; }
    if (item.id.indexOf('cube') === 0 && item.id !== 'cube2') {
      App.setPlaySize(Number(item.id.slice(4)));
      $('gear-box').hidden = true;
      App.showTab('play');
      return;
    }
    if (item.id === 'mirror') {
      settings.theme = 'mirror'; saveSettings(); applySettings(); buildCustomize();
      App.setPlaySize(3); $('gear-box').hidden = true; App.showTab('play');
      App.showPlayMessage('Mirror look is on (gold theme). It plays like a 3×3 — scramble and solve it yourself, or use Solve for a real 3×3.', 'info');
      return;
    }
    if (item.id === 'gear') {
      App.setPlaySize(3); $('gear-box').hidden = false; App.showTab('play');
      App.showPlayMessage('Gear mode: use the Gear turns buttons. Play only — no automatic solver for gear cubes here.', 'info');
      return;
    }
    openGeneric(item.id);
  }
  // gear buttons
  (function () {
    var box = $('gear-buttons');
    ['R', 'L', 'U', 'D', 'F', 'B'].forEach(function (f) {
      var slice = { R: "M'", L: 'M', U: 'E', D: "E'", F: "S'", B: 'S' }[f];
      var b = el('button', 'btn btn-soft', f + ' gear');
      b.addEventListener('click', function () {
        App.applyPlayMove(f + '2', true);
        App.applyPlayMove(slice, true);
      });
      box.appendChild(b);
    });
  })();

  /* ================= generic puzzle panel ================= */
  var pz = {
    id: null, def: null, state: null, history: [], view: { yaw: 0, pitch: 0.5 },
    paint: null, paintFace: 0, selected: null, solution: null, solIndex: 0,
    solState: null, playing: null, animating: false
  };
  var PAINT_HINTS = {
    pyraminx: 'Hold it with the yellow face down and green face front. Paint each face exactly as you see it, then tap Next face.',
    skewb: 'Paint each face as you see it. The centre colour tells us which face is which, so any holding direction works.',
    ivy: 'Paint each face as you see it — the leaf in the middle and the two corner pieces. Any holding direction works.',
    cube2: 'Hold white on top, green in front (red on the right). Paint each face as you see it.'
  };
  function openGeneric(id) {
    pz.id = id;
    if (id === 'cube2') {
      pz.def = null;
      $('pz-title').textContent = '2×2 Pocket Cube';
      $('pz-badge').textContent = 'Solve';
      $('pz-badge').className = 'badge badge-solve';
      $('pz-hint').textContent = 'Paint your real 2×2 and follow the moves, or scramble the virtual one.';
      $('pz-solve-box').hidden = false;
      initCube2();
    } else {
      pz.def = Puzzles.get(id);
      pz.state = pz.def.solved.slice();
      pz.history = [];
      pz.view = { yaw: pz.def.viewYaw, pitch: pz.def.viewPitch };
      $('pz-title').textContent = pz.def.name;
      $('pz-badge').textContent = pz.def.solvable ? 'Solve' : 'Play only';
      $('pz-badge').className = 'badge ' + (pz.def.solvable ? 'badge-solve' : 'badge-play');
      $('pz-hint').textContent = pz.def.solvable
        ? 'Scramble and play on the left, or paint your real ' + pz.def.name + ' on the right and solve it step by step.'
        : 'Virtual ' + pz.def.name + ' — scramble it and solve it yourself. No automatic solver for this one (we never fake one).';
      $('pz-solve-box').hidden = !pz.def.solvable;
      if (pz.def.solvable) initPaint();
      buildMoveButtons();
    }
    hidePzSolution();
    pzMessage('');
    App.showTab('puzzle');
    drawPuzzle();
  }
  function pzMessage(text, kind) {
    var m = $('pz-message');
    if (!text) { m.className = 'message'; m.textContent = ''; return; }
    m.textContent = text;
    m.className = 'message show' + (kind ? ' ' + kind : '');
  }
  function drawPuzzle(anim) {
    if (!pz.def) { drawCube2(); return; }
    drawPuzzleCanvas($('pz-canvas'), pz.def, stateColours(pz.def, pz.state),
      { yaw: pz.view.yaw, pitch: pz.view.pitch, anim: anim });
  }
  makeDraggable($('pz-canvas'), pz.view, function () { drawPuzzle(); });
  $('pz-back').addEventListener('click', function () { App.showTab('home'); });
  $('pz-view-reset').addEventListener('click', function () {
    if (pz.def) pz.view = { yaw: pz.def.viewYaw, pitch: pz.def.viewPitch };
    else pz.view = { yaw: -0.65, pitch: 0.55 };
    drawPuzzle();
  });
  function animatePzMove(move, done) {
    if (pz.animating) { if (done) done(); return; }
    pz.animating = true;
    var start = null, dur = 320;
    function frame(ts) {
      if (!start) start = ts;
      var t = Math.min(1, (ts - start) / dur);
      var ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      drawPuzzle({ move: move, progress: ease });
      if (t < 1) requestAnimationFrame(frame);
      else { pz.animating = false; drawPuzzle(); if (done) done(); }
    }
    requestAnimationFrame(frame);
  }
  function doPzMove(move, animate) {
    pz.state = Puzzles.applyMove(pz.def, pz.state, move);
    pz.history.push(move);
    if (animate) {
      // animate from previous state: temporarily rewind visually
      var after = pz.state;
      pz.state = Puzzles.applyMove(pz.def, after, Puzzles.moveByName(pz.def, Puzzles.invertMoveName(move.name)));
      animatePzMove(move, function () { pz.state = after; drawPuzzle(); });
    } else drawPuzzle();
  }
  function buildMoveButtons() {
    var box = $('pz-moves');
    box.innerHTML = '';
    var groups = {};
    pz.def.moves.forEach(function (mv) {
      if (!groups[mv.group]) groups[mv.group] = [];
      groups[mv.group].push(mv);
    });
    Object.keys(groups).forEach(function (g) {
      groups[g].forEach(function (mv) {
        var b = el('button', 'btn btn-soft face-btn', mv.name);
        b.title = mv.desc;
        b.setAttribute('aria-label', mv.desc);
        b.addEventListener('click', function () { doPzMove(mv, true); });
        box.appendChild(b);
      });
    });
  }
  $('pz-scramble').addEventListener('click', function () {
    hidePzSolution();
    if (!pz.def) { scrambleCube2(); return; }
    pz.state = pz.def.solved.slice();
    pz.history = [];
    var moves = Puzzles.scramble(pz.def, 20);
    pz.state = Puzzles.applyMoves(pz.def, pz.state, moves);
    pz.history = moves.slice();
    drawPuzzle();
    pzMessage('Scrambled with ' + moves.length + ' moves: ' +
      moves.map(function (m) { return m.name; }).join(' '), 'info');
  });
  $('pz-undo').addEventListener('click', function () {
    var last = pz.history.pop();
    if (!last) return;
    if (!pz.def) { cube2.cube.move(NCube.invertMove(last)); drawCube2(); return; }
    pz.state = Puzzles.applyMove(pz.def, pz.state,
      Puzzles.moveByName(pz.def, Puzzles.invertMoveName(last.name)));
    drawPuzzle();
  });
  $('pz-reset').addEventListener('click', function () {
    hidePzSolution();
    if (!pz.def) { initCube2(); return; }
    pz.state = pz.def.solved.slice(); pz.history = [];
    drawPuzzle(); pzMessage('Back to solved.', 'success');
  });

  /* ---------- painting (generic + 2x2) ---------- */
  function faceStickers(def, fi) {
    return def.stickers.filter(function (s) { return s.face === fi; });
  }
  function initPaint() {
    pz.paint = pz.def.stickers.map(function (s) { return pz.def.faces[s.face].colour; });
    pz.paintFace = 0;
    pz.selected = pz.def.faces[0].colour;
    $('pz-paint-hint').textContent = PAINT_HINTS[pz.id] || '';
    buildPalette();
    renderPaintFace();
  }
  function paintColours() {
    if (!pz.def) return ['white', 'yellow', 'red', 'orange', 'green', 'blue'];
    return pz.def.faces.map(function (f) { return f.colour; });
  }
  function buildPalette() {
    var box = $('pz-palette');
    box.innerHTML = '';
    paintColours().forEach(function (colour) {
      var b = el('button', 'swatch');
      b.style.background = colourCss(colour);
      b.dataset.colour = colour;
      b.setAttribute('aria-label', 'Paint ' + colour);
      var count = el('span', 'count', '');
      b.appendChild(count);
      b.addEventListener('click', function () {
        pz.selected = colour;
        buildPalette();
      });
      if (pz.selected === colour) b.setAttribute('aria-checked', 'true');
      box.appendChild(b);
    });
    updatePaletteCounts();
  }
  function updatePaletteCounts() {
    var counts = {};
    (pz.paint || []).forEach(function (c) { if (c) counts[c] = (counts[c] || 0) + 1; });
    Array.prototype.forEach.call($('pz-palette').children, function (b) {
      var c = b.dataset.colour;
      var total = pz.def
        ? pz.def.stickers.filter(function (s) { return pz.def.faces[s.face].colour === c; }).length
        : 4;
      b.querySelector('.count').textContent = (counts[c] || 0) + '/' + total;
    });
  }
  function renderPaintFace() {
    if (!pz.def) { renderCube2Paint(); return; }
    var def = pz.def, fi = pz.paintFace;
    $('pz-face-name').textContent = def.faces[fi].name + ' face (' + (fi + 1) + '/' + def.faces.length + ')';
    var stickers = faceStickers(def, fi);
    var n = def.faces[fi].normal;
    var u = Math.abs(n[1]) < 0.9 ? Puzzles.norm(Puzzles.cross([0, 1, 0], n))
                                 : Puzzles.norm(Puzzles.cross([1, 0, 0], n));
    var v = Puzzles.cross(n, u);
    var pts2 = stickers.map(function (s) {
      return s.poly.map(function (p) {
        return [Puzzles.dot(p, u), Puzzles.dot(p, v)];
      });
    });
    var all = [].concat.apply([], pts2);
    var minX = Math.min.apply(null, all.map(function (p) { return p[0]; }));
    var maxX = Math.max.apply(null, all.map(function (p) { return p[0]; }));
    var minY = Math.min.apply(null, all.map(function (p) { return p[1]; }));
    var maxY = Math.max.apply(null, all.map(function (p) { return p[1]; }));
    var sc = 190 / Math.max(maxX - minX, maxY - minY);
    function tx(p) {
      return [100 + (p[0] - (minX + maxX) / 2) * sc, 100 - (p[1] - (minY + maxY) / 2) * sc];
    }
    var svg = '<svg viewBox="0 0 200 200" role="img" aria-label="Paint ' + def.faces[fi].name + ' face">';
    stickers.forEach(function (s, si) {
      var pts = pts2[si].map(tx);
      var gx = pts.reduce(function (a, p) { return a + p[0]; }, 0) / pts.length;
      var gy = pts.reduce(function (a, p) { return a + p[1]; }, 0) / pts.length;
      pts = pts.map(function (p) { return [p[0] + (gx - p[0]) * 0.06, p[1] + (gy - p[1]) * 0.06]; });
      svg += '<polygon data-sticker="' + s.id + '" points="' +
        pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') +
        '" fill="' + colourCss(pz.paint[s.id]) + '" stroke="rgba(8,10,18,.9)" stroke-width="2" stroke-linejoin="round" style="cursor:pointer"/>';
    });
    svg += '</svg>';
    $('pz-face-svg').innerHTML = svg;
    Array.prototype.forEach.call($('pz-face-svg').querySelectorAll('polygon'), function (poly) {
      poly.addEventListener('click', function () {
        pz.paint[Number(poly.dataset.sticker)] = pz.selected;
        renderPaintFace();
        updatePaletteCounts();
      });
    });
    updatePaletteCounts();
  }
  $('pz-face-prev').addEventListener('click', function () {
    var total = pz.def ? pz.def.faces.length : 6;
    pz.paintFace = (pz.paintFace + total - 1) % total;
    renderPaintFace();
  });
  $('pz-face-next').addEventListener('click', function () {
    var total = pz.def ? pz.def.faces.length : 6;
    pz.paintFace = (pz.paintFace + 1) % total;
    renderPaintFace();
  });
  $('pz-fill-solved').addEventListener('click', function () {
    if (!pz.def) { initCube2(); return; }
    initPaint();
  });
  $('pz-demo').addEventListener('click', function () {
    if (!pz.def) { scrambleCube2(true); return; }
    var moves = Puzzles.scramble(pz.def, 12);
    var st = Puzzles.applyMoves(pz.def, pz.def.solved, moves);
    pz.paint = st.map(function (fi) { return pz.def.faces[fi].colour; });
    pz.state = st.slice(); pz.history = moves.slice();
    renderPaintFace(); drawPuzzle();
    pzMessage('Demo scramble painted for you — tap Solve it.', 'info');
  });
  function hidePzSolution() {
    $('pz-solution').hidden = true;
    pz.solution = null;
    if (pz.playing) { clearInterval(pz.playing); pz.playing = null; $('pz-sol-play').textContent = '▶ Play'; }
  }
  function showPzSolution(moves, startState, descs) {
    pz.solution = moves;
    pz.solIndex = 0;
    pz.solState = startState;
    pz.solDescs = descs || moves.map(function (m) { return m.desc || m; });
    $('pz-solution').hidden = false;
    var list = $('pz-moves-list');
    list.innerHTML = '';
    moves.forEach(function (m, i) {
      var chip = el('button', 'move-chip', typeof m === 'string' ? m : m.name);
      chip.addEventListener('click', function () { setPzSolIndex(i + 1); });
      list.appendChild(chip);
    });
    setPzSolIndex(0);
    $('pz-solution').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function setPzSolIndex(i) {
    if (!pz.solution) return;
    pz.solIndex = Math.max(0, Math.min(pz.solution.length, i));
    if (pz.def) {
      pz.state = Puzzles.applyMoves(pz.def, pz.solState, pz.solution.slice(0, pz.solIndex));
      drawPuzzle();
    } else {
      cube2.cube = cube2.startCube.clone();
      if (pz.solIndex) cube2.cube.move(pz.solution.slice(0, pz.solIndex).join(' '));
      drawCube2();
    }
    var next = pz.solution[pz.solIndex];
    $('pz-move-letter').textContent = next ? (typeof next === 'string' ? next : next.name) : '✓';
    $('pz-move-desc').textContent = next ? pz.solDescs[pz.solIndex]
      : 'Solved! 🎉 Your real puzzle should look like this now.';
    $('pz-move-count').textContent = pz.solution.length
      ? 'Move ' + Math.min(pz.solIndex + 1, pz.solution.length) + ' of ' + pz.solution.length : '';
    $('pz-progress').style.width =
      (pz.solution.length ? pz.solIndex / pz.solution.length * 100 : 100) + '%';
    Array.prototype.forEach.call($('pz-moves-list').children, function (chip, j) {
      chip.classList.toggle('done', j < pz.solIndex);
      chip.classList.toggle('current', j === pz.solIndex);
    });
    $('pz-sol-back').disabled = pz.solIndex === 0;
    $('pz-sol-next').disabled = pz.solIndex >= pz.solution.length;
  }
  $('pz-sol-next').addEventListener('click', function () {
    if (!pz.solution || pz.solIndex >= pz.solution.length) return;
    var mv = pz.solution[pz.solIndex];
    if (pz.def && !pz.animating) {
      var target = pz.solIndex + 1;
      animatePzMove(mv, function () { setPzSolIndex(target); });
      pz.solIndex = target;
      // update labels immediately
      var next = pz.solution[pz.solIndex];
      $('pz-move-letter').textContent = next ? next.name : '✓';
    } else setPzSolIndex(pz.solIndex + 1);
  });
  $('pz-sol-back').addEventListener('click', function () { setPzSolIndex(pz.solIndex - 1); });
  $('pz-sol-play').addEventListener('click', function () {
    if (pz.playing) {
      clearInterval(pz.playing); pz.playing = null;
      $('pz-sol-play').textContent = '▶ Play';
      return;
    }
    if (pz.solIndex >= pz.solution.length) setPzSolIndex(0);
    $('pz-sol-play').textContent = '⏸ Pause';
    pz.playing = setInterval(function () {
      if (pz.solIndex >= pz.solution.length) {
        clearInterval(pz.playing); pz.playing = null;
        $('pz-sol-play').textContent = '▶ Play';
        return;
      }
      $('pz-sol-next').click();
    }, 1100);
  });
  $('pz-solve').addEventListener('click', function () {
    hidePzSolution();
    if (!pz.def) { solveCube2(); return; }
    var def = pz.def;
    // colour counts
    var counts = {};
    pz.paint.forEach(function (c) { counts[c] = (counts[c] || 0) + 1; });
    var bad = def.faces.filter(function (f) {
      var need = def.stickers.filter(function (s) { return def.faces[s.face].colour === f.colour; }).length;
      return counts[f.colour] !== need;
    });
    if (bad.length) {
      pzMessage('Colour counts are off: ' + bad.map(function (f) {
        var need = def.stickers.filter(function (s) { return def.faces[s.face].colour === f.colour; }).length;
        return f.colour + ' has ' + (counts[f.colour] || 0) + ', needs ' + need;
      }).join('; ') + '. Check your painting against the real puzzle.');
      return;
    }
    // Normalise colours to face indices. Skewb/Ivy: centre/leaf colour
    // defines the face. Pyraminx: fixed scheme (yellow down, green front).
    var colourToFace = {};
    if (def.id === 'pyraminx') {
      def.faces.forEach(function (f, fi) { colourToFace[f.colour] = fi; });
    } else {
      var ok = true;
      def.faces.forEach(function (f, fi) {
        var centre = def.stickers.filter(function (s) {
          return s.face === fi && (s.piece.indexOf('centre') === 0 || s.piece.indexOf('leaf') === 0);
        })[0];
        var c = pz.paint[centre.id];
        if (colourToFace[c] !== undefined) ok = false;
        colourToFace[c] = fi;
      });
      if (!ok) {
        pzMessage('Two centres have the same colour — that cannot happen on a real ' +
          def.name + '. Check the centre/leaf stickers.');
        return;
      }
    }
    var state = pz.paint.map(function (c) { return colourToFace[c]; });
    if (Puzzles.isSolved(def, state)) {
      pzMessage('It is already solved! 🎉', 'success');
      pz.state = state; drawPuzzle();
      return;
    }
    pzMessage('Solving…', 'info');
    setTimeout(function () {
      var sol = Puzzles.solve(def, state);
      if (!sol) {
        pzMessage('No solution exists for this painting — a piece may be twisted/flipped ' +
          'or a colour is painted wrong. Compare every sticker with your real ' + def.name + ' and try again.');
        return;
      }
      pz.state = state; pz.history = [];
      drawPuzzle();
      pzMessage('Solution found: ' + sol.length + ' moves. Follow them one by one.', 'success');
      showPzSolution(sol, state);
    }, 30);
  });

  /* ---------- 2x2 special case ---------- */
  var cube2 = { cube: null, startCube: null };
  var C2_FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
  function initCube2() {
    cube2.cube = new NCube(2);
    pz.history = [];
    pz.view = { yaw: -0.65, pitch: 0.55 };
    pz.paint = [];
    C2_FACES.forEach(function (f) {
      for (var i = 0; i < 4; i++) pz.paint.push(App.centreColour(f));
    });
    pz.paintFace = 0;
    pz.selected = 'white';
    $('pz-paint-hint').textContent = PAINT_HINTS.cube2;
    buildPalette();
    buildCube2Moves();
    renderCube2Paint();
    drawCube2();
  }
  function drawCube2() {
    if (!cube2.cube) return;
    var canvas = $('pz-canvas');
    fitCanvas(canvas);
    CubeRender.drawCube(canvas, cube2.cube, {
      yaw: pz.view.yaw, pitch: pz.view.pitch,
      colorOf: App.letterToColourCss, shape: settings.shape
    });
  }
  function buildCube2Moves() {
    var box = $('pz-moves');
    box.innerHTML = '';
    ['U', 'R', 'F', 'D', 'L', 'B'].forEach(function (f) {
      ['', "'"].forEach(function (suf) {
        var name = f + suf;
        var b = el('button', 'btn btn-soft face-btn', name);
        b.addEventListener('click', function () {
          cube2.cube.move(name);
          pz.history.push(name);
          drawCube2();
        });
        box.appendChild(b);
      });
    });
  }
  function renderCube2Paint() {
    var fi = pz.paintFace, f = C2_FACES[fi];
    $('pz-face-name').textContent = App.FACE_LABEL[f] + ' face (' + (fi + 1) + '/6)';
    var html = '<div class="fbf-grid-inner">';
    for (var i = 0; i < 4; i++) {
      html += '<button class="fbf-sticker" data-i="' + i + '" style="background:' +
        colourCss(pz.paint[fi * 4 + i]) + '" aria-label="Sticker ' + (i + 1) + '"></button>';
    }
    html += '</div>';
    $('pz-face-svg').innerHTML = html;
    Array.prototype.forEach.call($('pz-face-svg').querySelectorAll('.fbf-sticker'), function (b) {
      b.addEventListener('click', function () {
        pz.paint[fi * 4 + Number(b.dataset.i)] = pz.selected;
        renderCube2Paint(); updatePaletteCounts();
      });
    });
    updatePaletteCounts();
  }
  function scrambleCube2(paintIt) {
    cube2.cube = new NCube(2);
    var moves = [], faces = ['U', 'R', 'F', 'D', 'L', 'B'], last = '';
    for (var i = 0; i < 14; i++) {
      var f;
      do { f = faces[Math.floor(Math.random() * 6)]; } while (f === last);
      last = f;
      moves.push(f + ['', "'", '2'][Math.floor(Math.random() * 3)]);
    }
    cube2.cube.move(moves.join(' '));
    pz.history = moves.slice();
    drawCube2();
    if (paintIt) {
      pz.paint = [];
      C2_FACES.forEach(function (fc) {
        cube2.cube.getFace(fc).flat().forEach(function (letter) {
          pz.paint.push(App.centreColour(letter));
        });
      });
      renderCube2Paint();
      pzMessage('Demo scramble painted — tap Solve it.', 'info');
    } else {
      pzMessage('Scrambled: ' + moves.join(' '), 'info');
    }
  }
  function solveCube2() {
    var counts = {};
    pz.paint.forEach(function (c) { counts[c] = (counts[c] || 0) + 1; });
    var bad = Object.keys(App.COLOURS).filter(function (c) { return counts[c] !== 4; });
    if (bad.length) {
      pzMessage('Each colour must appear exactly 4 times. Check: ' +
        bad.map(function (c) { return c + ' has ' + (counts[c] || 0); }).join(', ') + '.');
      return;
    }
    var faces = {};
    C2_FACES.forEach(function (f, fi) {
      faces[f] = pz.paint.slice(fi * 4, fi * 4 + 4).map(function (c) {
        return App.colourToLetter(c);
      });
    });
    var facelets = Cube2.facelets3From2(faces, Validate3.cornerParity);
    pzMessage('Solving…', 'info');
    App.solveFacelets(facelets).then(function (algorithm) {
      var moves = algorithm && algorithm.trim() ? algorithm.trim().split(/\s+/) : [];
      // build start cube from painting
      cube2.startCube = new NCube(2);
      cube2.startCube.stickers.forEach(function (s) {
        var face = s.normal[1] === 1 ? 'U' : s.normal[1] === -1 ? 'D'
          : s.normal[0] === 1 ? 'R' : s.normal[0] === -1 ? 'L'
          : s.normal[2] === 1 ? 'F' : 'B';
        var n = 2, row, col;
        if (face === 'U') { row = s.pos[2]; col = s.pos[0]; }
        else if (face === 'D') { row = n - 1 - s.pos[2]; col = s.pos[0]; }
        else if (face === 'F') { row = n - 1 - s.pos[1]; col = s.pos[0]; }
        else if (face === 'B') { row = n - 1 - s.pos[1]; col = n - 1 - s.pos[0]; }
        else if (face === 'L') { row = n - 1 - s.pos[1]; col = s.pos[2]; }
        else { row = n - 1 - s.pos[1]; col = n - 1 - s.pos[2]; }
        s.color = faces[face][row * 2 + col];
      });
      cube2.cube = cube2.startCube.clone();
      var check = cube2.cube.clone();
      if (moves.length) check.move(moves.join(' '));
      if (!check.isSolved()) {
        pzMessage('No solution for this painting — a corner may be twisted, or a colour is wrong. Check against your real cube.');
        drawCube2();
        return;
      }
      drawCube2();
      if (!moves.length) { pzMessage('Already solved! 🎉', 'success'); return; }
      pzMessage('Solution: ' + moves.length + ' moves. Keep white up, green front.', 'success');
      var descs = moves.map(function (m) {
        var names = { U: 'Up', D: 'Down', F: 'Front', B: 'Back', L: 'Left', R: 'Right' };
        return 'Turn the ' + names[m[0]] + ' face ' +
          (m[1] === "'" ? 'counter-clockwise' : m[1] === '2' ? 'half a turn' : 'clockwise') +
          ' (looking straight at it)';
      });
      showPzSolution(moves, null, descs);
    }).catch(function () {
      pzMessage('Solver could not start — reload and try again.');
    });
  }

  /* ================= timer ================= */
  var timer = { state: 'idle', start: 0, raf: null, holdTimer: null, inspectEnd: 0 };
  function timerKey() { return 'cubesolve-timer-' + $('timer-puzzle').value; }
  function loadTimes() {
    try { return JSON.parse(localStorage.getItem(timerKey()) || '[]'); }
    catch (e) { return []; }
  }
  function saveTimes(list) {
    try { localStorage.setItem(timerKey(), JSON.stringify(list)); } catch (e) {}
  }
  function fmt(t) {
    if (t == null || !isFinite(t)) return '—';
    if (t >= 60) {
      var m = Math.floor(t / 60), s = t - m * 60;
      return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
    }
    return t.toFixed(2);
  }
  function avg(list, n, trim) {
    if (list.length < n) return null;
    var slice = list.slice(-n).map(function (x) { return x.t; });
    if (trim && n >= 5) {
      slice.sort(function (a, b) { return a - b; });
      slice = slice.slice(1, -1);
    }
    return slice.reduce(function (a, b) { return a + b; }, 0) / slice.length;
  }
  function renderTimerStats() {
    var list = loadTimes();
    var times = list.map(function (x) { return x.t; });
    var stats = [
      ['solves', list.length],
      ['best', fmt(times.length ? Math.min.apply(null, times) : null)],
      ['worst', fmt(times.length ? Math.max.apply(null, times) : null)],
      ['average', fmt(avg(list, list.length, false))],
      ['Mo3', fmt(avg(list, 3, false))],
      ['Ao5', fmt(avg(list, 5, true))],
      ['Ao12', fmt(avg(list, 12, true))],
      ['Ao50', fmt(avg(list, 50, true))],
      ['Ao100', fmt(avg(list, 100, true))]
    ];
    $('timer-stats').innerHTML = stats.map(function (s) {
      return '<div><span>' + s[1] + '</span><label>' + s[0] + '</label></div>';
    }).join('');
    var hist = $('timer-history');
    hist.innerHTML = '';
    if (!list.length) {
      hist.appendChild(el('p', 'hint', 'No times yet for this puzzle. Scramble, hold, release, solve, tap!'));
      return;
    }
    var best = Math.min.apply(null, times);
    list.slice().reverse().slice(0, 50).forEach(function (entry, ri) {
      var idx = list.length - 1 - ri;
      var row = el('div', 'timer-row' + (entry.t === best ? ' best' : ''));
      row.appendChild(el('span', 'timer-row-time', fmt(entry.t) + (entry.t === best ? ' ★' : '')));
      row.appendChild(el('span', 'hint', new Date(entry.date).toLocaleDateString() +
        (entry.scramble ? ' · ' + entry.scramble : '')));
      var del = el('button', 'btn btn-soft btn-small', 'Delete');
      del.addEventListener('click', function () {
        var l = loadTimes(); l.splice(idx, 1); saveTimes(l); renderTimerStats();
      });
      row.appendChild(del);
      hist.appendChild(row);
    });
  }
  function newScramble() {
    var p = $('timer-puzzle').value;
    var text;
    if (['pyraminx', 'skewb', 'ivy', 'dino', 'kilominx', 'tower'].indexOf(p) >= 0) {
      text = Puzzles.scramble(Puzzles.get(p), p === 'kilominx' ? 30 : 15)
        .map(function (m) { return m.name; }).join(' ');
    } else {
      text = NCube.scrambleAlg(Number(p[0]));
    }
    $('timer-scramble').textContent = text;
    return text;
  }
  function timerTick() {
    var d = $('timer-display');
    if (timer.state === 'inspection') {
      var left = Math.max(0, (timer.inspectEnd - performance.now()) / 1000);
      d.textContent = Math.ceil(left);
      if (left <= 0) { startRun(); return; }
    } else if (timer.state === 'running') {
      d.textContent = fmt((performance.now() - timer.start) / 1000);
    }
    timer.raf = requestAnimationFrame(timerTick);
  }
  function startRun() {
    timer.state = 'running';
    timer.start = performance.now();
    $('timer-display').classList.remove('ready', 'holding');
    cancelAnimationFrame(timer.raf);
    timerTick();
  }
  function stopRun() {
    var t = (performance.now() - timer.start) / 1000;
    timer.state = 'idle';
    cancelAnimationFrame(timer.raf);
    $('timer-display').textContent = fmt(t);
    var list = loadTimes();
    var prevBest = list.length ? Math.min.apply(null, list.map(function (x) { return x.t; })) : Infinity;
    list.push({ t: Math.round(t * 100) / 100, date: Date.now(), scramble: $('timer-scramble').textContent });
    saveTimes(list);
    $('timer-note').textContent = t < prevBest ? '🎉 New record!' : '';
    renderTimerStats();
    newScramble();
  }
  function timerPress() {
    var d = $('timer-display');
    if (timer.state === 'running') { stopRun(); return; }
    if (timer.state !== 'idle') return;
    timer.state = 'holding';
    d.classList.add('holding');
    timer.holdTimer = setTimeout(function () {
      if (timer.state === 'holding') d.classList.add('ready');
    }, 300);
  }
  function timerRelease() {
    var d = $('timer-display');
    if (timer.state !== 'holding') return;
    clearTimeout(timer.holdTimer);
    var wasReady = d.classList.contains('ready');
    d.classList.remove('holding', 'ready');
    if (!wasReady) { timer.state = 'idle'; return; }
    if ($('timer-inspection').checked) {
      timer.state = 'inspection';
      timer.inspectEnd = performance.now() + 15000;
      d.textContent = '15';
      cancelAnimationFrame(timer.raf);
      timerTick();
      // tap during inspection starts the run
      setTimeout(function () { /* handled by press */ }, 0);
    } else startRun();
  }
  (function () {
    var d = $('timer-display');
    d.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      if (timer.state === 'inspection') { startRun(); return; }
      timerPress();
    });
    d.addEventListener('pointerup', timerRelease);
    d.addEventListener('pointercancel', timerRelease);
    document.addEventListener('keydown', function (ev) {
      if ($('panel-timer').hidden || ev.code !== 'Space' || ev.repeat) return;
      if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
      ev.preventDefault();
      if (timer.state === 'inspection') { startRun(); return; }
      timerPress();
    });
    document.addEventListener('keyup', function (ev) {
      if ($('panel-timer').hidden || ev.code !== 'Space') return;
      ev.preventDefault();
      timerRelease();
    });
    $('timer-puzzle').addEventListener('change', function () {
      renderTimerStats(); newScramble();
      $('timer-display').textContent = '0.00';
    });
    $('timer-new-scramble').addEventListener('click', newScramble);
    $('timer-clear').addEventListener('click', function () {
      saveTimes([]); renderTimerStats();
      $('timer-note').textContent = 'History deleted for this puzzle.';
    });
    $('timer-copy').addEventListener('click', function () {
      var list = loadTimes();
      var text = $('timer-puzzle').value + ' times:\n' + list.map(function (x, i) {
        return (i + 1) + '. ' + fmt(x.t) + (x.scramble ? '  (' + x.scramble + ')' : '');
      }).join('\n');
      if (navigator.clipboard) navigator.clipboard.writeText(text);
      $('timer-note').textContent = 'History copied.';
    });
  })();

  /* ================= patterns ================= */
  var ALG_PATTERNS = [
    ['Checkerboard', "M2 E2 S2"],
    ['Six spots', "U D' R L' F B' U D'"],
    ['Cube in a cube', "F L F U' R U F2 L2 U' L' B D' B' L2 U"],
    ['Cube in cube in cube', "U' L' U' F' R2 B' R F U B2 U B' L U' F U R F'"],
    ['Superflip', "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2"],
    ['Anaconda', "L U B' U' R L' B R' F B' D R D' F'"],
    ['Python', "F2 R' B' U R' L F' L F' B D' R B L2"],
    ['Stripes', "F U F R L2 B D' R D2 L D' B R2 L F U F"],
    ['Cross', "R2 L' D F2 R' D' R' L U' D R D B2 R' U D2"],
    ['Flower', "M E M' E'"],
    ['Gift box', "U B2 R2 B2 L2 F2 R2 D' F2 L2 D"],
    ['Tetris', "L R F B U' D' L' R'"]
  ];
  // Flag looks: rows of colours for the Front face (others solved-ish frame)
  var FLAGS = [
    ['Bangladesh', ['green', 'green', 'green', 'green', 'red', 'green', 'green', 'green', 'green']],
    ['Japan', ['white', 'white', 'white', 'white', 'red', 'white', 'white', 'white', 'white']],
    ['Argentina', ['blue', 'blue', 'blue', 'white', 'yellow', 'white', 'blue', 'blue', 'blue']],
    ['Austria', ['red', 'red', 'red', 'white', 'white', 'white', 'red', 'red', 'red']],
    ['Ukraine', ['blue', 'blue', 'blue', 'blue', 'blue', 'blue', 'yellow', 'yellow', 'yellow']],
    ['France', ['blue', 'white', 'red', 'blue', 'white', 'red', 'blue', 'white', 'red']],
    ['Italy', ['green', 'white', 'red', 'green', 'white', 'red', 'green', 'white', 'red']],
    ['Canada', ['red', 'white', 'red', 'red', 'red', 'red', 'red', 'white', 'red']],
    ['Brazil', ['green', 'yellow', 'green', 'yellow', 'blue', 'yellow', 'green', 'yellow', 'green']],
    ['Bulgaria', ['white', 'white', 'white', 'green', 'green', 'green', 'red', 'red', 'red']],
    ['China', ['red', 'yellow', 'red', 'yellow', 'red', 'red', 'red', 'red', 'red']],
    ['Germany', ['grey', 'grey', 'grey', 'red', 'red', 'red', 'yellow', 'yellow', 'yellow']]
  ];
  function patternMessage(text, kind) {
    var m = $('pattern-message');
    m.textContent = text || '';
    m.className = 'message' + (text ? ' show' + (kind ? ' ' + kind : '') : '');
  }
  function applyToVirtual(cube) {
    App.setPlaySize(3);
    var play = App.getPlay();
    play.cube = cube;
    play.history = [];
    play.moves = 0;
    play.scrambled = false;
    play.finalTime = null;
    App.showTab('play');
    App.updatePlayStats();
    App.drawPlay();
  }
  function miniNet(canvas, cube) {
    canvas.width = 200; canvas.height = 150;
    CubeRender.drawNet(canvas, cube, { colorOf: App.letterToColourCss, shape: settings.shape });
  }
  function buildPatterns() {
    var gallery = $('pattern-gallery');
    gallery.innerHTML = '';
    ALG_PATTERNS.forEach(function (pat) {
      var card = el('button', 'pattern-card');
      var canvas = el('canvas');
      var cube = new NCube(3); cube.move(pat[1]);
      card.appendChild(canvas);
      card.appendChild(el('span', null, pat[0]));
      card.addEventListener('click', function () {
        var c = new NCube(3); c.move(pat[1]);
        applyToVirtual(c);
        App.showPlayMessage('Pattern: ' + pat[0] + ' — moves from solved: ' + pat[1] +
          ' (Reset returns to solved.)', 'info');
      });
      gallery.appendChild(card);
      miniNet(canvas, cube);
    });
    var flags = $('flag-gallery');
    flags.innerHTML = '';
    FLAGS.forEach(function (flag) {
      var card = el('button', 'pattern-card');
      var canvas = el('canvas'); canvas.width = 150; canvas.height = 150;
      var ctx = canvas.getContext('2d');
      flag[1].forEach(function (colour, i) {
        ctx.fillStyle = colourCss(colour);
        var x = (i % 3) * 50, y = Math.floor(i / 3) * 50;
        ctx.beginPath();
        ctx.roundRect(x + 3, y + 3, 44, 44, 8);
        ctx.fill();
      });
      card.appendChild(canvas);
      card.appendChild(el('span', null, flag[0]));
      card.addEventListener('click', function () {
        var cube = new NCube(3);
        cube.stickers.forEach(function (s) {
          var face = s.normal[2] === 1 ? 'F' : null;
          if (!face) return;
          var row = 2 - s.pos[1], col = s.pos[0];
          var colour = flag[1][row * 3 + col];
          s.color = App.colourToLetter(colour === 'grey' ? 'white' : colour) || 'F';
          if (colour === 'grey') s.color = 'B';
        });
        applyToVirtual(cube);
        App.showPlayMessage(flag[0] + ' flag look on the front face. This is a painted design to copy — Reset returns to solved.', 'info');
      });
      flags.appendChild(card);
    });
  }
  /* create your own pattern */
  var ownPaint = {}, ownSelected = 'white';
  App.FACE_ORDER.forEach(function (f) { ownPaint[f] = new Array(9).fill(App.centreColour(f)); });
  function buildOwnPattern() {
    var pal = $('own-palette');
    pal.innerHTML = '';
    Object.keys(App.COLOURS).forEach(function (colour) {
      var b = el('button', 'swatch');
      b.style.background = colourCss(colour);
      b.setAttribute('aria-label', 'Paint ' + colour);
      if (ownSelected === colour) b.setAttribute('aria-checked', 'true');
      b.addEventListener('click', function () { ownSelected = colour; buildOwnPattern(); });
      pal.appendChild(b);
    });
    var net = $('own-net');
    net.innerHTML = '';
    var layout = [null, 'U', null, null, 'L', 'F', 'R', 'B', null, 'D', null, null];
    layout.forEach(function (face) {
      if (!face) { net.appendChild(el('div', 'net-spacer')); return; }
      var faceEl = el('div', 'net-face');
      faceEl.appendChild(el('span', 'net-face-label', face));
      ownPaint[face].forEach(function (colour, i) {
        var s = el('button', 'sticker');
        s.style.background = colourCss(colour);
        s.setAttribute('aria-label', face + ' sticker ' + (i + 1));
        s.addEventListener('click', function () {
          ownPaint[face][i] = ownSelected;
          buildOwnPattern();
        });
        faceEl.appendChild(s);
      });
      net.appendChild(faceEl);
    });
    renderOwnList();
  }
  function loadOwnPatterns() {
    try { return JSON.parse(localStorage.getItem('cubesolve-own-patterns') || '[]'); }
    catch (e) { return []; }
  }
  function renderOwnList() {
    var box = $('own-list');
    box.innerHTML = '';
    loadOwnPatterns().forEach(function (pat, idx) {
      var wrap = el('span', 'row wrap');
      var apply = el('button', 'btn btn-soft', '▶ ' + pat.name);
      apply.addEventListener('click', function () {
        var cube = new NCube(3);
        cube.stickers.forEach(function (s) {
          var face = s.normal[1] === 1 ? 'U' : s.normal[1] === -1 ? 'D'
            : s.normal[0] === 1 ? 'R' : s.normal[0] === -1 ? 'L'
            : s.normal[2] === 1 ? 'F' : 'B';
          var row, col, n = 3;
          if (face === 'U') { row = s.pos[2]; col = s.pos[0]; }
          else if (face === 'D') { row = n - 1 - s.pos[2]; col = s.pos[0]; }
          else if (face === 'F') { row = n - 1 - s.pos[1]; col = s.pos[0]; }
          else if (face === 'B') { row = n - 1 - s.pos[1]; col = n - 1 - s.pos[0]; }
          else if (face === 'L') { row = n - 1 - s.pos[1]; col = s.pos[2]; }
          else { row = n - 1 - s.pos[1]; col = n - 1 - s.pos[2]; }
          s.color = App.colourToLetter(pat.paint[face][row * 3 + col]) || face;
        });
        applyToVirtual(cube);
        App.showPlayMessage('Your pattern "' + pat.name + '" is on the virtual cube.', 'success');
      });
      var del = el('button', 'btn btn-soft btn-small', '✕');
      del.setAttribute('aria-label', 'Delete ' + pat.name);
      del.addEventListener('click', function () {
        var list = loadOwnPatterns(); list.splice(idx, 1);
        try { localStorage.setItem('cubesolve-own-patterns', JSON.stringify(list)); } catch (e) {}
        renderOwnList();
      });
      wrap.appendChild(apply); wrap.appendChild(del);
      box.appendChild(wrap);
    });
  }
  $('own-save').addEventListener('click', function () {
    var name = $('own-name').value.trim() || 'My pattern';
    var list = loadOwnPatterns();
    list.push({ name: name, paint: JSON.parse(JSON.stringify(ownPaint)) });
    try { localStorage.setItem('cubesolve-own-patterns', JSON.stringify(list)); } catch (e) {}
    $('own-name').value = '';
    renderOwnList();
    patternMessage('Saved "' + name + '" on this device.', 'success');
  });
  $('own-clear').addEventListener('click', function () {
    App.FACE_ORDER.forEach(function (f) { ownPaint[f] = new Array(9).fill(App.centreColour(f)); });
    buildOwnPattern();
  });

  /* ================= customize ================= */
  function pickerRow(boxId, options, current, onPick) {
    var box = $(boxId);
    box.innerHTML = '';
    options.forEach(function (opt) {
      var b = el('button', 'btn btn-soft', opt.label);
      b.setAttribute('aria-checked', String(opt.value === current));
      if (opt.value === current) b.classList.add('selected');
      b.addEventListener('click', function () { onPick(opt.value); });
      box.appendChild(b);
    });
  }
  function drawCustomizePreview() {
    var canvas = $('customize-preview');
    if (!canvas || $('panel-more').hidden) return;
    fitCanvas(canvas);
    var cube = new NCube(3);
    cube.move("R U R' U' F2");
    CubeRender.drawCube(canvas, cube, {
      yaw: -0.65, pitch: 0.55, colorOf: App.letterToColourCss, shape: settings.shape
    });
  }
  function buildCustomize() {
    pickerRow('shape-picker', [
      { value: 'rounded', label: '▢ Rounded' }, { value: 'square', label: '■ Square' },
      { value: 'circle', label: '● Circle' }, { value: 'hollow', label: '○ Hollow' }
    ], settings.shape, function (v) {
      settings.shape = v; saveSettings(); applySettings(); buildCustomize(); buildPicker();
    });
    pickerRow('theme-picker', Object.keys(THEMES).map(function (k) {
      return { value: k, label: THEMES[k].label };
    }), settings.theme, function (v) {
      settings.theme = v; saveSettings(); applySettings(); buildCustomize(); buildPicker();
    });
    pickerRow('bg-picker', [
      { value: 'midnight', label: 'Midnight' }, { value: 'forest', label: 'Forest' },
      { value: 'sunset', label: 'Sunset' }, { value: 'plain', label: 'Plain dark' }
    ], settings.bg, function (v) {
      settings.bg = v; saveSettings(); applySettings(); buildCustomize();
    });
    drawCustomizePreview();
  }
  document.querySelectorAll('[data-goto]').forEach(function (b) {
    b.addEventListener('click', function () { App.showTab(b.dataset.goto); });
  });

  /* ================= lessons stepper ================= */
  var LESSONS = [
    { id: 'cube3', name: '3×3 beginner method', steps: [
      { title: '1 · White cross', alg: '', text: 'White centre on top. Bring the four white edges around it so each edge\'s other colour matches its side centre. Hunt one edge at a time — there is no single algorithm, just think where each piece belongs.' },
      { title: '2 · White corners', alg: "R' D' R D", text: 'Find a white corner in the bottom layer, turn the bottom so it sits under its home slot, then repeat R\' D\' R D until it pops in. All four corners done = white face complete.' },
      { title: '3 · Middle layer', alg: "U R U' R' U' F' U F", text: 'Flip the cube (white down). Find a top edge with no yellow, line its front colour with the matching centre. Belongs right: U R U\' R\' U\' F\' U F. Belongs left: U\' L\' U L U F U\' F\'.' },
      { title: '4 · Yellow cross', alg: "F R U R' U' F'", text: 'Top shows a dot, L, line or cross. Hold an L with arms back-left, or a line left–right, and do F R U R\' U\' F\'. Repeat until the yellow cross appears.' },
      { title: '5 · Yellow face (Sune)', alg: "R U R' U R U2 R'", text: 'Exactly one yellow corner on top: hold it front-left and do the Sune R U R\' U R U2 R\'. None or two: do Sune once and look again. Repeat until the top is all yellow.' },
      { title: '6 · Last corners', alg: "U R U' L' U R' U' L", text: 'Turn the top until two corners are already in their correct places. Hold those two at the back and do U R U\' L\' U R\' U\' L. No matching pair? Do it once from anywhere.' },
      { title: '7 · Last edges', alg: "R U' R U R U R U' R' U' R2", text: 'One side fully solved: hold it at the back and do R U\' R U R U R U\' R\' U\' R2 (or its mirror if edges cycle the other way). Done — you solved a cube!' }
    ] },
    { id: 'pyraminx', name: 'Pyraminx basics', steps: [
      { title: '1 · Tips first', alg: '', text: 'Twist each small tip so its colours match the faces around it. Free progress — tips never affect anything else.' },
      { title: '2 · One face', alg: '', text: 'Pick a colour (say green). Bring its three edge pieces around the green centre, matching the side colours as you go. Vertex turns move three edges at a time.' },
      { title: '3 · Last edges', alg: "R' L R L'", text: 'With one face done, the last three edges cycle with R\' L R L\' style moves. If two edges are flipped, use the solver here and watch which moves fix it.' }
    ] },
    { id: 'skewb', name: 'Skewb basics', steps: [
      { title: '1 · First face', alg: '', text: 'Build one face: centre plus its four corners, with corner side-colours matching their centres. Corner turns move three centres at once — think in corners, not faces.' },
      { title: '2 · Opposite face', alg: '', text: 'Keep the first face down and build the opposite face the same way. The four side centres will be left to cycle.' },
      { title: '3 · Cycle centres', alg: "R' L R L'", text: 'A four-move commutator (turn, turn, undo, undo with two corners) cycles three centres and puts corners back. Repeat to finish.' }
    ] },
    { id: 'ivy', name: 'Ivy basics', steps: [
      { title: '1 · Twist corners', alg: '', text: 'Corners never travel, they only twist. Turn each of the four corners until the two corner stickers on every face match each other.' },
      { title: '2 · Cycle leaves', alg: "R L R' L'", text: 'R L R\' L\' cycles three leaf centres and returns every corner. Look for a pair of corners whose cycle puts a leaf home, then repeat.' },
      { title: '3 · Finish', alg: '', text: 'At most a few cycles finish it. The Ivy has only 29,160 positions — the solver here always finds a short way.' }
    ] }
  ];
  var lesson = { index: 0, step: 0 };
  function buildLessons() {
    var sel = $('lesson-select');
    sel.innerHTML = '';
    LESSONS.forEach(function (l, i) {
      var o = el('option', null, l.name);
      o.value = i;
      sel.appendChild(o);
    });
    sel.addEventListener('change', function () {
      lesson.index = Number(sel.value); lesson.step = 0; renderLesson();
    });
    $('lesson-prev').addEventListener('click', function () {
      lesson.step = Math.max(0, lesson.step - 1); renderLesson();
    });
    $('lesson-next').addEventListener('click', function () {
      lesson.step = Math.min(LESSONS[lesson.index].steps.length - 1, lesson.step + 1);
      renderLesson();
    });
    renderLesson();
  }
  function renderLesson() {
    var l = LESSONS[lesson.index], step = l.steps[lesson.step];
    $('lesson-progress').textContent = 'Step ' + (lesson.step + 1) + ' / ' + l.steps.length;
    $('lesson-title').textContent = step.title;
    $('lesson-text').textContent = step.text;
    var alg = $('lesson-alg');
    alg.hidden = !step.alg;
    alg.textContent = step.alg ? 'Algorithm: ' + step.alg : '';
    $('lesson-bar').style.width = ((lesson.step + 1) / l.steps.length * 100) + '%';
    $('lesson-prev').disabled = lesson.step === 0;
    $('lesson-next').disabled = lesson.step === l.steps.length - 1;
    var canvas = $('lesson-canvas');
    fitCanvas(canvas);
    if (l.id === 'cube3') {
      var cube = new NCube(3);
      // show a state one algorithm away from solved-ish for context
      var demo = ["R U R' U'", "F R U R' U' F'", "R U R' U R U2 R'"][lesson.step % 3];
      cube.move(demo);
      CubeRender.drawCube(canvas, cube, {
        yaw: -0.65, pitch: 0.55, colorOf: App.letterToColourCss, shape: settings.shape
      });
    } else {
      var def = Puzzles.get(l.id);
      var st = Puzzles.applyMoves(def, def.solved, Puzzles.scramble(def, 6 + lesson.step * 3));
      drawPuzzleCanvas(canvas, def, stateColours(def, st), {});
    }
  }

  /* ================= 3x3 face-by-face painting ================= */
  var fbf = { face: 0 };
  var FBF_ORDER = ['F', 'R', 'B', 'L', 'U', 'D'];
  var FBF_HINTS = {
    F: 'Front (green centre). White on top, green facing you.',
    R: 'Right (red centre). Turn the whole cube left, white stays on top.',
    B: 'Back (blue centre). Turn left again, white still on top.',
    L: 'Left (orange centre). Turn left once more.',
    U: 'Up (white centre). Green in front, tip the cube toward you — green edge at the bottom row.',
    D: 'Down (yellow centre). Tip the other way — green edge at the top row.'
  };
  function renderFbf() {
    var face = FBF_ORDER[fbf.face];
    $('fbf-name').textContent = App.FACE_LABEL[face] + ' face (' + (fbf.face + 1) + '/6)';
    $('fbf-hint').textContent = FBF_HINTS[face];
    var grid = $('fbf-grid');
    grid.innerHTML = '';
    App.paint[face].forEach(function (colour, i) {
      var b = el('button', 'fbf-sticker');
      b.style.background = colour ? colourCss(colour) : 'rgba(255,255,255,.08)';
      b.setAttribute('aria-label', face + ' sticker ' + (i + 1));
      if (i === 4) b.classList.add('centre');
      b.addEventListener('click', function () {
        if (i === 4) return;
        App.paint[face][i] = App.getSelectedColour();
        App.renderPaint();
        renderFbf();
      });
      grid.appendChild(b);
    });
  }
  $('paint-mode-net').addEventListener('click', function () {
    $('paint-net').hidden = false;
    $('face-by-face').hidden = true;
    $('paint-mode-net').setAttribute('aria-pressed', 'true');
    $('paint-mode-face').setAttribute('aria-pressed', 'false');
  });
  $('paint-mode-face').addEventListener('click', function () {
    $('paint-net').hidden = true;
    $('face-by-face').hidden = false;
    $('paint-mode-net').setAttribute('aria-pressed', 'false');
    $('paint-mode-face').setAttribute('aria-pressed', 'true');
    renderFbf();
  });
  $('fbf-prev').addEventListener('click', function () {
    fbf.face = (fbf.face + 5) % 6; renderFbf();
  });
  $('fbf-next').addEventListener('click', function () {
    fbf.face = (fbf.face + 1) % 6; renderFbf();
  });

  /* ================= init ================= */
  window.CubeSolveUpgrade = {
    onTab: function (name) {
      if (name === 'home') buildPicker();
      if (name === 'timer') { renderTimerStats(); if (!$('timer-scramble').textContent) newScramble(); }
      if (name === 'patterns') { buildPatterns(); buildOwnPattern(); }
      if (name === 'more') buildCustomize();
      if (name === 'learn') renderLesson();
      if (name === 'puzzle') drawPuzzle();
    },
    openPuzzle: openPuzzle, settings: settings
  };
  try {
    if (!localStorage.getItem('cubesolve-hint-seen')) $('first-hint').hidden = false;
  } catch (e) { $('first-hint').hidden = false; }
  $('hint-dismiss').addEventListener('click', function () {
    $('first-hint').hidden = true;
    try { localStorage.setItem('cubesolve-hint-seen', '1'); } catch (e) {}
  });
  buildPicker();
  buildLessons();
  // Deep links: ?tab=timer  ?puzzle=pyraminx
  var params = new URLSearchParams(location.search);
  if (params.get('puzzle')) {
    var item = PICKER.filter(function (x) { return x.id === params.get('puzzle'); })[0];
    if (item) openPuzzle(item);
  } else if (params.get('tab')) App.showTab(params.get('tab'));
  buildCustomize();
  applySettings();
  // Self-test hook for headless QA: ?selftest=1 runs solver checks in-page.
  if (/[?&]selftest=1/.test(location.search)) {
    var results = [];
    ['pyraminx', 'skewb', 'ivy'].forEach(function (id) {
      var def = Puzzles.get(id), ok = 0;
      for (var i = 0; i < 10; i++) {
        var st = Puzzles.applyMoves(def, def.solved, Puzzles.scramble(def, 20));
        var sol = Puzzles.solve(def, st);
        if (sol && Puzzles.isSolved(def, Puzzles.applyMoves(def, st, sol))) ok++;
      }
      results.push(id + ':' + ok + '/10');
    });
    var div = el('div', null, 'SELFTEST ' + results.join(' '));
    div.id = 'selftest-result';
    document.body.appendChild(div);
  }
})();
