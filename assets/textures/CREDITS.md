# Photo PBR textures — credits & license

All textures in this folder are **CC0 1.0 (public domain)** — no
attribution required, credited here anyway. Originals by
**ambientCG** (ambientcg.com), mirrored on GitHub by the
[zuujis-cc0](https://github.com/zuujis-cc0) organisation so single
files can be taken from GitHub:

| file here | ambientCG asset | mirror repo |
|---|---|---|
| `asphalt_color.jpg`, `asphalt_normal.jpg`, `asphalt_roughness.jpg` | Asphalt004 (1K) | zuujis-cc0/ambientcg-materials-asphalt |
| `concrete_color.jpg`, `concrete_normal.jpg`, `concrete_roughness.jpg` | Concrete016 (1K) | zuujis-cc0/ambientcg-materials-concrete |
| `bark_color.jpg`, `bark_normal.jpg` | Bark012 (1K) | zuujis-cc0/ambientcg-materials-bark |
| `leaves_color.jpg`, `leaves_normal.jpg`, `leaves_roughness.jpg` | Ground020 (1K, leaf litter) | zuujis-cc0/ambientcg-materials-ground |
| `metal_roughness.jpg` | Metal009 (1K, brushed steel) | zuujis-cc0/ambientcg-materials-metal |
| `facade_a_*`, `facade_b_*` (colour/normal/roughness/AO) | Facade025A/B (1K) | zuujis-cc0/ambientcg-materials-facade-2 |
| `fabric_white_*` | Fabric001 (1K) | zuujis-cc0/ambientcg-materials-fabric |
| `fabric_blue_*` | Fabric005 (1K) | zuujis-cc0/ambientcg-materials-fabric |
| `fabric_red_*` | Fabric002 (1K) | zuujis-cc0/ambientcg-materials-fabric |
| `fabric_olive_*` | Fabric018 (1K) | zuujis-cc0/ambientcg-materials-fabric |
| `fabric_fur_color.jpg` | Fabric019 (1K) | zuujis-cc0/ambientcg-materials-fabric |
| `grass_*` (colour/normal/roughness/AO) | Grass001 (1K) | zuujis-cc0/ambientcg-materials-grass |
| `*_ao.jpg` (asphalt/bark/leaves) | AmbientOcclusion maps of the assets above | same repos as their colour maps |

Note: Concrete016 has no AO map in the ambientCG release, so
sidewalks use its colour/normal/roughness only.

Source license: CC0 1.0 Universal (LICENSE files in each mirror repo).
Files were resized/recompressed for the web (colour+normal 1024px,
roughness 512px, JPEG quality 86) with Pillow. Originals are also
available from ambientCG in higher resolutions and more formats —
consider supporting them: https://ambientcg.com

Where they are used:
- `asphalt_*` — road bed; `concrete_*` — curbs/sidewalks; `grass_*` —
  verges + far ground; `facade_*` — photoreal glass-tower buildings
  (canvas facades remain as fallback/other slots); `bark_*` — tree
  trunks/branches; `leaves_*` — foliage canopy; `metal_roughness` —
  car paint roughness variation under the clearcoat; `fabric_*` —
  character hoodie/jeans/cap, guard uniform, dog coat.

If a file fails to load the game falls back to its procedural
materials, so these are purely additive.
