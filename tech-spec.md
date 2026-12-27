# OpenSurfers — Tech Spec (Road Edition)

An open-source, browser-based endless runner **inspired by Subway Surfers** (SYBO/Kiloo), built with **three.js**. This fork replaces the railway setting with a **3-lane asphalt road** and the trains with **procedural road cars**, and removes the auto-play bot entirely. All static 3D assets are generated procedurally in **Blender (bpy)** and exported as GLB; the cars are built in code (no GLB). Engineered for **long gaming sessions**: stable frame time, constant draw calls, zero per-frame allocations, and no memory growth.

> This document describes the *Road Edition* fork (2026-12-28). Section 1 is kept as the original research summary for context; where it disagrees with the fork, the fork wins.

## Fork changes (2026-12-28)
- Railway ballast/sleepers/rails replaced with a 3-lane asphalt road: dashed white lane dividers at x = ±1.1, solid edge lines, yellow reflector studs, curbs, concrete sidewalks, grassy verges (`src/world.js`).
- Trains replaced with procedural road cars (`buildCarTemplate()` in `src/models.js`): colored body, dark glasshouse, head/taillights, wheels + hub caps; random body color from `CFG.carColors` at spawn; oncoming cars face the player (`rotation.y = π`).
- Obstacle type `train` renamed to `car`; `CAR_LEN = 4.4`; collision `|z| < 2.65` and feet below 2.2 m (normal jumps cannot clear a car; sneakers can).
- Auto-play bot (`src/bot.js`, `T` key, 🤖 HUD button, `botG`/`auto`/`autoRuns` in `main.js`) removed completely. Runs are human-only.
- Housekeeping: `.git` history, `references/`, `tools/previews/` and the now-unused `assets/train.glb` deleted; `tools/gen_models.py` no longer builds a train.

---

## 1. Research summary (original)

Collected via Chrome DevTools MCP (Google search + Fandom wiki + Wikipedia) on 2026-12-08. Reference screenshots were used for the original design and were deleted in the fork (they depicted the commercial game).

### 1.1 Core loop (from Subway Surfers Wiki / Wikipedia)
- Endless runner: the player runs down a 3-lane route, dodging randomly generated obstacles. *(Fork: road instead of railway tracks.)*
- **Controls (swipes):** left/right = change lane, up = jump, down = roll/duck.
- **Difficulty curve:** run speed ramps up gradually and **caps at ~3 minutes** into a run; layout gets trickier over time.
- **Fail state:** hitting an obstacle ends the run (guard + dog catch you). Player may **revive** (with a key / in the original, by watching an ad).
- **Hoverboard:** activated item that absorbs one crash (absorbs sideline hits too), giving a second chance.

### 1.2 Obstacles & pickups
- **Cars (fork) / Trains (original):** parked or slow-moving vehicles occupying a lane; you dodge around them. Some appear head-on (oncoming, moving toward the player). *(Fork: cars are solid blockers; no roof running.)*
- **Barriers:** red/white striped jump-over barriers.
- **Low signs / bars:** duck-under (roll) obstacles.
- **Coins:** main currency; arranged in rows/arcs along lanes; collected for score + currency.
- **Keys:** rare; used to revive / unlock.
- **Power-ups (timed):**
  - *Coin Magnet* — attracts coins in all lanes.
  - *Jetpack* — fly above obstacles, invincible, collects coin streams.
  - *2× Multiplier* — doubles score multiplier.
  - *Super Sneakers* — much higher jumps.
  - *(original also has Pogo, Head Start, Score Booster — out of scope v1)*
- **Mystery boxes / missions / events** — out of scope v1, noted for future.

### 1.3 Visual style
- Bright, saturated, **cartoon low-poly** look: rounded volumes, flat/soft shading, no textures, strong color blocking.
- **Third-person chase camera** behind and slightly above the character, looking down the road.
- Environment (fork): asphalt carriageway, 3 marked lanes; curbs, sidewalks, grass verges; sides lined with fences, buildings, trees, lamps; clear blue sky, warm sun.
- Cars (fork): rounded box bodies, colored paint (red / orange / blue / green / silver / purple / yellow), dark glasshouse, headlights (front) and taillights (rear).
- Character (Jake-like): chibi teen — white cap w/ red brim, light hoodie, denim vest, blue jeans, chunky sneakers.
- Guard: big-bellied inspector, green uniform, cap, mustache; white dog with red collar on a leash.
- Coins: chunky gold coins with star emboss; power-ups float with a soft glow/bob.
- UI: chunky rounded HUD — score + `xN` multiplier badge top-right, coin/key counters, pause button top-left, power-up icon bottom-left; graffiti-style yellow/orange title logo.

---

## 2. Game design (v1 scope)

### 2.1 Run structure
- 3 lanes at x ∈ {−2.2, 0, 2.2}. World is an infinite treadmill: the world scrolls toward the camera (the player stays near the origin); implemented as **player fixed near origin, camera follows, road segments recycle**.
- Speed: `v(t) = min(V_MAX, V0 + RAMP·t)` with V0 = 10 m/s, V_MAX = 26 m/s, ramping over ~180 s (matches the 3-minute cap).
- Score = distance × multiplier + coin bonuses. Multiplier starts at x1, grows with distance tiers (x1…x10) and can be doubled by the 2× power-up.

### 2.2 Controls
| Action | Keyboard | Touch |
|---|---|---|
| Lane left/right | ← / → or A / D | swipe left/right |
| Jump | ↑ / W / Space | swipe up |
| Roll | ↓ / S | swipe down |
| Hoverboard | B / H | double-tap |
| Pause | P / Esc | pause button |

### 2.3 Obstacles & collision
- AABB collision per entity, resolved against the player capsule (approximated as box).
- Cars (fork) / Trains (original): full-blockers (lane change to avoid). Normal jumps cannot clear a car (feet must stay above 2.2 m; max normal jump ≈ 1.9 m); Super Sneakers jumps can. Head-on variants move toward the player.
- Jump barriers (h ≈ 0.9): cleared by jump; rolling into them = crash.
- Low bars (gap under 1.1): cleared by roll; jumping into them = crash.
- Crash → slow-mo capture (guard runs in, dog leaps), then Game Over overlay with revive (1 key) or restart.

### 2.4 Pickups
- Coins: rows of 5–12, occasionally arcs (jump pickups).
- Power-ups spawn every ~25–40 s, last 8–10 s, with HUD icon + radial timer.
- Keys: ~1 per 600 m.
- Hoverboard: player starts each run with 2; +1 every 500 m (cap 5). Active board = 12 s, absorbs 1 crash, visual board under feet.

### 2.5 Guard chase
- On crash: guard + dog run in and catch the player; guard + dog are also visible idling in the menu scene.

---

## 3. Visual & audio direction

- Renderer: WebGL2, sRGB output, fog (`THREE.Fog`, near/far tuned to hide recycle pop-in).
- Lighting: hemisphere (sky blue → warm ground) + one directional sun with 1024² shadow map; **shadows auto-off on touch devices / low-power**.
- Materials: `MeshLambertMaterial` (cheap) with flat colors; vertex-color-built road via one merged geometry. One shared material per color to keep program count tiny.
- Camera: `(playerX·0.55, 4.4, +7.4)`, lookAt `(playerX·0.75, 1.7, −8)`; FOV 58 → 68 with speed.
- Sky: `scene.background` color + fog match.
- Audio: fully **procedural WebAudio** (no assets): coin blips, jump/roll whoosh, crash thud, power-up arpeggio, hoverboard hum, plus a lightweight sequenced music loop. All nodes disconnected on end (no leak).

---

## 4. Architecture

```
index.html            shell + HUD DOM + import map
vendor/               three.module.js + jsm loaders (vendored, offline-capable)
src/
  config.js           all tunables (speeds, sizes, pool sizes, palette)
  main.js             boot, loop, resize, pause-on-hidden, debug overlay
  pool.js             generic free-list object pool
  models.js           GLB loading, procedural car factory, material overrides, clone factory
  world.js            road segment treadmill (one merged vertex-colored geometry), side props, lights
  player.js           rig animation (procedural), states: run/jump/roll/lane/hit/board
  spawner.js          pattern-based obstacle director (always-solvable layouts)
  pickups.js          coins / power-ups / keys pools + magnet logic
  particles.js        fixed-array coin sparkle + dust pool
  input.js            keyboard + touch swipe + buttons
  audio.js            WebAudio synth + music sequencer (lookahead scheduler)
  ui.js               HUD DOM updates (only on value change), overlays
tools/
  gen_models.py       bpy script generating the GLB assets (no car/train GLB)
  serve.py            dev static server with no-cache headers
assets/               generated GLBs (character, guard, dog, barrier, …) — no train
```

### 4.1 Asset pipeline (bpy → GLB; car is procedural)
`tools/gen_models.py` builds the shared meshes with Blender's Python API using rounded primitives (bevel), flat cartoon colors via material slots, and a **part hierarchy with joint origins** for the characters so three.js can animate them procedurally:

- `character.glb`: nodes `root → hips → torso → (head, armL, armR) , legL, legR` with origins at joints.
- `guard.glb`, `dog.glb`: same convention.
- `barrier.glb`, `lowbar.glb`.
- `coin.glb`, `power_magnet.glb`, `power_jetpack.glb`, `power_sneakers.glb`, `power_x2.glb`, `hoverboard.glb`, `key.glb`.
- Props: `tree.glb`, `building_a.glb`, `building_b.glb`, `lamp.glb`, `fence.glb`.
- **Car: NOT a GLB.** Built in code by `buildCarTemplate()` in `src/models.js` (body / cabin / glasshouse / head- & taillights / 4 wheels + hub caps), cloned per spawn and recolored via material slot `carBody`.

GLTFLoader parses each GLB **once** at boot; runtime clones share geometry + material references, so memory stays constant no matter how many entities are on screen.

### 4.2 World treadmill
- `SEG_COUNT = 16` road segments of 12 m each, sharing **one merged geometry** (asphalt + edge lines + dashes + curbs + sidewalks + grass, built once with vertex-colored boxes) → 1 draw call per segment.
- Segment behind camera is teleported to the front; side props attached to segments are pooled groups re-randomized on recycle.
- Spawn director places obstacle patterns ~1–2 segments ahead, always leaving ≥1 survivable lane (difficulty-scaled random rolls).

---

## 5. Long-session performance plan (hard requirements)

The game must not degrade over hours. Every rule below is enforced in code and verifiable with the built-in debug overlay (F3) + `renderer.info`:

1. **Object pooling everywhere.** Segments, cars, barriers, coins, power-ups, props, particles come from pre-allocated free-lists created at boot. *Nothing is created or destroyed during gameplay.*
2. **Zero per-frame allocations.** No `new`/array literals/closures/string concat in the RAF loop; preallocated temps; HUD DOM touched only when a displayed value changes.
3. **Constant draw calls.** Shared geometry+material; segments reuse one geometry; no dynamic mesh building; `frustumCulled` left on; fog hides recycling.
4. **Bounded entity counts.** Pool sizes are the cap; despawn = return to pool (no GC pressure, no `dispose()` churn).
5. **Stable GPU state.** No material/texture creation after boot; one shadow map; pixel ratio clamped to 2.
6. **Time discipline.** Fixed-clamped `dt` (≤ 50 ms) so tab-switching can't teleport entities or spike physics; `document.visibilitychange` pauses sim + audio.
7. **No listener/interval leaks.** Input listeners bound once; audio nodes disconnected on end; music scheduler uses a single lookahead timer that is cleared on pause.
8. **Persistence throttled.** Best score written to `localStorage` at most once per run end.
9. **Verification:** debug overlay shows FPS, draw calls, geometries/textures, and JS heap; a soak mode (`?soak=1`, 8× speed + auto-revive) fast-forwards the sim to prove stability.

Budget target: ≤ 120 draw calls, ≤ 150 k triangles, < 120 MB JS heap steady-state, 60 fps on integrated GPU.

---

## 6. Milestones

1. ✅ Research + references (original).
2. ✅ bpy model generation (`tools/gen_models.py` → `assets/*.glb`).
3. ✅ Core engine: loop, treadmill world, player rig + states, collision.
4. ✅ Spawner director, coins, power-ups, hoverboard, guard chase, UI/HUD.
5. ✅ Audio, polish (particles, camera feel), soak/perf verification.
6. ✅ Road Edition fork (2026-12-28): road replaces rail; procedural cars replace trains; auto-play bot removed; housekeeping (references/previews/train.glb removed).

### Verification log (2026-12-08, original)
- Boot → menu (guard chase idle scene) → run → crash → catch cinematic → game over → restart: verified via Chrome DevTools MCP.
- Pause/resume, best-score persistence (`localStorage`): verified.
- Soak (`?soak=1`, 8×): 41.5 km simulated; draw calls plateaued at ~290 / 33.5 k tris / 108 geometries / 2 textures; JS heap oscillated 20–24 MB with GC reclaiming — no leak, no degradation.

### Verification log (2026-12-28, Road Edition fork)
- All JS files pass `node --input-type=module --check`; static server serves index/assets/modules with HTTP 200; no `train` references remain in code.
- **Not yet play-tested in a browser** after the fork — do a manual smoke run (menu → run → crash → restart) before shipping.
