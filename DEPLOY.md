# ZIP unzip + সাইট লাইভ — workflow গাইড

## যা করা হয়েছে

- `open.zip` unzip করা হয়েছে। ভিতরে একটাই folder (`opensurfers/`) ছিল,
  তাই সেটা **flatten** করে repo root-এ রাখা হয়েছে:
  `index.html`, `src/`, `assets/`, `vendor/`, `tools/` ইত্যাদি।
  (না হলে GitHub Pages root-এ `index.html` না পেয়ে 404 দিত।)
- কাজ শেষে **`open.zip` delete করে দেওয়া হয়েছে।**
- দুইটা GitHub Actions workflow তৈরি করা হয়েছে (agent token-এর
  `workflows` permission না থাকায় সেগুলো PR #1-এ push করা যায়নি —
  সম্পূর্ণ YAML PR #1-এর description-এ দেওয়া আছে, `main`-এ
  `.github/workflows/`-এ যোগ করলেই সক্রিয় হবে):
  - `.github/workflows/unzip-zip.yml` — zip → unzip + zip delete + commit back
  - `.github/workflows/deploy-pages.yml` — সাইট GitHub Pages-এ live deploy

## 1) Unzip workflow (`unzip-zip.yml`)

কখন চলবে:

- repo-তে কোনো `**.zip` push করলে, অথবা
- **Actions tab → "Unzip ZIP and clean repo" → Run workflow** (manual)

যা করে:

1. সব `.zip` খুঁজে unzip করে; ভিতরে একটাই top folder থাকলে flatten করে।
2. শেষে `.zip` ফাইলটা `rm` করে delete করে।
3. Extracted files `chore: unzip archives and delete .zip files [skip ci]`
   commit দিয়ে একই branch-এ push করে দেয় (`[skip ci]` থাকায় loop হয় না)।
4. তারপর Pages deploy workflow-টা dispatch করে দেয় (GITHUB_TOKEN-এর push
   এমনিতেই কোনো workflow trigger করে না, তাই এটা দরকার)।

> Zip-Slip guard আছে: path-এ `/` দিয়ে শুরু বা `../` থাকলে workflow error দিয়ে থেমে যাবে।

## 2) সাইট লাইভ করা — GitHub Pages (খরচ ০, secret লাগে না)

Workflow তৈরি আছে। GitHub-এ সাইট live হতে দুইটা ধাপ বাকি:

### ধাপ 1 — Arena branch-টা `main`-এ merge করুন

> ⚠️ কেন GitHub-এ এখনো শুধু `open.zip` দেখছেন: unzip আসলে হয়ে গেছে,
> কিন্তু শুধু এই Arena workspace branch-এ (`arena/fc0d986f-oprn`)।
> GitHub-এর `main`-এ এখনো কিছু push/merge হয়নি, তাই ওখানে zip-ই আছে।
> Merge হলেই GitHub-এও zip চলে যাবে, extracted files চলে আসবে।

Arena থেকে branch-টা apply/PR করার পর GitHub-এ:

1. Repo খুলুন → উপরে হলুদ banner-এ **"Compare & pull request"** চাপুন
   (banner না এলে: **Pull requests → New pull request** →
   base: `main` ← compare: `arena/fc0d986f-oprn`)
2. **Create pull request** চাপুন
3. **Files changed** ট্যাবে দেখে নিন: `open.zip` deleted,
   `index.html` / `src/` / `assets/` / `vendor/` added
4. **Merge pull request → Confirm merge** চাপুন

### ধাপ 2 — GitHub Pages চালু করুন (একবারই)

> ⚠️ **404 আসার কারণ:** Source `GitHub Actions` দেওয়া থাকলে GitHub
> একটা workflow দিয়ে deploy আশা করে। কিন্তু `.github/workflows/`
> ফাইল দুটো PR #1-এ ছিল না (agent token-এর `workflows` permission
> ছিল না) — তাই কখনো deploy হয়নি, আর সাইট 404 দেখাচ্ছে।
> Workflow ফাইল যোগ না করা পর্যন্ত নিচের **branch** পদ্ধতিটাই ব্যবহার করুন:

1. 👉 https://github.com/mokaimmaman/oprn/settings/pages খুলুন
2. **Build and deployment → Source: `Deploy from a branch`** সিলেক্ট করুন
   (এখন `GitHub Actions` দেওয়া আছে — সেটা বদলান)।
3. **Branch: `main` / `(root)`** সিলেক্ট করে **Save** চাপুন।
4. ১–২ মিনিট অপেক্ষা করুন, তারপর refresh করুন — সাইট live:
   `https://mokaimmaman.github.io/oprn/`
   (`index.html` root-এই আছে, তাই workflow/build ছাড়াই চলবে;
   `.nojekyll` থাকায় `assets/` ঠিকমতো serve হবে।)

পরে চাইলে PR #1-এর description থেকে দুইটা workflow YAML copy করে
`.github/workflows/`-এ যোগ করে Source আবার `GitHub Actions`-এ
ফিরিয়ে নেওয়া যাবে — তখন `main`-এ push করলেই auto-deploy হবে
(শুধু `.md` / workflow বদলালে deploy skip করে)।

ভুলে `main`-এ সরাসরি zip push করলেও চিন্তা নেই: `deploy-pages.yml`-এ safety-net
step আছে — runner-এর ভিতরে unzip করে ঠিক সাইটটাই deploy করবে, আর
`unzip-zip.yml` আসল repo থেকে zip মুছে extracted files commit করে দেবে।

> Vercel ব্যবহার করা হবে না — তাই কোনো Vercel config রাখা হয়নি।
> সাইট শুধু GitHub Pages দিয়েই live হবে।

## লোকালি চালানো (আগের মতোই)

```sh
python3 tools/serve.py          # http://localhost:8734/
# অথবা
python3 -m http.server 8734
```

## Blender alternative for model regeneration

Blender (`bpy`) needs system GL/X libraries that are often missing in
CI/sandboxes. `tools/gen_models_trimesh.py` (pure Python: `trimesh`,
`shapely`, `Pillow`, `mapbox-earcut`) regenerates the static prop GLBs
at high-poly density with PBR materials:

```
pip install --break-system-packages trimesh pillow shapely mapbox-earcut
python3 tools/gen_models_trimesh.py
```

It writes tree/lamp/fence/barrier/lowbar/coin/key/power_* into
`assets/`. The articulated character/guard/dog rigs are intentionally
not regenerated (their joint hierarchies must stay intact).

## Photo PBR textures — external resources (GitHub)

Yes — CC0 textures can be used, and GitHub is a good source. Searched
2026-12-27; the **zuujis-cc0** mirror org hosts ambientCG (and Poly
Haven) assets on GitHub under CC0-1.0, one repo per category
(`ambientcg-materials-asphalt`, `-concrete`, `-bark`, `-ground`,
`-metal`, ...), with 1K/2K JPG map sets (Color / NormalGL /
Roughness) and a MANIFEST.tsv. Chosen: Asphalt004, Concrete016,
Bark012, Ground020 (leaf litter), Metal009 (roughness only) —
processed to web size in `assets/textures/` (see CREDITS.md there).

Dead ends worth knowing: `PatrickJnr/cc0-texture-pack` (ambientCG
assets but compiled to Source 2 `.vtex_c` — not usable directly);
`VenitStudios/AmbientCG` (addon only, no textures); RubenCUR's
ArmorPaint CC0 dump (usable originals but multi-MB files). In sandboxes where `raw.githubusercontent.com` is
blocked, individual files can still be fetched via the GitHub API:
`gh api repos/<owner>/<repo>/contents/<path> -H "Accept:
application/vnd.github.raw" > file.jpg`.

To swap a texture: overwrite the matching file in
`assets/textures/` (same name/size class) — no code change needed.

## Round 2 texture upgrades (2026-12-27)

- **Ambient occlusion**: baked AO maps from the same ambientCG assets
  (asphalt/bark/leaves/grass/facades) wired as `aoMap`. The vendored
  three.js has no postprocessing passes, so SSAO isn't available;
  baked AO is the standard game workflow anyway and costs nothing
  per-frame. Concrete016 ships no AO map upstream — sidewalk AO
  omitted.
- **Trunk whiteness bug (fixed)**: tree materials are cloned for
  per-tree tinting AFTER template photo assignment, so bark colours
  (set to white at tune time) reached clones but the bark photo did
  not. Colour tints now apply in the photo's `onAssign` callback, and
  the tint loop re-applies surface photos to each clone.
- **Character**: Fabric001/005/002/018/019 photo fabrics on
  hoodie/jeans/caps/guard uniform/dog (all character GLBs have UVs),
  plus runtime hood + drawstrings. Joint hierarchy untouched.
- **New sets**: Facade025A/B glass towers, Grass001 verges/horizon.

## Photorealism research

`PHOTOREAL.md` (repo root) holds the full audit: current-state
inventory, gap analysis, every GitHub repo searched (zuujis-cc0
ambientCG/PolyHaven mirrors, three.js postprocessing, PH models
incl. `covered_car`), verdicts, and the P0/P1/P2 roadmap. Short
version: there is no turnkey photoreal three.js runner repo —
the component approach (CC0 photo PBR + HDRI + tuned three.js)
is the right path; P1 items are anisotropy 8–16, 2K road set,
more facade slots, painted-metal sets, bevelled prop boxes.
