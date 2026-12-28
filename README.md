### human-generated readme

demo available at [https://k-olya.github.io/opensurfers/](https://k-olya.github.io/opensurfers/)

this game was one-shot in an hour by opencode + qwen4-35b-a3b ud q4kxl on a machine that generates 75tok/s on average with llama.cpp

initial prompt:
```
please write a subway surfers clone in three.js. use chrome devtools mcp to conduct a research with google in order to collect data about features and visual style of the game. if encounter a captcha, prompt me to solve it. write a tech-spec.md and collect reference images. then, use blender (bpy) to generate mobile-ready models (low poly but not low quality). then write the code. it's important to support long gaming sessions (no performance drops after a while)
```

follow-up prompt:
```
good job! now create a git repo with a readme, mit license and initial commit. then, create auto mode (the game plays itself): can be activated/deactivated at any time, and continues infinitely not by allowing the bot to cheat, but by restarting when the bot fails. make the bot simple but more or less good at playing the game
```

total context used: 206k tokens, 0 compactions

_AI from now on_

# OpenSurfers

An open-source, browser-based endless runner inspired by the *subway runner*
genre, built with **three.js**. All 3D models are generated procedurally with
**Blender (bpy)** — no third-party assets. See [`tech-spec.md`](tech-spec.md)
for the full design document and research summary.

## Fork changes (road edition)

- Railway track replaced with a 3-lane asphalt road (dashed lane markings,
  curbs, sidewalks, grassy shoulders)
- Trains replaced with procedural road cars (headlights/taillights, random
  body colors; oncoming cars face the player)
- Auto-play bot (`src/bot.js`, `T` key, 🤖 button) removed entirely
- Hoverboard (surfer board) and jetpack removed — nothing flies; slide
  (roll) reworked: reclined slide pose, ↓ in mid-air slams down and
  slides on landing
- Buildings grounded flat on their plots (no floating over the road);
  footpath kept completely clear (no trees/lamps/fences on it either)
- **Gear pickups** replace coins (toothed cog with hub + axle);
  gold/magnet/key materials brightened (they read near-black with
  full metalness + clearcoat in the old canvas environment).
- **Real HDRI sky** (Poly Haven CC0, `assets/env/sky.hdr`) drives
  the PBR environment lighting via RGBELoader + PMREM, with the
  procedural canvas sky as instant fallback. Full photorealism
  audit + GitHub repo research: see `PHOTOREAL.md`.
- Procedural generation everywhere: seeded value-noise/fBm drives the
  roadside layout and ground tinting; canvas-generated ground-grain,
  building facades (lit/unlit windows) and clouds; buildings are
  generated per-seed with varied footprints/heights/rooftop blocks,
  lamps/fences align like real street furniture
- Warm daylight return: warm sun + hemisphere (long soft shadows),
  warmer procedural sky env, Neutral tone mapping — the normal
  pre-PBR colour temperature. Distant skyline "wall" boxes removed
  (open horizon on both sides).
- Coherent size system anchored to the 1.7 m runner: guard scaled to
  1.76 m, trees rebuilt ~3.6 m (tapered trunk, branches, clustered
  displaced canopy), lamp 3.35 m with in-model bulb, coin 0.54 m,
  buildings 5-12.5 m. Magnet rebuilt as a true horseshoe (U-band +
  steel pole tips) instead of a closed ring.
- Movement feel: variable jump height (release jump early to cut),
  jump buffering, stronger fall gravity, velocity-based lane lean,
  velocity-shaped air pose and a landing squash.
- Game-over RUN AGAIN button works on touch (overlay taps no longer
  blocked), Space also restarts after game over
- **Photoreal upgrades**: genre-standard baked ambient occlusion
  maps on road/grass/facades/bark/leaves, photo glass-tower
  facades (Facade025A/B), photo grass verges + horizon ground,
  fabric textures on the character's hoodie/jeans/cap and the
  guard's uniform, clearcoat lacquer on painted props/gold, and
  a second-generation organic tree (leaning tapered trunk, root
  flare, thick limbs, asymmetric 8-cluster canopy) — with the
  pale-trunk tint bug fixed (tints now land with their photo).
- **Real photo PBR textures** (CC0, from GitHub): ambientCG asphalt
  road, concrete sidewalk/facades, bark trunks, leaf-litter canopy
  and brushed-metal car-paint roughness — sourced from the
  zuujis-cc0 GitHub mirror, credited in `assets/textures/CREDITS.md`.
  They patch in lazily; procedural canvas textures remain the
  fallback everywhere.
- **PBR materials everywhere**: metallic/roughness shading with a
  procedural image-based environment (gradient sky + sun), ACES tone
  mapping and soft shadows. Clearcoat car paint, polished glass/chrome,
  metallic gold/steel prop materials; normal + roughness maps are
  generated procedurally (ground grain, facade windows) — no image assets.
- **Blender alternative**: when Blender/`bpy` can't run (missing GL/X
  libraries in CI/sandboxes), `tools/gen_models_trimesh.py` (pure-Python
  `trimesh`) regenerates the static prop GLBs at high-poly density with
  PBR materials. Character/guard/dog rigs stay as Blender GLBs so their
  joint hierarchy is preserved.

## Run it

Any static file server works (modules + GLB fetches need HTTP, not `file://`):

```sh
python3 tools/serve.py          # dev server with no-cache headers
# or: python3 -m http.server 8734
```

Then open http://localhost:8734/

### Options

| URL / key            | effect                                    |
| -------------------- | ----------------------------------------- |
| `?soak=1`            | 8× speed + auto-revive (stability testing)|
| `F3`                 | stats overlay (fps, draw calls, heap)     |
| `M`                  | mute / unmute                             |
| `P` / `Esc`          | pause                                     |

## Controls

| Action        | Keyboard          | Touch        |
| ------------- | ----------------- | ------------ |
| Lane change   | ← → / A D         | swipe ← →    |
| Jump          | ↑ / W / Space     | swipe ↑      |
| Slide         | ↓ / S             | swipe ↓      |

## Regenerate the models

```sh
pip install bpy            # Blender as a Python module
python3 tools/gen_models.py
```

Writes `assets/*.glb` plus `tools/previews/*.png` (per-model renders).

## Long-session engineering

The world is a treadmill (the player stays near the origin, entities recycle),
everything is pooled at boot, and the RAF loop is allocation-free. Verified
with a 90 s `?soak` run (~25 min of game time): draw calls, geometries,
textures and JS heap all plateau — see tech-spec §5.
