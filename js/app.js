/* CubeSolve app logic - original code. */
(function () {
  'use strict';

  var COLOURS = {
    white:  { name: 'White',  css: '#f8fafc' },
    yellow: { name: 'Yellow', css: '#ffd60a' },
    red:    { name: 'Red',    css: '#ef233c' },
    orange: { name: 'Orange', css: '#fb8500' },
    green:  { name: 'Green',  css: '#00b04f' },
    blue:   { name: 'Blue',   css: '#2f6bff' }
  };
  var FACE_ORDER = ['U', 'R', 'F', 'D', 'L', 'B'];
  var FACE_LABEL = { U: 'Up', R: 'Right', F: 'Front', D: 'Down', L: 'Left', B: 'Back' };
  var NET_LAYOUT = [null, 'U', null, null, 'L', 'F', 'R', 'B', null, 'D', null, null];

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ================= tabs ================= */
  var tabs = document.querySelectorAll('.tabs button');
  tabs.forEach(function (btn) {
    btn.addEventListener('click', function () { showTab(btn.dataset.tab); });
  });
  function showTab(name) {
    tabs.forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === name)); });
    document.querySelectorAll('main .panel').forEach(function (panel) {
      panel.hidden = panel.id !== 'panel-' + name;
    });
    if (name === 'play') drawPlay();
    if (name === 'solve') { drawPreview(); drawSolution(); }
    if (window.CubeSolveUpgrade && window.CubeSolveUpgrade.onTab) window.CubeSolveUpgrade.onTab(name);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function stickerShape() {
    return (window.CubeSolveSettings && window.CubeSolveSettings.shape) || 'rounded';
  }

  /* ================= solver worker ================= */
  var solverReady = false, solverWaiters = [], worker = null, workerFailed = false;
  function setSolverStatus(text, ready) {
    var pill = $('solver-status');
    pill.textContent = text;
    pill.classList.toggle('ready', !!ready);
  }
  function initSolver() {
    try {
      worker = new Worker('solver-worker.js');
    } catch (e) { workerFailed = true; }
    if (worker) {
      worker.addEventListener('message', function (ev) {
        var d = ev.data || {};
        if (d.cmd === 'ready') {
          solverReady = true;
          setSolverStatus('Solver ready', true);
          solverWaiters.splice(0).forEach(function (fn) { fn(); });
        } else if (d.cmd === 'solution' && pendingSolve) {
          var p = pendingSolve; pendingSolve = null;
          if (d.error) p.reject(new Error(d.error)); else p.resolve(d.algorithm);
        }
      });
      worker.addEventListener('error', function () {
        workerFailed = true; worker = null;
        setSolverStatus('Solver: fallback mode', false);
        solverWaiters.splice(0).forEach(function (fn) { fn(); });
      });
      worker.postMessage({ cmd: 'init' });
    } else {
      setSolverStatus('Solver: fallback mode', false);
    }
  }
  var pendingSolve = null;
  function solveFacelets(facelets) {
    return new Promise(function (resolve, reject) {
      function go() {
        if (worker && !workerFailed) {
          pendingSolve = { resolve: resolve, reject: reject };
          worker.postMessage({ cmd: 'solve', facelets: facelets });
        } else {
          solveOnMainThread(facelets).then(resolve, reject);
        }
      }
      if (solverReady || workerFailed || !worker) go();
      else solverWaiters.push(go);
    });
  }
  var mainThreadSolver = null;
  function solveOnMainThread(facelets) {
    // Fallback if Web Workers are unavailable (e.g. opened as a file).
    if (!mainThreadSolver) {
      mainThreadSolver = new Promise(function (resolve, reject) {
        var s1 = document.createElement('script'); s1.src = 'vendor/cube.js';
        s1.onload = function () {
          var s2 = document.createElement('script'); s2.src = 'vendor/solve.js';
          s2.onload = function () {
            setTimeout(function () { window.Cube.initSolver(); resolve(window.Cube); }, 30);
          };
          s2.onerror = reject; document.head.appendChild(s2);
        };
        s1.onerror = reject; document.head.appendChild(s1);
      });
    }
    return mainThreadSolver.then(function (Cube) {
      return Cube.fromString(facelets).solve();
    });
  }

  /* ================= paint state ================= */
  var scheme = 'red-right';
  function centreColour(face) {
    var map = { U: 'white', D: 'yellow', F: 'green', B: 'blue' };
    if (face === 'R') return scheme === 'red-right' ? 'red' : 'orange';
    if (face === 'L') return scheme === 'red-right' ? 'orange' : 'red';
    return map[face];
  }
  function colourToLetter(colour) {
    for (var i = 0; i < FACE_ORDER.length; i++)
      if (centreColour(FACE_ORDER[i]) === colour) return FACE_ORDER[i];
    return null;
  }
  function letterToColourCss(letter) { return COLOURS[centreColour(letter)].css; }

  var paint = {}; // face -> [9] colour id or null
  FACE_ORDER.forEach(function (f) { paint[f] = new Array(9).fill(null); });
  var selectedColour = 'white';
  var errorPositions = {}; // facelet index -> true, ringed in the net

  function resetPaint(mode) {
    FACE_ORDER.forEach(function (f) {
      paint[f] = new Array(9).fill(mode === 'solved' ? centreColour(f) : null);
      paint[f][4] = centreColour(f);
    });
    if (mode === 'demo') {
      var cube = new NCube(3).move(NCube.scrambleAlg(3));
      FACE_ORDER.forEach(function (f) {
        paint[f] = cube.getFace(f).flat().map(function (letter) { return centreColour(letter); });
      });
    }
    renderPaint();
    hideSolution();
    if (mode === 'demo')
      showPaintMessage('A demo scramble is loaded — tap “Solve my cube” to see it work, or Clear and paint your own cube.', 'info');
    else if (mode === 'clear')
      showPaintMessage('Paint every sticker. Centres are fixed: white up, green front.', 'info');
    else hidePaintMessage();
  }

  /* palette */
  var paletteEl = $('palette');
  var swatches = {};
  Object.keys(COLOURS).forEach(function (id) {
    var b = el('button', 'swatch');
    b.style.background = COLOURS[id].css;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', COLOURS[id].name);
    b.innerHTML = '<span class="count">0/9</span>' + COLOURS[id].name;
    b.addEventListener('click', function () { selectColour(id); });
    paletteEl.appendChild(b);
    swatches[id] = b;
  });
  var eraser = el('button', 'swatch eraser', 'Erase');
  eraser.setAttribute('role', 'radio');
  eraser.setAttribute('aria-label', 'Eraser');
  eraser.addEventListener('click', function () { selectColour(null); });
  paletteEl.appendChild(eraser);
  swatches.__eraser = eraser;

  function selectColour(id) {
    selectedColour = id;
    Object.keys(swatches).forEach(function (k) {
      var match = (k === '__eraser' && id === null) || k === id;
      swatches[k].setAttribute('aria-checked', String(match));
    });
  }

  /* paint net */
  var netEl = $('paint-net');
  var stickerEls = {};
  NET_LAYOUT.forEach(function (face) {
    if (!face) { netEl.appendChild(el('div', 'face-spacer')); return; }
    var block = el('div', 'face-block');
    block.appendChild(el('span', 'face-label', FACE_LABEL[face]));
    var grid = el('div', 'face-grid');
    stickerEls[face] = [];
    for (var i = 0; i < 9; i++) {
      (function (face, idx) {
        var s = el('button', 'sticker' + (idx === 4 ? ' centre' : ''));
        s.setAttribute('aria-label', FACE_LABEL[face] + ' sticker ' + (idx + 1) + (idx === 4 ? ' (centre, fixed)' : ''));
        s.dataset.face = face; s.dataset.idx = String(idx);
        s.addEventListener('pointerenter', function (ev) {
          if (ev.buttons === 1 && idx !== 4 && paint[face][idx] !== selectedColour) {
            paint[face][idx] = selectedColour;
            errorPositions = {};
            renderPaint(); hideSolution();
          }
        });
        s.addEventListener('click', function () {
          if (idx === 4) {
            showPaintMessage('Centres never move relative to each other, so they stay fixed. If your cube has orange on the right instead of red, change the colour scheme below.', 'info');
            return;
          }
          paint[face][idx] = selectedColour;
          errorPositions = {};
          renderPaint();
          hideSolution();
        });
        grid.appendChild(s);
        stickerEls[face].push(s);
      })(face, i);
    }
    block.appendChild(grid);
    netEl.appendChild(block);
  });

  function renderPaint() {
    var counts = {};
    FACE_ORDER.forEach(function (f) {
      paint[f].forEach(function (c, i) {
        var s = stickerEls[f][i];
        s.style.background = c ? COLOURS[c].css : '#39445c';
        s.classList.toggle('error-ring',
          !!errorPositions[FACE_ORDER.indexOf(f) * 9 + i]);
        if (c) counts[c] = (counts[c] || 0) + 1;
      });
    });
    Object.keys(COLOURS).forEach(function (id) {
      var badge = swatches[id].querySelector('.count');
      var n = counts[id] || 0;
      badge.textContent = n + '/9';
      badge.className = 'count' + (n === 9 ? ' full' : n > 9 ? ' over' : '');
    });
    drawPreview();
  }

  function showPaintMessage(text, kind) {
    var m = $('paint-message');
    m.textContent = text;
    m.className = 'message show' + (kind ? ' ' + kind : '');
  }
  function hidePaintMessage() { $('paint-message').className = 'message'; }

  $('btn-solved-fill').addEventListener('click', function () { resetPaint('solved'); });
  $('btn-clear').addEventListener('click', function () { resetPaint('clear'); });
  $('btn-demo').addEventListener('click', function () { resetPaint('demo'); });
  $('scheme-select').addEventListener('change', function (ev) {
    scheme = ev.target.value;
    FACE_ORDER.forEach(function (f) { paint[f][4] = centreColour(f); });
    renderPaint(); hideSolution();
  });

  function paintedFacelets() {
    var out = '', missing = 0;
    FACE_ORDER.forEach(function (f) {
      paint[f].forEach(function (c) {
        if (!c) { missing++; out += '?'; }
        else out += colourToLetter(c);
      });
    });
    return { facelets: out, missing: missing };
  }
  function isPaintedSolved() {
    return FACE_ORDER.every(function (f) {
      return paint[f].every(function (c) { return c === centreColour(f); });
    });
  }

  /* preview cube from paint (unpainted = grey via a pseudo letter) */
  function cubeFromFacelets(facelets) {
    var cube = new NCube(3);
    cube.stickers.forEach(function (s) {
      var face = s.normal[1] === 1 ? 'U' : s.normal[1] === -1 ? 'D'
        : s.normal[0] === 1 ? 'R' : s.normal[0] === -1 ? 'L'
        : s.normal[2] === 1 ? 'F' : 'B';
      var n = 3, row, col;
      if (face === 'U') { row = s.pos[2]; col = s.pos[0]; }
      else if (face === 'D') { row = n - 1 - s.pos[2]; col = s.pos[0]; }
      else if (face === 'F') { row = n - 1 - s.pos[1]; col = s.pos[0]; }
      else if (face === 'B') { row = n - 1 - s.pos[1]; col = n - 1 - s.pos[0]; }
      else if (face === 'L') { row = n - 1 - s.pos[1]; col = s.pos[2]; }
      else { row = n - 1 - s.pos[1]; col = n - 1 - s.pos[2]; }
      s.color = facelets[FACE_ORDER.indexOf(face) * 9 + row * 3 + col];
    });
    return cube;
  }

  var previewView = { yaw: -0.65, pitch: 0.55 };
  function drawPreview() {
    if ($('panel-solve').hidden || !$('solution-body').hidden) return;
    var canvas = $('preview-canvas');
    fitCanvas(canvas);
    var pf = paintedFacelets();
    CubeRender.drawCube(canvas, cubeFromFacelets(pf.facelets), {
      yaw: previewView.yaw, pitch: previewView.pitch,
      colorOf: function (letter) {
        return letter === '?' ? '#39445c' : letterToColourCss(letter);
      }
    });
  }

  /* ================= solution playback ================= */
  var solution = null; // {moves:[], index, initialFacelets, timer}
  function hideSolution() {
    stopPlayback();
    solution = null;
    $('solution-body').hidden = true;
    $('solution-empty').hidden = false;
    drawPreview();
  }
  function moveDescription(token) {
    var face = token[0], suffix = token.slice(1);
    var dir = suffix === '2' ? 'half turn (180°)'
      : suffix === "'" ? 'counter-clockwise ↺' : 'clockwise ↻';
    return FACE_LABEL[face] + ' face — ' + dir +
      (suffix === '2' ? '' : ', as if looking straight at the ' + FACE_LABEL[face].toLowerCase() + ' face');
  }
  function showSolution(algorithm, facelets) {
    solution = {
      moves: algorithm.trim() ? algorithm.trim().split(/\s+/) : [],
      index: 0, initialFacelets: facelets, timer: null
    };
    $('solution-empty').hidden = true;
    $('solution-body').hidden = false;
    var list = $('moves-list');
    list.innerHTML = '';
    solution.moves.forEach(function (mv, i) {
      var chip = el('button', 'move-chip', mv);
      chip.title = 'Jump to after move ' + (i + 1);
      chip.addEventListener('click', function () { setSolutionIndex(i + 1); });
      list.appendChild(chip);
    });
    setSolutionIndex(0);
    $('solution-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function solutionCube() {
    var cube = cubeFromFacelets(solution.initialFacelets);
    if (solution.index > 0) cube.move(solution.moves.slice(0, solution.index).join(' '));
    return cube;
  }
  var solutionView = { yaw: -0.65, pitch: 0.55 };
  function drawSolution() {
    if (!solution || $('solution-body').hidden) return;
    var cube = solutionCube();
    var next = solution.moves[solution.index];
    var canvas = $('solution-canvas');
    fitCanvas(canvas);
    CubeRender.drawCube(canvas, cube, {
      yaw: solutionView.yaw, pitch: solutionView.pitch,
      colorOf: letterToColourCss, shape: stickerShape(),
      highlightFace: next ? next[0] : null,
      arrow: next ? { face: next[0], suffix: next.slice(1) } : null
    });
    var net = $('solution-net');
    fitCanvas(net);
    CubeRender.drawNet(net, cube, {
      colorOf: letterToColourCss, highlightFace: next ? next[0] : null
    });
  }
  function setSolutionIndex(i) {
    if (!solution) return;
    solution.index = Math.max(0, Math.min(solution.moves.length, i));
    var idx = solution.index, total = solution.moves.length;
    var next = solution.moves[idx];
    $('current-move-letter').textContent = next || '✓';
    $('current-move-desc').textContent = next ? moveDescription(next)
      : 'All moves done — your cube is solved!';
    $('current-move-count').textContent = total
      ? 'Move ' + Math.min(idx + 1, total) + ' of ' + total +
        ' · ' + idx + ' done' : '';
    $('progress-bar').style.width = (total ? (idx / total) * 100 : 100) + '%';
    $('btn-back').disabled = idx === 0;
    $('btn-next').disabled = idx >= total;
    $('solved-banner').hidden = idx < total;
    Array.prototype.forEach.call($('moves-list').children, function (chip, j) {
      chip.className = 'move-chip' + (j < idx ? ' done' : j === idx ? ' current' : '');
    });
    drawSolution();
    if (!$('follow-overlay').hidden) syncFollow();
  }
  function stopPlayback() {
    if (solution && solution.timer) { clearInterval(solution.timer); solution.timer = null; }
    $('btn-play').textContent = '▶ Play';
  }
  var animating = false;
  function animateSolutionStep(direction, done) {
    // Animate the turning layer from the current state, then commit.
    if (!solution || animating) { if (done) done(); return; }
    var token = direction > 0 ? solution.moves[solution.index]
      : NCube.invertMove(solution.moves[solution.index - 1]);
    if (!token) { if (done) done(); return; }
    var cubeBefore = solutionCube();
    var mv = cubeBefore.parseMove(token);
    var canvas = $('solution-canvas');
    var followCanvas = $('follow-canvas');
    var followOpen = !$('follow-overlay').hidden;
    animating = true;
    var start = null, duration = 340;
    function frame(ts) {
      if (!start) start = ts;
      var t = Math.min(1, (ts - start) / duration);
      var eased = t * t * (3 - 2 * t);
      var anim = { axis: mv.axis, layers: mv.layers, angle: mv.k * Math.PI / 2 * eased };
      fitCanvas(canvas);
      CubeRender.drawCube(canvas, cubeBefore, {
        yaw: solutionView.yaw, pitch: solutionView.pitch,
        colorOf: letterToColourCss, highlightFace: token[0], anim: anim
      });
      if (followOpen) {
        fitCanvas(followCanvas);
        CubeRender.drawCube(followCanvas, cubeBefore, {
          yaw: solutionView.yaw, pitch: solutionView.pitch,
          colorOf: letterToColourCss, highlightFace: token[0], anim: anim
        });
      }
      if (t < 1) requestAnimationFrame(frame);
      else {
        animating = false;
        setSolutionIndex(solution.index + direction);
        if (done) done();
      }
    }
    requestAnimationFrame(frame);
  }
  $('btn-next').addEventListener('click', function () { stopPlayback(); animateSolutionStep(1); });
  $('btn-back').addEventListener('click', function () { stopPlayback(); animateSolutionStep(-1); });
  $('btn-restart').addEventListener('click', function () { stopPlayback(); setSolutionIndex(0); });
  $('btn-play').addEventListener('click', function () {
    if (!solution) return;
    if (solution.timer) { stopPlayback(); return; }
    if (solution.index >= solution.moves.length) setSolutionIndex(0);
    $('btn-play').textContent = '⏸ Pause';
    var interval = Number($('speed-select').value || 1100);
    solution.timer = setInterval(function () {
      if (solution.index >= solution.moves.length) { stopPlayback(); return; }
      animateSolutionStep(1);
      if (solution.index + 1 >= solution.moves.length) stopPlayback();
    }, interval);
  });
  function syncFollow() {
    if (!solution) return;
    var idx = solution.index, total = solution.moves.length;
    var next = solution.moves[idx];
    $('follow-letter').textContent = next || '✓';
    $('follow-desc').textContent = next ? moveDescription(next) : 'Solved! 🎉';
    $('follow-count').textContent = total
      ? 'Move ' + Math.min(idx + 1, total) + ' of ' + total : '';
    $('btn-follow-back').disabled = idx === 0;
    $('btn-follow-next').disabled = idx >= total;
    var canvas = $('follow-canvas');
    fitCanvas(canvas);
    CubeRender.drawCube(canvas, solutionCube(), {
      yaw: solutionView.yaw, pitch: solutionView.pitch,
      colorOf: letterToColourCss, shape: stickerShape(),
      highlightFace: next ? next[0] : null,
      arrow: next ? { face: next[0], suffix: next.slice(1) } : null
    });
  }
  $('btn-follow').addEventListener('click', function () {
    $('follow-overlay').hidden = false;
    document.body.style.overflow = 'hidden';
    if (document.documentElement.requestFullscreen)
      document.documentElement.requestFullscreen().catch(function () { /* overlay still works */ });
    syncFollow();
  });
  function closeFollow() {
    $('follow-overlay').hidden = true;
    document.body.style.overflow = '';
    if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
    drawSolution();
  }
  $('btn-follow-close').addEventListener('click', closeFollow);
  $('btn-follow-next').addEventListener('click', function () { animateSolutionStep(1); });
  $('btn-follow-back').addEventListener('click', function () { animateSolutionStep(-1); });

  $('btn-copy').addEventListener('click', function () {
    if (!solution) return;
    var text = solution.moves.join(' ');
    function done() { $('copy-note').textContent = 'Copied: ' + text; }
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(text).then(done, function () { $('copy-note').textContent = text; });
    else $('copy-note').textContent = text;
  });

  $('btn-solve').addEventListener('click', function () {
    var pf = paintedFacelets();
    if (pf.missing > 0) {
      showPaintMessage('Still ' + pf.missing + ' sticker' + (pf.missing === 1 ? '' : 's') +
        ' unpainted (grey). Paint every sticker, then solve.', 'info');
      return;
    }
    if (isPaintedSolved()) {
      hideSolution();
      showPaintMessage('🎉 Your cube is already solved — every face is one colour. Scramble it and paint it again!', 'success');
      return;
    }
    var colorNames = {};
    FACE_ORDER.forEach(function (f) { colorNames[f] = COLOURS[centreColour(f)].name.toLowerCase(); });
    var verdict = Validate3.validate(pf.facelets, colorNames);
    if (!verdict.ok) {
      hideSolution();
      errorPositions = {};
      (verdict.positions || []).forEach(function (pos) { errorPositions[pos] = true; });
      renderPaint();
      showPaintMessage(verdict.message +
        ((verdict.positions || []).length ? ' The problem stickers are ringed in red on the net.' : ''));
      return;
    }
    errorPositions = {}; renderPaint();
    var btn = $('btn-solve');
    btn.disabled = true;
    btn.textContent = solverReady ? 'Solving…' : 'Preparing solver (first time)…';
    showPaintMessage('Valid cube — finding a short solution…', 'info');
    solveFacelets(pf.facelets).then(function (algorithm) {
      btn.disabled = false;
      btn.textContent = 'Solve my cube';
      // Verify before showing: solution applied to painted state must solve.
      var check = cubeFromFacelets(pf.facelets);
      if (algorithm && algorithm.trim()) check.move(algorithm);
      if (!check.isSolved()) {
        showPaintMessage('Something went wrong finding a solution. Please check the painted colours and try again.');
        return;
      }
      hidePaintMessage();
      showSolution(algorithm, pf.facelets);
    }).catch(function () {
      btn.disabled = false;
      btn.textContent = 'Solve my cube';
      showPaintMessage('The solver could not start on this browser. Try reloading the page.');
    });
  });

  /* ================= play mode ================= */
  var play = {
    size: 3, cube: new NCube(3), history: [], moves: 0,
    scrambled: false, timerStart: null, timerId: null, finalTime: null,
    view: { yaw: -0.65, pitch: 0.55 }, showNet: false, modifier: ''
  };
  var sizePicker = $('size-picker');
  for (var sz = 2; sz <= 9; sz++) {
    (function (size) {
      var b = el('button', null, size + '×' + size);
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(size === play.size));
      b.addEventListener('click', function () { setPlaySize(size); });
      sizePicker.appendChild(b);
    })(sz);
  }
  function setPlaySize(size) {
    play.size = size;
    Array.prototype.forEach.call(sizePicker.children, function (b, i) {
      b.setAttribute('aria-checked', String(i + 2 === size));
    });
    buildLayerOptions();
    resetPlay();
  }
  function buildLayerOptions() {
    var sel = $('layer-select');
    sel.innerHTML = '';
    var maxDepth = Math.max(1, play.size - 1);
    for (var d = 1; d <= maxDepth; d++) {
      var o = el('option', null,
        d === 1 ? 'Outer layer' : d === 2 ? '2nd layer' : d === 3 ? '3rd layer' : d + 'th layer');
      o.value = String(d);
      sel.appendChild(o);
    }
    sel.disabled = play.size === 2;
  }
  var faceButtons = $('face-buttons');
  ['U', 'L', 'F', 'R', 'B', 'D'].forEach(function (face) {
    var b = el('button', 'face-btn');
    b.style.background = letterToColourCss(face);
    b.innerHTML = face + '<small>' + FACE_LABEL[face] + '</small>';
    b.addEventListener('click', function () {
      var depth = parseInt($('layer-select').value || '1', 10);
      var token = (depth > 1 ? String(depth) : '') + face + play.modifier;
      applyPlayMove(token, true);
    });
    faceButtons.appendChild(b);
  });
  document.querySelectorAll('.mod-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      play.modifier = b.dataset.mod;
      document.querySelectorAll('.mod-btn').forEach(function (x) {
        x.setAttribute('aria-checked', String(x === b));
      });
    });
  });

  function resetPlay() {
    play.cube = new NCube(play.size);
    play.history = []; play.moves = 0; play.scrambled = false;
    stopTimer(); play.finalTime = null;
    $('scramble-text').hidden = true;
    showPlayMessage('', '');
    updatePlayStats(); drawPlay();
  }
  function showPlayMessage(text, kind) {
    var m = $('play-message');
    if (!text) { m.className = 'message'; m.textContent = ''; return; }
    m.textContent = text;
    m.className = 'message show' + (kind ? ' ' + kind : '');
  }
  function startTimerIfNeeded() {
    if (play.scrambled && !play.timerStart && play.finalTime == null) {
      play.timerStart = Date.now();
      play.timerId = setInterval(updatePlayStats, 50);
    }
  }
  function stopTimer() {
    if (play.timerId) clearInterval(play.timerId);
    play.timerId = null; play.timerStart = null;
  }
  function elapsed() {
    if (play.finalTime != null) return play.finalTime;
    if (play.timerStart) return (Date.now() - play.timerStart) / 1000;
    return 0;
  }
  function bestKey() { return 'cubesolve-best-' + play.size; }
  function historyKey() { return 'cubesolve-history-' + play.size; }
  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(historyKey()) || '[]'); }
    catch (e) { return []; }
  }
  function recordSolve(time) {
    try {
      var h = loadHistory();
      h.push(Math.round(time * 100) / 100);
      if (h.length > 200) h = h.slice(-200);
      localStorage.setItem(historyKey(), JSON.stringify(h));
      var best = localStorage.getItem(bestKey());
      if (!best || time < Number(best)) localStorage.setItem(bestKey(), String(time));
    } catch (e) { /* private mode */ }
  }
  function averageOf5(history) {
    if (history.length < 5) return null;
    var last5 = history.slice(-5).slice().sort(function (a, b) { return a - b; });
    return (last5[1] + last5[2] + last5[3]) / 3; // drop best & worst
  }
  function updatePlayStats() {
    $('stat-time').textContent = elapsed().toFixed(2);
    $('stat-moves').textContent = String(play.moves);
    var best = null;
    try { best = localStorage.getItem(bestKey()); } catch (e) { /* private mode */ }
    $('stat-best').textContent = best ? Number(best).toFixed(2) : '—';
    var history = loadHistory();
    var ao5 = averageOf5(history);
    $('stat-ao5').textContent = ao5 ? ao5.toFixed(2) : '—';
    $('stat-solves').textContent = String(history.length);
  }
  $('btn-clear-stats').addEventListener('click', function () {
    try {
      localStorage.removeItem(bestKey());
      localStorage.removeItem(historyKey());
    } catch (e) { /* ignore */ }
    updatePlayStats();
    showPlayMessage('Stats cleared for ' + play.size + '×' + play.size + '.', 'info');
  });
  function applyPlayMove(token, countIt) {
    try { play.cube.move(token); }
    catch (e) { showPlayMessage('Unknown move: ' + token); return false; }
    if (countIt) {
      play.history.push(token);
      play.moves++;
      startTimerIfNeeded();
      if (play.scrambled && play.cube.isSolved()) {
        play.finalTime = elapsed();
        stopTimer();
        play.scrambled = false;
        recordSolve(play.finalTime);
        showPlayMessage('🎉 Solved the ' + play.size + '×' + play.size + ' in ' +
          play.finalTime.toFixed(2) + 's with ' + play.moves + ' moves!', 'success');
      }
    }
    updatePlayStats(); drawPlay();
    return true;
  }
  $('btn-scramble').addEventListener('click', function () {
    resetPlay();
    var alg = NCube.scrambleAlg(play.size);
    play.cube.move(alg);
    play.scrambled = true;
    var st = $('scramble-text');
    st.textContent = 'Scramble: ' + alg;
    st.hidden = false;
    showPlayMessage('Scrambled! Timer starts on your first move. Good luck!', 'info');
    updatePlayStats(); drawPlay();
  });
  $('btn-undo').addEventListener('click', function () {
    var last = play.history.pop();
    if (!last) return;
    play.cube.move(NCube.invertMove(last));
    play.moves = Math.max(0, play.moves - 1);
    if (play.finalTime != null) { play.finalTime = null; play.scrambled = true; }
    updatePlayStats(); drawPlay();
  });
  $('btn-reset').addEventListener('click', resetPlay);
  $('btn-view').addEventListener('click', function () {
    play.showNet = !play.showNet;
    $('play-canvas').hidden = play.showNet;
    $('play-net').hidden = !play.showNet;
    $('btn-view').textContent = play.showNet ? 'Show 3D view' : 'Show net view';
    drawPlay();
  });
  $('btn-view-reset').addEventListener('click', function () {
    play.view = { yaw: -0.65, pitch: 0.55 }; drawPlay();
  });
  $('notation-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var input = $('notation-input');
    var tokens = input.value.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return;
    // Validate all tokens first so a typo doesn't half-apply.
    for (var i = 0; i < tokens.length; i++) {
      if (!play.cube.parseMove(tokens[i])) {
        showPlayMessage('Unknown move: ' + tokens[i] + ' — nothing was applied.');
        return;
      }
    }
    tokens.forEach(function (t) { applyPlayMove(t, true); });
    input.value = '';
  });
  document.addEventListener('keydown', function (ev) {
    if ($('panel-play').hidden) return;
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    var face = ev.key.toUpperCase();
    if (FACE_ORDER.indexOf(face) < 0 || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    applyPlayMove(face + (ev.shiftKey ? "'" : ''), true);
  });

  function drawPlay() {
    if ($('panel-play').hidden) return;
    if (play.showNet) {
      var net = $('play-net'); fitCanvas(net);
      CubeRender.drawNet(net, play.cube, { colorOf: letterToColourCss, shape: stickerShape() });
    } else {
      var canvas = $('play-canvas'); fitCanvas(canvas);
      CubeRender.drawCube(canvas, play.cube, {
        yaw: play.view.yaw, pitch: play.view.pitch, colorOf: letterToColourCss, shape: stickerShape()
      });
    }
  }

  /* ================= canvas sizing + drag orbit ================= */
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
  function makeDraggable(canvas, view, redraw) {
    var dragging = null;
    canvas.addEventListener('pointerdown', function (ev) {
      dragging = { x: ev.clientX, y: ev.clientY };
      canvas.setPointerCapture(ev.pointerId);
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (!dragging) return;
      view.yaw += (ev.clientX - dragging.x) * 0.01;
      view.pitch += (ev.clientY - dragging.y) * 0.01;
      view.pitch = Math.max(-1.45, Math.min(1.45, view.pitch));
      dragging = { x: ev.clientX, y: ev.clientY };
      redraw();
    });
    ['pointerup', 'pointercancel'].forEach(function (t) {
      canvas.addEventListener(t, function () { dragging = null; });
    });
  }
  makeDraggable($('preview-canvas'), previewView, drawPreview);
  makeDraggable($('solution-canvas'), solutionView, drawSolution);
  makeDraggable($('play-canvas'), play.view, drawPlay);

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { drawPreview(); drawSolution(); drawPlay(); }, 120);
  });

  /* ================= 3D tap-to-paint + see the back ================= */
  $('btn-preview-back').addEventListener('click', function () {
    previewView.yaw += Math.PI; drawPreview();
  });
  $('btn-solution-back').addEventListener('click', function () {
    solutionView.yaw += Math.PI; drawSolution();
    if (!$('follow-overlay').hidden) syncFollow();
  });
  function pointInPolygon(x, y, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if (((yi > y) !== (yj > y)) && x < (xj - xi) * (y - yi) / (yj - yi) + xi)
        inside = !inside;
    }
    return inside;
  }
  (function () {
    var canvas = $('preview-canvas');
    var downAt = null;
    canvas.addEventListener('pointerdown', function (ev) {
      downAt = { x: ev.clientX, y: ev.clientY };
    });
    canvas.addEventListener('pointerup', function (ev) {
      if (!downAt) return;
      var moved = Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y);
      downAt = null;
      if (moved > 6 || !canvas._quads) return; // it was a drag, not a tap
      var rect = canvas.getBoundingClientRect();
      var x = (ev.clientX - rect.left) * canvas.width / rect.width;
      var y = (ev.clientY - rect.top) * canvas.height / rect.height;
      for (var i = canvas._quads.length - 1; i >= 0; i--) {
        var q = canvas._quads[i];
        if (!pointInPolygon(x, y, q.pts)) continue;
        var face = q.normal[1] === 1 ? 'U' : q.normal[1] === -1 ? 'D'
          : q.normal[0] === 1 ? 'R' : q.normal[0] === -1 ? 'L'
          : q.normal[2] === 1 ? 'F' : 'B';
        var n = 3, row, col;
        if (face === 'U') { row = q.pos[2]; col = q.pos[0]; }
        else if (face === 'D') { row = n - 1 - q.pos[2]; col = q.pos[0]; }
        else if (face === 'F') { row = n - 1 - q.pos[1]; col = q.pos[0]; }
        else if (face === 'B') { row = n - 1 - q.pos[1]; col = n - 1 - q.pos[0]; }
        else if (face === 'L') { row = n - 1 - q.pos[1]; col = q.pos[2]; }
        else { row = n - 1 - q.pos[1]; col = n - 1 - q.pos[2]; }
        var idx = row * 3 + col;
        if (idx === 4) {
          showPaintMessage('Centres are fixed — they tell you which face is which.', 'info');
          return;
        }
        paint[face][idx] = selectedColour;
        errorPositions = {};
        renderPaint(); hideSolution();
        return;
      }
    });
  })();

  /* ================= solve the virtual 2x2 / 3x3 ================= */
  var playSolutionQueue = [];
  $('btn-play-solve').addEventListener('click', function () {
    if (play.size > 3) {
      showPlayMessage('Automatic solving is for 2×2 and 3×3. Bigger cubes here are for play and practice — switch size above to try the solver.');
      return;
    }
    if (play.cube.isSolved()) {
      showPlayMessage('This cube is already solved. Scramble it first!', 'info');
      return;
    }
    var facelets;
    if (play.size === 3) facelets = play.cube.faceletString();
    else {
      var faces = {};
      FACE_ORDER.forEach(function (f) { faces[f] = play.cube.getFace(f).flat(); });
      facelets = Cube2.facelets3From2(faces, Validate3.cornerParity);
    }
    showPlayMessage('Solving…', 'info');
    solveFacelets(facelets).then(function (algorithm) {
      var moves = algorithm && algorithm.trim() ? algorithm.trim().split(/\s+/) : [];
      var check = play.cube.clone();
      if (moves.length) check.move(moves.join(' '));
      if (!check.isSolved()) {
        showPlayMessage('Could not verify a solution for this state. Try Reset, then Scramble.');
        return;
      }
      playSolutionQueue = moves.slice();
      $('play-solution').hidden = false;
      $('play-solution-text').textContent =
        'Solution (' + moves.length + ' moves): ' + moves.join(' ');
      showPlayMessage('Solution ready — apply it move by move or all at once.', 'success');
    }).catch(function () {
      showPlayMessage('The solver could not start on this browser. Try reloading.');
    });
  });
  $('btn-play-solution-next').addEventListener('click', function () {
    var mv = playSolutionQueue.shift();
    if (!mv) { $('play-solution').hidden = true; return; }
    applyPlayMove(mv, true);
    $('play-solution-text').textContent = playSolutionQueue.length
      ? 'Next: ' + playSolutionQueue[0] + ' · ' + playSolutionQueue.length + ' move(s) left: ' + playSolutionQueue.join(' ')
      : 'Done — solved!';
    if (!playSolutionQueue.length) $('play-solution').hidden = true;
  });
  $('btn-play-solution-all').addEventListener('click', function () {
    playSolutionQueue.forEach(function (mv) { applyPlayMove(mv, true); });
    playSolutionQueue = [];
    $('play-solution').hidden = true;
  });

  /* ================= patterns ================= */
  var PATTERNS = [
    ['Checkerboard', "M2 E2 S2"],
    ['Superflip', "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2"],
    ['Cube in a cube', "F L F U' R U F2 L2 U' L' B D' B' L2 U"],
    ['Six spots', "U D' R L' F B' U D'"],
    ['Stripes', "F U F R L2 B D' R D2 L D' B R2 L F U F"],
    ['Anaconda', "L U B' U' R L' B R' F B' D R D' F'"]
  ];
  var patternBox = $('pattern-buttons');
  PATTERNS.forEach(function (pat) {
    var b = el('button', 'btn btn-soft', pat[0]);
    b.title = pat[1];
    b.addEventListener('click', function () {
      setPlaySize(3);
      play.cube.move(pat[1]);
      play.history = pat[1].split(/\s+/);
      play.moves = play.history.length;
      showTab('play');
      showPlayMessage('Pattern: ' + pat[0] + ' — ' + pat[1] +
        ' (Undo steps back through it; Reset returns to solved.)', 'info');
      updatePlayStats(); drawPlay();
    });
    patternBox.appendChild(b);
  });

  /* ================= camera scan ================= */
  var SCAN_ORDER = [
    { face: 'F', text: 'Face 1 of 6 — Front (green centre). Hold white on top, green facing the camera.' },
    { face: 'R', text: 'Face 2 of 6 — Right (red centre). Turn the whole cube left, white stays on top.' },
    { face: 'B', text: 'Face 3 of 6 — Back (blue centre). Turn left again, white still on top.' },
    { face: 'L', text: 'Face 4 of 6 — Left (orange centre). Turn left once more.' },
    { face: 'U', text: 'Face 5 of 6 — Up (white centre). Back to green in front, then tip the cube toward the camera so the white face shows, green edge nearest you at the bottom of the grid.' },
    { face: 'D', text: 'Face 6 of 6 — Down (yellow centre). Tip the other way so the yellow face shows, green edge at the top of the grid.' }
  ];
  var scan = { stream: null, step: 0, detected: null, results: {} };
  function scanMessage(text, kind) {
    var m = $('scan-message');
    if (!text) { m.className = 'message'; m.textContent = ''; return; }
    m.textContent = text;
    m.className = 'message show' + (kind ? ' ' + kind : '');
  }
  function scanStepUI() {
    $('scan-instruction').textContent = SCAN_ORDER[scan.step].text;
    $('scan-detected').hidden = true;
    $('btn-scan-capture').hidden = false;
    $('btn-scan-confirm').hidden = true;
    $('btn-scan-retake').hidden = true;
    scan.detected = null;
  }
  function stopScanStream() {
    if (scan.stream) scan.stream.getTracks().forEach(function (t) { t.stop(); });
    scan.stream = null;
    $('scan-video').srcObject = null;
  }
  $('btn-scan').addEventListener('click', function () {
    $('scan-modal').hidden = false;
    document.body.style.overflow = 'hidden';
    scan.step = 0; scan.results = {};
    scanStepUI(); scanMessage('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      scanMessage('Camera is not available in this browser (it needs HTTPS and a modern browser). Paint the colours by hand instead — it takes about a minute.');
      $('btn-scan-capture').hidden = true;
      return;
    }
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 1280 } },
      audio: false
    }).then(function (stream) {
      scan.stream = stream;
      var video = $('scan-video');
      video.srcObject = stream;
      video.play();
    }).catch(function () {
      scanMessage('Camera permission was denied or no camera was found. You can still paint the colours by hand.');
      $('btn-scan-capture').hidden = true;
    });
  });
  function closeScan() {
    stopScanStream();
    $('scan-modal').hidden = true;
    document.body.style.overflow = '';
  }
  $('btn-scan-cancel').addEventListener('click', closeScan);
  $('btn-scan-capture').addEventListener('click', function () {
    var video = $('scan-video');
    if (!video.videoWidth) { scanMessage('Camera is still starting — wait a second and capture again.', 'info'); return; }
    var canvas = document.createElement('canvas');
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0);
    // The overlay grid is the centred square inset by 14% (matching CSS).
    var side = Math.min(canvas.width, canvas.height);
    var gridSize = side * 0.72;
    var rect = {
      x: (canvas.width - gridSize) / 2,
      y: (canvas.height - gridSize) / 2,
      size: gridSize
    };
    var image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    scan.detected = CubeScan.sampleFace(image, rect);
    renderDetected();
    $('btn-scan-capture').hidden = true;
    $('btn-scan-confirm').hidden = false;
    $('btn-scan-retake').hidden = false;
    scanMessage('Check the 9 colours. Tap any wrong sticker to cycle it, then confirm.', 'info');
  });
  function renderDetected() {
    var box = $('scan-detected');
    box.innerHTML = '';
    box.hidden = false;
    var colourIds = Object.keys(COLOURS);
    scan.detected.forEach(function (colour, i) {
      var b = el('button');
      b.style.background = COLOURS[colour].css;
      b.setAttribute('aria-label', 'Detected ' + COLOURS[colour].name + '. Tap to change.');
      b.addEventListener('click', function () {
        var next = colourIds[(colourIds.indexOf(scan.detected[i]) + 1) % colourIds.length];
        scan.detected[i] = next;
        renderDetected();
      });
      box.appendChild(b);
    });
  }
  $('btn-scan-retake').addEventListener('click', scanStepUI);
  $('btn-scan-confirm').addEventListener('click', function () {
    var face = SCAN_ORDER[scan.step].face;
    scan.results[face] = scan.detected.slice();
    if (scan.step < SCAN_ORDER.length - 1) {
      scan.step++;
      scanStepUI(); scanMessage('');
      return;
    }
    // All six faces captured: apply to the paint net for final correction.
    var centreWarnings = [];
    FACE_ORDER.forEach(function (f) {
      paint[f] = scan.results[f].slice();
      if (paint[f][4] !== centreColour(f))
        centreWarnings.push(FACE_LABEL[f] + ' centre scanned as ' + COLOURS[paint[f][4]].name +
          ' (expected ' + COLOURS[centreColour(f)].name + ')');
      paint[f][4] = centreColour(f);
    });
    errorPositions = {};
    renderPaint(); hideSolution();
    closeScan();
    showPaintMessage('Scan complete — check every sticker on the net against your cube, fix any mistakes by tapping, then Solve.' +
      (centreWarnings.length
        ? ' Warning: ' + centreWarnings.join('; ') +
          '. A face may have been scanned in the wrong order or orientation.'
        : ''), centreWarnings.length ? '' : 'success');
  });

  /* ================= keyboard painting ================= */
  var KEY_COLOURS = { w: 'white', y: 'yellow', r: 'red', o: 'orange', b: 'blue', g: 'green' };
  var NUMBER_COLOURS = ['white', 'yellow', 'red', 'orange', 'blue', 'green'];
  function stickerGridPos(face, idx) {
    var layout = { U: [1, 0], L: [0, 1], F: [1, 1], R: [2, 1], B: [3, 1], D: [1, 2] };
    return [layout[face][0] * 3 + (idx % 3), layout[face][1] * 3 + Math.floor(idx / 3)];
  }
  function focusStickerAt(gx, gy) {
    var best = null, bestDist = 1e9;
    FACE_ORDER.forEach(function (f) {
      stickerEls[f].forEach(function (elm, i) {
        var pos = stickerGridPos(f, i);
        var d = Math.abs(pos[0] - gx) + Math.abs(pos[1] - gy);
        if (d < bestDist) { bestDist = d; best = elm; }
      });
    });
    if (best) best.focus();
  }
  document.addEventListener('keydown', function (ev) {
    if ($('panel-solve').hidden) return;
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    var active = document.activeElement;
    var onSticker = active && active.classList && active.classList.contains('sticker');
    var key = ev.key.toLowerCase();
    if (onSticker && key.indexOf('arrow') === 0) {
      ev.preventDefault();
      var pos = stickerGridPos(active.dataset.face, Number(active.dataset.idx));
      if (key === 'arrowleft') pos[0]--;
      if (key === 'arrowright') pos[0]++;
      if (key === 'arrowup') pos[1]--;
      if (key === 'arrowdown') pos[1]++;
      focusStickerAt(pos[0], pos[1]);
      return;
    }
    var colour = null;
    if (/^[1-6]$/.test(key)) colour = NUMBER_COLOURS[Number(key) - 1];
    else if (KEY_COLOURS[key]) colour = KEY_COLOURS[key];
    if (colour) {
      selectColour(colour);
      if (onSticker && Number(active.dataset.idx) !== 4) {
        paint[active.dataset.face][Number(active.dataset.idx)] = colour;
        errorPositions = {};
        renderPaint(); hideSolution();
        // Advance focus to the next sticker (reading order, skipping centres).
        var order = [];
        NET_LAYOUT.forEach(function (f) { if (f) stickerEls[f].forEach(function (e) { order.push(e); }); });
        var at = order.indexOf(active);
        for (var j = at + 1; j < order.length; j++) {
          if (Number(order[j].dataset.idx) !== 4) { order[j].focus(); break; }
        }
      }
      return;
    }
    if (onSticker && (key === 'delete' || key === 'backspace')) {
      ev.preventDefault();
      if (Number(active.dataset.idx) !== 4) {
        paint[active.dataset.face][Number(active.dataset.idx)] = null;
        errorPositions = {};
        renderPaint(); hideSolution();
      }
    }
  });

  /* ================= scramble fill + share link ================= */
  $('scramble-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var text = $('scramble-input').value.trim();
    if (!text) return;
    var tokens = text.split(/\s+/);
    var bad = tokens.filter(function (t) { return !/^[URFDLB]['2]?$/.test(t); });
    if (bad.length) {
      showPaintMessage('Scramble moves must be face turns like R, U\', F2. Problem move: ' + bad[0]);
      return;
    }
    var cube = new NCube(3).move(text);
    FACE_ORDER.forEach(function (f) {
      paint[f] = cube.getFace(f).flat().map(function (letter) { return centreColour(letter); });
    });
    errorPositions = {};
    renderPaint(); hideSolution();
    showPaintMessage('Filled from scramble: ' + text + ' — now tap Solve.', 'success');
  });
  var COLOUR_CODE = { white: 'W', yellow: 'Y', red: 'R', orange: 'O', blue: 'B', green: 'G' };
  var CODE_COLOUR = { W: 'white', Y: 'yellow', R: 'red', O: 'orange', B: 'blue', G: 'green' };
  function stateCode() {
    return FACE_ORDER.map(function (f) {
      return paint[f].map(function (c) { return c ? COLOUR_CODE[c] : '-'; }).join('');
    }).join('');
  }
  function applyStateCode(code) {
    if (!/^[WYROBG-]{54}$/.test(code)) return false;
    FACE_ORDER.forEach(function (f, fi) {
      for (var i = 0; i < 9; i++) {
        var ch = code[fi * 9 + i];
        paint[f][i] = ch === '-' ? null : CODE_COLOUR[ch];
      }
      paint[f][4] = centreColour(f); // centres stay fixed to the scheme
    });
    errorPositions = {};
    renderPaint(); hideSolution();
    return true;
  }
  $('btn-share').addEventListener('click', function () {
    var url = location.origin + location.pathname + '#cube=' + stateCode();
    function done() { $('share-note').textContent = 'Share link copied — it contains all 54 stickers.'; }
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(url).then(done, function () { $('share-note').textContent = url; });
    else $('share-note').textContent = url;
    history.replaceState(null, '', '#cube=' + stateCode());
  });

  /* ================= PWA ================= */
  var deferredInstall = null;
  window.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault();
    deferredInstall = ev;
    $('install-btn').hidden = false;
  });
  $('install-btn').addEventListener('click', function () {
    if (!deferredInstall) return;
    deferredInstall.prompt();
    deferredInstall.userChoice.then(function () {
      deferredInstall = null;
      $('install-btn').hidden = true;
    });
  });
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline is a bonus */ });
    });
  }

  /* ================= public API for upgrade.js ================= */
  window.CubeSolveApp = {
    showTab: showTab, COLOURS: COLOURS, FACE_ORDER: FACE_ORDER, FACE_LABEL: FACE_LABEL,
    paint: paint, centreColour: centreColour, colourToLetter: colourToLetter,
    letterToColourCss: letterToColourCss, renderPaint: renderPaint,
    selectColour: selectColour, getSelectedColour: function () { return selectedColour; },
    setPlaySize: setPlaySize, getPlay: function () { return play; },
    drawPlay: drawPlay, drawPreview: drawPreview, solveFacelets: solveFacelets,
    showPlayMessage: showPlayMessage, updatePlayStats: updatePlayStats,
    applyPlayMove: applyPlayMove, stickerShape: stickerShape,
    redrawAll: function () { drawPreview(); drawSolution(); drawPlay(); renderPaint(); }
  };

  /* ================= init ================= */
  selectColour('white');
  buildLayerOptions();
  var hashMatch = /#cube=([WYROBG-]{54})/.exec(location.hash || '');
  if (hashMatch && applyStateCode(hashMatch[1])) {
    showPaintMessage('Loaded a shared cube from the link — tap Solve, or paint to change it.', 'success');
  } else {
    resetPaint('demo');
  }
  updatePlayStats();
  if (window.requestIdleCallback) requestIdleCallback(initSolver, { timeout: 2500 });
  else setTimeout(initSolver, 400);
})();
