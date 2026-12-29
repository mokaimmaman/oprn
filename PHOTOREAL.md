# Photorealism audit & roadmap

Update (2026-12-28): a shader-level post-processing chain was added (SSAO ambient occlusion + subtle UnrealBloom + OutputPass tone mapping) following the architecture of the cinematic three.js runner rompilipompom (bezelyelipilavyiyen) — RenderPass→SSAO→bloom→OutputPass with a total-pixel budget and quality-gated tiers. That repo ships **no license**, so no code was transplanted: the chain was rebuilt natively on three.js' own r163 MIT modules (vendored into `vendor/jsm/postprocessing/` + shaders), with our tuned SSAO kernel (0.6 m, runner scale). It runs **desktop-only** (phones render directly). Also this round: the road surface was tinted near-black (footpath untouched), lamp arms rotated 180° to face the road, and photo maps raised to 8× anisotropic filtering.

# Photo-realism: analysis, GitHub repo research & roadmap

Goal: push OpenSurfers from "nice PBR cartoon" toward **photo-realistic**
without breaking the game's performance on phones. This document is the
detailed audit requested 2026-12-27: what is already real, what still
looks CG and why, which GitHub repos were found, and the prioritised plan.

## 1. Current state (audit)

| subsystem | technique today | source |
|---|---|---|
| Lighting | HDRI IBL (PMREM) + warm directional sun + hemisphere fill | Poly Haven HDRI (this PR) over procedural canvas fallback |
| Tone | Neutral tone mapping, exposure 1.02 | three r163 (vendored) |
| Shadows | PCFSoft, 2048 map (off on touch) | sun shadow camera tuned ±18/±26 |
| Road | Asphalt004 colour/normal/roughness/**AO** 1K photos | ambientCG CC0 |
| Sidewalk | Concrete016 colour/normal/roughness 1K | ambientCG CC0 |
| Grass verges + horizon | Grass001 colour/normal/roughness/AO | ambientCG CC0 |
| Buildings | ⅓ canvas facades, ⅔ Facade025A/B photo glass towers (+AO) | ambientCG CC0 / procedural |
| Trees | bark012 photo trunk, Ground020 leaf canopy, 8-cluster blobs | ambientCG CC0 + generator |
| Character | photo fabrics (hoodie/jeans/caps), Blender rig untouched | ambientCG CC0 |
| Car | procedural body, clearcoat paint, metal-flake roughness map | runtime geometry + ambientCG |
| Pickups | gold gear (new), horseshoe magnet, key — brightened PBR | generator + tune |
| Sky/background | flat colour + fog + drifting cloud sprites | procedural |

## 2. Gap analysis — what still reads "CG" and why

1. **Lighting half-done until this PR.** The canvas-env was LDR (≤1.0):
   metals mirrored a dim fake sky and read near-black at glancing angles
   (the reported coin/magnet/key issue). A real HDR sky (this PR) fixes
   the root cause: true sun disc + sky dome radiance.
2. **Grazing-angle texture stretch.** Road/sidewalk anisotropy is 4 —
   at runner eye-height the road stretches toward the horizon. 8–16
   anisotropy on road/grass is the cheapest photoreal win left.
3. **1K textures.** Fine at speed, but road centre-frame softens on
   large screens. 2K upgrade path exists in the same mirror repos.
4. **Sharp-box props.** Barrier/lowbar/fence GLBs are still plain boxes
   (trimesh has no bevelled box). Real props have edge wear — needs a
   bevel-box helper or painted-metal/rust texture sets.
5. **Facade repetition.** 16 buildings share 3 facade slots. The
   ambientCG facade category has dozens more assets (see §3).
6. **Empty horizon.** User asked to remove the side "walls" (skyline
   boxes) — photoreal far-city haze silhouettes would need low-contrast,
   fog-faded geometry that doesn't read as walls. Tension noted, P2.
7. **Character ceiling.** The Blender rig (joint names drive all
   animation) caps geometry detail. Surface fabrics helped; skin/face
   photo textures risk uncanny results — keep skin procedural PBR.
8. **No post AO/bloom.** Baked AO maps cover textures, but contact
   grounding under props/cars relies on sun shadows only. SSAO exists
   in three.js examples but the vendored build has no postprocessing
   modules (fetchable, desktop-only due to mobile cost).
9. **Cloud sprites vs real sky.** With an HDRI light dome, matching
   the *background* to a blurred HDRI would sell the sky more
   (`scene.background` + `backgroundBlurriness`), at the cost of the
   flat fog-blended horizon look.

## 3. GitHub repo findings (searched 2026-12-27)

### ✅ Primary source — `zuujis-cc0` (CC0 mirrors of ambientCG + Poly Haven)
Per-category repos (~≤900 MB each) with 1K/2K JPG map sets
(Color/NormalGL/Roughness/AO/Displacement), MANIFEST.tsv with SHA-256,
LICENSE = CC0 1.0. This is where everything in `assets/textures/` came from.

| repo | contents | verdict |
|---|---|---|
| `ambientcg-materials-asphalt/-concrete/-bark/-ground/-grass/-fabric` | used | ✅ in game |
| `ambientcg-materials-facade` + `-facade-2` | Facade001…025C photo facades | ✅ 025A/B in game; more slots = P1 |
| `ambientcg-materials-metal/-metal-plates/-painted-metal` | brushed/plate/painted metals | P1: barrier/magnet realism |
| `ambientcg-materials-leather(-2)` | leather sets | P2: shoe/guard-boot material |
| `ambientcg-materials-ground-2..6`, `rock`, `painted-plaster` | more grounds/plasters | P1/P2 variety |
| `polyhaven-hdris-pure-skies` | 59 pure-sky HDRIs | ✅ kloofendal_43d_clear in game |
| `polyhaven-hdris-streets-and-town(-2)` | urban HDRIs | P2: matching city reflections/bg |
| `polyhaven-hdris-parks-and-gardens`, `-fields-and-countryside` | green HDRIs | P2 alternatives |
| `polyhaven-textures-concrete-2..4`, `-wood`, `-ground-and-terrain-2..` | more CC0 sets (grass_path_2/3 etc.) | P1 variety/resolution |
| `polyhaven-textures-textiles-and-leather-1..3` | textile sets | P2 character cloth 2K |
| `polyhaven-models-vehicles-and-transport` | `covered_car` (1k/2k: `.gltf`+`.bin`+textures) + ships/buoys | P2: evaluate as traffic car (orientation/scale + is it tarp-covered?) |
| `polyhaven-models-nature-*`, `-industrial-and-infrastructure`, `-lighting` | rock/plant/prop glTFs | P2 scatter/prop swaps |

Fetching single files (raw.githubusercontent.com may be blocked in
sandboxes): `gh api repos/<owner>/<repo>/contents/<path> -H "Accept:
application/vnd.github.raw" > file`.

### ✅ three.js (`mrdoob/three.js`) — code components
- `examples/jsm/loaders/RGBELoader.js` — **fetched (r163) into vendor** for the HDRI.
- `examples/jsm/postprocessing/*` (EffectComposer, RenderPass, ShaderPass,
  SSAOPass, UnrealBloomPass, OutputPass) — **not vendored**; fetchable
  chain. P1 experiment, desktop-only (mobile cost), needs render-loop
  plumbing in main.js.
- `examples/jsm/environments/RoomEnvironment.js` — studio env alt (not needed).
- GLTFLoader/BufferGeometryUtils already vendored.

### ❌ Rejected / not suitable
- `PatrickJnr/cc0-texture-pack` — ambientCG assets compiled to Source 2
  `.vtex_c` (needs Source 2 tools; not web-usable).
- `VenitStudios/AmbientCG` — Blender addon only, no textures.
- `RubenCUR/ArmorPaint…CC0-Textures` — real ambientCG JPGs but multi-MB
  4K+ originals; zuujis 1K/2K sets are strictly easier.
- `Nolram12345/DevTextures` — CC0 but grids + roughness splatter/stain
  overlays only. Possible P2: multiply a stain roughness overlay into
  the road roughness map for wear variation.
- Kenney / Quaternius — CC0 but stylised low-poly, wrong direction.
- Khronos `glTF-Sample-Models` — reference PBR setups; contents
  (helmet scratches etc.) not usable as surfaces here.
- `gh search "three.js photorealistic"` — only tiny demos (1★/0★);
  no turnkey photoreal runner repo exists. Component approach (current)
  is the right call.

## 4. Roadmap

**P0 — done this PR:** real HDRI environment lighting; gear replaces
coin; gold/magnet/key brightened (metalness 0.85 + emissive lift,
clearcoat demoted to painted-red only — it was muting metallic
reflections in this environment).

**P1 — next, high value / low risk:**
- Anisotropy 4 → 8 (road/grass/facade) — one-line loader change.
- 2K road+sidewalk set (same mirror folders, `2K-JPG`) — +~4 MB.
- More facade slots (Facade001… from `ambientcg-materials-facade`) —
  buildings stop repeating patterns.
- Painted-metal/rust set for barrier/lowbar/magnet (`-painted-metal`).
- Bevelled-box helper in the trimesh generator for barrier/fence edges.

**P2 — bigger swings:**
- SSAO + subtle bloom composer (desktop only; fetch three postprocessing chain).
- HDRI as blurred background, fog colour matched to horizon sample.
- Evaluate PH `covered_car` glTF as traffic car (validate look/axes).
- PH nature rocks/plants as extra roadside scatter (footpath stays clear).
- Character: 2K fabrics, leather shoes; skin stays procedural.
- Far-city haze silhouettes (very low contrast — must not re-create "walls").

**Guardrails:** mobile-first — total texture payload currently ~8.8 MB
(38 JPGs + 1.2 MB HDRI); shadows already off on touch; every photo
surface keeps a procedural fallback via `applyPhotoMap`.
