# CubeSolve — Rubik's Cube Solver & 2×2–9×9 Cube App

## ⬇️ Download the Android app (APK)

### 👉 [**Download CubeSolve-1.2.apk**](https://github.com/moinul-dev/cubesolve/releases/latest/download/CubeSolve-1.2.apk) 👈

Tap the link above, then open the downloaded file on your Android phone to install.
If Android asks, allow **“Install from this source”**. All versions are on the
[**Releases page**](https://github.com/moinul-dev/cubesolve/releases).

**Live website:** https://cubesolve.moinulstudio.xyz

An original, free, installable web app (PWA) built for Moinul. Paint or scan a
real 3×3 cube, get a short step-by-step solution, and play/practise on virtual
cubes from 2×2 to 9×9. Everything runs on the device: no sign-up, no uploads,
no ads, works offline after first load.

## Features

**Solve (3×3, plus 2×2 virtual)**
- Paint colours on a flat net **or** by tapping stickers on a draggable 3D cube;
  drag-painting, keyboard painting (`1`–`6` / `W Y R O B G`, arrows, Delete),
  per-colour counters (9 each), fixed centres, red-right / orange-right schemes.
- Camera scan: guided 6-face capture with grid overlay, on-device colour
  detection (CIELAB matching), tap-to-correct every sticker before confirming.
- Fill from a typed scramble; copy a share link containing all 54 stickers
  (opening the link restores the cube).
- Kociemba two-phase solver (≤22 moves) in a Web Worker; plain-English
  explanation per move; animated layer turns with direction arrow; play/pause
  with speed control, step back/forward, jump to any move, drag to orbit,
  see-the-back, flat net alongside.
- Follow Mode: full-screen one-big-move-at-a-time view with huge Back/Next
  buttons for use with a physical cube in hand.
- Precise validation with friendly explanations and red-ringed problem
  stickers: colour counts, nonexistent/duplicate corner or edge, twisted
  corner, flipped edge, swapped pieces (parity).
- 2×2 solving (virtual cube) via a corners-embedding into the 3×3 solver.

**Play (2×2–9×9)**
- Virtual cube with drag-orbit 3D view and net view, proper scrambles
  (slice moves on big cubes), face buttons with direction + layer selector,
  notation input (`3R`, `Rw`, `M E S`, `x y z`, `'`/`2`), keyboard turns,
  undo, reset, move counter.
- Speedcubing timer (starts on first move, stops when solved), best time,
  average-of-5, solve history — stored in `localStorage` per size.
- One-tap patterns: checkerboard, superflip, cube-in-a-cube, six spots,
  stripes, anaconda.

**Learn / Help**
- Beginner layer-by-layer method in 7 steps (original wording), notation
  guide, scanning/painting tips, twisted-corner explanation.

**PWA**: manifest + service worker (full offline app shell incl. solver),
install prompt handling, original generated icons (192/512/maskable/apple).

## Run locally

Any static server, e.g.:

```bash
cd cube-solver-app
python3 -m http.server 8765
# open http://localhost:8765/
```

(Camera scan and service worker need HTTPS or localhost, as with any PWA.)

## Deploy free (next step, not done yet)

Static files only — deploy the folder as-is to Cloudflare Pages or GitHub
Pages. No build step, no environment variables, no paid services. HTTPS is
automatic on both, which enables camera scan + install + offline.

## Tests

```bash
node tests/test-solver.js 200
```

Covers: 200 random 3×3 scrambles → solver solution applied to our own cube
model → solved (max 22 moves); validator twisted/flipped/parity/counts/
impossible-piece detection; NxN model scramble+inverse for sizes 2–9 and
wide/slice/rotation notation; 100 random 2×2 scrambles solved via embedding;
camera colour classification on synthetic samples (36/36) and grid sampling
of a synthetic dim face. UI was additionally driven end-to-end in headless
Chromium (solve, playback, follow mode, twisted-corner message, 9×9 scramble,
2×2 solve, scan modal, manifest/SW, offline reload) — all passing, with
desktop + mobile screenshots in `screenshots/`.

## Competitor feature matrix (studied 2026-12-24)

Top web: PuzzleTip, tomz.dev solver, 3dcubesolver.com (also Kubixel/Ruwix).
Top apps: CuberPal, ASolver, Cube Solver 3D. Features compared from their
public pages/listings; design/text/assets are our own.

| Feature | Top web | Top apps | CubeSolve |
|---|---|---|---|
| Paint on net + 3D cube, counters | Yes | Yes (manual mode) | ✅ Yes |
| Keyboard painting | Some | No | ✅ Yes |
| Camera scan + tap-to-correct | Some | Yes (headline) | ✅ Yes (classical colour matching, not AI vision) |
| Scramble-notation fill | Yes | Some | ✅ Yes |
| Share link with cube state | Some | No | ✅ Yes |
| Kociemba ~20-move solver, on-device | Yes | Yes | ✅ Yes |
| Plain-English moves + arrow + animated turns | Yes | Yes | ✅ Yes |
| Follow mode (big moves, phone) | Yes | Yes | ✅ Yes |
| Precise impossible-state detection + highlighted stickers | Yes | Some | ✅ Yes |
| 2×2 solver | Yes | Yes | ✅ Yes (virtual; not move-optimal) |
| Beginner lessons | Some | Yes | ✅ Yes (7-step guide; no auto staged beginner solution) |
| Patterns | Some | Yes | ✅ Yes |
| Timer + stats (best/ao5/history) | Rare | Yes | ✅ Yes |
| Virtual cube sizes | 2×2–3×3 mostly | Varies | ✅ 2×2–9×9 play/scramble |
| Solver for 4×4–9×9 | Rare (reduction) | Some (paid) | ❌ No — honest: play/practice only |
| Other puzzles (Pyraminx, Megaminx…) | Some | Yes | ❌ No |
| AI coaching / video analysis | No | CuberPal premium | ❌ No (paid-service territory) |
| Offline + installable, no account/ads | Mostly | Freemium/ads | ✅ Yes, fully free |

## Honest limitations

- Automatic solving is 3×3 (and 2×2 virtual). 4×4–9×9 are play/scramble/
  practice — no fake solver. A single twisted corner / flipped edge / swapped
  pair cannot be fixed by turns; the app detects and explains the physical fix.
- Camera scan uses classical colour matching with manual correction, not AI
  vision. Logic is unit-tested on synthetic images; real-phone accuracy in
  poor light is unverified — always check detected colours (the UI forces a
  review step).
- 2×2 solutions are correct but not move-optimal (typically ≤22 moves vs
  optimal ≤11).
- First solve generates solver tables in a worker (~2–5 s on desktop,
  longer on slow phones); a status pill shows readiness.
- Colour scheme assumes standard opposite pairs (white/yellow, red/orange,
  green/blue) with a red-right/orange-right toggle.

## Credits / licence

- 3×3 solving: **cubejs** (Herbert Kociemba's two-phase algorithm), MIT
  licence — vendored unmodified in `vendor/cube.js` + `vendor/solve.js`,
  licence in `vendor/LICENSE-cubejs.txt`.
  Copyright (c) 2013–2017 Petri Lehtinen, (c) 2018 Ludovic Fernandez.
- All other code, design, text and icons are original to this project.
- Not affiliated with Rubik's Brand Ltd / Spin Master.


## v2 upgrade (2026-12-25)
Puzzle picker home (15 puzzles, Solve/Play badges, bottom nav on mobile).
Real solvers: 3x3 (Kociemba), 2x2, Pyraminx, Skewb, Ivy — new geometric
puzzle engine in js/puzzles.js, bidirectional BFS; tests/test-puzzles.js
(100 random scrambles each: Pyraminx max 9, Skewb max 10, Ivy max 7 moves).
Play-only (no fake solver): 4x4-9x9, Dino, Kilominx, Tower 2x2x3,
Mirror look, Gear (simplified turns). Face-by-face painting with counts,
step lessons with progress, patterns incl. flags + create-own, customize
sticker shape/theme/background, pro timer (inspection, hold-to-start,
Mo3/Ao5/Ao12/Ao50/Ao100, per-puzzle history). All persisted locally.
